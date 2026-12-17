import { z } from "zod";
import { evaluateReleaseNetUtility, planCycleFromWindow } from "./economics.js";

export const reminderPolicySchema = z.object({ enabled: z.boolean().default(true) }).strict();
export type ReminderPolicy = z.infer<typeof reminderPolicySchema>;

export function resolveReminderPolicy(
    value: Partial<ReminderPolicy> = {},
): Readonly<ReminderPolicy> {
    return Object.freeze(reminderPolicySchema.parse(value));
}

export interface ReminderCandidate {
    readonly id: string;
    readonly tool: string | null;
    readonly preview: string;
    readonly tokens: number;
    readonly ageSteps: number;
    readonly lostCacheHitTokens?: number;
    readonly seq: number;
}

export interface ReminderState {
    readonly lastEmittedStep: number | null;
    readonly lastEmittedIds: string[];
    readonly lastEmittedTokens: number;
    readonly lastEmittedPressureBand: number;
    readonly lastProgressSeq: number;
    readonly lastSummarySeq: number;
    readonly ignores: number;
}

export function initialReminderState(): ReminderState {
    return {
        lastEmittedStep: null,
        lastEmittedIds: [],
        lastEmittedTokens: 0,
        lastEmittedPressureBand: 0,
        lastProgressSeq: 0,
        lastSummarySeq: 0,
        ignores: 0,
    };
}

export interface ReleaseReminderInput {
    readonly step: number;
    readonly totalTokens?: undefined | number;
    readonly baseTokens?: undefined | number;
    readonly rebuildTokens?: undefined | number;
    readonly targetTokens?: undefined | number;
    readonly targetTokensOverride?: undefined | number;
    readonly safetyTokens?: undefined | number;
    readonly growthTokens?: undefined | number;
    readonly cacheReadRatio?: undefined | number;
    readonly outputPriceRatio?: undefined | number;
    readonly attentionBalance?: undefined | number;
    readonly summaryExecution?: undefined | "session" | "independent";
    readonly candidates: readonly ReminderCandidate[];
    readonly previous: ReminderState;
    readonly progressSeq: number;
    readonly summarySeq: number;
    readonly activeCompaction: boolean;
    readonly pressure: number | null;
}

export interface ReleaseReminderPlan {
    readonly shouldEmit: boolean;
    readonly reason:
        | "disabled"
        | "active_compaction"
        | "no_candidates"
        | "below_threshold"
        | "unchanged"
        | "backoff"
        | "high_pressure"
        | "eligible_backlog";
    readonly ids: readonly string[];
    readonly anchors: readonly {
        readonly id: string;
        readonly tool: string | null;
        readonly tokens: number;
    }[];
    readonly totalCandidateTokens: number;
    readonly pressure: number | null;
    readonly pressureBand: number;
    readonly nextState: ReminderState;
}

const MIN_CANDIDATE_TOKENS = 1024;
const MIN_TOTAL_TOKENS = 4096;
const MAX_IDS = 5;

function pressureBand(pressure: number | null): number {
    if (pressure === null || !Number.isFinite(pressure)) return 0;
    if (pressure >= 0.9) return 2;
    if (pressure >= 0.75) return 1;
    return 0;
}

export function planReleaseReminder(
    input: ReleaseReminderInput,
    config: Partial<ReminderPolicy> = {},
): ReleaseReminderPlan {
    const policy = resolveReminderPolicy(config);
    const band = pressureBand(input.pressure);
    const stay = (
        reason: ReleaseReminderPlan["reason"],
        totalCandidateTokens = 0,
    ): ReleaseReminderPlan => ({
        shouldEmit: false,
        reason,
        ids: [],
        anchors: [],
        totalCandidateTokens,
        pressure: input.pressure,
        pressureBand: band,
        nextState: input.previous,
    });

    if (!policy.enabled) return stay("disabled");
    if (input.activeCompaction) return stay("active_compaction");

    const r = input.cacheReadRatio ?? 0.1;
    const balance = input.attentionBalance ?? 50;
    const currentTokens = input.totalTokens ?? input.targetTokens ?? 64000;
    const cycle = planCycleFromWindow({
        totalTokens: currentTokens,
        baseTokens: input.baseTokens,
        rebuildTokens: input.rebuildTokens,
        targetTokens: input.targetTokens,
        targetTokensOverride: input.targetTokensOverride,
        safetyTokens: input.safetyTokens,
        growthTokens: input.growthTokens,
        cacheReadRatio: r,
        outputPriceRatio: input.outputPriceRatio,
        attentionBalance: balance,
        summaryExecution: input.summaryExecution,
    });

    const scored = input.candidates
        .filter((c) => c.ageSteps >= 1 && c.tokens >= MIN_CANDIDATE_TOKENS)
        .map((c) => ({
            candidate: c,
            utility: evaluateReleaseNetUtility({
                cycle,
                currentTokens,
                savingTokens: c.tokens,
                lostCacheHitTokens: c.lostCacheHitTokens ?? 0,
                attentionBalance: balance,
            }),
        }))
        .filter((item) => item.utility.approved)
        .sort(
            (a, b) =>
                b.utility.netUtility - a.utility.netUtility ||
                b.candidate.tokens - a.candidate.tokens,
        );

    if (scored.length === 0) return stay("no_candidates");

    const totalCandidateTokens = scored.reduce((sum, item) => sum + item.candidate.tokens, 0);
    const minTotal = band >= 1 ? MIN_CANDIDATE_TOKENS : MIN_TOTAL_TOKENS;
    if (totalCandidateTokens < minTotal) return stay("below_threshold", totalCandidateTokens);

    const topScored = scored.slice(0, MAX_IDS);
    const topIds = topScored.map((item) => item.candidate.id);
    const topAnchors = topScored.map((item) => ({
        id: item.candidate.id,
        tool: item.candidate.tool,
        tokens: item.candidate.tokens,
    }));
    const prev = input.previous;
    const hadProgress =
        input.progressSeq > prev.lastProgressSeq || input.summarySeq > prev.lastSummarySeq;
    const ignores = hadProgress ? 0 : prev.ignores;
    const stepsSince = prev.lastEmittedStep === null ? Infinity : input.step - prev.lastEmittedStep;
    const higherBand = band > prev.lastEmittedPressureBand;
    const grewSignificantly = totalCandidateTokens >= prev.lastEmittedTokens + MIN_TOTAL_TOKENS;
    const hasNewCandidate = topIds.some((id) => !prev.lastEmittedIds.includes(id));

    const minCooldown = band >= 2 ? 2 : band >= 1 ? 3 : Math.min(6, 2 + ignores * 2);
    if (
        prev.lastEmittedStep !== null &&
        !higherBand &&
        !hadProgress &&
        !grewSignificantly &&
        stepsSince < minCooldown
    ) {
        return stay(hasNewCandidate ? "backoff" : "unchanged", totalCandidateTokens);
    }

    const reason = band >= 1 ? "high_pressure" : "eligible_backlog";
    return {
        shouldEmit: true,
        reason,
        ids: topIds,
        anchors: topAnchors,
        totalCandidateTokens,
        pressure: input.pressure,
        pressureBand: band,
        nextState: {
            lastEmittedStep: input.step,
            lastEmittedIds: topIds,
            lastEmittedTokens: totalCandidateTokens,
            lastEmittedPressureBand: band,
            lastProgressSeq: input.progressSeq,
            lastSummarySeq: input.summarySeq,
            ignores: prev.lastEmittedStep === null || hadProgress ? 0 : ignores + 1,
        },
    };
}

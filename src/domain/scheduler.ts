import { z } from "zod";
import {
    DEFAULT_GROWTH_TOKENS,
    DEFAULT_SUMMARY_OUTPUT_TOKENS,
    evaluateReleaseNetUtility,
    planCompactionCycle,
    planCycleFromWindow,
    selectOptimalReleaseSuffix,
    shouldAllowModelCompact,
    type ReleaseUtilityResult,
} from "./economics.js";

const ratioSchema = z.number().finite().nonnegative().max(1);

/** Unified attention-vs-cost scheduling policy (v2). */
export const schedulingPolicySchema = z
    .object({
        cacheReadRatio: ratioSchema.default(0.1),
        attentionBalance: z.number().finite().int().min(0).max(100).default(50),
    })
    .strict();

export type SchedulingPolicy = z.infer<typeof schedulingPolicySchema>;

export function resolveSchedulingPolicy(
    value: Partial<SchedulingPolicy> = {},
): Readonly<SchedulingPolicy> {
    return Object.freeze(schedulingPolicySchema.parse(value));
}

interface ScheduledSurfaceNode {
    readonly seq: number;
    readonly tokens: number;
}

interface ScheduledRangeInput {
    readonly nodes: readonly ScheduledSurfaceNode[];
    readonly retainTokens: number;
    readonly firstSystemSeq?: number;
    readonly legalCuts?: ReadonlySet<number>;
    readonly legalCutPredicate?: (firstRetainedSeq: number) => boolean;
}

export interface ScheduledRange {
    readonly start: number;
    readonly end: number;
}

function checkCount(value: number, name: string, positive = false): void {
    if (!Number.isSafeInteger(value) || value < (positive ? 1 : 0)) {
        throw new RangeError(
            `fold-context scheduling: ${name} must be a ${positive ? "positive" : "nonnegative"} safe integer`,
        );
    }
}

function checkEstimate(value: number, name: string): number {
    if (!Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER) {
        throw new RangeError(
            `fold-context scheduling: ${name} exceeds the finite safe estimate range`,
        );
    }
    return value;
}

export function selectScheduledRange(input: ScheduledRangeInput): ScheduledRange | null {
    checkCount(input.retainTokens, "retainTokens");
    if (input.firstSystemSeq !== undefined) checkCount(input.firstSystemSeq, "firstSystemSeq");
    const seen = new Set<number>();
    let surfaceTokens = 0;
    for (const node of input.nodes) {
        checkCount(node.seq, "node.seq");
        checkCount(node.tokens, "node.tokens");
        if (seen.has(node.seq))
            throw new RangeError("fold-context scheduling: duplicate surface seq");
        seen.add(node.seq);
        surfaceTokens = checkEstimate(surfaceTokens + node.tokens, "surfaceTokens");
    }
    if (input.legalCuts !== undefined) {
        for (const seq of input.legalCuts) checkCount(seq, "legalCuts seq");
    }
    const head = input.nodes[0];
    if (head === undefined) return null;
    if (input.firstSystemSeq !== undefined && input.firstSystemSeq !== head.seq) return null;
    if (input.legalCuts === undefined && input.legalCutPredicate === undefined) return null;
    const firstIndex = input.firstSystemSeq === undefined ? 0 : 1;
    let retainedTokens = 0;
    let keepFromIndex = input.nodes.length;
    for (let index = input.nodes.length - 1; index >= 0; index--) {
        const node = input.nodes[index];
        if (node === undefined) return null;
        retainedTokens += node.tokens;
        keepFromIndex = index;
        if (retainedTokens >= input.retainTokens) break;
    }
    while (keepFromIndex > firstIndex) {
        const retained = input.nodes[keepFromIndex];
        if (retained === undefined) return null;
        const legal =
            (input.legalCuts === undefined || input.legalCuts.has(retained.seq)) &&
            (input.legalCutPredicate === undefined || input.legalCutPredicate(retained.seq));
        if (legal) break;
        keepFromIndex--;
    }
    if (keepFromIndex <= firstIndex) return null;
    const first = input.nodes[firstIndex];
    const last = input.nodes[keepFromIndex - 1];
    if (first === undefined || last === undefined) return null;
    return { start: first.seq, end: last.seq };
}

type ScheduledTrigger = "backlog" | "model_request";
type SchedulingSafetyReason = "pressure" | "overflow";
type SchedulingCacheState = "unknown" | "cached" | "uncached";

interface ScheduledCompactionInput {
    readonly trigger: ScheduledTrigger;
    readonly totalTokens: number;
    readonly selectedTokens: number;
    readonly prefixTokens: number;
    readonly markedIds: readonly string[];
    readonly summaryExecution?: undefined | "independent" | "session";
    readonly summaryFramingTokens?: undefined | number;
    readonly cacheState: SchedulingCacheState;
    readonly independentRebuildTokens?: undefined | number;
    readonly headerOverheadTokens?: undefined | number;
    readonly auto: boolean;
    readonly targetTokens?: undefined | number;
    readonly targetTokensOverride?: undefined | number;
    readonly safetyTokens?: undefined | number;
    readonly growthTokens?: undefined | number;
    readonly summaryMaxTokens?: undefined | number;
    readonly outputPriceRatio?: undefined | number;
    readonly safety?: undefined | SchedulingSafetyReason;
}

export function planScheduledCompaction(
    input: ScheduledCompactionInput,
    config: Partial<SchedulingPolicy> = {},
) {
    const policy = resolveSchedulingPolicy(config);
    const totalTokens = checkEstimate(input.totalTokens, "totalTokens");
    const selectedTokens = checkEstimate(input.selectedTokens, "selectedTokens");
    const prefixTokens = checkEstimate(input.prefixTokens, "prefixTokens");
    const headerOverhead = checkEstimate(input.headerOverheadTokens ?? 0, "headerOverheadTokens");
    const summaryMax = Math.max(
        256,
        Math.round(input.summaryMaxTokens ?? DEFAULT_SUMMARY_OUTPUT_TOKENS),
    );
    const expectedSummaryTokens = Math.min(
        summaryMax,
        Math.max(400, Math.round(selectedTokens * 0.08)),
    );
    const netSavingTokens = Math.max(0, selectedTokens - expectedSummaryTokens);
    const retainedTail = Math.max(0, totalTokens - prefixTokens - headerOverhead - selectedTokens);
    const baseTokens = prefixTokens + headerOverhead + retainedTail + expectedSummaryTokens;
    const rebuildTokens = retainedTail + expectedSummaryTokens;
    const safetyTokens = Math.max(
        baseTokens + 1,
        input.safetyTokens ?? input.targetTokens ?? Math.max(totalTokens, baseTokens + 16000),
    );
    const growthTokens = Math.max(1, input.growthTokens ?? DEFAULT_GROWTH_TOKENS);
    const execution = input.summaryExecution ?? "independent";

    const cycle = planCompactionCycle({
        baseTokens,
        safetyTokens,
        growthTokens,
        cacheReadRatio: policy.cacheReadRatio,
        outputPriceRatio: input.outputPriceRatio,
        attentionBalance: policy.attentionBalance,
        summaryExecution: execution,
        summaryFramingTokens: input.summaryFramingTokens,
        expectedOutputTokens: expectedSummaryTokens,
        rebuildTokens,
        targetTokensOverride: input.targetTokensOverride,
    });

    const horizonSteps = Math.max(0, (cycle.effectiveCap - totalTokens) / growthTokens);
    const confidence =
        input.growthTokens === undefined ? ("cold_start" as const) : ("observed" as const);
    const safetyReason =
        input.safety === "overflow"
            ? ("safety_overflow" as const)
            : input.safety === "pressure" || totalTokens >= safetyTokens
              ? ("safety_pressure" as const)
              : null;

    let decision: "execute" | "wait" = "wait";
    let reason:
        | "safety_overflow"
        | "safety_pressure"
        | "no_savings"
        | "model_request"
        | "disabled"
        | "eoq_optimum"
        | "below_optimum" = "below_optimum";

    if (safetyReason !== null) {
        decision = "execute";
        reason = safetyReason;
    } else if (netSavingTokens <= 0) {
        decision = "wait";
        reason = "no_savings";
    } else if (input.trigger === "model_request") {
        if (
            shouldAllowModelCompact({
                currentTokens: totalTokens,
                baseTokens,
                optimalCapacity: cycle.optimalCapacity,
                effectiveCap: cycle.effectiveCap,
                effectiveCapacity: cycle.effectiveCapacity,
            })
        ) {
            decision = "execute";
            reason = "model_request";
        } else {
            decision = "wait";
            reason = "below_optimum";
        }
    } else if (!input.auto) {
        decision = "wait";
        reason = "disabled";
    } else if (totalTokens >= cycle.effectiveCap) {
        decision = "execute";
        reason = "eoq_optimum";
    } else {
        decision = "wait";
        reason = "below_optimum";
    }

    return {
        decision,
        reason,
        cacheState: input.cacheState,
        markedIds: [...input.markedIds],
        effectiveCacheReadRatio: policy.cacheReadRatio,
        attentionBalance: policy.attentionBalance,
        independentRebuildTokens: input.independentRebuildTokens ?? 0,
        netSavingTokens,
        expectedSummaryTokens,
        recommendedAtTokens: cycle.effectiveCap,
        optimalCapacity: Math.round(cycle.optimalCapacity),
        horizonSteps: Number(horizonSteps.toFixed(1)),
        confidence,
    };
}

export type ScheduledCompactionPlan = ReturnType<typeof planScheduledCompaction>;

export type ReleaseOpportunity = SchedulingSafetyReason;

export interface ReleaseCandidate {
    readonly seq: number;
    readonly savingTokens: number;
    readonly suffixTokens: number;
    readonly cacheSuffixTokens?: undefined | number;
    readonly fresh?: undefined | boolean;
    readonly rebuildPaid?: undefined | boolean;
}

export function releaseCacheImpact(candidate: ReleaseCandidate) {
    const suffix = Math.max(0, candidate.suffixTokens);
    const cacheable = candidate.fresh
        ? 0
        : Math.min(suffix, Math.max(0, candidate.cacheSuffixTokens ?? suffix));
    const credit = candidate.rebuildPaid ? cacheable : 0;
    const lostHits = Math.max(0, cacheable - credit);
    return { suffix, cacheable, credit, lostHits };
}

interface ReleaseBatchInput {
    readonly revision: number;
    readonly totalTokens: number;
    readonly baseTokens?: undefined | number;
    readonly rebuildTokens?: undefined | number;
    readonly targetTokens?: undefined | number;
    readonly targetTokensOverride?: undefined | number;
    readonly safetyTokens?: undefined | number;
    readonly growthTokens?: undefined | number;
    readonly outputPriceRatio?: undefined | number;
    readonly summaryExecution?: undefined | "session" | "independent";
    readonly candidates: readonly ReleaseCandidate[];
    readonly activeCompaction: boolean;
    readonly opportunity?: undefined | ReleaseOpportunity;
}

export function planReleaseBatch(input: ReleaseBatchInput, config: Partial<SchedulingPolicy> = {}) {
    const policy = resolveSchedulingPolicy(config);
    const sorted = [...input.candidates].sort((a, b) => a.seq - b.seq);

    type PricedCandidate = ReleaseCandidate & { lostCacheHitTokens: number };

    const buildResult = (
        decision: "execute" | "wait",
        reason:
            | "no_releases"
            | "active_compaction"
            | "no_net_saving"
            | "cache_cost"
            | "economical_release"
            | "attention_release"
            | "safety_pressure"
            | "safety_overflow",
        selected: readonly PricedCandidate[],
        deferred: readonly ReleaseCandidate[],
        utility: ReleaseUtilityResult | null,
        evaluated: Array<{
            seqs: number[];
            savingTokens: number;
            lostCacheHitTokens: number;
            netUtility: number;
            financialNetSaving: number;
            approved: boolean;
        }> = [],
    ) => {
        const pendingReasons: Record<
            number,
            "scheduled_at_boundary" | "no_net_saving" | "active_compaction" | "cache_cost"
        > = {};
        for (const item of selected) {
            pendingReasons[item.seq] = "scheduled_at_boundary";
        }
        for (const item of deferred) {
            pendingReasons[item.seq] =
                item.savingTokens <= 0
                    ? "no_net_saving"
                    : reason === "active_compaction"
                      ? "active_compaction"
                      : "cache_cost";
        }
        let savingTokens = 0;
        let lostCacheHitTokens = 0;
        for (const item of selected) {
            savingTokens += Math.max(0, item.savingTokens);
            if (item.lostCacheHitTokens > lostCacheHitTokens)
                lostCacheHitTokens = item.lostCacheHitTokens;
        }
        return {
            revision: input.revision,
            decision,
            reason,
            selectedSeqs: selected.map((item) => item.seq),
            deferredSeqs: deferred.map((item) => item.seq),
            pendingReasons,
            savingTokens,
            lostCacheHitTokens,
            attentionBalance: policy.attentionBalance,
            cacheReadRatio: policy.cacheReadRatio,
            utility: utility
                ? {
                      approved: utility.approved,
                      netUtility: Math.round(utility.netUtility),
                      grossBenefit: Math.round(utility.grossBenefit),
                      rebuildCost: Math.round(utility.rebuildCost),
                      financialNetSaving: Math.round(utility.financialNetSaving),
                      horizonSteps: Number(utility.horizonSteps.toFixed(1)),
                  }
                : null,
            evaluated,
        };
    };

    if (sorted.length === 0) return buildResult("wait", "no_releases", [], [], null);
    if (input.activeCompaction) return buildResult("wait", "active_compaction", [], sorted, null);

    const positive: PricedCandidate[] = [];
    const nonPositive: ReleaseCandidate[] = [];
    for (const item of sorted) {
        if (item.savingTokens > 0)
            positive.push({ ...item, lostCacheHitTokens: releaseCacheImpact(item).lostHits });
        else nonPositive.push(item);
    }
    if (positive.length === 0) return buildResult("wait", "no_net_saving", [], sorted, null);

    if (input.opportunity !== undefined) {
        const reason = input.opportunity === "overflow" ? "safety_overflow" : "safety_pressure";
        return buildResult("execute", reason, positive, nonPositive, null);
    }

    const cycle = planCycleFromWindow({
        totalTokens: input.totalTokens,
        baseTokens: input.baseTokens,
        rebuildTokens: input.rebuildTokens,
        targetTokens: input.targetTokens,
        targetTokensOverride: input.targetTokensOverride,
        safetyTokens: input.safetyTokens,
        growthTokens: input.growthTokens,
        cacheReadRatio: policy.cacheReadRatio,
        outputPriceRatio: input.outputPriceRatio,
        attentionBalance: policy.attentionBalance,
        summaryExecution: input.summaryExecution,
    });

    const optimal = selectOptimalReleaseSuffix(
        positive,
        (savingTokens, lostCacheHitTokens) =>
            evaluateReleaseNetUtility({
                cycle,
                currentTokens: input.totalTokens,
                savingTokens,
                lostCacheHitTokens,
                attentionBalance: policy.attentionBalance,
            }),
        { selectAllPositive: policy.attentionBalance >= 100 },
    );

    const evaluated = optimal.evaluated.map((row) => ({
        seqs: positive.slice(row.startIndex).map((item) => item.seq),
        savingTokens: row.savingTokens,
        lostCacheHitTokens: row.lostCacheHitTokens,
        netUtility: Math.round(row.utility.netUtility),
        financialNetSaving: Math.round(row.utility.financialNetSaving),
        approved: row.utility.approved,
    }));

    if (optimal.selected.length === 0 || optimal.utility === null) {
        return buildResult("wait", "cache_cost", [], sorted, null, evaluated);
    }

    const deferred: ReleaseCandidate[] = [...optimal.deferred, ...nonPositive];
    const reason =
        optimal.utility.financialNetSaving >= 0 ? "economical_release" : "attention_release";

    return buildResult("execute", reason, optimal.selected, deferred, optimal.utility, evaluated);
}

export type ReleaseBatchPlan = ReturnType<typeof planReleaseBatch>;

import { z } from "zod";
import { estimateSessionInputChange } from "./session-input-cost.js";

const tokenCountSchema = z.number().finite().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const ratioSchema = z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER);

/** Relative prices and the user's willingness to pay for marked-context reclamation. */
export const schedulingPolicySchema = z
    .object({
        cacheReadRatio: ratioSchema.max(1).default(0.1),
        releasePreference: z.number().finite().int().min(0).max(100).default(50),
    })
    .strict();

export type SchedulingPolicy = z.infer<typeof schedulingPolicySchema>;

export function resolveSchedulingPolicy(
    value: Partial<SchedulingPolicy> = {},
): Readonly<SchedulingPolicy> {
    return Object.freeze(schedulingPolicySchema.parse(value));
}

export interface ScheduledSurfaceNode {
    readonly seq: number;
    readonly tokens: number;
}

export interface ScheduledRangeInput {
    readonly nodes: readonly ScheduledSurfaceNode[];
    readonly retainTokens: number;
    /** Supply only when the first surface node is a system message. */
    readonly firstSystemSeq?: number;
    /** Each seq names the first RETAINED node, not the last selected node. */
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

/**
 * Pure positional parity with the official tail-retention selector. The caller
 * supplies authoritative tool-pair legality; without it selection fails closed.
 * If both legal-cut forms are supplied, both must accept the boundary. A supplied
 * system head that is absent or no longer first also fails closed. This only
 * proposes a range: the official transaction must validate and compact it.
 */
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

export type ScheduledTrigger = "backlog" | "model_request";
export type SchedulingSafetyReason = "pressure" | "overflow";
export type SchedulingCacheState = "unknown" | "cached" | "uncached";

const SUMMARY_OUTPUT_PRICE_WEIGHT = 4;

export interface ScheduledCompactionInput {
    readonly trigger: ScheduledTrigger;
    readonly totalTokens: number;
    readonly selectedTokens: number;
    readonly prefixTokens: number;
    /** Estimated summary request size, including instructions, for diagnostics. */
    readonly filterInputTokens: number;
    /** Projected evidence in the replacement, without the request envelope. */
    readonly summarySourceTokens: number;
    readonly markedIds: readonly string[];
    /** Total estimated tokens of queued marked entries inside the selected span. */
    readonly markedTokens?: number;
    readonly summaryExecution?: "independent" | "session";
    /** Uncached instruction framing added for session-agent summary preparation. */
    readonly summaryFramingTokens?: number;
    readonly routeSignature?: string | null;
    readonly cacheState?: SchedulingCacheState;
    readonly independentRebuildTokens?: number;
    readonly headerOverheadTokens?: number;
    readonly auto?: boolean;
    readonly forceSafety?: SchedulingSafetyReason;
    readonly targetTokens: number;
    readonly safetyTokens: number;
    /** Observed business growth per primary request, not a configurable request horizon. */
    readonly growthTokens?: number | undefined;
    readonly summaryRatio?: number;
    readonly summaryMaxTokens?: number;
    /** Estimated cache-hit tokens at or after the first changed message. */
    readonly cacheableSuffixTokens?: number;
}
const compactionInputSchema = z
    .object({
        trigger: z.enum(["backlog", "model_request"]),
        totalTokens: tokenCountSchema,
        selectedTokens: tokenCountSchema,
        prefixTokens: tokenCountSchema,
        filterInputTokens: tokenCountSchema,
        summarySourceTokens: tokenCountSchema,
        markedIds: z.array(z.string()),
        markedTokens: tokenCountSchema.optional(),
        summaryExecution: z.enum(["independent", "session"]).default("independent"),
        summaryFramingTokens: tokenCountSchema.default(0),
        routeSignature: z.string().nullable().default(null),
        cacheState: z.enum(["unknown", "cached", "uncached"]).default("unknown"),
        independentRebuildTokens: tokenCountSchema.default(0),
        headerOverheadTokens: tokenCountSchema.default(0),
        auto: z.boolean().default(true),
        forceSafety: z.enum(["pressure", "overflow"]).optional(),
        targetTokens: tokenCountSchema.positive(),
        safetyTokens: tokenCountSchema.positive(),
        growthTokens: tokenCountSchema.positive().optional(),
        summaryRatio: z.number().min(0).max(1).default(0.2),
        cacheableSuffixTokens: tokenCountSchema.optional(),
        summaryMaxTokens: tokenCountSchema.positive().default(Number.MAX_SAFE_INTEGER),
    })
    .strict()
    .superRefine((input, ctx) => {
        if (input.targetTokens >= input.safetyTokens)
            ctx.addIssue({ code: "custom", message: "target must be below safety boundary" });
        if (
            input.prefixTokens + input.headerOverheadTokens + input.selectedTokens >
            input.totalTokens
        )
            ctx.addIssue({
                code: "custom",
                message: "selected span and fixed input exceed totalTokens",
            });
    });

/** Compare renewable cycles in equal units: cost per newly accumulated business token.
 * A cycle reads an approximately linearly growing prompt, then replaces history.
 * This is a bounded forecast, not an assertion of provider billing or task duration.
 * Pressure bounds how long the economic optimum may be deferred.
 */
export function planScheduledCompaction(
    value: ScheduledCompactionInput,
    config: Partial<SchedulingPolicy> = {},
) {
    const policy = resolveSchedulingPolicy(config);
    const input = compactionInputSchema.parse(value);
    const r = policy.cacheReadRatio;
    const growthTokens = input.growthTokens ?? Math.max(1, Math.ceil(input.targetTokens / 64));
    const ratio = input.summaryRatio;
    const { filterInputTokens, totalTokens } = input;
    const predictedSummaryTokens = Math.min(
        input.summaryMaxTokens,
        Math.ceil(input.summarySourceTokens * ratio),
    );
    const netSavingTokens = input.selectedTokens - predictedSummaryTokens;
    const retainedSurfaceTokens =
        input.totalTokens - input.prefixTokens - input.headerOverheadTokens - input.selectedTokens;
    // Request envelope and stable system head precede the changed historical span.
    const rebuiltSuffixTokens = predictedSummaryTokens + retainedSurfaceTokens;
    const predictedAfterTokens = totalTokens - netSavingTokens;
    const fullSuffixTokens = input.selectedTokens + retainedSurfaceTokens;
    const cacheableSuffixTokens = Math.min(
        fullSuffixTokens,
        input.cacheableSuffixTokens ??
            Math.max(0, fullSuffixTokens - input.independentRebuildTokens),
    );
    // Deferring past the next request re-warms any one-time independent rebuild credit.
    const deferredBaseCacheableSuffix = Math.min(
        fullSuffixTokens,
        cacheableSuffixTokens + input.independentRebuildTokens,
    );
    const inputCost = estimateSessionInputChange(netSavingTokens, cacheableSuffixTokens, r);
    const initialRebuildPenalty = Math.max(
        0,
        inputCost.warmRequestSaving - inputCost.firstRequestSaving,
    );
    const summaryCallCost = (additional: number, summaryTokens: number) => {
        const outputCost = SUMMARY_OUTPUT_PRICE_WEIGHT * summaryTokens;
        if (input.summaryExecution === "session") {
            return r * (totalTokens + additional) + input.summaryFramingTokens + outputCost;
        }
        const independentInput =
            Math.max(filterInputTokens, input.summarySourceTokens) + additional;
        return independentInput + outputCost;
    };
    const initialSummaryCallCost = summaryCallCost(0, predictedSummaryTokens);
    const urgency = Math.max(
        0,
        Math.min(1, (totalTokens - input.targetTokens) / (input.safetyTokens - input.targetTokens)),
    );
    // Cheap cache permits more of the soft-to-safe band, with a reserve for the next request.
    const latestStartTokens = Math.max(
        input.targetTokens,
        Math.min(
            input.safetyTokens - growthTokens,
            input.targetTokens + (input.safetyTokens - input.targetTokens) * (1 - r),
        ),
    );
    const cycleCost = (additional: number) => {
        const extraSummary = Math.max(
            0,
            Math.min(
                input.summaryMaxTokens - predictedSummaryTokens,
                Math.ceil(additional * ratio),
            ),
        );
        const before = totalTokens + additional;
        const after = predictedAfterTokens + extraSummary;
        const work = before - after;
        if (work <= 0) return Number.MAX_SAFE_INTEGER;
        const suffixCache =
            additional === 0 ? cacheableSuffixTokens : deferredBaseCacheableSuffix + additional;
        const estimate = estimateSessionInputChange(work, suffixCache, r);
        const rebuild = Math.max(0, estimate.warmRequestSaving - estimate.firstRequestSaving);
        const callCost = summaryCallCost(additional, predictedSummaryTokens + extraSummary);
        return checkEstimate(
            (rebuild + callCost) / work + (r * (before + after)) / (2 * growthTokens),
            "cycleCost",
        );
    };
    const currentUnitCost = cycleCost(0);
    const remaining = Math.max(0, latestStartTokens - totalTokens);
    let recommendedAtTokens = totalTokens;
    let bestUnitCost = currentUnitCost;
    for (let index = 1; index <= 16; index++) {
        const additional = Math.ceil((remaining * index) / 16);
        const cost = cycleCost(additional);
        if (cost < bestUnitCost) {
            bestUnitCost = cost;
            recommendedAtTokens = totalTokens + additional;
        }
    }
    const safety =
        input.forceSafety !== undefined || totalTokens + growthTokens >= input.safetyTokens;
    const markedBacklogFloor = Math.max(
        Math.min(4096, Math.ceil(input.targetTokens * 0.15)),
        Math.min(Math.ceil(input.targetTokens * 0.15), Math.ceil(input.selectedTokens * 0.25)),
    );
    const hasMarkedBacklog =
        input.markedIds.length > 0 &&
        (input.markedTokens === undefined || input.markedTokens >= markedBacklogFloor);
    let reason: string;
    let decision: "execute" | "wait" = "wait";
    if (input.selectedTokens === 0) reason = "no_selection";
    else if (netSavingTokens <= 0) reason = "no_savings";
    else if (safety) {
        decision = "execute";
        reason = input.forceSafety === "overflow" ? "safety_overflow" : "safety_pressure";
    } else if (!input.auto && input.trigger !== "model_request") reason = "disabled";
    else if (
        input.trigger !== "model_request" &&
        totalTokens < input.targetTokens &&
        !hasMarkedBacklog
    )
        reason = "no_request";
    else if (totalTokens >= latestStartTokens) {
        decision = "execute";
        reason = "window_pressure";
    } else if (
        recommendedAtTokens <= totalTokens &&
        (inputCost.firstRequestSaving > 0 || inputCost.warmRequestSaving > 0)
    ) {
        decision = "execute";
        reason = "cost_optimum";
    } else reason = "cost_deferred";
    return {
        heuristic: "HEURISTIC" as const,
        decision,
        reason,
        trigger: input.trigger,
        forceSafety: input.forceSafety ?? null,
        routeSignature: input.routeSignature,
        markedIds: [...new Set(input.markedIds)],
        cacheState: input.cacheState,
        effectiveCacheReadRatio: r,
        totalTokens,
        selectedTokens: input.selectedTokens,
        prefixTokens: input.prefixTokens,
        headerOverheadTokens: input.headerOverheadTokens,
        filterInputTokens,
        predictedSummaryTokens,
        predictedAfterTokens,
        netSavingTokens,
        retainedSurfaceTokens,
        rebuiltSuffixTokens,
        independentRebuildTokens: input.independentRebuildTokens,
        initialRebuildPenalty,
        summaryCallCost: initialSummaryCallCost,
        inputCost,
        targetTokens: input.targetTokens,
        safetyTokens: input.safetyTokens,
        growthTokens,
        urgency,
        latestStartTokens: Math.floor(latestStartTokens),
        recommendedAtTokens,
        currentUnitCost,
        bestUnitCost,
        confidence:
            input.growthTokens === undefined
                ? ("cold_start" as const)
                : ("observed_growth" as const),
    };
}
export type ScheduledCompactionPlan = ReturnType<typeof planScheduledCompaction>;

export type ReleaseOpportunity = SchedulingSafetyReason;
export interface ReleaseCandidate {
    readonly seq: number;
    readonly savingTokens: number;
    readonly replacementTokens: number;
    /** Existing measured suffix strictly after this message. */
    readonly suffixTokens: number;
    /** Possibly cached suffix before any independent invalidation boundary. */
    readonly cacheSuffixTokens?: number;
    /** Estimated cache-hit part of the original message. */
    readonly cacheableOriginalTokens?: number;
    /** Positive evidence that this original tool result has not entered a primary request. */
    readonly fresh?: boolean;
    /** This original already sits inside a suffix that an independent rewrite invalidated. */
    readonly rebuildPaid?: boolean;
}
export function releaseCacheImpact(candidate: ReleaseCandidate) {
    const originalHits =
        candidate.fresh || candidate.rebuildPaid
            ? 0
            : (candidate.cacheableOriginalTokens ??
              candidate.savingTokens + candidate.replacementTokens);
    const suffixHits = candidate.rebuildPaid
        ? 0
        : (candidate.cacheSuffixTokens ?? candidate.suffixTokens);
    return { originalHits, lostHits: originalHits + suffixHits };
}

export interface ReleaseBatchInput {
    readonly revision: number;
    readonly totalTokens: number;
    readonly candidates: readonly ReleaseCandidate[];
    readonly targetTokens?: number;
    readonly safetyTokens?: number;
    readonly activeCompaction?: boolean;
    readonly opportunity?: ReleaseOpportunity;
}
export function planReleaseBatch(input: ReleaseBatchInput, config: Partial<SchedulingPolicy> = {}) {
    const policy = resolveSchedulingPolicy(config);
    checkCount(input.revision, "revision");
    checkCount(input.totalTokens, "totalTokens");
    const preference = policy.releasePreference / 100;
    const seen = new Set<number>();
    const candidates = [...input.candidates].sort(
        (a, b) => a.suffixTokens - b.suffixTokens || b.seq - a.seq,
    );
    for (const candidate of candidates) {
        for (const key of ["seq", "savingTokens", "replacementTokens", "suffixTokens"] as const)
            checkCount(candidate[key], key);
        if (candidate.cacheableOriginalTokens !== undefined) {
            checkCount(candidate.cacheableOriginalTokens, "cacheableOriginalTokens");
            if (
                candidate.cacheableOriginalTokens >
                candidate.savingTokens + candidate.replacementTokens
            )
                throw new RangeError("cached original exceeds original tokens");
        }
        if (candidate.cacheSuffixTokens !== undefined) {
            checkCount(candidate.cacheSuffixTokens, "cacheSuffixTokens");
            if (candidate.cacheSuffixTokens > candidate.suffixTokens)
                throw new RangeError("cache suffix exceeds full suffix");
        }
        if (seen.has(candidate.seq)) throw new RangeError("duplicate release replacement");
        seen.add(candidate.seq);
    }
    const r = policy.cacheReadRatio;
    const target = input.targetTokens ?? input.totalTokens;
    const safety = input.safetyTokens ?? Math.max(target + 1, input.totalTokens + 1);
    const urgency = Math.max(
        0,
        Math.min(1, (input.totalTokens - target) / Math.max(1, safety - target)),
    );
    let selectedCount = 0;
    let releaseTokens = 0;
    let rebuildTokens = 0;
    // Keep nonpositive replacements deferred, including negative deltas clamped by the caller.
    // Their original bodies remain in suffixTokens and must not receive a savings deduction.
    const beneficial = candidates.filter((candidate) => candidate.savingTokens > 0);
    // Evaluate suffix batches, allowing cheap recent replacements past an expensive older mark.
    let saving = 0;
    let removedHitTokens = 0;
    let bestScore = -1e-9;
    let evaluated: {
        suffixTokens: number;
        rebuildTokens: number;
        rebuildCost: number;
        savingCost: number;
        weightedRebuildCost: number;
        weightedSavingValue: number;
        inputCost: ReturnType<typeof estimateSessionInputChange>;
    } | null = null;
    let selectedSavingCost = 0;
    let selectedReason = "economical_release";
    for (let index = 0; index < beneficial.length; index++) {
        const candidate = beneficial[index]!;
        saving += candidate.savingTokens;
        // The oldest replacement invalidates the shared suffix once, unioning the whole batch.
        const { originalHits, lostHits } = releaseCacheImpact(candidate);
        removedHitTokens += Math.min(originalHits, candidate.savingTokens);
        const suffix = Math.max(0, lostHits - removedHitTokens);
        const inputCost = estimateSessionInputChange(saving, lostHits, r);
        const penalty = suffix * (1 - r);
        const savingCost = inputCost.firstRequestSaving + penalty;
        const weightedRebuildCost = (1 - preference) * (1 - urgency) * penalty;
        const weightedSavingValue = (1 - preference) * savingCost + preference * saving;
        const netScore = weightedSavingValue - weightedRebuildCost;
        evaluated = {
            suffixTokens:
                Math.max(0, candidate.suffixTokens - (saving - candidate.savingTokens)) +
                candidate.replacementTokens,
            rebuildTokens: suffix,
            rebuildCost: penalty,
            savingCost,
            weightedRebuildCost,
            weightedSavingValue,
            inputCost,
        };
        // Maximize preference-weighted net value across suffix prefixes so a profitable recent
        // candidate never cross-subsidizes a marginally value-destroying older cache invalidation.
        if (
            saving > 0 &&
            (input.opportunity !== undefined || (netScore >= -1e-9 && netScore >= bestScore - 1e-9))
        ) {
            selectedCount = index + 1;
            releaseTokens = saving;
            rebuildTokens = suffix;
            selectedSavingCost = savingCost;
            if (netScore > bestScore) bestScore = netScore;
            selectedReason =
                inputCost.firstRequestSaving + urgency * penalty >= 0
                    ? "economical_release"
                    : "preference_release";
        }
    }
    if (input.activeCompaction) {
        selectedCount = 0;
        releaseTokens = 0;
        rebuildTokens = 0;
    }
    const selectedSeqs = beneficial.slice(0, selectedCount).map((item) => item.seq);
    const selected = new Set(selectedSeqs);
    const decision = selectedCount > 0 ? ("execute" as const) : ("wait" as const);
    const reason = input.activeCompaction
        ? "active_compaction"
        : candidates.length === 0
          ? "no_releases"
          : decision === "wait"
            ? beneficial.length === 0
                ? "no_net_saving"
                : "cache_cost"
            : input.opportunity !== undefined
              ? `opportunity_${input.opportunity}`
              : selectedReason;
    return {
        revision: input.revision,
        decision,
        releasePreference: policy.releasePreference,
        urgency,
        reason,
        selectedSeqs,
        releaseTokens,
        releaseCount: selectedSeqs.length,
        deferredCount: candidates.length - selectedSeqs.length,
        deferredTokens:
            candidates.reduce((sum, item) => sum + item.savingTokens, 0) - releaseTokens,
        rebuildTokens,
        rebuildCost: rebuildTokens * (1 - r),
        savingCost: input.activeCompaction ? 0 : selectedSavingCost,
        evaluated,
        pendingReasons: Object.fromEntries(
            candidates.map((candidate) => [
                candidate.seq,
                input.activeCompaction
                    ? "summary_in_progress"
                    : candidate.savingTokens <= 0
                      ? "no_net_saving"
                      : selected.has(candidate.seq)
                        ? "scheduled_at_boundary"
                        : "cache_cost",
            ]),
        ) as Record<number, string>,
    };
}
export type ReleaseBatchPlan = ReturnType<typeof planReleaseBatch>;

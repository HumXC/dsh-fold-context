/**
 * Unified attention-vs-cost economic model for dsh-fold-context v2.
 * All costs are dimensionless in units of 1 uncached input token.
 * See docs/redesign-v2.md for formal proofs of Theorems 1-5.
 */

export const ATTENTION_LAMBDA_MAX = 0.5;
export const CONTEXT_ATTENTION_DECOUPLING = 0.2;
export const DEFAULT_OUTPUT_PRICE_RATIO = 4;
export const DEFAULT_SUMMARY_OUTPUT_TOKENS = 2000;
export const DEFAULT_PREP_TOKENS = 600;
export const DEFAULT_GROWTH_TOKENS = 2000;
export const MIN_MODEL_COMPACT_GAIN = 8000;

export interface CompactionCycleInput {
    /** Baseline tokens right after compaction: L_0 = L_base + L_retain + L_sum. */
    baseTokens: number;
    /** Safe usable context window upper bound: W_safe. */
    safetyTokens: number;
    /** Average net context growth per step: g > 0. */
    growthTokens?: undefined | number;
    /** Cache-hit input price divided by uncached input price: r in [0, 1]. */
    cacheReadRatio: number;
    /** Output token price divided by uncached input price: default 4. */
    outputPriceRatio?: undefined | number;
    /** User attention-vs-cost slider in [0, 100]: 0 = pure cost, 100 = max attention. */
    attentionBalance: number;
    /** Compaction execution mode: session-agent reuses prefix cache (gamma = r). */
    summaryExecution?: undefined | "session" | "independent";
    /** Preparation instruction framing overhead: P_prep. */
    summaryFramingTokens?: undefined | number;
    /** Expected summary output + reasoning tokens: O. */
    expectedOutputTokens?: undefined | number;
    /** Tokens rebuilt cold after compaction: L_retain + L_sum. */
    rebuildTokens: number;
    /** Optional user-specified soft cap override (effective context ceiling). */
    targetTokensOverride?: undefined | number;
}

export interface CompactionCycle {
    alpha: number;
    lambda: number;
    r: number;
    rCtx: number;
    rRel: number;
    gamma: number;
    growthTokens: number;
    baseTokens: number;
    safetyTokens: number;
    fixedCost: number;
    optimalCapacity: number;
    effectiveCapacity: number;
    autoCap: number;
    effectiveCap: number;
    phiCtx: number;
}

export interface ReleaseUtilityInput {
    cycle: CompactionCycle;
    currentTokens: number;
    savingTokens: number;
    lostCacheHitTokens: number;
    attentionBalance: number;
}

export interface ReleaseUtilityResult {
    approved: boolean;
    netUtility: number;
    grossBenefit: number;
    rebuildCost: number;
    financialNetSaving: number;
    horizonSteps: number;
    unitBenefit: number;
}

export interface ReleaseSuffixCandidate {
    seq: number;
    savingTokens: number;
    lostCacheHitTokens: number;
}

export interface OptimalReleaseSuffixResult<T extends ReleaseSuffixCandidate> {
    selected: T[];
    deferred: T[];
    utility: ReleaseUtilityResult | null;
    evaluated: Array<{
        startIndex: number;
        count: number;
        savingTokens: number;
        lostCacheHitTokens: number;
        utility: ReleaseUtilityResult;
    }>;
}

export function clamp(value: number, min: number, max: number): number {
    if (!Number.isFinite(value)) return min;
    return Math.min(max, Math.max(min, value));
}

/** Smooth convex mapping from attentionBalance [0, 100] to per-token attention cost lambda(alpha). */
export function attentionLambda(attentionBalance: number): number {
    const alpha = clamp(attentionBalance, 0, 100) / 100;
    return ATTENTION_LAMBDA_MAX * Math.pow(alpha, 1.5);
}

/** Theorem 2: EOQ optimal compaction cycle with decoupled context/release attention weights. */
export function planCompactionCycle(input: CompactionCycleInput): CompactionCycle {
    const r = clamp(input.cacheReadRatio, 0, 1);
    const alpha = clamp(input.attentionBalance, 0, 100) / 100;
    const lambda = attentionLambda(input.attentionBalance);
    const rCtx = r + CONTEXT_ATTENTION_DECOUPLING * lambda;
    const rRel = r + lambda;
    const g = Math.max(1, input.growthTokens ?? DEFAULT_GROWTH_TOKENS);
    const baseTokens = Math.max(0, input.baseTokens);
    const safetyTokens = Math.max(baseTokens + 1, input.safetyTokens);
    const maxCapacity = Math.max(1, safetyTokens - baseTokens);

    const gamma = input.summaryExecution === "independent" ? 1 : r;
    const prep = Math.max(0, input.summaryFramingTokens ?? DEFAULT_PREP_TOKENS);
    const output = Math.max(0, input.expectedOutputTokens ?? DEFAULT_SUMMARY_OUTPUT_TOKENS);
    const outputPriceRatio = clamp(input.outputPriceRatio ?? DEFAULT_OUTPUT_PRICE_RATIO, 0, 50);
    const rebuild = Math.max(0, input.rebuildTokens);

    const fixedCost = gamma * baseTokens + prep + outputPriceRatio * output + (1 - r) * rebuild;
    const optimalCapacity =
        rCtx <= 1e-9 ? maxCapacity : Math.max(1, Math.sqrt((2 * g * fixedCost) / rCtx));
    const autoCap = Math.min(safetyTokens, Math.round(baseTokens + optimalCapacity));

    const effectiveCap =
        input.targetTokensOverride !== undefined && Number.isFinite(input.targetTokensOverride)
            ? Math.min(
                  safetyTokens,
                  Math.max(baseTokens + 1, Math.round(input.targetTokensOverride)),
              )
            : autoCap;
    const effectiveCapacity = Math.max(1, effectiveCap - baseTokens);
    const phiCtx = fixedCost / effectiveCapacity - (rCtx * effectiveCapacity) / (2 * g);

    return {
        alpha,
        lambda,
        r,
        rCtx,
        rRel,
        gamma,
        growthTokens: g,
        baseTokens,
        safetyTokens,
        fixedCost,
        optimalCapacity,
        effectiveCapacity,
        autoCap,
        effectiveCap,
        phiCtx,
    };
}

export interface WindowCycleInput {
    totalTokens: number;
    baseTokens?: undefined | number;
    rebuildTokens?: undefined | number;
    targetTokens?: undefined | number;
    targetTokensOverride?: undefined | number;
    safetyTokens?: undefined | number;
    growthTokens?: undefined | number;
    cacheReadRatio: number;
    outputPriceRatio?: undefined | number;
    attentionBalance: number;
    summaryExecution?: undefined | "session" | "independent";
    summaryFramingTokens?: undefined | number;
    expectedOutputTokens?: undefined | number;
}

/** Shared cycle builder for release batching, reminders, and control cleanup without inflating safetyTokens. */
export function planCycleFromWindow(input: WindowCycleInput): CompactionCycle {
    const totalTokens = Math.max(0, input.totalTokens);
    const safetyTokens = Math.max(
        2,
        input.safetyTokens ?? input.targetTokens ?? Math.max(totalTokens * 1.35, 64000),
    );
    const baseTokens = Math.min(
        safetyTokens - 1,
        Math.max(0, input.baseTokens ?? Math.round(safetyTokens * 0.35)),
    );
    const rebuildTokens = Math.max(0, input.rebuildTokens ?? Math.round(safetyTokens * 0.15));
    return planCompactionCycle({
        baseTokens,
        safetyTokens,
        growthTokens: input.growthTokens,
        cacheReadRatio: input.cacheReadRatio,
        outputPriceRatio: input.outputPriceRatio,
        attentionBalance: input.attentionBalance,
        summaryExecution: input.summaryExecution ?? "session",
        summaryFramingTokens: input.summaryFramingTokens,
        expectedOutputTokens: input.expectedOutputTokens,
        rebuildTokens,
        targetTokensOverride: input.targetTokensOverride,
    });
}

/** Theorem 3: Exact steady-state work-aligned net utility for releasing a batch of Delta tokens. */
export function evaluateReleaseNetUtility(input: ReleaseUtilityInput): ReleaseUtilityResult {
    const { cycle, currentTokens, savingTokens, lostCacheHitTokens, attentionBalance } = input;
    const delta = Math.max(0, savingTokens);
    const suffix = Math.max(0, lostCacheHitTokens);
    const g = cycle.growthTokens;
    const r = cycle.r;
    const rebuildCost = (1 - r) * suffix;

    if (delta <= 0) {
        return {
            approved: false,
            netUtility: -rebuildCost,
            grossBenefit: 0,
            rebuildCost,
            financialNetSaving: -rebuildCost,
            horizonSteps: 0,
            unitBenefit: 0,
        };
    }

    const compute = (rCtx: number, rRel: number, phiCtx: number) => {
        // Bound phiCtx below at -gamma so extreme targetTokensOverride (K >> K*) never
        // turns marginal unit benefit negative and breaks Theorem 4 suffix monotonicity.
        const phiEff = Math.max(-cycle.gamma, phiCtx);
        if (currentTokens < cycle.effectiveCap) {
            const H = (cycle.effectiveCap - currentTokens) / g;
            const unit = cycle.gamma + phiEff + rRel * H + (rCtx * delta) / (2 * g);
            return { unit, H };
        }
        const overshoot = currentTokens - cycle.effectiveCap;
        const effectiveDelta = Math.max(0, delta - overshoot);
        const gross =
            delta * cycle.gamma + effectiveDelta * (phiEff + (rCtx * effectiveDelta) / (2 * g));
        return { unit: gross / delta, H: 0 };
    };

    const { unit: unitBenefit, H: horizonSteps } = compute(cycle.rCtx, cycle.rRel, cycle.phiCtx);
    const grossBenefit = delta * unitBenefit;
    const netUtility = grossBenefit - rebuildCost;

    const phiFinancial =
        cycle.fixedCost / cycle.effectiveCapacity - (r * cycle.effectiveCapacity) / (2 * g);
    const { unit: financialUnit } = compute(r, r, phiFinancial);
    const financialNetSaving = delta * financialUnit - rebuildCost;

    const approved = attentionBalance >= 100 || rebuildCost <= 0 ? delta > 0 : netUtility > 0;

    return {
        approved,
        netUtility,
        grossBenefit,
        rebuildCost,
        financialNetSaving,
        horizonSteps,
        unitBenefit,
    };
}

/**
 * Theorem 4: Suffix Optimality Theorem — O(m) exact global optimum over all 2^m subsets.
 * Candidates must be sorted in ascending session order (earliest first, latest last).
 */
export function selectOptimalReleaseSuffix<T extends ReleaseSuffixCandidate>(
    candidates: readonly T[],
    evaluate: (savingTokens: number, lostCacheHitTokens: number) => ReleaseUtilityResult,
    options?: { selectAllPositive?: boolean },
): OptimalReleaseSuffixResult<T> {
    const evaluated: OptimalReleaseSuffixResult<T>["evaluated"] = [];
    const selectAllPositive = options?.selectAllPositive === true;
    let accSaving = 0;
    let maxSuffix = 0;
    let bestIndex = -1;
    let bestSaving = 0;
    let bestUtility: ReleaseUtilityResult | null = null;

    for (let i = candidates.length - 1; i >= 0; i -= 1) {
        const item = candidates[i]!;
        if (item.savingTokens <= 0) continue;
        accSaving += item.savingTokens;
        maxSuffix = Math.max(maxSuffix, Math.max(0, item.lostCacheHitTokens));
        const utility = evaluate(accSaving, maxSuffix);
        evaluated.push({
            startIndex: i,
            count: candidates.length - i,
            savingTokens: accSaving,
            lostCacheHitTokens: maxSuffix,
            utility,
        });
        if (
            utility.approved &&
            (bestUtility === null ||
                (selectAllPositive
                    ? accSaving > bestSaving
                    : utility.netUtility > bestUtility.netUtility))
        ) {
            bestIndex = i;
            bestSaving = accSaving;
            bestUtility = utility;
        }
    }

    if (bestIndex < 0 || bestUtility === null) {
        return {
            selected: [],
            deferred: [...candidates],
            utility: null,
            evaluated,
        };
    }

    return {
        selected: candidates.slice(bestIndex),
        deferred: candidates.slice(0, bestIndex),
        utility: bestUtility,
        evaluated,
    };
}

/** Semantic-boundary admission for explicit model-initiated context_compact calls. */
export function shouldAllowModelCompact(input: {
    currentTokens: number;
    baseTokens: number;
    optimalCapacity: number;
    effectiveCap?: number;
    effectiveCapacity?: number;
}): boolean {
    const netGrowth = input.currentTokens - input.baseTokens;
    if (netGrowth <= 0) return false;
    if (input.effectiveCap !== undefined && input.currentTokens >= input.effectiveCap) return true;
    const capFloor =
        input.effectiveCapacity !== undefined
            ? Math.min(MIN_MODEL_COMPACT_GAIN, 0.5 * input.effectiveCapacity)
            : MIN_MODEL_COMPACT_GAIN;
    const minGain = Math.max(0.25 * input.optimalCapacity, capFloor);
    return netGrowth >= minGain;
}

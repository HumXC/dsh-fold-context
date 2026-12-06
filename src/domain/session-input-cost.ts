/** Costs are measured in units of one uncached input token on the same session route. */
export function estimateSessionInputChange(
    netInputTokensRemoved: number,
    lostCacheHitTokens: number,
    cacheReadRatio: number,
    cacheWriteRatio = 1,
    rebuiltSuffixTokens?: number,
) {
    const writeSurcharge =
        cacheWriteRatio > 1 && rebuiltSuffixTokens !== undefined
            ? (cacheWriteRatio - 1) * rebuiltSuffixTokens
            : 0;
    return {
        netInputTokensRemoved,
        lostCacheHitTokens,
        firstRequestSaving:
            netInputTokensRemoved - (1 - cacheReadRatio) * lostCacheHitTokens - writeSurcharge,
        warmRequestSaving: cacheReadRatio * netInputTokensRemoved,
    };
}

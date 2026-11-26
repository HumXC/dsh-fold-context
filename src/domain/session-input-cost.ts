/** Costs are measured in units of one uncached input token on the same session route. */
export function estimateSessionInputChange(
    netInputTokensRemoved: number,
    lostCacheHitTokens: number,
    cacheReadRatio: number,
) {
    return {
        netInputTokensRemoved,
        lostCacheHitTokens,
        firstRequestSaving:
            netInputTokensRemoved - (1 - cacheReadRatio) * lostCacheHitTokens,
        warmRequestSaving: cacheReadRatio * netInputTokensRemoved,
    };
}

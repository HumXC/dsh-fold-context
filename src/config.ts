/** Leave the Fold summary budget on the old route while Basic preflights a model switch. */
export function nativeCompactionConfig(summaryMaxTokens: number) {
    return {
        auto: true,
        thresholdRatio: 1,
        retainRatio: 1 / 6,
        headroomTokens: 0,
        maxTokens: summaryMaxTokens,
        compactionRetries: 1,
        maxOverflowRetries: 1,
        modelPolicies: [],
    };
}

import type { ReleaseBatchPlan, ScheduledCompactionPlan } from "./scheduler.js";

export interface SchedulingLimits {
    readonly heuristic: "HEURISTIC";
    readonly contextWindowTokens: number;
    readonly thresholdTokens: number;
    readonly safetyTokens?: number;
    readonly configuredTargetTokens?: number | null;
    readonly targetClamped?: boolean;
    readonly retentionTokens: number;
    readonly headerOverheadTokens: number;
    readonly systemHeadTokens: number;
    readonly protectedTailTokens: number;
    readonly minimumPromptTokens: number;
}

export interface SummaryInputEstimate {
    readonly execution: "independent" | "session";
    readonly historyTokens: number;
    readonly systemTokens: number;
    readonly toolsTokens: number;
    readonly framingTokens: number;
    readonly totalTokens: number;
}

interface DiagnosticInput {
    readonly reason: string;
    readonly limits: SchedulingLimits | null;
    readonly plan: ScheduledCompactionPlan | null;
    readonly retryAfterSteps: number;
}

const explanations: Readonly<Record<string, readonly [string, string]>> = {
    active_compaction: [
        "A summary transaction is already running.",
        "Wait for that transaction to finish.",
    ],
    no_route: [
        "The session has no routed provider/model.",
        "Configure the conversation route before requesting a checkpoint.",
    ],
    no_matching_summary_model: [
        "All configured summary models are restricted to other session routes.",
        "Configure a matching summary model or add an independent fallback.",
    ],
    session_summary_unavailable: [
        "The session-only summary cannot use the current Agent and no independent fallback is configured.",
        "Check session Agent availability and headroom, or configure an independent fallback.",
    ],
    state_changed: [
        "The session changed during planning.",
        "Inspect again at the next stable step boundary.",
    ],
    missing_capacity: [
        "The model does not declare a context window.",
        "Provide a valid model contextWindow.",
    ],
    invalid_capacity: [
        "The declared context window is not a positive safe integer.",
        "Correct the model contextWindow.",
    ],
    metadata_unavailable: [
        "The routed model metadata could not be resolved.",
        "Check the provider/model configuration.",
    ],
    no_selection: [
        "No balanced historical prefix satisfies retention and current-task protection.",
        "Continue until an older complete prefix is available.",
    ],
    no_request: [
        "There is no queued history or checkpoint request for proactive summarization.",
        "Release consumed tool evidence or request a checkpoint when useful.",
    ],
    disabled: [
        "Automatic summarization is disabled by policy.",
        "Explicit model requests and safety recovery remain available.",
    ],
    no_business_evidence: [
        "The selectable prefix contains no new business evidence.",
        "Continue the task.",
    ],
    ineffective_compaction: [
        "The previous summary did not reduce provider-observed pressure.",
        "Inspect protected input before requesting another summary.",
    ],
    eoq_optimum: [
        "Prompt size reached the optimal compaction watermark for the configured attention-vs-cost balance.",
        "Prepare and commit the selected checkpoint.",
    ],
    model_request: [
        "Model-requested semantic breakpoint meets the minimum compaction gain threshold.",
        "Prepare and commit the selected checkpoint.",
    ],
    below_optimum: [
        "Prompt size is still below the optimal compaction watermark.",
        "Continue normal work or release consumed tool outputs with context_release.",
    ],
    no_savings: [
        "The proposed summary has no positive estimated saving.",
        "Keep working until a useful prefix exists.",
    ],
    safety_pressure: [
        "Prompt pressure reached the safety window bound; economic gates are bypassed.",
        "Run the balanced summary and verify its effect on the next primary request.",
    ],
    safety_overflow: [
        "The provider reported context overflow; economic gates are bypassed.",
        "Run overflow recovery and retry the primary request.",
    ],
};

export function describeScheduling(input: DiagnosticInput) {
    const plan = input.plan;
    let [summary, nextAction] = explanations[input.reason] ?? [
        `Scheduling gate: ${input.reason}.`,
        "Inspect the plan and pressure verification before requesting another checkpoint.",
    ];
    if (input.reason === "failed_cooldown") {
        summary = `A summary failed; retry is deferred for ${input.retryAfterSteps} completed steps.`;
        nextAction = "Inspect the recorded failure before retrying; existing intent is preserved.";
    }
    const constraints: { code: string; message: string }[] = [];
    if (input.limits !== null) {
        const limits = input.limits;
        if (limits.headerOverheadTokens + limits.systemHeadTokens >= limits.thresholdTokens) {
            constraints.push({
                code: "fixed_overhead",
                message:
                    "The preserved system prompt and request envelope already reach the pressure threshold.",
            });
        } else if (limits.minimumPromptTokens >= limits.thresholdTokens) {
            constraints.push({
                code: "protected_input",
                message:
                    "The fixed prompt and protected current-task tail already reach the pressure threshold.",
            });
        }
    }
    return {
        summary,
        nextAction,
        constraints,
        economics:
            plan === null
                ? null
                : {
                      heuristic: "HEURISTIC" as const,
                      cacheBasis:
                          plan.cacheState === "unknown" ? "assumed_cached" : "primary_usage",
                      cacheReadRatio: plan.effectiveCacheReadRatio,
                      attentionBalance: plan.attentionBalance,
                      independentRebuildTokens: plan.independentRebuildTokens,
                      netSavingTokens: plan.netSavingTokens,
                      recommendedAtTokens: plan.recommendedAtTokens,
                      optimalCapacity: plan.optimalCapacity,
                      horizonSteps: plan.horizonSteps,
                      confidence: plan.confidence,
                  },
    };
}

export function describeReleaseBatch(plan: ReleaseBatchPlan) {
    const explanations: Partial<Record<ReleaseBatchPlan["reason"], string>> = {
        no_releases: "No eligible native replacements are queued.",
        active_compaction: "A summary transaction is active; releases remain queued.",
        cache_cost:
            "Cache rebuild cost still exceeds multi-step + attention benefit; marks remain queued.",
        no_net_saving: "The replacements do not reduce context after accounting for placeholders.",
        economical_release:
            "Multi-step cache savings and deferred compaction strictly exceed rebuild cost.",
        attention_release:
            "Approved under the configured attention-vs-cost balance to reclaim marked context.",
    };
    return {
        summary:
            explanations[plan.reason] ??
            "A safety pressure or overflow path grants this release batch.",
        nextAction:
            plan.decision === "execute"
                ? "Commit once at the same session revision, then remeasure before selecting a summary."
                : "Keep marks queued; reconsider at a later stable boundary.",
    };
}

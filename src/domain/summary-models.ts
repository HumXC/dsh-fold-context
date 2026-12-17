import type { LlmCallConfig } from "@deepseek-ai/dsh-llm";

export type SummaryRoute = Pick<LlmCallConfig, "provider" | "model">;

export type SummaryEffort = "auto" | "inherit" | (string & {});

export interface ExternalSummaryModel {
    provider: string;
    model: string;
    reasoningEffort?: string;
}

export interface SummaryCandidate {
    provider: string;
    model: string;
    reasoningEffort?: SummaryEffort;
}

export const sameSummaryRoute = (
    left: Pick<SummaryRoute, "provider" | "model">,
    right: Pick<SummaryRoute, "provider" | "model">,
): boolean => left.provider === right.provider && left.model === right.model;

/**
 * Resolve a configured reasoning-effort preference against a model's declared efforts.
 * - "auto" uses the provider/model default (undefined).
 * - "inherit" keeps the current session effort (when supported / session-mode).
 * - Default "low" gracefully omits on non-reasoning models or falls back to the lowest
 *   declared effort when a reasoning model uses custom effort IDs.
 * - Any other explicit effort not supported by the model fails explicitly.
 */
export function resolveModelReasoningEffort(
    preference: SummaryEffort | undefined,
    efforts: readonly { id: string }[] | undefined,
    sessionEffort?: string | null,
    options?: { allowInherit?: boolean },
): { ok: true; effort: string | undefined } | { ok: false; reason: string } {
    const pref = preference ?? "low";
    if (pref === "auto") return { ok: true, effort: undefined };
    if (pref === "inherit") {
        if (!options?.allowInherit || !sessionEffort) return { ok: true, effort: undefined };
        if (!efforts || efforts.length === 0) return { ok: true, effort: sessionEffort };
        return efforts.some((item) => item.id === sessionEffort)
            ? { ok: true, effort: sessionEffort }
            : { ok: true, effort: undefined };
    }
    if (!efforts || efforts.length === 0) {
        if (pref === "low") return { ok: true, effort: undefined };
        return { ok: false, reason: `unsupported reasoning effort: ${pref}` };
    }
    if (efforts.some((item) => item.id === pref)) return { ok: true, effort: pref };
    if (pref === "low") return { ok: true, effort: efforts[0]!.id };
    return { ok: false, reason: `unsupported reasoning effort: ${pref}` };
}

import { parseTokenCount } from "./token-count.js";
import {
    DEFAULT_SUMMARY_PROMPT_ID,
    summaryPromptsSchema,
    type SummaryPrompt,
} from "./summary-prompts.js";
import type {
    ExternalSummaryModel,
    SummaryCandidate,
    SummaryEffort,
    SummaryRoute,
} from "./summary-models.js";

export type SummaryMode = "session" | "other";
export type SummaryFallback = "self" | "models" | "none";
export type SummaryInputReasoning = "omit-from-summary" | "preserve";
export type SummaryInputImages = "auto" | "references";

export interface SummaryExecutionConfig {
    mode?: SummaryMode;
    reasoningEffort?: SummaryEffort;
    fallback?: SummaryFallback;
    models?: ExternalSummaryModel[];
    inputReasoning?: SummaryInputReasoning;
    inputImages?: SummaryInputImages;
}

export interface ProfileSettings {
    auto?: boolean;
    attentionBalance?: number;
    cacheReadRatio?: number;
    cacheWriteRatio?: number;
    outputPriceRatio?: number;
    inputPricePer1M?: number | null;
    targetTokens?: number | null;
    summaryMaxTokens?: number;
    reminders?: boolean;
    promptId?: string;
    summary?: SummaryExecutionConfig;
}

export interface ModelProfile extends ProfileSettings {
    provider: string;
    model: string;
}

export interface FoldBackendSettings {
    defaults: ProfileSettings;
    models: ModelProfile[];
    prompts: SummaryPrompt[];
}

export interface ResolvedSummaryExecution {
    mode: SummaryMode;
    reasoningEffort: SummaryEffort;
    fallback: SummaryFallback;
    models: ExternalSummaryModel[];
    inputReasoning: SummaryInputReasoning;
    inputImages: SummaryInputImages;
}

export interface ResolvedModelProfile {
    auto: boolean;
    attentionBalance: number;
    cacheReadRatio: number;
    cacheWriteRatio: number;
    outputPriceRatio: number;
    inputPricePer1M: number | null;
    targetTokens: number | null;
    summaryMaxTokens: number;
    reminders: boolean;
    promptId: string;
    summary: ResolvedSummaryExecution;
}

export interface SummaryExecutionPlan {
    readonly sessionTarget: SummaryCandidate | null;
    readonly fallbackCandidates: readonly SummaryCandidate[];
}

export interface PromptReference {
    readonly promptId: string;
    readonly id: string;
    readonly label: string;
}

export const DEFAULT_PROFILE: Readonly<ResolvedModelProfile> = Object.freeze({
    auto: true,
    attentionBalance: 50,
    cacheReadRatio: 0.1,
    cacheWriteRatio: 1.25,
    outputPriceRatio: 4,
    inputPricePer1M: null,
    targetTokens: null,
    summaryMaxTokens: 8192,
    reminders: true,
    promptId: DEFAULT_SUMMARY_PROMPT_ID,
    summary: Object.freeze({
        mode: "session" as const,
        reasoningEffort: "low" as const,
        fallback: "self" as const,
        models: [],
        inputReasoning: "omit-from-summary" as const,
        inputImages: "auto" as const,
    }),
});

export const EMPTY_BACKEND_SETTINGS: Readonly<FoldBackendSettings> = Object.freeze({
    defaults: Object.freeze({}),
    models: Object.freeze([]) as unknown as ModelProfile[],
    prompts: Object.freeze([]) as unknown as SummaryPrompt[],
});

export const MAX_MODEL_PROFILES = 128;
export const MAX_EXTERNAL_SUMMARY_MODELS = 16;

/** Shared with the bundled Client; self-contained validator using only parseTokenCount. */
export function normalizeProfileSettings(
    input: unknown = {},
    prefix = "defaults",
): ProfileSettings {
    const invalid = (path: string): never => {
        throw Object.assign(new Error("Invalid fold setting: " + path), { path });
    };
    const isObj = (value: unknown): value is Record<string, unknown> =>
        value !== null && typeof value === "object" && !Array.isArray(value);
    if (input === undefined) return {};
    if (!isObj(input)) return invalid(prefix);

    const allowedTop = [
        "auto",
        "attentionBalance",
        "cacheReadRatio",
        "cacheWriteRatio",
        "outputPriceRatio",
        "inputPricePer1M",
        "targetTokens",
        "summaryMaxTokens",
        "reminders",
        "promptId",
        "summary",
    ];
    for (const key of Object.keys(input)) {
        if (!allowedTop.includes(key)) invalid(`${prefix}.${key}`);
    }

    const out: ProfileSettings = {};

    if (input.auto !== undefined) {
        if (typeof input.auto !== "boolean") return invalid(`${prefix}.auto`);
        out.auto = input.auto;
    }

    if (input.attentionBalance !== undefined) {
        const value = input.attentionBalance;
        if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > 100)
            invalid(`${prefix}.attentionBalance`);
        out.attentionBalance = value as number;
    }

    if (input.cacheReadRatio !== undefined) {
        const value = input.cacheReadRatio;
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 1)
            invalid(`${prefix}.cacheReadRatio`);
        out.cacheReadRatio = value as number;
    }

    if (input.cacheWriteRatio !== undefined) {
        const value = input.cacheWriteRatio;
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 5)
            invalid(`${prefix}.cacheWriteRatio`);
        out.cacheWriteRatio = value as number;
    }

    if (input.outputPriceRatio !== undefined) {
        const value = input.outputPriceRatio;
        if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 50)
            invalid(`${prefix}.outputPriceRatio`);
        out.outputPriceRatio = value as number;
    }

    if (input.inputPricePer1M !== undefined) {
        if (input.inputPricePer1M === null) {
            out.inputPricePer1M = null;
        } else {
            const value = input.inputPricePer1M;
            if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 10000)
                invalid(`${prefix}.inputPricePer1M`);
            out.inputPricePer1M = value as number;
        }
    }

    if (input.targetTokens !== undefined) {
        if (input.targetTokens === null) {
            out.targetTokens = null;
        } else {
            let parsed: number;
            try {
                parsed = parseTokenCount(input.targetTokens);
            } catch {
                return invalid(`${prefix}.targetTokens`);
            }
            if (!Number.isSafeInteger(parsed) || parsed < 1) invalid(`${prefix}.targetTokens`);
            out.targetTokens = parsed;
        }
    }

    if (input.summaryMaxTokens !== undefined) {
        const value = input.summaryMaxTokens;
        if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1)
            invalid(`${prefix}.summaryMaxTokens`);
        out.summaryMaxTokens = value as number;
    }

    if (input.reminders !== undefined) {
        if (typeof input.reminders !== "boolean") return invalid(`${prefix}.reminders`);
        out.reminders = input.reminders;
    }

    if (input.promptId !== undefined) {
        const value = input.promptId;
        if (typeof value !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(value))
            invalid(`${prefix}.promptId`);
        out.promptId = value as string;
    }

    if (input.summary !== undefined) {
        const raw = input.summary;
        const sp = `${prefix}.summary`;
        if (!isObj(raw)) return invalid(sp);
        const allowedSummary = [
            "mode",
            "reasoningEffort",
            "fallback",
            "models",
            "inputReasoning",
            "inputImages",
        ];
        for (const key of Object.keys(raw)) {
            if (!allowedSummary.includes(key)) invalid(`${sp}.${key}`);
        }
        const summary: SummaryExecutionConfig = {};
        if (raw.mode !== undefined) {
            if (raw.mode !== "session" && raw.mode !== "other") invalid(`${sp}.mode`);
            summary.mode = raw.mode as SummaryMode;
        }
        if (raw.reasoningEffort !== undefined) {
            if (
                typeof raw.reasoningEffort !== "string" ||
                !raw.reasoningEffort.trim() ||
                raw.reasoningEffort.length > 64
            )
                invalid(`${sp}.reasoningEffort`);
            summary.reasoningEffort = (raw.reasoningEffort as string).trim();
        }
        if (raw.fallback !== undefined) {
            if (raw.fallback !== "self" && raw.fallback !== "models" && raw.fallback !== "none")
                invalid(`${sp}.fallback`);
            summary.fallback = raw.fallback as SummaryFallback;
        }
        if (raw.models !== undefined) {
            if (!Array.isArray(raw.models) || raw.models.length > 16) invalid(`${sp}.models`);
            summary.models = (raw.models as unknown[]).map((row, index) => {
                const mp = `${sp}.models.${index}`;
                if (!isObj(row)) return invalid(mp);
                for (const key of Object.keys(row)) {
                    if (key !== "provider" && key !== "model" && key !== "reasoningEffort")
                        invalid(`${mp}.${key}`);
                }
                if (typeof row.provider !== "string" || !row.provider.trim())
                    invalid(`${mp}.provider`);
                if (typeof row.model !== "string" || !row.model.trim()) invalid(`${mp}.model`);
                const item: ExternalSummaryModel = {
                    provider: (row.provider as string).trim(),
                    model: (row.model as string).trim(),
                };
                if (row.reasoningEffort !== undefined) {
                    if (
                        typeof row.reasoningEffort !== "string" ||
                        !row.reasoningEffort.trim() ||
                        row.reasoningEffort.length > 64 ||
                        row.reasoningEffort.trim() === "inherit"
                    )
                        invalid(`${mp}.reasoningEffort`);
                    item.reasoningEffort = (row.reasoningEffort as string).trim();
                }
                return item;
            });
        }
        if (raw.inputReasoning !== undefined) {
            if (raw.inputReasoning !== "omit-from-summary" && raw.inputReasoning !== "preserve")
                invalid(`${sp}.inputReasoning`);
            summary.inputReasoning = raw.inputReasoning as SummaryInputReasoning;
        }
        if (raw.inputImages !== undefined) {
            if (raw.inputImages !== "auto" && raw.inputImages !== "references")
                invalid(`${sp}.inputImages`);
            summary.inputImages = raw.inputImages as SummaryInputImages;
        }
        if (Object.keys(summary).length > 0) out.summary = summary;
    }

    return out;
}

/** Shared with the bundled Client; validates unique provider/model routes. */
export function normalizeModelProfiles(input: unknown = []): ModelProfile[] {
    const invalid = (path: string): never => {
        throw Object.assign(new Error("Invalid fold setting: " + path), { path });
    };
    const isObj = (value: unknown): value is Record<string, unknown> =>
        value !== null && typeof value === "object" && !Array.isArray(value);
    if (input === undefined) return [];
    if (!Array.isArray(input) || input.length > 128) return invalid("models");
    const seen = new Set<string>();
    return input.map((entry, index) => {
        const path = `models.${index}`;
        if (!isObj(entry)) return invalid(path);
        const { provider, model, ...rest } = entry;
        if (typeof provider !== "string" || !provider.trim()) invalid(`${path}.provider`);
        if (typeof model !== "string" || !model.trim()) invalid(`${path}.model`);
        const p = (provider as string).trim();
        const m = (model as string).trim();
        const routeKey = JSON.stringify([p, m]);
        if (seen.has(routeKey)) invalid(path);
        seen.add(routeKey);
        const settings = normalizeProfileSettings(rest, path);
        return { provider: p, model: m, ...settings };
    });
}

export function normalizeBackendSettings(input: unknown = {}): FoldBackendSettings {
    if (input === null || typeof input !== "object" || Array.isArray(input)) {
        throw Object.assign(new Error("Invalid fold setting: settings"), { path: "settings" });
    }
    const raw = input as Record<string, unknown>;
    for (const key of Object.keys(raw)) {
        if (key !== "defaults" && key !== "models" && key !== "prompts") {
            throw Object.assign(new Error("Unknown fold configuration field: " + key), {
                path: key,
            });
        }
    }
    return {
        defaults: normalizeProfileSettings(raw.defaults, "defaults"),
        models: normalizeModelProfiles(raw.models),
        prompts: summaryPromptsSchema.parse(raw.prompts ?? []),
    };
}

/** Resolve effective full profile for a session route (or generic defaults when route is omitted). */
export function resolveProfileForRoute(
    settings: Pick<FoldBackendSettings, "defaults" | "models"> | undefined,
    route?: SummaryRoute,
): ResolvedModelProfile {
    const d = settings?.defaults ?? {};
    const m = route
        ? settings?.models?.find(
              (item) => item.provider === route.provider && item.model === route.model,
          )
        : undefined;
    const ds = d.summary ?? {};
    const ms = m?.summary ?? {};

    const inputPricePer1M =
        m?.inputPricePer1M !== undefined
            ? m.inputPricePer1M
            : d.inputPricePer1M !== undefined
              ? d.inputPricePer1M
              : DEFAULT_PROFILE.inputPricePer1M;

    const targetTokens =
        m?.targetTokens !== undefined
            ? m.targetTokens
            : d.targetTokens !== undefined
              ? d.targetTokens
              : DEFAULT_PROFILE.targetTokens;

    const externalModels =
        ms.models !== undefined
            ? ms.models.map((item) => ({ ...item }))
            : ds.models !== undefined
              ? ds.models.map((item) => ({ ...item }))
              : [];

    return {
        auto: m?.auto ?? d.auto ?? DEFAULT_PROFILE.auto,
        attentionBalance:
            m?.attentionBalance ?? d.attentionBalance ?? DEFAULT_PROFILE.attentionBalance,
        cacheReadRatio: m?.cacheReadRatio ?? d.cacheReadRatio ?? DEFAULT_PROFILE.cacheReadRatio,
        cacheWriteRatio: m?.cacheWriteRatio ?? d.cacheWriteRatio ?? DEFAULT_PROFILE.cacheWriteRatio,
        outputPriceRatio:
            m?.outputPriceRatio ?? d.outputPriceRatio ?? DEFAULT_PROFILE.outputPriceRatio,
        inputPricePer1M,
        targetTokens,
        summaryMaxTokens:
            m?.summaryMaxTokens ?? d.summaryMaxTokens ?? DEFAULT_PROFILE.summaryMaxTokens,
        reminders: m?.reminders ?? d.reminders ?? DEFAULT_PROFILE.reminders,
        promptId: m?.promptId ?? d.promptId ?? DEFAULT_PROFILE.promptId,
        summary: {
            mode: ms.mode ?? ds.mode ?? DEFAULT_PROFILE.summary.mode,
            reasoningEffort:
                ms.reasoningEffort ?? ds.reasoningEffort ?? DEFAULT_PROFILE.summary.reasoningEffort,
            fallback: ms.fallback ?? ds.fallback ?? DEFAULT_PROFILE.summary.fallback,
            models: externalModels,
            inputReasoning:
                ms.inputReasoning ?? ds.inputReasoning ?? DEFAULT_PROFILE.summary.inputReasoning,
            inputImages: ms.inputImages ?? ds.inputImages ?? DEFAULT_PROFILE.summary.inputImages,
        },
    };
}

/** Build ordered session target + independent fallback candidates for a resolved profile. */
export function resolveExecutionPlan(
    profile: ResolvedModelProfile,
    current: SummaryRoute,
): SummaryExecutionPlan {
    const { mode, reasoningEffort, fallback, models } = profile.summary;
    const externalCandidates: SummaryCandidate[] = models.map((item) => ({
        provider: item.provider,
        model: item.model,
        reasoningEffort: item.reasoningEffort ?? "low",
    }));
    if (mode === "other") {
        return {
            sessionTarget: null,
            fallbackCandidates: externalCandidates,
        };
    }
    const sessionTarget: SummaryCandidate = {
        provider: current.provider,
        model: current.model,
        reasoningEffort,
    };
    const fallbackCandidates: SummaryCandidate[] =
        fallback === "none"
            ? []
            : fallback === "models"
              ? externalCandidates
              : [
                    {
                        provider: current.provider,
                        model: current.model,
                        reasoningEffort: reasoningEffort === "inherit" ? "auto" : reasoningEffort,
                    },
                ];
    return { sessionTarget, fallbackCandidates };
}

/** Collect every prompt reference across [通用] defaults and per-model profiles. */
export function findPromptReferences(
    defaults: ProfileSettings | undefined,
    models: readonly ModelProfile[] | undefined,
): PromptReference[] {
    const refs: PromptReference[] = [];
    if (defaults?.promptId && defaults.promptId !== DEFAULT_SUMMARY_PROMPT_ID) {
        refs.push({ promptId: defaults.promptId, id: "__defaults__", label: "defaults" });
    }
    for (const model of models ?? []) {
        if (model.promptId && model.promptId !== DEFAULT_SUMMARY_PROMPT_ID) {
            const label = `${model.provider}/${model.model}`;
            refs.push({ promptId: model.promptId, id: label, label });
        }
    }
    return refs;
}

import type { Context, Volatile } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import "@deepseek-ai/dsh-session-query";
import type { SessionId } from "@deepseek-ai/dsh-session";
import { analyzeSessionSavings, type SessionSavingsSummary } from "../domain/session-savings.js";
import type { SummaryRoute } from "../domain/summary-models.js";
import {
    normalizeModelProfiles,
    normalizeProfileSettings,
    resolveProfileForRoute,
    type FoldBackendSettings,
    type ModelProfile,
    type ProfileSettings,
    type ResolvedModelProfile,
} from "../domain/settings-catalog.js";
import {
    resolveSummaryPrompt,
    summaryPromptsSchema,
    type SummaryPrompt,
} from "../domain/summary-prompts.js";

declare module "@deepseek-ai/cordis" {
    interface Context {
        foldContextSettings: FoldContextSettings;
    }
}

/** Profile-level model-centric Fold configuration shared by mounted engines. */
export class FoldContextSettings extends TypertRemoteService {
    constructor(
        ctx: Context,
        private readonly defaultsRef: Volatile<ProfileSettings>,
        private readonly modelsRef: Volatile<ModelProfile[]>,
        private readonly promptsRef: Volatile<SummaryPrompt[]>,
    ) {
        super(ctx, "foldContextSettings");
    }

    snapshot(): FoldBackendSettings {
        return {
            defaults: normalizeProfileSettings(this.defaultsRef.get(), "defaults"),
            models: normalizeModelProfiles(this.modelsRef.get()),
            prompts: summaryPromptsSchema.parse(this.promptsRef.get() ?? []),
        };
    }

    resolveForRoute(route?: SummaryRoute): ResolvedModelProfile {
        return resolveProfileForRoute(this.snapshot(), route);
    }

    promptBody(promptId: string): string {
        return resolveSummaryPrompt(promptId, this.snapshot().prompts);
    }

    @Remote("sessionSavings")
    async sessionSavings(sessionId: string): Promise<SessionSavingsSummary | null> {
        if (typeof sessionId !== "string" || !sessionId.trim()) return null;
        const sessionQuery = this.ctx.get("sessionQuery");
        if (!sessionQuery || typeof sessionQuery.observeSession !== "function") return null;
        using observation = await sessionQuery.observeSession(sessionId as SessionId, {
            projectionMode: "none",
        });
        let route: SummaryRoute | undefined;
        for (let i = observation.events.length - 1; i >= 0; i -= 1) {
            const ev = observation.events[i];
            if (ev?.type === "request/header") {
                const cfg = ev.data?.header?.config;
                if (cfg?.provider && cfg.model) {
                    route = { provider: cfg.provider, model: cfg.model };
                    break;
                }
            }
        }
        const snapshot = this.snapshot();
        const profile = resolveProfileForRoute(snapshot, route);
        return analyzeSessionSavings(observation.events, {
            cacheReadRatio: profile.cacheReadRatio,
            cacheWriteRatio: profile.cacheWriteRatio,
            outputPriceRatio: profile.outputPriceRatio,
            inputPricePer1M: profile.inputPricePer1M,
            attentionBalance: profile.attentionBalance,
            resolveRoutePricing: (targetRoute) => {
                const resolved = resolveProfileForRoute(snapshot, targetRoute);
                return {
                    cacheReadRatio: resolved.cacheReadRatio,
                    cacheWriteRatio: resolved.cacheWriteRatio,
                    outputPriceRatio: resolved.outputPriceRatio,
                    inputPricePer1M: resolved.inputPricePer1M,
                };
            },
        });
    }
}

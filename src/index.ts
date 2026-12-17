import type { Context } from "@deepseek-ai/cordis";
import { strictConfig } from "./settings-config.js";
import type {} from "./integration/settings.js";
import { EMPTY_BACKEND_SETTINGS } from "./domain/settings-catalog.js";
import { FOLD_POLICY_PROMPT } from "./domain/protocol.js";
import { resolveReleasePolicy } from "./domain/planner.js";
import { ContextCompressionEngine } from "./integration/engine.js";
import { registerCompressionTools } from "./integration/tools.js";
import { registerRecoveryTools } from "./integration/recovery.js";
import { registerAllocation } from "./integration/allocation.js";
import { registerLlmTagging } from "./integration/llm-tagging.js";
import "@deepseek-ai/dsh-tools";
import "@deepseek-ai/dsh-system-prompt";
import "@deepseek-ai/dsh-token-meter";
import "@deepseek-ai/dsh-session-query";

export const name = "fold-context";
export const inject = [
    "llm",
    "tokenMeter",
    "sessions",
    "sessionProjections",
    "sessionQuery",
    "tools",
    "systemPrompt",
];

export interface Config {}
export const Config = strictConfig({});

export async function apply(ctx: Context, config: Config = {}) {
    Config(config);
    const readSettings = () => ctx.get("foldContextSettings")?.snapshot() ?? EMPTY_BACKEND_SETTINGS;
    const engine = await ContextCompressionEngine.create(ctx, {
        releasePolicy: resolveReleasePolicy(),
        readSettings,
    });
    registerCompressionTools(ctx, engine);
    registerRecoveryTools(ctx, engine);
    registerAllocation(ctx, engine);
    registerLlmTagging(ctx, engine);
    ctx.systemPrompt.section({
        name: "fold-context:policy",
        order: 2450,
        text: FOLD_POLICY_PROMPT,
    });
}

export { ContextCompressionEngine } from "./integration/engine.js";
export { ledgerProjection, type LedgerState } from "./domain/ledger.js";
const plugin: {
    name: string;
    inject: typeof inject;
    Config: typeof Config;
    apply: typeof apply;
} = { name, inject, Config, apply };
export default plugin;

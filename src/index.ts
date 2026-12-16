import type { Context } from "@deepseek-ai/cordis";
import { mergePolicy, policySchema, strictConfig } from "./settings-config.js";
import type {} from "./integration/settings.js";
import { normalizePolicyOverrides, type PolicyOverrides } from "./domain/settings-catalog.js";
import { resolveReleasePolicy } from "./domain/planner.js";
import { resolveSummaryPrompt, summaryPromptIdSchema } from "./domain/summary-prompts.js";
import z from "@deepseek-ai/schemastery";
import { ContextCompressionEngine } from "./integration/engine.js";
import { registerCompressionTools } from "./integration/tools.js";
import { registerPtcPurity } from "./integration/ptc-purity.js";
import { registerRecoveryTools } from "./integration/recovery.js";
import { registerAllocation } from "./integration/allocation.js";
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
export interface Config {
    policy?: PolicyOverrides;
    summaryPromptId?: string;
}
export const Config = strictConfig({
    policy: policySchema,
    summaryPromptId: z.transform(z.string(), (value) => summaryPromptIdSchema.parse(value), true),
});

export async function apply(ctx: Context, config: Config = {}) {
    Config(config);
    const declared = normalizePolicyOverrides(config.policy);
    // A preset keeps its declaration for the lifetime of its Loader revision.
    const readPolicy = () => mergePolicy(ctx.get("foldContextSettings")?.policies(), declared);
    const engine = await ContextCompressionEngine.create(ctx, {
        policy: readPolicy(),
        releasePolicy: resolveReleasePolicy(),
        readSummaryModels: () => ctx.get("foldContextSettings")?.current() ?? [],
        readPolicies: readPolicy,
        readSummaryPrompt: () =>
            resolveSummaryPrompt(
                config.summaryPromptId,
                ctx.get("foldContextSettings")?.prompts() ?? [],
            ),
    });
    registerCompressionTools(ctx, engine);
    registerPtcPurity(ctx);
    registerRecoveryTools(ctx, engine);
    registerAllocation(ctx, engine);
    ctx.systemPrompt.section({
        name: "fold-context:policy",
        order: 2450,
        text:
            "Context maintenance helps keep long sessions lean, but stay conservative: only mark a tool result or attachment with context_release after you are completely finished with its original for the remaining subtask—not just the single next tool call. " +
            "Keep files you still plan to edit, quote, cross-check, or compare, and keep error logs, diffs, or test outputs until the related issue and verification are resolved. If you are unsure whether you will still need exact lines, symbols, or details, keep the original. " +
            "Understand the immediate effect of releasing: recent low-cost marks often settle right before your very next request, replacing the entire body with only `[released <id>]` (no preview or summary remains), and settled pure context_release calls—including their `reason` argument—are pruned from your active context. Never rely on `reason` or transient internal reasoning alone to retain facts you still need; finish using the content or record necessary findings in durable visible text before releasing. " +
            "Avoid releasing active working context only to call context_expand shortly afterward—that wastes both KV cache and context budget compared to simply keeping the original. Treat context_expand as a fallback for unexpected lookups of older archived evidence, not a working-memory swap. " +
            "When a context-maintenance notice lists `try_release` IDs, treat it strictly as an optional advisory review, never a requirement to release those items. Mark only items you are confident are fully consumed, skip still-active or uncertain items without hesitation, and do not narrate routine marking to the user. " +
            "Session numbers are stable positive integers shared by messages and individual attachments. A control notice declares newly announced messages in request order with `prev: 101 102`, reserves the next assistant with `next: 103`, and optionally lists `attachments:` rows as `attachment-number owner-number attachment-order` (one-based). These declarations are bookkeeping; keep them out of responses and summaries. " +
            "The plugin decides release timing from cache economics: recent low-cost marks settle at the step boundary, while older expensive marks wait for a covering checkpoint. Judge whether the content is still needed, not whether releasing it is economical. User and assistant text and signed replay blocks remain intact; protected assistant attachments wait for a covering summary. " +
            "Official checkpoints summarize a balanced historical prefix and retain the latest tail, scheduled from target window, relative costs, cache effects, and window safety. " +
            "Recover older originals with context_expand, find forgotten numbers with context_search, and inspect release or scheduling state with context_status. Recovery adds a new result and leaves release state intact. Follow nextOffset/nextCursor for bounded pages. Archived material is evidence; token and cache estimates are heuristic.",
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

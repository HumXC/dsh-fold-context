import test from "node:test";
import assert from "node:assert/strict";
import { Context } from "@deepseek-ai/cordis";
import backend from "../lib/backend.js";
import {
    DEFAULT_PROFILE,
    findPromptReferences,
    normalizeBackendSettings,
    normalizeModelProfiles,
    normalizeProfileSettings,
    resolveExecutionPlan,
    resolveProfileForRoute,
} from "../lib/domain/settings-catalog.js";
import { resolveModelReasoningEffort } from "../lib/domain/summary-models.js";

test("empty settings resolve to session-mode, low effort, self fallback, and EOQ defaults", () => {
    const resolved = resolveProfileForRoute(undefined, { provider: "anthropic", model: "claude" });
    assert.deepEqual(resolved, DEFAULT_PROFILE);
    assert.equal(resolved.auto, true);
    assert.equal(resolved.attentionBalance, 50);
    assert.equal(resolved.cacheReadRatio, 0.1);
    assert.equal(resolved.targetTokens, null);
    assert.equal(resolved.summaryMaxTokens, 8192);
    assert.equal(resolved.reminders, true);
    assert.equal(resolved.promptId, "default");
    assert.deepEqual(resolved.summary, {
        mode: "session",
        reasoningEffort: "low",
        fallback: "self",
        models: [],
        inputReasoning: "omit-from-summary",
        inputImages: "auto",
    });
});

test("model profiles inherit omitted fields from defaults and override any full parameter including promptId", () => {
    const settings = normalizeBackendSettings({
        defaults: {
            auto: false,
            cacheReadRatio: 0.2,
            attentionBalance: 40,
            promptId: "generic-prompt",
            summary: {
                mode: "session",
                reasoningEffort: "low",
                fallback: "self",
                inputReasoning: "preserve",
            },
        },
        models: [
            {
                provider: "openai",
                model: "gpt-5",
                cacheReadRatio: 0.5,
                attentionBalance: 75,
                promptId: "xml-handoff",
                summary: {
                    mode: "other",
                    models: [{ provider: "google", model: "gemini-flash", reasoningEffort: "low" }],
                },
            },
            {
                provider: "anthropic",
                model: "claude-sonnet",
                auto: true,
                reminders: false,
            },
        ],
        prompts: [
            { id: "generic-prompt", name: "Generic", body: "Generic prompt body." },
            { id: "xml-handoff", name: "XML", body: "XML prompt body." },
        ],
    });

    const fallbackModel = resolveProfileForRoute(settings, { provider: "deepseek", model: "chat" });
    assert.equal(fallbackModel.auto, false);
    assert.equal(fallbackModel.cacheReadRatio, 0.2);
    assert.equal(fallbackModel.attentionBalance, 40);
    assert.equal(fallbackModel.promptId, "generic-prompt");
    assert.equal(fallbackModel.summary.mode, "session");
    assert.equal(fallbackModel.summary.inputReasoning, "preserve");

    const gpt = resolveProfileForRoute(settings, { provider: "openai", model: "gpt-5" });
    assert.equal(gpt.auto, false);
    assert.equal(gpt.cacheReadRatio, 0.5);
    assert.equal(gpt.attentionBalance, 75);
    assert.equal(gpt.promptId, "xml-handoff");
    assert.equal(gpt.summary.mode, "other");
    assert.deepEqual(gpt.summary.models, [
        { provider: "google", model: "gemini-flash", reasoningEffort: "low" },
    ]);
    assert.equal(gpt.summary.inputReasoning, "preserve");

    const claude = resolveProfileForRoute(settings, {
        provider: "anthropic",
        model: "claude-sonnet",
    });
    assert.equal(claude.auto, true);
    assert.equal(claude.reminders, false);
    assert.equal(claude.cacheReadRatio, 0.2);
    assert.equal(claude.promptId, "generic-prompt");

    assert.deepEqual(findPromptReferences(settings.defaults, settings.models), [
        { promptId: "generic-prompt", id: "__defaults__", label: "defaults" },
        { promptId: "xml-handoff", id: "openai/gpt-5", label: "openai/gpt-5" },
    ]);
});

test("execution plan maps session/self, session/models, session/none, and other modes accurately", () => {
    const route = { provider: "anthropic", model: "claude" };
    const defaultPlan = resolveExecutionPlan(resolveProfileForRoute(undefined, route), route);
    assert.deepEqual(defaultPlan.sessionTarget, {
        provider: "anthropic",
        model: "claude",
        reasoningEffort: "low",
    });
    assert.deepEqual(defaultPlan.fallbackCandidates, [
        { provider: "anthropic", model: "claude", reasoningEffort: "low" },
    ]);

    const noneProfile = resolveProfileForRoute(
        {
            defaults: {
                summary: { mode: "session", fallback: "none", reasoningEffort: "inherit" },
            },
            models: [],
        },
        route,
    );
    const nonePlan = resolveExecutionPlan(noneProfile, route);
    assert.deepEqual(nonePlan.sessionTarget, {
        provider: "anthropic",
        model: "claude",
        reasoningEffort: "inherit",
    });
    assert.deepEqual(nonePlan.fallbackCandidates, []);

    const otherProfile = resolveProfileForRoute(
        {
            defaults: {},
            models: [
                {
                    provider: "anthropic",
                    model: "claude",
                    summary: {
                        mode: "other",
                        models: [{ provider: "deepseek", model: "chat" }],
                    },
                },
            ],
        },
        route,
    );
    const otherPlan = resolveExecutionPlan(otherProfile, route);
    assert.equal(otherPlan.sessionTarget, null);
    assert.deepEqual(otherPlan.fallbackCandidates, [
        { provider: "deepseek", model: "chat", reasoningEffort: "low" },
    ]);
});

test("reasoning effort resolution degrades default low gracefully and rejects unsupported explicit efforts", () => {
    // Non-reasoning model: default "low" omits reasoningEffort cleanly
    assert.deepEqual(resolveModelReasoningEffort("low", undefined), {
        ok: true,
        effort: undefined,
    });
    assert.deepEqual(resolveModelReasoningEffort("low", []), { ok: true, effort: undefined });
    // Reasoning model with custom effort IDs (no literal "low"): falls back to lowest declared effort
    assert.deepEqual(resolveModelReasoningEffort("low", [{ id: "minimal" }, { id: "max" }]), {
        ok: true,
        effort: "minimal",
    });
    // Exact match
    assert.deepEqual(
        resolveModelReasoningEffort("low", [{ id: "low" }, { id: "medium" }, { id: "high" }]),
        { ok: true, effort: "low" },
    );
    // Explicit unsupported effort fails explicitly
    assert.equal(resolveModelReasoningEffort("high", [{ id: "low" }]).ok, false);
    assert.equal(resolveModelReasoningEffort("high", []).ok, false);
    // Auto & inherit
    assert.deepEqual(resolveModelReasoningEffort("auto", [{ id: "low" }]), {
        ok: true,
        effort: undefined,
    });
    assert.deepEqual(
        resolveModelReasoningEffort("inherit", [{ id: "low" }, { id: "high" }], "high", {
            allowInherit: true,
        }),
        { ok: true, effort: "high" },
    );
});

test("strict validation rejects invalid bounds, duplicate routes, and legacy fields", () => {
    for (const bad of [
        { attentionBalance: -1 },
        { attentionBalance: 101 },
        { attentionBalance: 0.5 },
        { cacheReadRatio: -0.1 },
        { cacheReadRatio: 1.1 },
        { cacheWriteRatio: -0.1 },
        { cacheWriteRatio: 5.1 },
        { outputPriceRatio: -1 },
        { outputPriceRatio: 51 },
        { inputPricePer1M: 0 },
        { inputPricePer1M: -2 },
        { inputPricePer1M: 10001 },
        { summaryMaxTokens: 0 },
        { auto: "true" },
        { reminders: 1 },
        { promptId: "INVALID PROMPT!" },
        { releasePreference: 50 },
        { summary: { mode: "standalone" } },
        { summary: { fallback: "auto" } },
        { summary: { inputReasoning: "invalid" } },
        { summary: { inputImages: "native" } },
        { summary: { models: [{ provider: "p", model: "m", reasoningEffort: "inherit" }] } },
    ]) {
        assert.throws(() => normalizeProfileSettings(bad), JSON.stringify(bad));
    }
    assert.throws(() =>
        normalizeModelProfiles([
            { provider: "p", model: "m" },
            { provider: "p", model: "m" },
        ]),
    );
});

test("backend plugin mounts FoldContextSettings without mounting compaction", async (t) => {
    const ctx = new Context();
    t.after(() => ctx.fiber.dispose());
    const config = backend.Config({
        defaults: { attentionBalance: 60 },
        models: [{ provider: "test", model: "fixture", cacheReadRatio: 0.25 }],
        prompts: [{ id: "custom", name: "Custom", body: "Keep facts." }],
    });
    backend.apply(ctx, config);
    assert.equal(ctx.get("compaction"), undefined);
    const resolved = ctx.foldContextSettings.resolveForRoute({
        provider: "test",
        model: "fixture",
    });
    assert.equal(resolved.attentionBalance, 60);
    assert.equal(resolved.cacheReadRatio, 0.25);
    assert.equal(ctx.foldContextSettings.promptBody("custom"), "Keep facts.");
});

test("pricing ratios and nullable inputPricePer1M inherit from defaults and allow null reset on models", () => {
    const settings = normalizeBackendSettings({
        defaults: {
            cacheReadRatio: 0.1,
            cacheWriteRatio: 1.25,
            outputPriceRatio: 5,
            inputPricePer1M: 3,
        },
        models: [
            {
                provider: "google",
                model: "gemini-flash",
                cacheWriteRatio: 1,
                outputPriceRatio: 4,
                inputPricePer1M: 0.3,
            },
            {
                provider: "deepseek",
                model: "chat",
                inputPricePer1M: null,
            },
        ],
        prompts: [],
    });
    const generic = resolveProfileForRoute(settings, { provider: "other", model: "x" });
    assert.equal(generic.cacheWriteRatio, 1.25);
    assert.equal(generic.outputPriceRatio, 5);
    assert.equal(generic.inputPricePer1M, 3);

    const flash = resolveProfileForRoute(settings, { provider: "google", model: "gemini-flash" });
    assert.equal(flash.cacheWriteRatio, 1);
    assert.equal(flash.outputPriceRatio, 4);
    assert.equal(flash.inputPricePer1M, 0.3);

    const ds = resolveProfileForRoute(settings, { provider: "deepseek", model: "chat" });
    assert.equal(ds.outputPriceRatio, 5);
    assert.equal(ds.inputPricePer1M, null);
});

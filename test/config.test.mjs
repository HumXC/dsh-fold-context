import test from "node:test";
import assert from "node:assert/strict";
import fold from "../lib/index.js";
import backend from "../lib/backend.js";
import { resolveSchedulingPolicy } from "../lib/domain/scheduler.js";
import { fixture } from "./fixture.mjs";

test("engine entry accepts only an empty config object and rejects removed preset-level keys", () => {
    assert.deepEqual(fold.Config({}), {});
    for (const invalid of [
        { policy: {} },
        { summaryPromptId: "default" },
        { summaryModels: [] },
        { compaction: { auto: true } },
        { scheduling: { paybackTurns: 24 } },
        { defaults: {} },
    ]) {
        assert.throws(() => fold.Config(invalid), /Unknown fold configuration field/);
    }
});

test("backend entry exposes defaults, models and prompts and rejects removed legacy keys", () => {
    const empty = backend.Config({});
    assert.deepEqual(empty.defaults.get(), {});
    assert.deepEqual(empty.models.get(), []);
    assert.deepEqual(empty.prompts.get(), []);
    for (const invalid of [
        { policy: {} },
        { summaryModels: [] },
        { summaryPrompts: [] },
        { modelCosts: {} },
        { policyOverrides: {} },
        { presetPolicyOverrides: {} },
    ]) {
        assert.throws(() => backend.Config(invalid), /Unknown fold configuration field/);
    }
});

test("Cordis mounting resolves default scheduling costs cleanly", async (t) => {
    const f = await fixture({ settings: { defaults: {}, models: [], prompts: [] } });
    t.after(f.close);
    assert.deepEqual(f.engine.schedulingPolicy, resolveSchedulingPolicy());
    assert.equal(f.engine.profileFor(f.session).summary.mode, "session");
    assert.equal(f.engine.profileFor(f.session).summary.reasoningEffort, "low");
    assert.equal(f.engine.profileFor(f.session).summary.fallback, "self");
});

test("model-specific cache ratio and attention balance override defaults at scheduling boundaries", async (t) => {
    const f = await fixture({
        settings: {
            defaults: { cacheReadRatio: 0.1, attentionBalance: 50, targetTokens: 50000 },
            models: [
                {
                    provider: "test",
                    model: "fixture",
                    cacheReadRatio: 0.35,
                    targetTokens: 17000,
                    attentionBalance: 75,
                },
            ],
            prompts: [],
        },
    });
    t.after(f.close);
    f.session.append("turn/start", { turn: 1 });
    f.appendUser("Historical work. ".repeat(5000));
    await f.invoke("context_compact", { reason: "Inspect effective cost policy" });
    f.appendUser("Protected current task. ".repeat(1200));
    const status = await f.engine.schedulingStatus(f.agent);
    assert.equal(status.plan.effectiveCacheReadRatio, 0.35);
    assert.deepEqual(status.policy, { cacheReadRatio: 0.35, attentionBalance: 75 });
    assert.equal(status.releaseBatch.attentionBalance, 75);
});

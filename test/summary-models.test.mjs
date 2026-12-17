import test from "node:test";
import assert from "node:assert/strict";
import { LlmError } from "@deepseek-ai/dsh-llm";
import { fixture } from "./fixture.mjs";

const signal = () => new AbortController().signal;
const failureText = (error) => `${error.message} ${error.cause ? failureText(error.cause) : ""}`;
const evidence = (f) => {
    f.appendUser("Keep the active objective. ".repeat(600));
    f.toolRound("read", "Verified business evidence. ".repeat(600));
    f.appendUser("Latest task tail.");
};
const compact = (f) => f.engine.compactNow(f.agent, signal());

test("per-model summary prompt and standalone model list override generic defaults dynamically", async (t) => {
    const settings = {
        defaults: {
            auto: false,
            summaryMaxTokens: 1024,
            promptId: "generic-prompt",
            summary: {
                mode: "other",
                models: [{ provider: "test", model: "generic-summary", reasoningEffort: "auto" }],
            },
        },
        models: [
            {
                provider: "test",
                model: "fixture",
                promptId: "fixture-prompt",
                summary: {
                    mode: "other",
                    models: [
                        { provider: "test", model: "fixture-summary", reasoningEffort: "low" },
                    ],
                },
            },
        ],
        prompts: [
            { id: "generic-prompt", name: "Generic", body: "GENERIC_PROMPT_MARKER" },
            { id: "fixture-prompt", name: "Fixture", body: "FIXTURE_PROMPT_MARKER" },
        ],
    };
    const f = await fixture({ settings });
    t.after(f.close);
    f.llm.resolveModelInfo = async () => ({
        context: { contextWindow: 131072 },
        inputModalities: ["text"],
        defaultMaxTokens: 1024,
        reasoning: { efforts: [{ id: "low" }, { id: "high" }] },
    });
    evidence(f);
    await compact(f);
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0].model, "fixture-summary");
    assert.equal(f.calls[0].reasoningEffort, "low");
    assert.match(JSON.stringify(f.calls[0].messages), /FIXTURE_PROMPT_MARKER/);

    // Switch session route to an unconfigured model -> inherits [通用] defaults
    f.session.append("request/header", {
        header: { config: { provider: "test", model: "unconfigured", maxTokens: 1024 } },
        reason: "model-switch",
    });
    evidence(f);
    await compact(f);
    assert.equal(f.calls.at(-1).model, "generic-summary");
    assert.equal(Object.hasOwn(f.calls.at(-1), "reasoningEffort"), false);
    assert.match(JSON.stringify(f.calls.at(-1).messages), /GENERIC_PROMPT_MARKER/);
});

test("terminal provider failure discards partial output and advances to the next external candidate", async (t) => {
    const f = await fixture({
        settings: {
            defaults: {
                auto: false,
                summaryMaxTokens: 1024,
                summary: {
                    mode: "other",
                    models: [
                        { provider: "test", model: "first", reasoningEffort: "auto" },
                        { provider: "test", model: "second", reasoningEffort: "auto" },
                    ],
                },
            },
            models: [],
            prompts: [],
        },
    });
    t.after(f.close);
    f.llm.stream = async function* (input) {
        f.calls.push(input);
        yield { type: "block-start", index: 0, blockType: "text" };
        yield {
            type: "block-end",
            index: 0,
            block: { type: "text", text: input.model === "first" ? "PARTIAL" : "SECOND_OK" },
        };
        if (input.model === "first") {
            yield {
                type: "finish",
                reason: { kind: "error", failure: { message: "boom", code: "ADAPTER_ERROR" } },
            };
            return;
        }
        yield { type: "usage", usage: { inputTokens: 100, outputTokens: 8 } };
        yield { type: "finish", reason: { kind: "stop" } };
    };
    evidence(f);
    const result = await compact(f);
    assert.ok(result);
    assert.deepEqual(
        f.calls.map((c) => c.model),
        ["first", "second"],
    );
    const summaryText = JSON.stringify(f.session.eventAt(result.summarySeq).data.summary);
    assert.match(summaryText, /SECOND_OK/);
    assert.doesNotMatch(summaryText, /PARTIAL/);
});

test("unavailable route and unsupported explicit effort advance to a usable candidate", async (t) => {
    const f = await fixture({
        settings: {
            defaults: {
                auto: false,
                summaryMaxTokens: 1024,
                summary: {
                    mode: "other",
                    models: [
                        { provider: "test", model: "missing", reasoningEffort: "auto" },
                        { provider: "test", model: "no-high", reasoningEffort: "high" },
                        { provider: "test", model: "good", reasoningEffort: "low" },
                    ],
                },
            },
            models: [],
            prompts: [],
        },
    });
    t.after(f.close);
    f.llm.resolveModelInfo = async (_provider, model) => {
        if (model === "missing") throw new LlmError("No adapter", "NO_ADAPTER");
        if (model === "no-high")
            return { context: { contextWindow: 131072 }, reasoning: { efforts: [{ id: "low" }] } };
        // Non-reasoning model gracefully omits default "low"
        return { context: { contextWindow: 131072 } };
    };
    evidence(f);
    await compact(f);
    assert.deepEqual(
        f.calls.map((c) => c.model),
        ["good"],
    );
    assert.equal(Object.hasOwn(f.calls[0], "reasoningEffort"), false);
});

test("cancellation stops the candidate list without committing a summary", async (t) => {
    const controller = new AbortController();
    const f = await fixture({
        settings: {
            defaults: {
                auto: false,
                summaryMaxTokens: 1024,
                summary: {
                    mode: "other",
                    models: [
                        { provider: "test", model: "first", reasoningEffort: "auto" },
                        { provider: "test", model: "second", reasoningEffort: "auto" },
                    ],
                },
            },
            models: [],
            prompts: [],
        },
        onStream: () => {
            controller.abort(new Error("cancelled"));
            controller.signal.throwIfAborted();
        },
    });
    t.after(f.close);
    evidence(f);
    await assert.rejects(f.engine.compactNow(f.agent, controller.signal), /cancelled/);
    assert.deepEqual(
        f.calls.map((c) => c.model),
        ["first"],
    );
});

test("all candidates failing preserves history and reports every model", async (t) => {
    const f = await fixture({
        settings: {
            defaults: {
                auto: false,
                summaryMaxTokens: 1024,
                summary: {
                    mode: "other",
                    models: [
                        { provider: "test", model: "first", reasoningEffort: "auto" },
                        { provider: "test", model: "second", reasoningEffort: "auto" },
                    ],
                },
            },
            models: [],
            prompts: [],
        },
        onStream: () => {
            throw new LlmError("Provider down", "ADAPTER_ERROR");
        },
    });
    t.after(f.close);
    evidence(f);
    const surface = [...f.session.surface.nodes];
    await assert.rejects(compact(f), (error) => {
        assert.match(failureText(error), /first.*second/);
        return true;
    });
    assert.deepEqual(f.session.surface.nodes, surface);
    assert.equal(f.engine.state(f.session).activeStart, null);
});

test("live settings edits take effect at the next summary boundary", async (t) => {
    const settings = {
        defaults: {
            auto: false,
            summaryMaxTokens: 1024,
            summary: {
                mode: "other",
                models: [{ provider: "test", model: "first", reasoningEffort: "auto" }],
            },
        },
        models: [],
        prompts: [],
    };
    const f = await fixture({ settings });
    t.after(f.close);
    evidence(f);
    await compact(f);
    assert.equal(f.calls[0].model, "first");
    settings.defaults.summary.models = [
        { provider: "test", model: "second", reasoningEffort: "auto" },
    ];
    evidence(f);
    await compact(f);
    assert.equal(f.calls.at(-1).model, "second");
});

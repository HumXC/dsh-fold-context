import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fixture } from "./fixture.mjs";
import { assertTestRoot, call, loopFixture } from "./loop-fixture.mjs";

const signal = () => new AbortController().signal;
const failureText = (error) => `${error.message} ${error.cause ? failureText(error.cause) : ""}`;

async function world(t, { fallback = "none", admission = "missing-driver" } = {}) {
    const f = await fixture({
        settings: {
            defaults: {
                auto: false,
                targetTokens: 100000,
                summaryMaxTokens: 1024,
                summary: {
                    mode: "session",
                    reasoningEffort: "low",
                    fallback,
                    ...(fallback === "models"
                        ? {
                              models: [
                                  { provider: "test", model: "fallback", reasoningEffort: "auto" },
                              ],
                          }
                        : {}),
                },
            },
            models: [],
            prompts: [],
        },
    });
    t.after(f.close);
    if (admission !== "missing-driver") {
        Object.assign(f.agent, { steer() {}, inject() {}, whenIdle() {} });
        f.llm.prepareCall = async (config) => {
            if (admission === "failed-prepare") throw new Error("unavailable");
            return {
                config,
                context: { contextWindow: admission === "small-window" ? 100 : 131072 },
            };
        };
    }
    f.session.append("turn/start", { turn: 1 });
    f.appendUser("Historical objective. ".repeat(800));
    f.toolRound("read", "Source evidence. ".repeat(1600));
    f.appendUser("Protected current work. ".repeat(8000));
    await f.invoke("context_compact", { reason: "Preserve completed work." });
    return f;
}

for (const admission of ["missing-driver", "failed-prepare", "small-window"]) {
    test(`session-only (fallback=none) ${admission} waits and refuses independent fallback`, async (t) => {
        const f = await world(t, { fallback: "none", admission });
        const status = await f.engine.schedulingStatus(f.agent);
        assert.equal(status.decision, "wait");
        assert.equal(status.reason, "session_summary_unavailable");
        f.session.append("turn/end", { turn: 1, reason: { kind: "completed" } });
        const before = [...f.session.surface.nodes];
        await assert.rejects(f.engine.compactNow(f.agent, signal()), (error) => {
            assert.match(failureText(error), /independent fallback is disabled/);
            return true;
        });
        assert.equal(f.calls.length, 0);
        assert.deepEqual(f.session.surface.nodes, before);
        assert.equal(f.engine.state(f.session).activeStart, null);
    });
}

test("session mode with fallback=self falls back to standalone current model when session admission is unavailable", async (t) => {
    const f = await world(t, { fallback: "self", admission: "missing-driver" });
    const status = await f.engine.schedulingStatus(f.agent);
    assert.equal(status.summaryInput.execution, "independent");
    f.session.append("turn/end", { turn: 1, reason: { kind: "completed" } });
    assert.ok(await f.engine.compactNow(f.agent, signal()));
    assert.deepEqual(
        f.calls.map((request) => request.model),
        ["fixture"],
    );
});

test("session mode with fallback=models falls back to the configured external model list", async (t) => {
    const f = await world(t, { fallback: "models", admission: "missing-driver" });
    const status = await f.engine.schedulingStatus(f.agent);
    assert.equal(status.summaryInput.execution, "independent");
    f.session.append("turn/end", { turn: 1, reason: { kind: "completed" } });
    assert.ok(await f.engine.compactNow(f.agent, signal()));
    assert.deepEqual(
        f.calls.map((request) => request.model),
        ["fallback"],
    );
});

test("session-only admission retains native pricing without starting a transaction", async (t) => {
    const f = await world(t, { fallback: "none", admission: "ready" });
    const seq = f.session.seq;
    const status = await f.engine.schedulingStatus(f.agent);
    assert.equal(status.summaryInput.execution, "session");
    assert.equal(f.session.seq, seq);
    assert.equal(f.engine.hasSessionSummaryWork(f.session), false);
    assert.equal(f.calls.length, 0);
});

test("default session mode completes the real Agent submission with low reasoning effort", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "fold-context-test-"));
    let f;
    t.after(async () => {
        await f?.close();
        await assertTestRoot(root);
        await rm(root, { recursive: true, force: true });
    });
    let handle;
    f = await loopFixture(root, {
        settings: { defaults: { auto: false, summaryMaxTokens: 128 }, models: [], prompts: [] },
        modelReasoning: {
            defaultEffort: "high",
            efforts: [
                { id: "low", name: "Low" },
                { id: "high", name: "High" },
            ],
        },
        responses: [
            { blocks: [{ type: "text", text: "Verified the initial evidence." }] },
            (request, world) => {
                assert.equal(request.reasoningEffort, "low");
                const active = world.engine.sessionSummaryState(handle.agent.session).active;
                return call(
                    "context_submit_summary",
                    {
                        checkpointId: active.plan.checkpointId,
                        summary:
                            "Preserve the user's objective, verified source evidence, and next unfinished implementation step.",
                    },
                    "session-only-submit",
                );
            },
        ],
    });
    handle = await f.create({ agentOptions: { provider: "test", model: "mock", maxTokens: 512 } });
    await f.followup(
        handle,
        "Preserve the original objective and supporting evidence. ".repeat(300),
    );
    assert.ok(await f.engine.compactNow(handle.agent, signal()));
    await handle.agent.whenIdle();
    assert.equal(f.summaries.length, 0);
    const events = handle.agent.session.snapshotEvents();
    assert.equal(events.filter((event) => event.type === "compaction/summary").length, 1);
    assert.equal(
        events.filter((event) => event.type === "compaction/end" && !event.data.error).length,
        1,
    );
});

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assertTestRoot, loopFixture } from "./loop-fixture.mjs";
import { withSessionCut } from "../lib/integration/session-cut.js";

async function modelSwitchFixture(t, options = {}) {
    const root = await mkdtemp(join(tmpdir(), "fold-context-test-"));
    let world;
    t.after(async () => {
        try {
            await world?.close();
        } finally {
            await assertTestRoot(root);
            await rm(root, { recursive: true, force: true });
        }
    });
    world = await loopFixture(root, {
        modelContextWindows: { small: 4096, exhausted: 128 },
        compaction: { auto: false, summaryMaxTokens: 8192 },
        summary: {
            mode: "other",
            models: [
                { provider: "test", model: "mock", reasoningEffort: "auto" },
                { provider: "test", model: "small", reasoningEffort: "auto" },
            ],
        },
        ...options,
    });
    return { world, handle: await world.create() };
}

function sessionEvents(world, session) {
    return withSessionCut(world.ctx, session, (cut) => [...cut.events.values()]);
}

function transactions(events) {
    return events.filter((event) =>
        ["compaction/start", "compaction/summary", "compaction/end"].includes(event.type),
    );
}

async function rejectModelSwitch(world, handle, model) {
    const { agent } = handle;
    const priorRequests = world.requests.length;
    agent.model.select({ provider: "test", model });
    await assert.rejects(world.followup(handle, "Continue the original task."), {
        message: /MODEL_SWITCH_COMPACTION_FAILED/,
    });
    const events = await sessionEvents(world, agent.session);
    const failure = events.findLast((event) => event.type === "turn/end");
    assert.equal(failure.data.reason.kind, "error");
    assert.equal(failure.data.reason.error.code, "MODEL_SWITCH_COMPACTION_FAILED");
    assert.equal(agent.session.requestHeader().config.model, "mock");
    assert.equal(world.requests.length, priorRequests);
    return failure.data.reason.error.message;
}

async function seedOversizedHistory(world, handle) {
    await world.followup(handle, "Historical task evidence for the next model. ".repeat(650));
    // Retain a complete recent turn so the historical input lies inside a balanced prefix.
    await world.followup(handle, "Most recent observations to retain verbatim. ".repeat(76));
}

test("switches to a small model below its input budget without summarizing", async (t) => {
    const { world, handle } = await modelSwitchFixture(t);
    await world.followup(handle, "Remember the objective.");
    handle.agent.model.select({ provider: "test", model: "small" });
    await world.followup(handle, "Continue the original task.");
    assert.deepEqual(
        world.requests.map(({ model }) => model),
        ["mock", "small"],
    );
    assert.equal(handle.agent.session.requestHeader().config.model, "small");
    assert.deepEqual(transactions(await sessionEvents(world, handle.agent.session)), []);
    assert.deepEqual(world.summaries, []);
});

test("compacts oversized history on the previous route before committing the switch", async (t) => {
    const { world, handle } = await modelSwitchFixture(t);
    const { agent } = handle;
    await seedOversizedHistory(world, handle);
    agent.model.select({ provider: "test", model: "small" });
    await world.followup(handle, "Continue the original task.");

    assert.deepEqual(
        world.requests.map(({ model }) => model),
        ["mock", "mock", "small"],
    );
    assert.deepEqual(
        world.summaries.map(({ model }) => model),
        ["mock"],
    );
    const events = await sessionEvents(world, agent.session);
    const markers = transactions(events);
    assert.deepEqual(
        markers.map(({ type }) => type),
        ["compaction/start", "compaction/summary", "compaction/end"],
    );
    const [start, summary, end] = markers;
    assert.equal(summary.data.model, "mock");
    assert.equal(end.data.error, undefined);
    assert.equal(start.data.compactionId, summary.data.compactionId);
    assert.equal(start.data.compactionId, end.data.compactionId);
    const replacement = events.find((event) => event.seq === summary.seq + 1);
    assert.equal(replacement.type, "user/message");
    assert.equal(replacement.surfaceOp.op, "replace");
    assert.equal(replacement.data.source.compactionId, start.data.compactionId);
    const switched = events.find(
        (event) => event.type === "request/header" && event.data.header.config.model === "small",
    );
    assert.ok(end.seq < switched.seq);
});

test("rejects a target whose completion reservation leaves no input budget", async (t) => {
    const { world, handle } = await modelSwitchFixture(t);
    await world.followup(handle, "Remember the objective.");
    assert.match(await rejectModelSwitch(world, handle, "exhausted"), /leaving no message budget/);
    assert.deepEqual(transactions(await sessionEvents(world, handle.agent.session)), []);
    assert.deepEqual(world.summaries, []);
});

test("closes the failed summary attempt and keeps the last used route", async (t) => {
    const { world, handle } = await modelSwitchFixture(t, { failSummary: true });
    await seedOversizedHistory(world, handle);
    assert.match(await rejectModelSwitch(world, handle, "small"), /isolated summary failure/);
    const markers = transactions(await sessionEvents(world, handle.agent.session));
    assert.deepEqual(
        markers.map(({ type }) => type),
        ["compaction/start", "compaction/end"],
    );
    const [start, end] = markers;
    assert.equal(start.data.compactionId, end.data.compactionId);
    assert.match(end.data.error, /isolated summary failure/);
});

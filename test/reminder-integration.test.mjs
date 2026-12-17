import test from "node:test";
import assert from "node:assert/strict";
import {
    createAssistantMessage,
    createToolResultMessage,
    createUserMessage,
    markAgentLoopRequest,
} from "@deepseek-ai/dsh-llm";
import { ALLOCATION_SOURCE } from "../lib/domain/numbering.js";
import { inlineReleaseContent } from "../lib/domain/protocol.js";
import { fixture } from "./fixture.mjs";

const signal = () => new AbortController().signal;
const stateOf = (f) => f.engine.state(f.session);
const preview = (f) =>
    f.withSessionQuery(f.session, () => f.engine.releaseReminder(f.agent, signal()));
const netToolTokens = (f, seq, id) => {
    const visible = f.meter.measure(f.session).nodes.find((node) => node.seq === seq);
    const original = f.session.eventAt(seq).data.message;
    const placeholder = { ...original, content: inlineReleaseContent(id) };
    return visible.tokens - f.meter.estimateMessage(placeholder);
};
const body = (label = "Consumed evidence") => `${label} `.repeat(4000);
const textOf = (message) => message.content.map((block) => block.text ?? "").join("");
const nextStep = (f) =>
    f.session.snapshotEvents().filter((event) => event.type === "step/start").length + 1;
const entryFor = (f, id) => stateOf(f).entries.find((entry) => entry.id === id);
const noticeOf = (decision) => {
    const notices = decision.messages.filter(
        (message) => message.source.kind === ALLOCATION_SOURCE,
    );
    assert.equal(notices.length, 1);
    return notices[0];
};
const valueOf = (outcome) => {
    assert.equal(outcome.isError, false);
    return JSON.parse(
        outcome.content
            .filter((block) => block.type === "text")
            .map((block) => block.text)
            .join(""),
    );
};

function beginAssistantStep(f, content) {
    const step = nextStep(f);
    f.advanceSteps(step);
    f.session.append("step/start", { turn: 1, step });
    f.session.append(
        "assistant/message",
        {
            turn: 1,
            step,
            message: createAssistantMessage({
                source: { provider: "test", model: "fixture" },
                content,
            }),
            stream: [],
        },
        { surfaceOp: "append" },
    );
    return step;
}

function businessStep(f) {
    const step = beginAssistantStep(f, [
        { type: "text", text: "The next piece of work is complete." },
    ]);
    f.session.append("step/end", { turn: 1, step });
}

function businessSteps(f, count) {
    for (let index = 0; index < count; index += 1) businessStep(f);
}

function transcriptToolStep(f, tools, text) {
    const calls = tools.map((name, index) => ({
        type: "tool-call",
        id: `transcript-${f.session.seq}-${index}`,
        name,
        arguments: "{}",
    }));
    const step = beginAssistantStep(f, [...(text ? [{ type: "text", text }] : []), ...calls]);
    for (const call of calls) {
        f.session.append("tool/call", {
            turn: 1,
            step,
            callId: call.id,
            name: call.name,
            arguments: call.arguments,
        });
        f.session.append(
            "tool/result",
            {
                turn: 1,
                step,
                message: createToolResultMessage({
                    callId: call.id,
                    content: [{ type: "text", text: "Finished." }],
                    isError: false,
                }),
            },
            { surfaceOp: "append" },
        );
    }
    f.session.append("step/end", { turn: 1, step });
}

function propose(f, messages = [], abortSignal = signal(), decision) {
    return f.ctx.waterfall(
        "agent/pre-step",
        {
            agent: f.agent,
            messages,
            turn: 1,
            step: nextStep(f),
            signal: abortSignal,
            modelSelection: { provider: "test", model: "fixture" },
        },
        async () => decision ?? { kind: "enter", messages, startsRequestSeries: true },
    );
}

async function commit(f, decision, reply = false) {
    const step = nextStep(f);
    f.advanceSteps(step);
    f.session.append("step/start", { turn: 1, step });
    await f.ctx.waterfall(
        "agent/request",
        { agent: f.agent, turn: 1, step, signal: new AbortController().signal },
        async () => ({ provider: "test", model: "fixture" }),
    );
    for (const message of decision.messages) {
        f.session.append("user/message", message, { surfaceOp: "append" });
    }
    if (reply) {
        f.session.append(
            "assistant/message",
            {
                turn: 1,
                step,
                message: createAssistantMessage({
                    source: { provider: "test", model: "fixture" },
                    content: [{ type: "text", text: "The next piece of work is complete." }],
                }),
                stream: [],
            },
            { surfaceOp: "append" },
        );
    }
    f.session.append("step/end", { turn: 1, step });
}

function readyEvidence(f, label) {
    const event = f.toolRound("read", body(label));
    businessSteps(f, 2);
    return { event, id: f.idFor(event) };
}

test("reminder uses the same net savings and cache impact as its release plan", async (t) => {
    const f = await fixture({
        compaction: { auto: false, targetTokens: 100000, cacheReadRatio: 0.1 },
        scheduling: { attentionBalance: 0 },
    });
    t.after(f.close);
    f.session.append("turn/start", { turn: 1 });
    f.appendUser("Investigate the archive.");
    const result = f.toolRound("read_archive", "Evidence. ".repeat(2000));
    const id = f.idFor(result);
    f.appendUser("Keep this working context. ".repeat(1500));
    businessSteps(f, 2);
    const promptTokens = f.meter.measure(f.session).totalTokens;
    f.ctx.waterfall(
        "llm/stream",
        markAgentLoopRequest({
            ...f.session.requestHeader().config,
            sessionId: f.session.id,
            messages: f.session.deriveMessages(),
        }),
        () => (async function* () {})(),
    );
    const step = nextStep(f);
    f.session.append("step/start", { turn: 1, step });
    f.session.append(
        "assistant/message",
        {
            turn: 1,
            step,
            stream: [],
            message: createAssistantMessage({
                source: { provider: "test", model: "fixture" },
                content: [{ type: "text", text: "Measured the cold input." }],
            }),
            usage: {
                inputTokens: promptTokens,
                outputTokens: 1,
                cacheReadTokens: 0,
                cacheWriteTokens: 0,
            },
        },
        { surfaceOp: "append" },
    );
    f.session.append("step/end", { turn: 1, step });
    f.advanceSteps(step);
    const revision = f.session.seq;
    const reminder = await preview(f);
    assert.equal(f.session.seq, revision);
    assert.equal(entryFor(f, id).status, "available");
    assert.equal(reminder.shouldEmit, true);
    assert.equal(reminder.reason, "eligible_backlog");
    const [anchor] = reminder.anchors;
    assert.equal(anchor.id, id);
    assert.ok(anchor.tokens > 0 && anchor.tokens < f.meter.estimateMessage(result.data.message));

    const marked = await f.invoke("context_release", { ids: [id], reason: "Consumed." });
    assert.equal(marked.isError, false);
    const { releaseBatch } = await f.engine.schedulingStatus(f.agent);
    assert.equal(releaseBatch.reason, "economical_release");
    assert.equal(releaseBatch.savingTokens, anchor.tokens);
    assert.equal(releaseBatch.lostCacheHitTokens, 0);
});

test("a tool-covering checkpoint rearms reminders and survives cold replay", async (t) => {
    const f = await fixture();
    t.after(f.close);
    readyEvidence(f, "Old evidence");
    const decision = await propose(f);
    await commit(f, decision, true);
    assert.equal((await preview(f)).shouldEmit, false);
    assert.ok(await f.engine.compactNow(f.agent, signal()));
    const summarySeq = stateOf(f).lastSummary.seq;
    readyEvidence(f, "New evidence");
    const before = JSON.stringify(stateOf(f));
    const plan = await preview(f);
    assert.equal(plan.shouldEmit, true);
    assert.equal(plan.nextState.lastSummarySeq, summarySeq);
    assert.equal(plan.nextState.ignores, 0);
    assert.equal(stateOf(f).lastReleaseProgressSeq, 0);
    assert.equal(JSON.stringify(stateOf(f)), before, "preview must not persist rearming");
    await commit(f, await propose(f));
    assert.equal(stateOf(f).reminderState.lastSummarySeq, summarySeq);
    const fresh = await fixture();
    t.after(fresh.close);
    const replay = await fresh.restoreSession(
        f.session.id,
        JSON.parse(JSON.stringify(f.session.snapshotEvents())),
        f.session.header,
    );
    const cold = { ...fresh, session: replay, agent: { ...fresh.agent, session: replay } };
    assert.deepEqual(stateOf(cold), stateOf(f));
    assert.equal((await preview(cold)).shouldEmit, false);
});

test("a failed checkpoint cannot rearm a suppressed reminder", async (t) => {
    const f = await fixture({
        onStream() {
            throw new Error("summary unavailable");
        },
    });
    t.after(f.close);
    readyEvidence(f);
    await commit(f, await propose(f), true);
    const previous = stateOf(f).reminderState;
    await assert.rejects(f.engine.compactNow(f.agent, signal()), (error) => {
        assert.match(error.cause?.message ?? "", /summary unavailable/);
        return true;
    });
    assert.equal(stateOf(f).lastSummary, null);
    assert.deepEqual(stateOf(f).reminderState, previous);
    assert.equal((await preview(f)).shouldEmit, false);
});

test("candidate age counts completed business steps, not unfinished work", async (t) => {
    const f = await fixture();
    t.after(f.close);
    const event = f.toolRound("read", body());
    const id = f.idFor(event);
    assert.equal(entryFor(f, id).admittedAtBusinessStep, 1);
    assert.equal((await preview(f)).shouldEmit, false);
    const step = beginAssistantStep(f, [{ type: "text", text: "Work in progress" }]);
    assert.equal(stateOf(f).businessSteps, 1);
    assert.equal((await preview(f)).shouldEmit, false);
    f.session.append("step/end", { turn: 1, step });
    const plan = await preview(f);
    assert.equal(plan.shouldEmit, true);
    assert.equal(plan.ids[0], id);
    assert.equal(plan.totalCandidateTokens, netToolTokens(f, event.seq, id));
});

test("management calls and empty replies never age evidence; mixed business calls count once", async (t) => {
    const f = await fixture();
    t.after(f.close);
    const event = f.toolRound("read", body());
    const id = f.idFor(event);
    for (let i = 0; i < 3; i++) {
        valueOf(await f.invoke("context_status", { ids: [id] }));
        valueOf(await f.invoke("context_expand", { id, limit: 30 }));
        assert.equal(
            valueOf(
                await f.invoke("context_release", { ids: ["t999999"], reason: "Unknown target" }),
            ).accepted,
            false,
        );
    }
    transcriptToolStep(
        f,
        [
            "context_status",
            "context_expand",
            "context_release",
            "context_search",
            "context_compact",
        ],
        "Only context management.",
    );
    assert.equal(stateOf(f).businessSteps, 1);
    assert.equal((await preview(f)).shouldEmit, false);
    transcriptToolStep(f, ["context_status", "read", "grep"], "Business work.");
    assert.equal(stateOf(f).businessSteps, 2);
    const step = beginAssistantStep(f, [{ type: "text", text: " \n " }]);
    f.session.append("step/end", { turn: 1, step });
    assert.equal(stateOf(f).businessSteps, 2);
});

test("previews and proposals remain pure until admission, then cooldown suppresses immediate repeats", async (t) => {
    const f = await fixture();
    t.after(f.close);
    readyEvidence(f);
    const before = JSON.stringify(stateOf(f));
    const seq = f.session.seq;
    const first = await preview(f);
    assert.equal(first.shouldEmit, true);
    let decision;
    for (let i = 0; i < 4; i++) {
        assert.deepEqual(await preview(f), first);
        decision = await propose(f);
        assert.deepEqual(noticeOf(decision).source.releaseReminderState, first.nextState);
        assert.equal(JSON.stringify(stateOf(f)), before);
        assert.equal(f.session.seq, seq);
    }
    await commit(f, decision);
    assert.deepEqual(stateOf(f).reminderState, first.nextState);
    assert.equal((await preview(f)).shouldEmit, false);
    assert.equal((await preview(f)).reason, "unchanged");
});

test("small backlog never becomes reminder-worthy merely by aging", async (t) => {
    const f = await fixture();
    t.after(f.close);
    const event = f.toolRound("read", "Small consumed evidence. ".repeat(20));
    businessSteps(f, 4);
    const first = await preview(f);
    assert.equal(first.shouldEmit, false);
    assert.equal(first.reason, "no_candidates");
    const id = f.idFor(event);
    for (let i = 0; i < 3; i++) valueOf(await f.invoke("context_status", { ids: [id] }));
    businessSteps(f, 10);
    assert.equal((await preview(f)).shouldEmit, false);
    assert.equal(stateOf(f).reminderState.lastEmittedStep, null);
});

test("reminder admission never authorizes release or a summary", async (t) => {
    const f = await fixture({ compaction: { auto: false } });
    t.after(f.close);
    const { event, id } = readyEvidence(f);
    await commit(f, await propose(f));
    const seq = f.session.seq;
    const nodes = [...f.session.surface.nodes];
    assert.equal(await f.engine.compactIfNeeded(f.agent, "pressure", signal()), null);
    assert.equal(f.session.seq, seq);
    assert.deepEqual(f.session.surface.nodes, nodes);
    assert.equal(entryFor(f, id).status, "available");
    assert.equal(stateOf(f).lastReleaseProgressSeq, 0);
    assert.equal(stateOf(f).lastSummary, null);
    assert.equal(stateOf(f).summaryRequests.length, 0);
    assert.deepEqual(f.session.deriveEventMessage(event).content, event.data.message.content);
    assert.equal(f.calls.length, 0);
});

test("queued release leaves candidate pool; recovery does not reauthorize it", async (t) => {
    const f = await fixture({ compaction: { auto: false } });
    t.after(f.close);
    const old = f.toolRound("read", body("First evidence"));
    const kept = f.toolRound("grep", body("Keep evidence"));
    businessSteps(f, 2);
    const id = f.idFor(old);
    const keptId = f.idFor(kept);
    assert.equal(
        valueOf(await f.invoke("context_release", { ids: [id], reason: "Findings preserved" }))
            .accepted,
        true,
    );
    assert.equal(entryFor(f, id).status, "queued");
    assert.deepEqual((await preview(f)).ids, [keptId]);
    const progress = stateOf(f).lastReleaseProgressSeq;
    valueOf(await f.invoke("context_release", { ids: [id], reason: "Repeated request" }));
    valueOf(await f.invoke("context_release", { ids: ["t999999"], reason: "Unknown target" }));
    valueOf(await f.invoke("context_compact", { reason: "Checkpoint request" }));
    assert.equal(stateOf(f).lastReleaseProgressSeq, progress);
    assert.equal(valueOf(await f.invoke("context_expand", { id, limit: 30 })).status, "found");
    assert.deepEqual((await preview(f)).ids, [keptId]);
    assert.equal(entryFor(f, keptId).status, "available");
});

for (const compaction of [
    { targetTokens: 1000 },
    {
        targetTokens: 100000,
        modelPolicies: [{ provider: "test", model: "fixture", targetTokens: 1000 }],
    },
])
    test("pressure reminders follow effective soft target including model override", async (t) => {
        const f = await fixture({ compaction });
        t.after(f.close);
        f.toolRound("read", "Reviewable evidence. ".repeat(350));
        businessSteps(f, 2);
        const plan = await preview(f);
        assert.equal(plan.thresholdTokens, 1000);
        assert.equal(plan.shouldEmit, true);
        assert.equal(plan.reason, "high_pressure");
        await commit(f, await propose(f));
        assert.equal((await preview(f)).shouldEmit, false);
    });

test("unknown or invalid capacity does not invent pressure urgency", async (t) => {
    const f = await fixture();
    t.after(f.close);
    f.toolRound("read", "Small evidence. ".repeat(30));
    businessSteps(f, 4);
    for (const context of [
        undefined,
        {},
        { contextWindow: 0 },
        { contextWindow: NaN },
        { contextWindow: Infinity },
        { contextWindow: -1 },
        { contextWindow: 1.5 },
    ]) {
        f.llm.resolveModelInfo = async () => ({
            context,
            defaultMaxTokens: 1024,
            inputModalities: ["text"],
        });
        const plan = await preview(f);
        assert.equal(plan.thresholdTokens, null);
        assert.equal(plan.shouldEmit, false);
        assert.equal(plan.pressureBand, 0);
    }
});

test("candidate estimates use pruned visible body, not archived original", async (t) => {
    const f = await fixture({ pruner: {} });
    t.after(f.close);
    const original = "HEAD\n" + "ORIGINAL_MIDDLE_EVIDENCE ".repeat(4000) + "\nTAIL";
    const event = f.toolRound("read", original);
    businessSteps(f, 2);
    const before = await preview(f);
    assert.equal(before.shouldEmit, true);
    assert.equal(f.ctx.toolResultPruner.pruneSession(f.session).pruned.length, 1);
    const entry = entryFor(f, f.idFor(event));
    const net = netToolTokens(f, entry.currentSeq, entry.id);
    const after = await preview(f);
    assert.equal(after.totalCandidateTokens, net);
    assert.ok(after.totalCandidateTokens < before.totalCandidateTokens);
    assert.equal(f.session.eventAt(event.seq).data.message.content[0].text, original);
    assert.equal(entry.status, "available");
});

test("rejected, empty and cancelled admissions cannot persist a proposal", async (t) => {
    const f = await fixture();
    t.after(f.close);
    readyEvidence(f);
    assert.equal((await preview(f)).shouldEmit, true);
    const user = createUserMessage({
        source: { kind: "user" },
        content: [{ type: "text", text: "Continue" }],
    });
    const before = JSON.stringify(stateOf(f));
    const seq = f.session.seq;
    const reject = { kind: "reject" };
    const empty = { kind: "enter", messages: [] };
    assert.equal(await propose(f, [user], signal(), reject), reject);
    assert.equal(await propose(f, [user], signal(), empty), empty);
    await assert.rejects(propose(f, [user], AbortSignal.abort()), { name: "AbortError" });
    const controller = new AbortController();
    const resolve = f.llm.resolveModelInfo;
    f.llm.resolveModelInfo = async (...args) => {
        const info = await resolve(...args);
        controller.abort();
        return info;
    };
    await assert.rejects(propose(f, [user], controller.signal), { name: "AbortError" });
    assert.equal(f.session.seq, seq);
    assert.equal(JSON.stringify(stateOf(f)), before);
});

test("notices contain bounded typed IDs with calibrated sizes and concise system-reminder guidance", async (t) => {
    const f = await fixture();
    t.after(f.close);
    const marker = "PREVIEW_SUFFIX";
    const original = "p".repeat(80) + marker + " remaining evidence".repeat(1000);
    const events = Array.from({ length: 7 }, () => f.toolRound("read", original));
    businessSteps(f, 2);
    const before = JSON.stringify(stateOf(f));
    const plan = await preview(f);
    assert.equal(plan.shouldEmit, true);
    assert.equal(plan.ids.length, 5);
    assert.equal(plan.anchors.length, 5);
    assert.equal(
        plan.totalCandidateTokens,
        events.reduce((sum, event) => sum + netToolTokens(f, event.seq, f.idFor(event)), 0),
    );
    const text = textOf(noticeOf(await propose(f)));
    assert.equal(text.includes(marker), false);
    assert.ok(text.length < 600);
    assert.match(text, /^<system-reminder>\ntry_release: /);
    for (const anchor of plan.anchors) {
        assert.match(text, new RegExp(`${anchor.id}\\(read \\d+\\.\\dk\\)`));
    }
    assert.doesNotMatch(text, /optional review|skip if unsure/i);
    assert.equal(JSON.stringify(stateOf(f)), before);
});

test("disabled reminders emit no notice and neither establish cooldown nor release evidence", async (t) => {
    const f = await fixture({ reminders: { enabled: false } });
    t.after(f.close);
    const { id } = readyEvidence(f);
    assert.equal((await preview(f)).reason, "disabled");
    const decision = await propose(f);
    assert.equal(
        decision.messages.some((m) => m.source.kind === ALLOCATION_SOURCE),
        false,
    );
    await commit(f, decision, true);
    assert.equal(stateOf(f).reminderState.lastEmittedStep, null);
    assert.equal(entryFor(f, id).status, "available");
    assert.equal(f.calls.length, 0);
});

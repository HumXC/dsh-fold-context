import test from "node:test";
import assert from "node:assert/strict";
import { interruptedTurnClosers } from "@deepseek-ai/dsh-session";
import {
    createAssistantMessage,
    createToolResultMessage,
    createUserMessage,
} from "@deepseek-ai/dsh-llm";
import { fixture } from "./fixture.mjs";
import { commitForcedReleases } from "./release-batch-fixture.mjs";
import { ALLOCATION_SOURCE } from "../lib/domain/numbering.js";
import { ledgerProjection } from "../lib/domain/ledger.js";

const signal = () => new AbortController().signal;
const user = (text) =>
    createUserMessage({ source: { kind: "user" }, content: [{ type: "text", text }] });
const slots = (f) => f.engine.state(f.session).numbering.slots;
async function propose(
    f,
    messages,
    step = 1,
    base = { kind: "enter", messages, startsRequestSeries: true },
) {
    return f.ctx.waterfall(
        "agent/pre-step",
        {
            agent: f.agent,
            messages,
            turn: 1,
            step,
            signal: signal(),
            modelSelection: { provider: "test", model: "fixture" },
        },
        async () => base,
    );
}
async function commit(f, decision, step = 1) {
    f.advanceSteps(step);
    f.session.append("step/start", { turn: 1, step });
    await f.ctx.waterfall(
        "agent/request",
        { agent: f.agent, turn: 1, step, signal: signal() },
        async () => ({ provider: "test", model: "fixture" }),
    );
    for (const message of decision.messages)
        f.session.append("user/message", message, { surfaceOp: "append" });
}
function appendAssistant(f, content, step = 1, interrupted = false) {
    return f.session.append(
        "assistant/message",
        {
            turn: 1,
            step,
            message: createAssistantMessage({
                source: { provider: "test", model: "fixture" },
                content,
            }),
            stream: [],
            ...(interrupted ? { interrupted: true } : {}),
        },
        { surfaceOp: "append" },
    );
}
function appendResult(f, callId, call, step = 1) {
    return f.session.append(
        "tool/result",
        {
            turn: 1,
            step,
            message: createToolResultMessage({
                callId,
                content: [{ type: "text", text: "Result ".repeat(1000) }],
                isError: false,
            }),
        },
        { surfaceOp: "append", sourceEventSeqs: [call.seq] },
    );
}

test("cancellation before admission appends nothing and consumes no allocation", async (t) => {
    const f = await fixture();
    t.after(f.close);
    const input = user("Cancelled before admission");
    const before = f.session.seq;
    await assert.rejects(
        f.ctx.waterfall(
            "agent/pre-step",
            {
                agent: f.agent,
                messages: [input],
                turn: 1,
                step: 1,
                signal: AbortSignal.abort(),
                modelSelection: { provider: "test", model: "fixture" },
            },
            async () => ({ kind: "enter", messages: [input] }),
        ),
        { name: "AbortError" },
    );
    assert.equal(f.session.seq, before);
    assert.equal(f.engine.state(f.session).numbering.nextNumber, 1);
});

test("official summary removes live bindings while retaining original typed IDs", async (t) => {
    const f = await fixture();
    t.after(f.close);
    const input = f.appendUser("Important goal ".repeat(1000));
    const result = f.toolRound("read", "Old evidence ".repeat(1000));
    f.toolRound("grep", "Recent evidence ".repeat(1000));
    const originalIds = slots(f).map((slot) => slot.id);
    f.appendUser("Latest tail");
    const checkpoint = await f.engine.compactNow(f.agent, signal());
    assert.ok(checkpoint);
    const numbering = f.engine.state(f.session).numbering;
    assert.deepEqual(
        numbering.slots.slice(0, originalIds.length).map((slot) => slot.id),
        originalIds,
    );
    for (const event of [input, result]) {
        const slot = numbering.slots.find((slot) => slot.sourceSeq === event.seq);
        assert.equal(slot.status, "summarized");
        assert.equal(slot.currentSeq, null);
    }
    assert.equal(
        numbering.slots.some((slot) => slot.sourceSeq === checkpoint.summarySeq),
        false,
    );
    assert.equal(
        f.session.eventAt(result.seq).data.message.content[0].text,
        "Old evidence ".repeat(1000),
    );
});

test("filtered later-step input stays empty and cannot manufacture a request", async (t) => {
    const f = await fixture();
    t.after(f.close);
    f.appendUser("A completed earlier step");
    f.toolRound("read", "Earlier evidence");
    const before = f.session.seq;
    const nextNumber = f.engine.state(f.session).numbering.nextNumber;
    const accepted = { kind: "enter", messages: [], startsRequestSeries: true };
    const result = await propose(f, [user("Filtered next-step input")], 2, accepted);
    assert.equal(result, accepted);
    assert.deepEqual(result.messages, []);
    assert.equal(f.session.seq, before);
    assert.equal(f.engine.state(f.session).numbering.nextNumber, nextNumber);
});

test("admission preserves raw bodies and replays identically without synthetic allocation notices", async (t) => {
    const f = await fixture();
    t.after(f.close);
    const input = user("Original user body");
    const first = await propose(f, [input]);
    assert.equal(f.engine.state(f.session).numbering.nextNumber, 1);
    assert.equal(first.startsRequestSeries, true);
    assert.equal(first.messages.length, 1);
    assert.equal(first.messages[0], input);
    assert.deepEqual(input.content, [{ type: "text", text: "Original user body" }]);
    await commit(f, first);
    const result = appendAssistant(f, [{ type: "text", text: "Unmodified generated reply" }]);
    const bytes = JSON.stringify(result.data);
    assert.deepEqual(
        slots(f).map((slot) => [slot.id, slot.role, slot.status]),
        [
            ["u1", "user", "bound"],
            ["m1", "assistant", "bound"],
        ],
    );
    assert.deepEqual(
        f.session.deriveMessages().find((message) => message.id === input.id).content,
        input.content,
    );
    f.session.append("step/end", { turn: 1, step: 1 });
    assert.equal(JSON.stringify(f.session.eventAt(result.seq).data), bytes);
    const replay = await f.restoreSession(
        f.session.id,
        f.session.snapshotEvents(),
        f.session.header,
    );
    assert.deepEqual(f.engine.state(replay).numbering, f.engine.state(f.session).numbering);
});

test("rejected and empty initial steps append no declaration or reservation", async (t) => {
    const f = await fixture();
    t.after(f.close);
    const before = f.session.seq;
    assert.deepEqual(await propose(f, [user("Rejected")], 1, { kind: "reject" }), {
        kind: "reject",
    });
    assert.deepEqual((await propose(f, [])).messages, []);
    await f.ctx.systemPrompt.assemble({ scope: f.agent });
    await f.ctx.systemPrompt.assemble({ scope: f.agent });
    assert.equal(f.session.seq, before);
    assert.equal(f.engine.state(f.session).numbering.nextNumber, 1);
});

test("ordinary inputs alone consume typed u* IDs while runtime-context snapshots stay unnumbered", async (t) => {
    const f = await fixture();
    t.after(f.close);
    const snapshot = createUserMessage({
        source: {
            kind: "runtime-context",
            form: "snapshot",
            sections: [{ name: "other-plugin", text: "existing contribution" }],
        },
        content: [{ type: "text", text: "Existing runtime context" }],
    });
    const messages = [user("First"), snapshot, user("Second")];
    const decision = await propose(f, messages);
    assert.deepEqual(decision.messages, messages);
    await commit(f, decision);
    assert.deepEqual(
        slots(f).map((slot) => slot.id),
        ["u1", "u2"],
    );
    assert.equal(
        slots(f).some((slot) => slot.messageId === snapshot.id),
        false,
    );
});

test("grouped tool results reserve in call order and bind by provenance despite reversed completion", async (t) => {
    const f = await fixture();
    t.after(f.close);
    await commit(f, await propose(f, [user("Run two tools")]));
    const owner = appendAssistant(f, [
        { type: "tool-call", id: "alpha", name: "read", arguments: "{}" },
        { type: "tool-call", id: "beta", name: "grep", arguments: "{}" },
    ]);
    assert.deepEqual(
        slots(f)
            .slice(2)
            .map((slot) => [slot.id, slot.callId, slot.status, slot.reservationSeq]),
        [
            ["t1", "alpha", "reserved", owner.seq],
            ["t2", "beta", "reserved", owner.seq],
        ],
    );
    const alpha = f.session.append("tool/call", {
        turn: 1,
        step: 1,
        callId: "alpha",
        name: "read",
        arguments: "{}",
    });
    const beta = f.session.append("tool/call", {
        turn: 1,
        step: 1,
        callId: "beta",
        name: "grep",
        arguments: "{}",
    });
    const b = appendResult(f, "beta", beta);
    const a = appendResult(f, "alpha", alpha);
    assert.equal(f.idFor(a), "t1");
    assert.equal(f.idFor(b), "t2");
    assert.deepEqual(
        slots(f)
            .slice(2)
            .map((slot) => slot.status),
        ["bound", "bound"],
    );
    assert.equal(f.engine.state(f.session).numbering.nextNumber, 5);
    f.session.append("step/end", { turn: 1, step: 1 });
    assert.equal(f.session.eventAt(a.seq).data.message.content[0].text, "Result ".repeat(1000));
    await f.invoke("context_release", { ids: ["t1"], reason: "Consumed" });
    assert.ok(await f.engine.compactNow(f.agent, signal()));
    assert.equal(
        f.engine.state(f.session).entries.find((entry) => entry.id === "t1").status,
        "released",
    );
    const records = f.calls[0].messages.flatMap((message) =>
        message.content
            .filter((block) => block.type === "text" && block.text.startsWith("{"))
            .map((block) => JSON.parse(block.text)),
    );
    assert.equal(
        records.some((record) => record.callId === "alpha"),
        false,
    );
    assert.ok(
        records.some(
            (record) =>
                record.callId === "beta" &&
                record.role === "tool" &&
                record.text === "Result ".repeat(1000),
        ),
    );
    assert.deepEqual(
        records.filter((record) => record.type === "tool-call").map((record) => record.callId),
        ["beta"],
    );
});

test("recovery closers bind both started and unstarted tool reservations", async (t) => {
    const f = await fixture();
    t.after(f.close);
    f.session.append("turn/start", { turn: 1 });
    await commit(f, await propose(f, [user("Recover pending tools")]));
    appendAssistant(f, [
        { type: "tool-call", id: "started", name: "read", arguments: "{}" },
        { type: "tool-call", id: "unstarted", name: "grep", arguments: "{}" },
    ]);
    f.session.append("tool/call", {
        turn: 1,
        step: 1,
        callId: "started",
        name: "read",
        arguments: "{}",
    });
    const log = f.session.snapshotEvents();
    const closers = interruptedTurnClosers(log);
    const restored = f.engine.state(
        await f.restoreSession(f.session.id, [...log, ...closers], f.session.header),
    );
    assert.deepEqual(
        restored.numbering.slots.slice(2).map((slot) => [slot.id, slot.callId, slot.status]),
        [
            ["t1", "started", "bound"],
            ["t2", "unstarted", "bound"],
        ],
    );
    assert.deepEqual(
        restored.entries
            .filter((entry) => entry.role === "tool")
            .map((entry) => [entry.id, entry.tool]),
        [
            ["t1", "read"],
            ["t2", "grep"],
        ],
    );
    assert.deepEqual(
        closers
            .filter((event) => event.type === "tool/result")
            .map((event) => event.data.error.code),
        ["TOOL_OUTCOME_UNKNOWN", "TOOL_NOT_STARTED"],
    );
    assert.equal(restored.numbering.nextNumber, 5);
});

test("resume and fork abandon orphan tool reservations without recycling IDs", async (t) => {
    const f = await fixture();
    t.after(f.close);
    await commit(f, await propose(f, [user("Orphan tool reservation")]));
    appendAssistant(f, [{ type: "tool-call", id: "pending", name: "read", arguments: "{}" }]);
    const log = f.session.snapshotEvents();
    for (const header of [
        f.session.header,
        { ...f.session.header, id: "numbering-fork", isSeeded: true, parentSession: f.session.id },
    ]) {
        const recovered = await f.restoreSession(
            header.id,
            log,
            header,
            header.isSeeded ? log.length : 0,
        );
        const numbering = f.engine.state(recovered).numbering;
        assert.equal(numbering.slots[2].id, "t1");
        assert.equal(numbering.slots[2].status, "abandoned");
        assert.equal(numbering.nextNumber, 4);
    }
    assert.equal(slots(f)[2].status, "reserved");
});

test("conversation IDs reject a mixed batch while typed tool IDs are individually releasable", async (t) => {
    const f = await fixture();
    t.after(f.close);
    const first = f.appendUser("Consumed user input ".repeat(1000));
    const result = f.toolRound("read", "Evidence ".repeat(1000));
    const userId = f.idFor(first);
    const toolId = f.idFor(result);
    const protocolId = slots(f).find((slot) => slot.role === "assistant").id;
    for (const protectedId of [protocolId, userId]) {
        const rejected = await f.invoke("context_release", {
            ids: [protectedId, toolId],
            reason: "Consumed bodies",
        });
        assert.equal(rejected.isError, false);
        assert.equal(rejected.value.accepted, false);
        assert.deepEqual(rejected.value.unsupported, [protectedId]);
        assert.equal(
            f.engine.state(f.session).entries.find((entry) => entry.id === toolId).status,
            "available",
        );
    }
    const status = await f.invoke("context_status", { ids: [userId] });
    assert.equal(status.value.numbers[0].role, "user");
    assert.equal(status.value.numbers[0].releasable, false);
    assert.equal(
        (
            await f.invoke("context_release", {
                ids: [toolId],
                reason: "Consumed tool output",
            })
        ).value.accepted,
        true,
    );
    await commitForcedReleases(f);
    assert.equal(
        f.engine.state(f.session).entries.find((entry) => entry.id === toolId).status,
        "released",
    );
    assert.equal(
        f.engine.state(f.session).entries.find((entry) => entry.id === userId).status,
        "available",
    );
    assert.ok(f.session.surface.nodes.includes(first.seq));
    assert.deepEqual(f.session.eventAt(first.seq).data.content, first.data.content);
    for (const invalidId of ["3", "§T3§", "3R", "t0", 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
        assert.equal(
            (await f.invoke("context_release", { ids: [invalidId], reason: "Invalid identifier" }))
                .isError,
            true,
        );
    }
});

test("numbering state is JSON, bounded through status, and independent between sessions", async (t) => {
    const f = await fixture();
    t.after(f.close);
    await commit(f, await propose(f, [user("Deterministic log")]));
    appendAssistant(f, [{ type: "text", text: "Output" }]);
    const other = await f.createSession();
    assert.equal(f.engine.state(other).numbering.nextNumber, 1);
    assert.deepEqual(f.engine.state(other).numbering.slots, []);
    assert.equal(
        f.session
            .snapshotEvents()
            .some(
                (event) =>
                    event.type === "user/message" && event.data.source.kind === ALLOCATION_SOURCE,
            ),
        false,
    );
    let state = ledgerProjection.init(f.session.header, 0);
    for (const event of f.session.snapshotEvents()) state = ledgerProjection.apply(state, event);
    assert.deepEqual(state, f.engine.state(f.session));
    assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
    assert.equal(ledgerProjection.stateSchema.safeParse(state).success, true);
    f.session.append("step/end", { turn: 1, step: 1 });
    const view = await f.invoke("context_status", { limit: 1 });
    assert.equal(view.value.numbers.length, 1);
    assert.ok(view.value.numbersOmitted > 0);
});

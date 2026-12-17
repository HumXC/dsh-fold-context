import test from "node:test";
import assert from "node:assert/strict";
import { loopFixture, call } from "./loop-fixture.mjs";
import { temporaryRoot } from "./attachment-fixture.mjs";
import { summaryRecords } from "./summary-records.mjs";

test("inline <ctx-ref> tags stay out of persisted events and summaries while literal business text remains exact", async (t) => {
    let world;
    // Drain the session before temporaryRoot removes its backing directory.
    t.after(() => world?.close());
    const root = await temporaryRoot(t);
    const business = 'const archivedId = "<ctx-ref id=\\"t99\\"/>"; keep this exact code.\n'.repeat(
        900,
    );
    const input = 'Keep the literal <ctx-ref id="u99"/> in the project requirements.\n'.repeat(700);
    let assistant;
    let assistantBytes;
    let checked = false;
    world = await loopFixture(root, {
        compaction: { targetTokens: 64, cacheReadRatio: 1 },
        tools: { probe_read: () => business },
        responses: [
            call("probe_read"),
            (request, current) => {
                const session = current.sessions.list()[0];
                const state = current.engine.state(session);
                const slot = state.numbering.slots.find(
                    (item) => item.role === "tool" && item.tool === "probe_read",
                );
                const original = session.eventAt(slot.sourceSeq).data.message;
                const result = request.messages.find((message) => message.id === original.id);
                assert.deepEqual(result.content, [
                    { type: "text", text: business },
                    { type: "text", text: `<ctx-ref id="${slot.id}"/>` },
                ]);
                assert.deepEqual(result.source, original.source);
                assert.deepEqual(original.content, [{ type: "text", text: business }]);
                const userSlot = state.numbering.slots.find((item) => item.role === "user");
                assert.deepEqual(
                    request.messages.find((message) => message.source.kind === "user").content,
                    [
                        { type: "text", text: input },
                        { type: "text", text: `<ctx-ref id="${userSlot.id}"/>` },
                    ],
                );
                assert.equal(
                    request.messages.some(
                        (message) => message.source.kind === "fold-context-allocation",
                    ),
                    false,
                );
                const asstSlot = state.numbering.slots.find((item) => item.role === "assistant");
                assistant = session.eventAt(asstSlot.sourceSeq);
                assistantBytes = JSON.stringify(assistant.data);
                return {
                    blocks: [
                        { type: "text", text: "The business code and requirements are recorded." },
                    ],
                };
            },
            call("context_compact", {
                reason: "Retain the business code and project requirements.",
            }),
            (_request, current) => {
                assert.equal(current.summaries.length, 1);
                const records = summaryRecords(current.summaries[0].messages);
                assert.ok(records.some((record) => record.text === business));
                assert.ok(records.some((record) => record.text === input));
                const session = current.sessions.list()[0];
                assert.equal(JSON.stringify(session.eventAt(assistant.seq).data), assistantBytes);
                checked = true;
                return { blocks: [{ type: "text", text: "Checkpoint complete." }] };
            },
        ],
    });
    const handle = await world.create();
    await world.followup(handle, input);
    assert.equal(world.summaries.length, 0);
    // The completed business frames become eligible once the next turn protects its own input.
    await world.followup(
        handle,
        "Checkpoint the completed work and continue with the retained requirements.",
    );
    assert.equal(checked, true);
});

import test from "node:test";
import assert from "node:assert/strict";
import { ID_PATTERN, idArgumentSchema, ctxRefTag } from "../lib/domain/protocol.js";
import { initialNumbering, foldNumbering } from "../lib/domain/numbering.js";
import { releaseReminderNoticeText } from "../lib/domain/allocation-notice.js";
import { tagMessagesForLlm } from "../lib/integration/llm-tagging.js";
import { compactIdRanges } from "../lib/integration/session-summary.js";

test("typed IDs accept t/a/u/m prefixes and reject legacy bare integers", () => {
    assert.equal(idArgumentSchema.parse("t1"), "t1");
    assert.equal(idArgumentSchema.parse("a12"), "a12");
    assert.equal(idArgumentSchema.parse("u3"), "u3");
    assert.equal(idArgumentSchema.parse("m7"), "m7");
    assert.equal(ID_PATTERN.test("12"), false);
    assert.equal(ID_PATTERN.test("x1"), false);
    assert.throws(() => idArgumentSchema.parse(12));
    assert.throws(() => idArgumentSchema.parse("12"));
    assert.equal(ctxRefTag("t4"), '<ctx-ref id="t4"/>');
});

test("foldNumbering assigns typed IDs u*, m*, t*, a* without allocation notices", () => {
    let numbering = initialNumbering();
    numbering = foldNumbering(numbering, {
        seq: 1,
        type: "user/message",
        surfaceOp: "append",
        data: {
            id: "msg-u1",
            role: "user",
            source: { kind: "user-input" },
            content: [
                { type: "text", text: "check this image" },
                {
                    type: "image",
                    attachment: {
                        attachmentId: "att-1",
                        mediaType: "image/png",
                        bytes: 1024,
                        width: 640,
                        height: 480,
                        sha256: "a".repeat(64),
                    },
                },
            ],
        },
    });
    numbering = foldNumbering(numbering, {
        seq: 2,
        type: "assistant/message",
        surfaceOp: "append",
        data: {
            turn: 1,
            step: 1,
            message: {
                id: "msg-m1",
                role: "assistant",
                source: { kind: "llm" },
                content: [
                    { type: "tool-call", id: "call-1", name: "read_file", arguments: {} },
                    { type: "tool-call", id: "call-2", name: "context_status", arguments: {} },
                ],
            },
        },
    });
    numbering = foldNumbering(numbering, {
        seq: 3,
        type: "tool/result",
        surfaceOp: "append",
        data: {
            turn: 1,
            step: 1,
            message: {
                id: "msg-t1",
                role: "tool",
                toolCallId: "call-1",
                source: { kind: "tool", callId: "call-1", tool: "read_file" },
                content: [{ type: "text", text: '{"ok":true}' }],
            },
        },
    });
    numbering = foldNumbering(numbering, {
        seq: 4,
        type: "tool/result",
        surfaceOp: "append",
        data: {
            turn: 1,
            step: 1,
            message: {
                id: "msg-t2",
                role: "tool",
                toolCallId: "call-2",
                source: { kind: "tool", callId: "call-2", tool: "context_status" },
                content: [{ type: "text", text: '{"status":"ok"}' }],
            },
        },
    });

    assert.deepEqual(
        numbering.slots.map((s) => `${s.role}:${s.id}`),
        ["user:u1", "assistant:m1", "tool:t1", "tool:t2"],
    );
    assert.deepEqual(
        numbering.attachments.map((a) => `${a.ownerId}->${a.id}`),
        ["u1->a1"],
    );

    const ledger = { numbering, entries: [] };
    const origUser = Object.freeze({
        id: "msg-u1",
        role: "user",
        source: { kind: "user-input" },
        content: Object.freeze([
            Object.freeze({ type: "text", text: "check this image" }),
            Object.freeze({
                type: "image",
                attachment: {
                    attachmentId: "att-1",
                    mediaType: "image/png",
                    bytes: 1024,
                    width: 640,
                    height: 480,
                    sha256: "a".repeat(64),
                },
            }),
        ]),
    });
    const origAsst = Object.freeze({
        id: "msg-m1",
        role: "assistant",
        source: { kind: "llm" },
        content: Object.freeze([{ type: "text", text: "reading..." }]),
    });
    const origTool = Object.freeze({
        id: "msg-t1",
        role: "tool",
        toolCallId: "call-1",
        source: { kind: "tool", callId: "call-1", tool: "read_file" },
        content: Object.freeze([{ type: "text", text: '{"ok":true}' }]),
    });
    const origControlTool = Object.freeze({
        id: "msg-t2",
        role: "tool",
        toolCallId: "call-2",
        source: { kind: "tool", callId: "call-2", tool: "context_status" },
        content: Object.freeze([{ type: "text", text: '{"status":"ok"}' }]),
    });
    const frozenMsgs = Object.freeze([origUser, origAsst, origTool, origControlTool]);
    const tagged = tagMessagesForLlm(frozenMsgs, ledger);

    // Original frozen messages are untouched (zero UI pollution)
    assert.equal(origUser.content.length, 2);
    assert.equal(origTool.content.length, 1);
    assert.equal(origTool.content[0].text, '{"ok":true}');

    // User message has independent <ctx-ref id="a1"/> after image and <ctx-ref id="u1"/> at end
    assert.equal(tagged[0].content.length, 4);
    assert.equal(tagged[0].content[0].text, "check this image");
    assert.equal(tagged[0].content[1].type, "image");
    assert.equal(tagged[0].content[2].text, '<ctx-ref id="a1"/>');
    assert.equal(tagged[0].content[3].text, '<ctx-ref id="u1"/>');

    // Assistant message is completely untouched
    assert.strictEqual(tagged[1], origAsst);

    // Tool result keeps original JSON block verbatim + independent trailing <ctx-ref id="t1"/>
    assert.equal(tagged[2].content.length, 2);
    assert.equal(tagged[2].content[0].text, '{"ok":true}');
    assert.equal(tagged[2].content[1].text, '<ctx-ref id="t1"/>');

    // Control tool result is skipped
    assert.strictEqual(tagged[3], origControlTool);
});

test("releaseReminderNoticeText uses <system-reminder> with semantic anchors and no prev/next", () => {
    const anchors = new Map([
        ["t4", { id: "t4", tool: "read_file", tokens: 3420 }],
        ["a2", { id: "a2", tool: null, tokens: 0 }],
    ]);
    const text = releaseReminderNoticeText(
        { ids: ["t4", "a2"], reason: "eligible_backlog", pressureBand: 0 },
        anchors,
    );
    assert.match(text, /^<system-reminder>\n/);
    assert.match(text, /try_release: t4\(read_file 3\.4k\) a2\(attachment\)/);
    assert.doesNotMatch(text, /prev:|next:|attachments:/);
});

test("compactIdRanges compacts consecutive typed IDs by prefix", () => {
    assert.deepEqual(compactIdRanges(["u1", "m1", "t1", "t2", "t3", "t5", "u2"]), [
        "u1",
        "m1",
        "t1-t3",
        "t5",
        "u2",
    ]);
});

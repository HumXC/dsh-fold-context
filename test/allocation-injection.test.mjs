import test from "node:test";
import assert from "node:assert/strict";
import { createAssistantMessage, createUserMessage } from "@deepseek-ai/dsh-llm";
import { fixture } from "./fixture.mjs";
import { ALLOCATION_SOURCE } from "../lib/domain/numbering.js";

const propose = (f, messages, step, signal = new AbortController().signal) =>
    f.ctx.waterfall(
        "agent/pre-step",
        {
            agent: f.agent,
            messages,
            turn: 1,
            step,
            signal,
            modelSelection: { provider: "test", model: "fixture" },
        },
        async () => ({ kind: "enter", messages, startsRequestSeries: true }),
    );

test("normal steps inject zero synthetic user messages", async (t) => {
    const f = await fixture();
    t.after(f.close);
    const input = createUserMessage({
        source: { kind: "user" },
        content: [{ type: "text", text: "Continue the project." }],
    });
    const decision = await propose(f, [input], 1);
    assert.equal(decision.kind, "enter");
    assert.equal(decision.messages.length, 1);
    assert.equal(decision.messages[0].id, input.id);
    assert.equal(
        decision.messages.some((m) => m.source.kind === ALLOCATION_SOURCE),
        false,
    );
});

test("release reminder notice includes calibrated non-zero token anchors and strips stale notices", async (t) => {
    const f = await fixture();
    t.after(f.close);
    f.session.append("turn/start", { turn: 1 });
    f.appendUser("Inspect large logs.");
    // Add a large tool output (> 4096 tokens) and advance a business step so ageSteps >= 1.
    const largeTool = f.toolRound("read_file", "LINE_OF_LOG_CONTENT_0123456789\n".repeat(900));
    const toolId = f.idFor(largeTool);
    f.session.append("step/start", { turn: 1, step: 2 });
    f.session.append(
        "assistant/message",
        {
            turn: 1,
            step: 2,
            message: createAssistantMessage({
                source: { provider: "test", model: "fixture" },
                content: [{ type: "text", text: "Analyzed the log output." }],
            }),
            stream: [],
        },
        { surfaceOp: "append" },
    );
    f.session.append("step/end", { turn: 1, step: 2 });
    f.advanceSteps(2);

    const stale = createUserMessage({
        source: { kind: ALLOCATION_SOURCE, form: "notice", summary: "stale" },
        content: [{ type: "text", text: "stale notice" }],
    });
    const followup = createUserMessage({
        source: { kind: "user" },
        content: [{ type: "text", text: "Proceed to the next task." }],
    });
    const decision = await propose(f, [stale, followup], 3);
    const notices = decision.messages.filter((m) => m.source.kind === ALLOCATION_SOURCE);
    assert.equal(notices.length, 1);
    const text = notices[0].content.map((b) => (b.type === "text" ? b.text : "")).join("");
    assert.match(text, /^<system-reminder>\n/);
    // Must carry the calibrated token count (e.g. `t1(read_file 7.0k)`), not bare `t1(read_file)`.
    assert.match(text, new RegExp(`${toolId}\\(read_file \\d+\\.\\dk\\)`));
    assert.doesNotMatch(text, /stale notice/);
});

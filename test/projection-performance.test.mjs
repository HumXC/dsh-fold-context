import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { runInNewContext } from "node:vm";
import { estimateMessage } from "@deepseek-ai/dsh-token-meter/estimate";
import { ledgerProjection } from "../lib/domain/ledger.js";
import { foldNumbering, initialNumbering } from "../lib/domain/numbering.js";
import { createPressureProjection, planningPressure } from "../lib/domain/pressure.js";
import { releaseControlProjection } from "../lib/domain/release-controls.js";
import { sessionSummaryProjection } from "../lib/domain/session-summary.js";
import { sessionSummaryControlsProjection } from "../lib/domain/session-summary-controls.js";
import { previewContent } from "../lib/domain/protocol.js";
import { characterCount } from "../lib/domain/summary-policy.js";

function referencePreview(content, limit = 100) {
    const text = content
        .filter((block) => block.type === "text")
        .map((block) => block.text)
        .join(" ");
    return Array.from(text.replace(/\s+/g, " ").trim()).slice(0, limit).join("");
}

function referenceCharCount(text) {
    let count = 0;
    for (const _ch of text) count++;
    return count;
}

test("previewContent matches reference semantics across Unicode whitespace, surrogates, and large inputs", () => {
    const cases = [
        { content: [], limit: 100 },
        { content: [{ type: "text", text: "   \t\n\r\u00a0\u3000  " }], limit: 100 },
        {
            content: [
                { type: "text", text: "  hello\t\nworld  " },
                { type: "reasoning", text: "ignored" },
                { type: "text", text: "  中文\u3000🚀😀✨  end  " },
            ],
            limit: 100,
        },
        {
            content: [{ type: "text", text: "😀😁😂🤣😃😄😅😆😉😊" }],
            limit: 5,
        },
        {
            content: [
                { type: "text", text: "abc" },
                { type: "text", text: "def" },
            ],
            limit: 4,
        },
        {
            content: [
                { type: "text", text: "abc   " },
                { type: "text", text: "   " },
            ],
            limit: 10,
        },
        {
            content: [{ type: "text", text: "hello world" }],
            limit: 0,
        },
        {
            content: [{ type: "text", text: "   prefix  " + "x".repeat(100_000) }],
            limit: 100,
        },
    ];
    for (const { content, limit } of cases) {
        assert.equal(previewContent(content, limit), referencePreview(content, limit));
    }
});

test("characterCount matches code-point count for BMP, surrogates, and lone surrogates", () => {
    const samples = [
        "",
        "ascii text 123",
        "中文混合测试",
        "😀😁😂🤣",
        "a😀b😁c",
        "\uD800",
        "\uD800a",
        "\uDC00\uD800",
        "a\uD83D\uDE00\uD800\uD83D\uDE00b",
    ];
    for (const sample of samples) {
        assert.equal(characterCount(sample), referenceCharCount(sample));
    }
});

test("projection WeakMap indices preserve pure branching replay without mutating prior states", () => {
    const pressureProjection = createPressureProjection(estimateMessage);
    let ledger0 = ledgerProjection.init();
    let num0 = initialNumbering();
    let pres0 = pressureProjection.init();

    const userEvent = {
        type: "user/message",
        seq: 0,
        time: 1000,
        surfaceOp: "append",
        data: {
            id: "u-1",
            role: "user",
            content: [{ type: "text", text: "hello" }],
            source: { kind: "user" },
        },
    };
    ledger0 = ledgerProjection.apply(ledger0, userEvent);
    num0 = foldNumbering(num0, userEvent);
    pres0 = pressureProjection.apply(pres0, userEvent);

    const branchA = {
        type: "assistant/message",
        seq: 1,
        time: 2000,
        surfaceOp: "append",
        data: {
            turn: 1,
            step: 1,
            message: {
                id: "a-1",
                role: "assistant",
                content: [
                    { type: "text", text: "Branch A" },
                    { type: "tool-call", id: "call-a", name: "read_file", arguments: "{}" },
                ],
                source: { kind: "model", provider: "p", model: "m" },
            },
            stream: [],
        },
    };
    const branchB = {
        type: "assistant/message",
        seq: 1,
        time: 2000,
        surfaceOp: "append",
        data: {
            turn: 1,
            step: 1,
            message: {
                id: "a-2",
                role: "assistant",
                content: [
                    { type: "text", text: "Branch B longer text ".repeat(40) },
                    { type: "tool-call", id: "call-b", name: "bash", arguments: "{}" },
                ],
                source: { kind: "model", provider: "p", model: "m" },
            },
            stream: [],
        },
    };

    const ledgerA = ledgerProjection.apply(ledger0, branchA);
    const ledgerB = ledgerProjection.apply(ledger0, branchB);
    assert.equal(ledger0.numbering.slots.length, 1);
    assert.equal(ledgerA.numbering.slots.length, 3);
    assert.equal(ledgerB.numbering.slots.length, 3);
    assert.equal(ledgerA.numbering.slots[2].callId, "call-a");
    assert.equal(ledgerB.numbering.slots[2].callId, "call-b");

    const numA = foldNumbering(num0, branchA);
    const numB = foldNumbering(num0, branchB);
    assert.equal(num0.slots.length, 1);
    assert.equal(numA.slots[2].callId, "call-a");
    assert.equal(numB.slots[2].callId, "call-b");

    const presA = pressureProjection.apply(pres0, branchA);
    const presB = pressureProjection.apply(pres0, branchB);
    assert.equal(pres0.nodes.length, 1);
    assert.ok(planningPressure(presB).surfaceTokens > planningPressure(presA).surfaceTokens);
});

test("client installs one document-level stylesheet instead of duplicating style tags per card", async () => {
    const source = await readFile(new URL("../lib/client.js", import.meta.url), "utf8");
    const headChildren = [];
    const fakeDocument = {
        head: {
            appendChild(node) {
                headChildren.push(node);
            },
        },
        createElement(tag) {
            return {
                tag,
                attrs: {},
                textContent: "",
                setAttribute(k, v) {
                    this.attrs[k] = v;
                },
                remove() {
                    const idx = headChildren.indexOf(this);
                    if (idx >= 0) headChildren.splice(idx, 1);
                },
            };
        },
    };
    let plugin;
    let counter = 0;
    const react = {
        Fragment: Symbol("Fragment"),
        createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
        useId: () => `test-${++counter}`,
        useSyncExternalStore: (_sub, get) => get(),
        useState: (initial) => [initial, () => {}],
        useEffect: () => {},
        useLayoutEffect: () => {},
        useRef: (initial) => ({ current: initial }),
    };
    runInNewContext(source, {
        document: fakeDocument,
        window: {
            __ModuleLoader__: {
                load(value) {
                    plugin = value.factory(() => react);
                },
            },
        },
    });
    const views = new Map();
    const disposers = [];
    plugin.apply({
        effect(cb) {
            const dispose = cb();
            if (typeof dispose === "function") disposers.push(dispose);
        },
        inject(_deps, cb) {
            return cb(this);
        },
        remote: { $on: () => () => {}, settings: {}, session: {} },
        on: () => () => {},
        locale: {
            register: () => () => {},
            bind: () => (k) => k,
            subscribe: () => () => {},
            getSnapshot: () => "zh",
        },
        uiConversation: { events: { register() {} } },
        slots: {
            inject(_name, cb) {
                cb();
            },
            register(opts, comp) {
                views.set(opts.key, comp);
                return () => {};
            },
        },
    });
    assert.equal(headChildren.length, 1);
    assert.equal(headChildren[0].tag, "style");

    const ToolView = views.get("context_release");
    const render = (el) => {
        if (el == null || typeof el === "boolean") return null;
        if (typeof el === "string" || typeof el === "number") return el;
        if (Array.isArray(el)) return el.map(render);
        if (typeof el.type === "function") return render(el.type(el.props));
        return { ...el, props: { ...el.props, children: el.props.children.map(render) } };
    };
    const hasStyleTag = (node) => {
        if (!node || typeof node !== "object") return false;
        if (Array.isArray(node)) return node.some(hasStyleTag);
        if (node.type === "style") return true;
        return hasStyleTag(node.props?.children);
    };
    const tree = render({
        type: ToolView,
        props: {
            toolName: "context_release",
            callId: "c1",
            phase: "result",
            useDisclosure: () => ({ expanded: false, toggle() {} }),
            block: {
                call: {
                    name: "context_release",
                    argsRaw: JSON.stringify({ ids: [2], reason: "done" }),
                },
                content: [
                    {
                        type: "text",
                        text: JSON.stringify({
                            accepted: true,
                            queued: ["2"],
                            settled: [],
                            unknown: [],
                            unsupported: [],
                        }),
                    },
                ],
                isError: false,
            },
        },
    });
    assert.equal(hasStyleTag(tree), false);
    for (const dispose of disposers) dispose();
    assert.equal(headChildren.length, 0);
});

test("cold replay of 300-step session across all 5 projections avoids quadratic stall", () => {
    const pressureProjection = createPressureProjection(estimateMessage);
    const events = [];
    let seq = 0;
    let nextNum = 1;
    const push = (type, data, extra = {}) => {
        const ev = { type, seq: seq++, time: 1700000000000 + seq * 100, data, ...extra };
        events.push(ev);
        return ev;
    };
    push("request/header", {
        reason: "initial",
        header: { config: { provider: "deepseek", model: "deepseek-reasoner" } },
    });
    const toolText = "const line = compute();\n".repeat(400);
    for (let t = 1; t <= 30; t++) {
        push("turn/start", { turn: t });
        const userId = String(nextNum++);
        push(
            "user/message",
            {
                id: `u-${t}`,
                role: "user",
                content: [{ type: "text", text: "Prompt" }],
                source: { kind: "user" },
            },
            { surfaceOp: "append" },
        );
        for (let s = 1; s <= 10; s++) {
            push("step/start", { turn: t, step: s });
            const assistantId = String(nextNum++);
            push(
                "user/message",
                {
                    id: `alloc-${t}-${s}`,
                    role: "user",
                    content: [{ type: "text", text: `next: ${assistantId}` }],
                    source: {
                        kind: "fold-context-allocation",
                        form: "notice",
                        summary: "alloc",
                        allocation: {
                            version: 1,
                            turn: t,
                            step: s,
                            inputs: s === 1 ? [{ messageId: `u-${t}`, id: userId }] : [],
                            announcedIds: s === 1 ? [userId] : [],
                            assistantId,
                            attachments: [],
                        },
                    },
                },
                { surfaceOp: "append" },
            );
            const callIds = [`c-${t}-${s}-0`, `c-${t}-${s}-1`, `c-${t}-${s}-2`];
            push(
                "assistant/message",
                {
                    turn: t,
                    step: s,
                    message: {
                        id: `a-${t}-${s}`,
                        role: "assistant",
                        content: [
                            { type: "reasoning", text: "Thinking... ".repeat(100) },
                            ...callIds.map((id) => ({
                                type: "tool-call",
                                id,
                                name: "read_file",
                                arguments: "{}",
                            })),
                        ],
                        source: { kind: "model", provider: "deepseek", model: "deepseek-reasoner" },
                    },
                    usage: { inputTokens: 5000 + seq * 10, outputTokens: 200 },
                    stream: [],
                },
                { surfaceOp: "append" },
            );
            nextNum += callIds.length;
            for (const callId of callIds) {
                const callSeq = push("tool/call", {
                    turn: t,
                    step: s,
                    callId,
                    name: "read_file",
                    arguments: "{}",
                }).seq;
                push(
                    "tool/result",
                    {
                        turn: t,
                        step: s,
                        message: {
                            id: `r-${callId}`,
                            role: "tool",
                            toolCallId: callId,
                            isError: false,
                            content: [{ type: "text", text: toolText }],
                            source: { kind: "tool", callId },
                        },
                    },
                    { surfaceOp: "append", sourceEventSeqs: [callSeq] },
                );
            }
            push("step/end", { turn: t, step: s });
        }
        push("turn/end", { turn: t, reason: { kind: "completed" } });
    }
    const defs = [
        ledgerProjection,
        pressureProjection,
        releaseControlProjection,
        sessionSummaryProjection,
        sessionSummaryControlsProjection,
    ];
    const t0 = performance.now();
    for (const def of defs) {
        let state = def.init();
        for (const ev of events) state = def.apply(state, ev);
        assert.ok(state);
    }
    const elapsed = performance.now() - t0;
    assert.ok(
        elapsed < 1500,
        `Expected 300-step cold replay < 1500ms, took ${elapsed.toFixed(1)}ms`,
    );
});

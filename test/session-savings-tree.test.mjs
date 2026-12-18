import assert from "node:assert/strict";
import test from "node:test";
import { Context } from "@deepseek-ai/cordis";
import backend from "../lib/backend.js";

function step(seq, inputTokens, cacheReadTokens = 0) {
    return {
        seq,
        type: "assistant/message",
        data: { turn: 1, step: 1, usage: { inputTokens, cacheReadTokens, outputTokens: 10 } },
    };
}

function fixture(t, sessions) {
    const ctx = new Context();
    t.after(() => ctx.fiber.dispose());
    const observed = [];
    const disposed = [];
    const reads = [];
    ctx.provide("sessionQuery", {
        async observeSession(id, { projectionMode }) {
            observed.push([id, projectionMode]);
            const session = sessions[id];
            if (!session) throw new Error("Session missing");
            const {
                parent,
                children = [],
                events = [],
                inherited = 0,
                origin = "subagent",
            } = session;
            const values = {
                subagentCatalog: children.map((child) =>
                    typeof child === "string" ? { id: child, mode: "continuable" } : child,
                ),
                subagent: parent
                    ? { seq: session.descriptor ?? inherited, mode: "continuable" }
                    : null,
            };
            return {
                header: { id, parentSession: parent, origin: parent ? origin : undefined },
                projections:
                    projectionMode === "all" && !session.noCatalog ? { values } : undefined,
                inheritedEventCount: inherited,
                cursor: events.length - 1,
                data: {
                    async readEvents(start, end) {
                        reads.push([id, start, end]);
                        if (session.readError) throw session.readError;
                        return [...events, step(events.length, 90000)].slice(start, end);
                    },
                },
                [Symbol.dispose]() {
                    disposed.push(id);
                },
            };
        },
    });
    backend.apply(ctx, backend.Config({}));
    return { settings: ctx.foldContextSettings, observed, disposed, reads };
}

test("sessionSavings defaults to one cursor-bounded observation and validates its scope", async (t) => {
    const { settings, observed, disposed, reads } = fixture(t, {
        main: { events: [step(0, 100)], children: ["child"] },
    });
    const result = await settings.sessionSavings("main");
    assert.equal(result.stepCount, 1);
    assert.deepEqual(await settings.sessionSavings("main", false), result);
    await assert.rejects(settings.sessionSavings("main", "false"), /boolean/);
    assert.deepEqual(observed, [
        ["main", "none"],
        ["main", "none"],
    ]);
    assert.deepEqual(reads, [
        ["main", 0, 1],
        ["main", 0, 1],
    ]);
    assert.deepEqual(disposed, ["main", "main"]);
});

test("nested sessions contribute only their own usage and do not settle a parent summary", async (t) => {
    const prefix = [
        {
            seq: 0,
            type: "request/header",
            data: { header: { config: { provider: "p", model: "m" } } },
        },
        step(1, 100, 50),
        {
            seq: 2,
            type: "compaction/summary",
            data: { summary: [{ type: "text", text: "short" }] },
        },
    ];
    const { settings, observed, disposed } = fixture(t, {
        main: { events: prefix, children: ["child", "child", { id: "remote", mode: "external" }] },
        child: {
            parent: "main",
            inherited: prefix.length,
            children: [{ id: "nested", mode: "one-shot" }, "main"],
            events: [...prefix, { seq: 3, type: "subagent/descriptor" }, step(4, 300, 100)],
        },
        nested: {
            parent: "child",
            events: [{ seq: 0, type: "subagent/descriptor" }, step(1, 200, 50)],
        },
    });
    const result = await settings.sessionSavings("main", true);
    assert.deepEqual(observed, [
        ["main", "all"],
        ["child", "all"],
        ["nested", "all"],
    ]);
    assert.deepEqual(disposed, ["main", "child", "nested"]);
    assert.equal(result.stepCount, 3);
    assert.equal(result.status, "pending");
    assert.equal(result.compaction.count, 1);
    assert.equal(result.compaction.pendingCount, 1);
    assert.equal(result.cache.totalPromptTokens, 800);
    assert.equal(result.cache.totalOutputTokens, 30);
    assert.equal(result.cache.sessionHitRate, 200 / 800);
    assert.equal(result.cache.latestHitRate, 50 / 150);
    assert.equal(result.unavailableSubagents, undefined);
});

test("forks pay for visible inherited context without replaying usage or operation counts", async (t) => {
    const prefix = [
        { seq: 0, type: "system/message", data: { content: "context_release <ctx-ref" } },
        { seq: 1, type: "user/message", data: { content: "request" } },
        {
            seq: 2,
            type: "tool/call",
            data: {
                callId: "c",
                name: "context_search",
                arguments: JSON.stringify({ query: "x".repeat(3500) }),
            },
        },
        { seq: 3, type: "tool/result", data: { callId: "c", content: "search result" } },
        {
            seq: 4,
            type: "user/message",
            data: { source: { kind: "fold-context-allocation" }, content: "r".repeat(350) },
        },
        step(5, 100),
    ];
    const descriptor = { seq: 6, type: "subagent/descriptor" };
    const { settings } = fixture(t, {
        main: { events: prefix, children: ["visible", "hidden"] },
        visible: {
            parent: "main",
            inherited: prefix.length,
            events: [...prefix, descriptor, step(7, 20), step(8, 30)],
        },
        hidden: {
            parent: "main",
            inherited: prefix.length,
            events: [
                ...prefix,
                descriptor,
                { seq: 7, type: "compaction/prune", data: { shadowedSeqs: [1, 2, 3, 4] } },
                step(8, 40),
            ],
        },
    });
    const main = await settings.sessionSavings("main", false);
    const total = await settings.sessionSavings("main", true);
    assert.equal(total.stepCount, 4);
    assert.equal(total.cache.totalPromptTokens, 190);
    assert.equal(total.overhead.inlineTagsCount, 1);
    assert.equal(total.overhead.inlineTagsEquiv, 21);
    assert.equal(total.overhead.recoveryCalls, 1);
    assert.equal(total.overhead.reminderCount, 1);
    assert.equal(total.overhead.remindersEquiv, 300);
    assert.ok(
        total.overhead.controlAndRecoveryEquiv - main.overhead.controlAndRecoveryEquiv >= 2000,
    );
});

test("a seeded child inherits the last route, not the entire route history", async (t) => {
    const route = (seq, model) => ({
        seq,
        type: "request/header",
        data: { header: { config: { provider: "p", model } } },
    });
    const { settings } = fixture(t, {
        main: { events: [route(0, "current"), step(1, 10)], children: ["seeded"] },
        seeded: {
            parent: "main",
            inherited: 3,
            events: [
                route(0, "old"),
                step(1, 777),
                route(2, "current"),
                { seq: 3, type: "subagent/descriptor" },
                step(4, 5),
            ],
        },
    });
    const result = await settings.sessionSavings("main", true);
    assert.equal(result.assumptions.multiModel, false);
    assert.equal(result.cache.totalPromptTokens, 15);
});

test("unreadable or unverified branches cannot contribute usage or expand their children", async (t) => {
    const branch = {
        parent: "main",
        events: [step(0, 500), step(1, 500)],
        children: ["unrelated"],
    };
    const { settings, observed, disposed, reads } = fixture(t, {
        main: {
            events: [step(0, 10)],
            children: ["missing", "wrong", "side", "seeded", "broken", "good"],
        },
        wrong: { ...branch, parent: "other" },
        side: { ...branch, origin: "side" },
        seeded: { ...branch, inherited: 1, descriptor: 0 },
        broken: { ...branch, readError: new Error("corrupt log") },
        good: { parent: "main", events: [step(0, 50)] },
    });
    const result = await settings.sessionSavings("main", true);
    assert.equal(result.unavailableSubagents, 5);
    assert.equal(result.stepCount, 2);
    assert.equal(result.cache.totalPromptTokens, 60);
    assert.equal(
        observed.some(([id]) => id === "unrelated"),
        false,
    );
    assert.deepEqual(
        reads.map(([id]) => id),
        ["main", "broken", "good"],
    );
    assert.deepEqual(disposed, ["main", "wrong", "side", "seeded", "broken", "good"]);
});

test("missing root projections and aborted reads surface instead of reporting complete totals", async (t) => {
    const { settings, disposed } = fixture(t, {
        unavailable: { noCatalog: true },
        main: { children: ["child"] },
        child: {
            parent: "main",
            events: [step(0, 50)],
            readError: new DOMException("aborted", "AbortError"),
        },
    });
    await assert.rejects(settings.sessionSavings("unavailable", true), /catalog/);
    await assert.rejects(settings.sessionSavings("main", true), { name: "AbortError" });
    assert.deepEqual(disposed, ["unavailable", "main", "child"]);
});

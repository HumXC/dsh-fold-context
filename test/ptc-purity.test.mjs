import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./fixture.mjs";
import { ptcVerdict } from "../lib/integration/ptc-purity.js";

const code = (text) => text;

async function eventsOf(f) {
    using observation = await f.query.observeSession(f.session.id, { projectionMode: "none" });
    return JSON.parse(JSON.stringify(observation.events));
}

test("a program mixing release with another tool is rejected before anything runs", async (t) => {
    let ran = false;
    const f = await fixture({
        ptc: async () => {
            ran = true;
            return {};
        },
    });
    t.after(f.close);
    f.appendUser("Keep the task objective.");
    const outcome = await f.invoke("run_code", {
        code: code(
            "await tools.read({ path: 'a' }); await tools.context_release({ ids: [1], reason: 'x' });",
        ),
        description: "Mixed program",
    });
    assert.equal(outcome.isError, true);
    assert.equal(ran, false);
    const events = await eventsOf(f);
    assert.equal(
        events.some((event) => event.type === "tool/ptc-dispatch"),
        false,
    );
});

test("a program that only marks releases still runs inside PTC", async (t) => {
    let id;
    const f = await fixture({
        ptc: async (tools) => {
            await tools.context_release({ ids: [id], reason: "Consumed evidence" });
            return {};
        },
    });
    t.after(f.close);
    f.appendUser("Keep the task objective.");
    id = Number(f.idFor(f.toolRound("read", "Original evidence. ".repeat(100))));
    const outcome = await f.invoke("run_code", {
        code: code(
            "const pattern = /tools.read()/; await tools.context_release({ ids: [1], reason: 'Consumed evidence' });",
        ),
        description: "Pure release program",
    });
    assert.equal(outcome.isError, false);
    assert.equal(
        f.engine.state(f.session).entries.find((entry) => entry.id === String(id)).status,
        "queued",
    );
});

test("mentions in comments or literals do not make an otherwise pure program mixed", async (t) => {
    const f = await fixture({ ptc: async () => ({}) });
    t.after(f.close);
    f.appendUser("Keep the task objective.");
    const outcome = await f.invoke("run_code", {
        code: code(
            "// context_release is handled by the caller\nconst note = 'context_release';\nawait tools.read({ path: 'a' });",
        ),
        description: "Comment only mention",
    });
    assert.equal(outcome.isError, false);
});

test("computed release-only access is admitted and records the mark", async (t) => {
    let id;
    const f = await fixture({
        ptc: async (tools) => tools["context_release"]({ ids: [id], reason: "Consumed evidence" }),
    });
    t.after(f.close);
    f.appendUser("Keep the task objective.");
    id = Number(f.idFor(f.toolRound("read", "Evidence. ".repeat(100))));
    const outcome = await f.invoke("run_code", {
        code: "const name = 'context_release'; await tools[name]({ ids: [1], reason: 'x' });",
        description: "Computed pure release",
    });
    assert.equal(outcome.isError, false);
    assert.equal(
        f.engine.state(f.session).entries.find((entry) => entry.id === String(id)).status,
        "queued",
    );
});

test("a dynamic alias is caught per dispatch instead of before execution", async (t) => {
    let id;
    const f = await fixture({
        ptc: async (tools) => {
            await tools.context_status({});
            await tools.context_release({ ids: [id], reason: "Consumed evidence" });
            return {};
        },
    });
    t.after(f.close);
    f.appendUser("Keep the task objective.");
    id = Number(f.idFor(f.toolRound("read", "Original evidence. ".repeat(100))));
    const outcome = await f.invoke("run_code", {
        code: code(
            "const alias = tools; await alias.context_status({}); await alias.context_release({ ids: [1], reason: 'x' });",
        ),
        description: "Dynamic alias",
    });
    assert.equal(outcome.isError, true);
    assert.match(outcome.error.message, /context_release was not executed/);
    assert.match(outcome.error.message, /not rolled back/);
    assert.match(outcome.error.message, /separate run_code/);
    const events = await eventsOf(f);
    const dispatches = events.filter((event) => event.type === "tool/ptc-dispatch");
    const byName = new Map(dispatches.map((event) => [event.data.name, event.data.isError]));
    assert.equal(byName.get("context_status"), false);
    assert.notEqual(byName.get("context_release"), false);
    assert.equal(
        f.engine.state(f.session).entries.find((entry) => entry.id === String(id)).status,
        "available",
    );
});

test("a model-direct release call bypasses the PTC restriction", async (t) => {
    const f = await fixture();
    t.after(f.close);
    f.appendUser("Keep the task objective.");
    const id = Number(f.idFor(f.toolRound("read", "Original evidence. ".repeat(100))));
    const outcome = await f.invoke("context_release", { ids: [id], reason: "Consumed evidence" });
    assert.equal(outcome.isError, false);
    assert.equal(
        f.engine.state(f.session).entries.find((entry) => entry.id === String(id)).status,
        "queued",
    );
});

for (const source of [
    "const unused = tools.read; await tools.context_release({});",
    "const {read, context_release} = tools; await context_release({});",
    "const context_release = 1; await tools.read({});",
    "const note = `tools.read({})`; await tools.context_release({});",
    "const pattern = /tools.read()/; await tools.context_release({});",
    String.raw`const pattern = /[}\/']tools.read()/gi; await tools.context_release({});`,
    "if (true) /tools.read()/.test('x'); await tools.context_release({});",
    "const note = `${/tools.read()/.source}`; await tools.context_release({});",
    "const pattern = /tools.context_release()/; await tools.read({});",
    "return /tools.read()/; await tools.context_release({});",
]) {
    test(`preflight does not reject references or literal text: ${source}`, () => {
        assert.equal(ptcVerdict(source).allowed, true);
    });
}
for (const source of [
    "await tools?.read({}); await tools.context_release?.({});",
    "const note = `${await tools.read({})}`; await tools.context_release({});",
    "const ratio = await tools.read({}) / 2; await tools.context_release({});",
    "const pattern = /tools.unused()/; await tools.read({}); await tools.context_release({});",
    'const note = `${/}/.test("}") && await tools.read({})}`; await tools.context_release({});',
]) {
    test(`preflight rejects recognizable mixed calls: ${source}`, () => {
        assert.equal(ptcVerdict(source).allowed, false);
    });
}

test("pre-execute allow cannot bypass the static purity guard", async (t) => {
    let ran = false;
    const f = await fixture({
        ptc: async () => {
            ran = true;
            return {};
        },
    });
    t.after(f.close);
    f.ctx.on("tools/pre-execute", () => ({ kind: "allow" }));
    f.appendUser("Task");
    const outcome = await f.invoke("run_code", {
        code: "await tools.context_release({}); await tools.read({});",
        description: "Mixed program",
    });
    assert.equal(outcome.isError, true);
    assert.match(outcome.error.message, /no tool in this program ran/);
    assert.equal(ran, false);
});

test("release-first dynamic mixing retains the mark and rejects the business tool", async (t) => {
    let id;
    const f = await fixture({
        ptc: async (tools) => {
            await tools.context_release({ ids: [id], reason: "Consumed evidence" });
            await tools.context_status({});
            return {};
        },
    });
    t.after(f.close);
    f.ctx.on("tools/pre-execute", () => ({ kind: "allow" }));
    f.appendUser("Task");
    id = Number(f.idFor(f.toolRound("read", "Evidence. ".repeat(100))));
    const outcome = await f.invoke("run_code", {
        code: "const alias = tools; await alias.context_release({}); await alias.context_status({});",
        description: "Dynamic mixed program",
    });
    assert.equal(outcome.isError, true);
    assert.match(outcome.error.message, /context_status was not executed/);
    assert.match(outcome.error.message, /successful release marks remain queued/);
    assert.equal(
        f.engine.state(f.session).entries.find((entry) => entry.id === String(id)).status,
        "queued",
    );
    const events = await eventsOf(f);
    assert.equal(
        events.some(
            (event) =>
                event.type === "tool/ptc-dispatch" &&
                event.data.name === "context_status" &&
                !event.data.isError,
        ),
        false,
    );
});

for (const releaseFirst of [false, true]) {
    test(`concurrent dynamic siblings cannot both pass (release first: ${releaseFirst})`, async (t) => {
        let id;
        let outcomes;
        const f = await fixture({
            ptc: async (tools) => {
                const release = () =>
                    tools.context_release({ ids: [id], reason: "Consumed evidence" });
                const other = () => tools.context_status({});
                outcomes = await Promise.allSettled(
                    (releaseFirst ? [release, other] : [other, release]).map((call) => call()),
                );
                return {};
            },
        });
        t.after(f.close);
        f.appendUser("Task");
        id = Number(f.idFor(f.toolRound("read", "Evidence. ".repeat(100))));
        await f.invoke("run_code", {
            code: "dynamic calls",
            description: "Concurrent mixed program",
        });
        assert.equal(outcomes.filter((outcome) => outcome.status === "fulfilled").length, 1);
        assert.equal(outcomes.filter((outcome) => outcome.status === "rejected").length, 1);
    });
}

test("separate programs can alternate business tools and release after a failed program", async (t) => {
    let id;
    let pass = 0;
    const f = await fixture({
        ptc: async (tools) => {
            pass++;
            if (pass === 1) {
                await tools.context_status({});
                throw new Error("script failure");
            }
            if (pass === 2) await tools.context_release({ ids: [id], reason: "Consumed evidence" });
            else await tools.context_status({});
            return {};
        },
    });
    t.after(f.close);
    f.appendUser("Task");
    id = Number(f.idFor(f.toolRound("read", "Evidence. ".repeat(100))));
    for (let i = 1; i <= 3; i++) {
        const outcome = await f.invoke("run_code", {
            code: "dynamic calls",
            description: "Independent program",
        });
        assert.equal(outcome.isError, i === 1);
    }
});

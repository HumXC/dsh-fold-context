import test from "node:test";
import assert from "node:assert/strict";
import { fixture } from "./fixture.mjs";

async function eventsOf(f) {
    using observation = await f.query.observeSession(f.session.id, { projectionMode: "none" });
    return JSON.parse(JSON.stringify(observation.events));
}

test("PTC program can mix context_release with business or other tools in one run_code call", async (t) => {
    let id;
    const f = await fixture({
        ptc: async (tools) => {
            await tools.context_status({});
            await tools.context_release({ ids: [id], reason: "Consumed inside mixed PTC" });
            return { ok: true };
        },
    });
    t.after(f.close);
    f.appendUser("Keep the task objective.");
    id = f.idFor(f.toolRound("read", "Original evidence. ".repeat(100)));
    const outcome = await f.invoke("run_code", {
        code: "await tools.context_status({}); await tools.context_release({ ids: ['t1'], reason: 'Consumed inside mixed PTC' });",
        description: "Mixed PTC program",
    });
    assert.equal(outcome.isError, false);
    assert.equal(
        f.engine.state(f.session).entries.find((entry) => entry.id === String(id)).status,
        "queued",
    );
    const events = await eventsOf(f);
    const dispatches = events.filter((event) => event.type === "tool/ptc-dispatch");
    assert.equal(dispatches.length, 2);
    assert.equal(dispatches[0].data.name, "context_status");
    assert.equal(dispatches[0].data.isError, false);
    assert.equal(dispatches[1].data.name, "context_release");
    assert.equal(dispatches[1].data.isError, false);
});

test("separate PTC programs can alternate business tools and context_release", async (t) => {
    let id;
    const f = await fixture({
        ptc: async (tools) => {
            await tools.context_release({ ids: [id], reason: "Released in separate program" });
            return {};
        },
    });
    t.after(f.close);
    f.appendUser("Keep the task objective.");
    id = f.idFor(f.toolRound("read", "Original evidence. ".repeat(100)));
    const outcome = await f.invoke("run_code", {
        code: "await tools.context_release({ ids: ['t1'], reason: 'Released in separate program' });",
        description: "Release program",
    });
    assert.equal(outcome.isError, false);
    assert.equal(
        f.engine.state(f.session).entries.find((entry) => entry.id === String(id)).status,
        "queued",
    );
});

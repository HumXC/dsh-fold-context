import test from "node:test";
import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { readFile } from "node:fs/promises";
import { setImmediate } from "node:timers/promises";
import { runInNewContext } from "node:vm";

const source = await readFile(new URL("../lib/client.js", import.meta.url), "utf8");

// Run the bundled header action through repeated renders with persistent hook slots.
function hooks() {
    const slots = [];
    let index = 0;
    const effects = [];
    const slot = () => (slots[index++] ??= {});
    const changed = (state, deps) => {
        const previous = state.deps;
        state.deps = deps;
        return !previous || deps.some((value, i) => !Object.is(previous[i], value));
    };
    const React = {
        Fragment: Symbol("Fragment"),
        createElement: (type, props, ...children) => ({ type, props, children }),
        useSyncExternalStore(subscribe, snapshot) {
            const state = slot();
            if (changed(state, [subscribe])) {
                state.value = snapshot();
                effects.push(() => {
                    state.cleanup?.();
                    const update = () => (state.value = snapshot());
                    state.cleanup = subscribe(update);
                    update();
                });
            }
            return state.value;
        },
        useRef: (current) => (slot().ref ??= { current }),
        useState(initial) {
            const state = slot();
            if (!("value" in state)) state.value = initial;
            return [
                state.value,
                (next) => {
                    state.value = typeof next === "function" ? next(state.value) : next;
                },
            ];
        },
        useCallback(fn, deps) {
            const state = slot();
            if (changed(state, deps)) state.callback = fn;
            return state.callback;
        },
        useEffect(fn, deps) {
            const state = slot();
            if (!changed(state, deps)) return;
            effects.push(() => {
                state.cleanup?.();
                state.cleanup = fn();
            });
        },
    };
    return {
        React,
        render(action, props) {
            index = 0;
            const tree = action(props);
            for (const effect of effects.splice(0)) effect();
            return tree;
        },
        dispose: () => slots.forEach((state) => state.cleanup?.()),
    };
}

function mount(t, language = "zh", { storage, sessionId = "parent" } = {}) {
    const renderer = hooks();
    const requests = [];
    const timers = new Set();
    let plugin, action, dictionary;
    const window = new EventTarget();
    window.localStorage = storage;
    window.__ModuleLoader__ = {
        load(module) {
            plugin = module.factory(() => renderer.React);
        },
    };
    runInNewContext(source, {
        window,
        document: new EventTarget(),
        setTimeout(fn, delay) {
            assert.equal(delay, 15000);
            const tick = () => {
                if (timers.delete(tick)) fn();
            };
            timers.add(tick);
            return tick;
        },
        clearTimeout: (tick) => timers.delete(tick),
    });
    const slots = {
        inject: (_, register) => register(),
        register({ id }, component) {
            if (id === "dsh-fold-context-savings") action = component;
        },
    };
    const rpc = {
        call(path, method, { args }) {
            const { promise, resolve } = Promise.withResolvers();
            requests.push({ path, method, args: { ...args }, resolve });
            return promise;
        },
    };
    plugin.apply({
        slots,
        effect: (fn) => fn(),
        inject(required, fn) {
            if (required.length === 1 && required[0] === "connection") {
                fn({ slots, connection: { rpc } });
            }
        },
        locale: {
            register: (_, values) => (dictionary = values[language]),
            bind: () => (key) => dictionary[key],
            getSnapshot: () => language,
            subscribe: () => () => {},
        },
        uiConversation: { events: { register() {} } },
    });
    t.after(() => {
        renderer.dispose();
        assert.equal(timers.size, 0);
        assert.equal(getEventListeners(window, "storage").length, 0);
    });
    const session = { openState: "open", running: false };
    const props = { sessionId, useSession: (select) => select(session) };
    const render = () => renderer.render(action, props);
    render().children[0].props.onClick();
    render();
    const latest = () => requests.at(-1);
    function button(label) {
        const visit = (node) => {
            if (
                node?.type === "button" &&
                (node.props["aria-label"] === label || node.children.includes(label))
            )
                return node.props;
            return node?.children?.map(visit).find(Boolean);
        };
        const result = visit(render());
        assert.ok(result, `Missing button: ${label}`);
        return result;
    }
    function click(label) {
        button(label).onClick();
        render();
        return latest();
    }
    const text = (node) =>
        typeof node === "string" ? node : (node?.children?.map(text).join(" ") ?? "");
    function storageEvent(key, storageArea = storage) {
        window.dispatchEvent(Object.assign(new Event("storage"), { key, storageArea }));
        render();
    }
    return {
        button,
        click,
        latest,
        requests,
        timers,
        session,
        render,
        storageEvent,
        text: () => text(render()),
    };
}

async function reply(request, tokens, unavailableSubagents) {
    request.resolve({
        ok: true,
        value: {
            status: "saved",
            netEquivTokens: tokens,
            savingsPercent: 10,
            compaction: { count: 0 },
            release: { batchCount: 0 },
            cache: {},
            unavailableSubagents,
        },
    });
    await setImmediate();
}

function sharedStorage() {
    const values = new Map();
    const storage = {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, String(value)),
    };
    return { values, storage };
}

test("the first savings request remembers both choices across sessions and reloads", (t) => {
    const { values, storage } = sharedStorage();
    const first = mount(t, "zh", { storage });
    assert.equal(values.size, 0);
    first.click("包含子代理");
    const next = mount(t, "en", { storage, sessionId: "another" });
    assert.deepEqual(next.requests[0].args, { sessionId: "another", includeSubagents: true });
    assert.equal(next.button("Include subagents")["aria-pressed"], true);
    next.click("Include subagents");
    const restored = mount(t, "zh", { storage });
    assert.equal(restored.requests[0].args.includeSubagents, false);
    assert.equal(restored.button("包含子代理")["aria-pressed"], false);
});

test("invalid or inaccessible storage does not block changing the savings scope", (t) => {
    function blockedRead() {
        throw new Error("Blocked");
    }
    for (const getItem of [() => "invalid", blockedRead]) {
        const storage = {
            getItem,
            setItem() {
                throw new Error("Quota exceeded");
            },
        };
        const ui = mount(t, "zh", { storage });
        assert.equal(ui.latest().args.includeSubagents, false);
        assert.equal(ui.click("包含子代理").args.includeSubagents, true);
        assert.equal(ui.click("刷新").args.includeSubagents, true);
    }
});

test("storage changes update other tabs, including a closed title badge", async (t) => {
    const { values, storage } = sharedStorage();
    const first = mount(t, "zh", { storage });
    const second = mount(t, "zh", { storage });
    const old = second.latest();
    first.click("包含子代理");
    const [key] = values.keys();
    second.storageEvent("another.preference");
    second.storageEvent(key, {});
    assert.equal(second.latest(), old);
    second.storageEvent(key);
    const aggregate = second.latest();
    assert.equal(second.button("包含子代理")["aria-pressed"], true);
    assert.equal(aggregate.args.includeSubagents, true);
    second.storageEvent(key);
    assert.equal(second.latest(), aggregate);
    await reply(aggregate, 345);
    await reply(old, 123);
    assert.match(second.text(), /[+]345/);
    second.click("关闭");
    values.clear();
    second.storageEvent(null);
    assert.equal(second.latest().args.includeSubagents, false);
    await reply(second.latest(), 456);
    assert.match(second.text(), /[+]456/);
    assert.equal(second.timers.size, 0);
    assert.equal(values.size, 0);
});

test("slow savings requests finish before polling or coalesced manual refreshes", async (t) => {
    const ui = mount(t);
    assert.equal(ui.requests.length, 1);
    assert.equal(ui.timers.size, 0);
    await reply(ui.latest(), 100);
    const [poll] = ui.timers;
    poll();
    const pending = ui.latest();
    assert.equal(ui.timers.size, 0);
    ui.click("刷新");
    ui.click("刷新");
    assert.equal(ui.requests.length, 2);
    await reply(pending, 200);
    assert.match(ui.text(), /[+]200/);
    assert.equal(ui.requests.length, 3);
    assert.equal(ui.timers.size, 0);
    await reply(ui.latest(), 300);
    assert.match(ui.text(), /[+]300/);
    assert.equal(ui.requests.length, 3);
    assert.equal(ui.timers.size, 1);
    ui.click("刷新");
    assert.equal(ui.timers.size, 0);
});

test("closing does not refetch and hidden badges still refresh on run completion", async (t) => {
    const ui = mount(t);
    ui.click("关闭");
    assert.equal(ui.requests.length, 1);
    await reply(ui.latest(), 100);
    assert.match(ui.text(), /[+]100/);
    assert.equal(ui.timers.size, 0);
    ui.session.running = true;
    ui.render();
    ui.session.running = false;
    ui.render();
    assert.equal(ui.requests.length, 2);
    await reply(ui.latest(), 200);
    assert.match(ui.text(), /[+]200/);
    assert.equal(ui.timers.size, 0);
    ui.click("查看当前会话上下文与缓存统计");
    assert.equal(ui.requests.length, 3);
    await reply(ui.latest(), 300);
    assert.equal(ui.timers.size, 1);
    ui.click("关闭");
    assert.equal(ui.requests.length, 3);
    assert.equal(ui.timers.size, 0);
});

test("leaving a session discards late results and queued refreshes", async (t) => {
    const ui = mount(t);
    const previous = ui.latest();
    ui.click("刷新");
    ui.session.openState = "closed";
    assert.equal(ui.render(), null);
    ui.session.openState = "open";
    ui.render();
    assert.equal(ui.requests.length, 2);
    await reply(ui.latest(), 222);
    await reply(previous, 111);
    assert.match(ui.text(), /[+]222/);
    assert.doesNotMatch(ui.text(), /[+]111/);
    assert.equal(ui.requests.length, 2);
    assert.equal(ui.timers.size, 0);
});

test("savings refreshes the selected scope and reports partial totals", async (t) => {
    const ui = mount(t);
    assert.equal(ui.button("包含子代理")["aria-pressed"], false);
    assert.ok(ui.requests.every(({ args }) => !args.includeSubagents));
    await reply(ui.latest(), 101);
    assert.match(ui.text(), /[+]101/);
    const aggregate = ui.click("包含子代理");
    assert.equal(aggregate.path, "/api");
    assert.equal(aggregate.method, "foldContextSettings/sessionSavings");
    assert.deepEqual(aggregate.args, { sessionId: "parent", includeSubagents: true });
    assert.equal(ui.button("包含子代理")["aria-pressed"], true);
    assert.doesNotMatch(ui.text(), /[+]101/);
    await reply(aggregate, 202, 2);
    assert.match(ui.text(), /有 2 个子代理无法统计/);
    assert.match(ui.text(), /[+]202/);
    const refresh = ui.click("刷新");
    assert.notEqual(refresh, aggregate);
    assert.deepEqual(refresh.args, aggregate.args);
    await reply(refresh, 303, 0);
    assert.doesNotMatch(ui.text(), /无法统计/);
    assert.equal(ui.timers.size, 1);
    for (const poll of ui.timers) poll();
    const poll = ui.latest();
    assert.notEqual(poll, refresh);
    assert.deepEqual(poll.args, aggregate.args);
    ui.session.running = true;
    ui.render();
    ui.session.running = false;
    ui.render();
    assert.equal(ui.latest(), poll);
    await reply(poll, 304, 0);
    assert.match(ui.text(), /[+]304/);
    assert.notEqual(ui.latest(), poll);
    assert.deepEqual(ui.latest().args, aggregate.args);
    ui.click("关闭");
    assert.equal(ui.timers.size, 0);
});

test("rapid savings toggles ignore stale results including a previous same-scope request", async (t) => {
    const ui = mount(t, "en");
    const old = ui.latest();
    const aggregate = ui.click("Include subagents");
    const latest = ui.click("Include subagents");
    assert.equal(ui.button("Include subagents")["aria-pressed"], false);
    assert.equal(latest.args.includeSubagents, false);
    await reply(latest, 404);
    await reply(aggregate, 505, 2);
    await reply(old, 606);
    assert.match(ui.text(), /[+]404/);
    assert.doesNotMatch(ui.text(), /[+]505|[+]606|unavailable/);
});

test("failed subagent requests can retry without reverting the scope", async (t) => {
    const ui = mount(t, "en");
    const aggregate = ui.click("Include subagents");
    aggregate.resolve({ ok: false, error: { message: "No subagent service" } });
    await setImmediate();
    const retry = ui.click("Retry");
    assert.equal(retry.args.includeSubagents, true);
    await reply(retry, 707, 1);
    assert.match(ui.text(), /Subagents unavailable: 1/);
    assert.match(ui.text(), /[+]707/);
    ui.click("Include subagents");
    assert.doesNotMatch(ui.text(), /Subagents unavailable|[+]707/);
});

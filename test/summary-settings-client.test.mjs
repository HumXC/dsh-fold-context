import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const source = await readFile(new URL("../lib/client.js", import.meta.url), "utf8");
const copy = (value) => JSON.parse(JSON.stringify(value));
const ok = (value) => ({ ok: true, value });
const failure = (code, message) => ({ ok: false, error: { code, message } });
const route = (provider, model, extra = {}) => ({
    provider,
    model,
    preferWhenSessionMatches: true,
    useSessionAgent: false,
    onlyWhenSessionMatches: false,
    ...extra,
});
// Exact ModelCatalog wire shape from dsh-api-session-controller/types.d.ts.
const catalog = {
    default: { provider: "deepseek", model: "flash" },
    routableProviders: ["deepseek", "openai"],
    groups: [
        { id: "deepseek", name: "DeepSeek", models: [{ id: "flash", name: "Flash" }] },
        {
            id: "openai",
            name: "OpenAI",
            models: [
                {
                    id: "gpt",
                    name: "GPT",
                    reasoning: {
                        defaultEffort: "high",
                        efforts: [
                            { id: "low", name: "Low", description: "Less reasoning" },
                            { id: "high", name: "High" },
                        ],
                    },
                },
                { id: "plain", name: "Plain model" },
            ],
        },
    ],
    failures: [],
};
const descriptor = (rows = [], revision = 7, ns = "fold-context-backend") => ({
    ns,
    revision,
    value: {
        summaryModels: rows,
        policy: policyDefaults(),
    },
    schema: {},
    applies: "live",
    secrets: [],
    autoGenerate: false,
});

function load(remote = {}, { served = true, localStorage } = {}) {
    let plugin,
        hookState,
        effect,
        cleanup,
        language = "en";
    const dictionaries = new Map(),
        seats = new Map(),
        remoteListeners = new Map(),
        localListeners = new Map();
    const imports = [],
        dependencies = [],
        disposers = [];
    const React = {
        Fragment: Symbol("Fragment"),
        createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
        useId: () => "summary-settings-test",
        useSyncExternalStore: (_subscribe, get) => get(),
        useState: (initial) => {
            hookState ??= typeof initial === "function" ? initial() : initial;
            return [hookState, () => {}];
        },
        useEffect: (callback) => {
            effect ??= callback;
        },
    };
    runInNewContext(source, {
        crypto: globalThis.crypto,
        window: {
            localStorage,
            __ModuleLoader__: {
                load: (module) => {
                    plugin = module.factory((name) => {
                        imports.push(name);
                        assert.equal(name, "react");
                        return React;
                    });
                },
            },
        },
    });
    const listen = (registry, name, callback) => {
        registry.set(name, callback);
        return () => registry.delete(name);
    };
    remote.$on = (name, callback) => listen(remoteListeners, name, callback);
    const ctx = {
        remote,
        effect: (callback) => {
            const dispose = callback();
            if (typeof dispose === "function") disposers.push(dispose);
        },
        inject(names, callback) {
            dependencies.push([...names]);
            if (served) callback(this);
        },
        on: (name, callback) => listen(localListeners, name, callback),
        locale: {
            register: (_namespace, values) => {
                for (const [key, value] of Object.entries(values)) dictionaries.set(key, value);
            },
            bind: () => (key) => dictionaries.get(language)[key] ?? key,
            subscribe: () => () => {},
            getSnapshot: () => language,
        },
        slots: {
            inject(_name, callback) {
                callback();
            },
            register(options, component) {
                seats.set(`${options.name}:${options.key}`, component);
                return () => {};
            },
        },
        uiConversation: { events: { register() {} } },
    };
    plugin.apply(ctx);
    return {
        plugin,
        seats,
        imports,
        dependencies,
        remoteListeners,
        localListeners,
        t: (key) => dictionaries.get(language)[key] ?? key,
        setLanguage(value) {
            language = value;
        },
        render(controller) {
            return plugin.renderSummarySettings(
                controller,
                controller.getSnapshot(),
                this.t,
                "settings",
            );
        },
        page() {
            return seats.get("plugins.bundle.config:dsh-fold-context")({ view: "page" });
        },
        mount() {
            cleanup = effect();
        },
        unmount() {
            cleanup?.();
        },
        dispose() {
            for (const dispose of disposers.reverse()) dispose();
        },
    };
}
function fixture(rows = [], options = {}) {
    let entry = descriptor(copy(rows), options.revision ?? 7, options.ns ?? "fold-context-backend");
    if (options.policies !== undefined) entry.value.policy = copy(options.policies);
    const presetPolicies = copy(options.presetPolicies ?? {});
    const presetCalls = [];
    let presetRevision = 1;
    let directory = copy(options.catalog ?? catalog);
    const calls = [];
    const remote = {
        settings: {
            describe: async () => ok({ writable: options.writable !== false, namespaces: [entry] }),
            mutate: async (ns, ops, revision) => {
                calls.push(copy({ ns, ops, revision }));
                assert.equal(revision, entry.revision);
                entry = {
                    ...entry,
                    revision: entry.revision + 1,
                    value: applyOperations(entry.value, ops),
                };
                return ok(entry);
            },
        },
        session: { modelCatalog: async () => ok(directory) },
        agentPresets: { list: async () => ok({ presets: options.presets ?? [] }) },
        foldContextSettings: {
            presetPolicy: async (id) =>
                ok(
                    presetPolicies[id]
                        ? { policy: presetPolicies[id], revision: String(presetRevision) }
                        : null,
                ),
            savePresetPolicy: async (id, policy, revision) => {
                assert.equal(revision, String(presetRevision));
                presetCalls.push(copy({ id, policy, revision }));
                presetPolicies[id] = copy(policy);
                presetRevision++;
                return ok();
            },
        },
    };
    const client = load(remote, { localStorage: options.localStorage });
    const controller = new client.plugin.SummarySettingsController(remote);
    return {
        client,
        controller,
        remote,
        calls,
        setEntry(value) {
            entry = value;
        },
        setCatalog(value) {
            directory = value;
        },
        getEntry: () => entry,
        presetCalls,
        presetPolicies,
    };
}
function applyOperations(value, ops) {
    const updated = copy(value);
    for (const { op, path, value: next } of ops) {
        const parent = path.slice(0, -1).reduce((obj, key) => obj[key], updated);
        if (op === "set") parent[path.at(-1)] = copy(next);
        else if (op === "delete") delete parent[path.at(-1)];
        else assert.fail(`Unexpected mutation ${op}`);
    }
    return updated;
}
function nodes(tree) {
    if (tree == null || typeof tree !== "object") return [];
    if (Array.isArray(tree)) return tree.flatMap(nodes);
    return [tree, ...nodes(tree.props?.children)];
}
function visibleText(tree) {
    if (tree == null || typeof tree === "boolean") return "";
    if (typeof tree !== "object") return String(tree);
    if (Array.isArray(tree)) return tree.map(visibleText).join(" ");
    return tree.type === "style" ? "" : visibleText(tree.props?.children);
}
const select = (tree, label) =>
    nodes(tree).find((node) => node.type === "select" && node.props["aria-label"] === label);
const button = (tree, name) =>
    nodes(tree).find(
        (node) =>
            node.type === "button" &&
            (node.props["aria-label"] === name || visibleText(node) === name),
    );
const switchControl = (tree, label) =>
    nodes(tree).find(
        (node) =>
            node.type === "input" &&
            node.props.role === "switch" &&
            node.props["aria-label"] === label,
    );
const deferred = () => {
    let resolve;
    const promise = new Promise((done) => {
        resolve = done;
    });
    return { promise, resolve };
};
const settle = () => new Promise((done) => setImmediate(done));

test("bundle page waits only for Remote services while all existing tool seats remain independent", () => {
    const c = load();
    assert.deepEqual(c.imports, ["react"]);
    assert.deepEqual(c.dependencies, [
        ["remote", "remote.settings", "remote.session", "remote.agentPresets", "connection"],
    ]);
    assert.equal(c.seats.size, 7);
    assert.ok(c.seats.has("plugins.bundle.config:dsh-fold-context"));
    const withoutSettings = load({}, { served: false });
    assert.equal(withoutSettings.seats.size, 6);
    for (const tool of [
        "context_release",
        "context_expand",
        "context_search",
        "context_compact",
        "context_status",
    ])
        assert.ok(withoutSettings.seats.has(`tool.call.toolview:${tool}`));
});

test("settings namespace chooses the exact root patch id or a unique include suffix and refuses ambiguity", () => {
    const { plugin } = load();
    const exact = descriptor(),
        included = descriptor([], 3, "include:fold-context-backend");
    assert.equal(plugin.summarySettingsNamespace({ namespaces: [included, exact] }), exact);
    assert.equal(plugin.summarySettingsNamespace({ namespaces: [included] }), included);
    assert.throws(
        () =>
            plugin.summarySettingsNamespace({
                namespaces: [included, descriptor([], 0, "other:fold-context-backend")],
            }),
        (error) => error.key === "summarySettingsAmbiguous",
    );
    assert.throws(
        () => plugin.summarySettingsNamespace({ namespaces: [descriptor([], 0, "fold-context")] }),
        (error) => error.key === "summarySettingsMissing",
    );
    assert.throws(
        () => plugin.summarySettingsNamespace({ namespaces: [{ ...exact, revision: undefined }] }),
        (error) => error.key === "summarySettingsInvalid",
    );
});

test("catalog uses provider group ids and nested reasoning.efforts with no hardcoded effort vocabulary", () => {
    const { plugin } = load();
    const value = plugin.summarySettingsCatalog(catalog);
    assert.deepEqual(copy(value.groups[1].models[0].efforts), [
        { id: "low", name: "Low", description: "Less reasoning" },
        { id: "high", name: "High", description: "" },
    ]);
    assert.deepEqual(copy(value.groups[0].models[0].efforts), []);
    assert.throws(
        () => plugin.summarySettingsCatalog({ groups: [], failures: undefined }),
        (error) => error.key === "summarySettingsResponse",
    );
});

test("matching-model-only toggles clear and disable competing modes without restoring them", async () => {
    const f = fixture([route("openai", "gpt", { useSessionAgent: true, reasoningEffort: "low" })]);
    await startModels(f);
    const onlyLabel = "Summary model 1 · Generate summaries only for matching-model sessions";
    const competing = [
        "Summary model 1 · Prioritize when matching the session",
        "Summary model 1 · Use the session Agent for summaries",
    ];
    switchControl(f.client.render(f.controller), onlyLabel).props.onChange({
        target: { checked: true },
    });
    const enabled = route("openai", "gpt", {
        reasoningEffort: "low",
        preferWhenSessionMatches: false,
        onlyWhenSessionMatches: true,
    });
    assert.deepEqual(copy(f.controller.getSnapshot().rows), [enabled]);
    for (const label of competing) {
        const control = switchControl(f.client.render(f.controller), label);
        assert.equal(control.props.disabled, true);
        assert.equal(control.props.checked, false);
        control.props.onChange({ target: { checked: true } });
    }
    assert.deepEqual(copy(f.controller.getSnapshot().rows), [enabled]);
    assert.equal(await f.controller.save(), true);
    assert.deepEqual(f.calls[0].ops[0].value, [enabled]);
    await f.controller.loadSettings(true);
    assert.deepEqual(copy(f.controller.getSnapshot().rows), [enabled]);
    switchControl(f.client.render(f.controller), onlyLabel).props.onChange({
        target: { checked: false },
    });
    for (const label of competing) {
        const control = switchControl(f.client.render(f.controller), label);
        assert.equal(control.props.disabled, false);
        assert.equal(control.props.checked, false);
    }
    assert.equal(await f.controller.save(), true);
    assert.deepEqual(f.calls[1].ops[0].value, [{ ...enabled, onlyWhenSessionMatches: false }]);
});

test("matching-model-only controls expose localized labels, help and checked state", async () => {
    const f = fixture([
        route("openai", "gpt", {
            preferWhenSessionMatches: false,
            onlyWhenSessionMatches: true,
        }),
    ]);
    await startModels(f);
    for (const locale of ["en", "zh"]) {
        f.client.setLanguage(locale);
        const tree = f.client.render(f.controller);
        const label =
            locale === "zh"
                ? "仅为同模型会话生成摘要"
                : "Generate summaries only for matching-model sessions";
        const control = switchControl(
            tree,
            `${locale === "zh" ? "摘要模型" : "Summary model"} 1 · ${label}`,
        );
        assert.equal(control.props.checked, true);
        assert.equal(control.props["aria-checked"], true);
        assert.equal(control.props.disabled, false);
        assert.ok(
            nodes(tree).some(
                (node) => node.type === "label" && node.props.htmlFor === control.props.id,
            ),
        );
        const help = nodes(tree).find(
            (node) => node.props.id === control.props["aria-describedby"],
        );
        assert.match(
            visibleText(help),
            locale === "zh" ? /供应商和模型均/ : /both provider and model/,
        );
        assert.match(visibleText(help), locale === "zh" ? /会话 Agent/ : /session Agent/);
        assert.match(visibleText(help), locale === "zh" ? /跳过/ : /skipped/);
        assert.match(visibleText(help), locale === "zh" ? /互斥/ : /mutually exclusive/);
        assert.match(visibleText(help), locale === "zh" ? /不会恢复/ : /does not restore/);
    }
});

test("matching-model-only rejects nonbooleans and conflicting modes on read and save", async () => {
    const invalidRows = [
        ...["true", "false", 1, 0, null, {}, []].map((value) =>
            route("openai", "gpt", { onlyWhenSessionMatches: value }),
        ),
        route("openai", "gpt", { onlyWhenSessionMatches: true }),
        route("openai", "gpt", {
            onlyWhenSessionMatches: true,
            preferWhenSessionMatches: false,
            useSessionAgent: true,
        }),
    ];
    for (const row of invalidRows) {
        const invalid = fixture([row]);
        await startModels(invalid);
        assert.equal(invalid.controller.getSnapshot().settingsStatus, "error");
        assert.equal(await invalid.controller.save(), false);
        assert.equal(invalid.calls.length, 0);
        const draft = fixture([route("openai", "gpt")]);
        await startModels(draft);
        draft.controller.edit([row]);
        assert.equal(draft.controller.canSave(), false);
        assert.equal(await draft.controller.save(), false);
        assert.equal(draft.calls.length, 0);
    }
});

test("session-only shorthand defaults other modes to off without mutating saved settings", async () => {
    const row = { provider: "openai", model: "gpt", onlyWhenSessionMatches: true };
    const f = fixture([row]);
    await startModels(f);
    assert.deepEqual(copy(f.controller.getSnapshot().rows), [
        route("openai", "gpt", { onlyWhenSessionMatches: true, preferWhenSessionMatches: false }),
    ]);
    assert.equal(f.controller.getSnapshot().dirty, false);
    assert.deepEqual(f.getEntry().value.summaryModels, [row]);
});

test("omitted session-Agent flags default to off without changing saved settings", async () => {
    const legacy = {
        provider: "openai",
        model: "gpt",
        reasoningEffort: "low",
        preferWhenSessionMatches: false,
    };
    const f = fixture([legacy], { revision: 11 });
    await startModels(f);
    assert.deepEqual(copy(f.controller.getSnapshot().rows), [
        route("openai", "gpt", { reasoningEffort: "low", preferWhenSessionMatches: false }),
    ]);
    assert.equal(f.controller.getSnapshot().dirty, false);
    assert.equal(f.controller.canSave(), false);
    assert.deepEqual(f.getEntry().value.summaryModels, [legacy]);
    assert.equal(Object.hasOwn(f.getEntry().value.summaryModels[0], "useSessionAgent"), false);
    assert.equal(
        Object.hasOwn(f.getEntry().value.summaryModels[0], "onlyWhenSessionMatches"),
        false,
    );
    assert.equal(f.controller.getSnapshot().rows[0].onlyWhenSessionMatches, false);
    const control = switchControl(
        f.client.render(f.controller),
        "Summary model 1 · Use the session Agent for summaries",
    );
    assert.equal(control.props.checked, false);
    assert.equal(control.props["aria-checked"], false);
    assert.equal(f.calls.length, 0, "loading settings must not write the normalized default");
    f.controller.change(0, "preferWhenSessionMatches", true);
    assert.equal(await f.controller.save(), true);
    assert.equal(f.calls[0].revision, 11);
    assert.deepEqual(f.calls[0].ops[0].value, [route("openai", "gpt", { reasoningEffort: "low" })]);
    assert.equal(f.controller.getSnapshot().revision, 12);
});

test("session-Agent toggles save real booleans with revision fencing and preserve other route fields", async () => {
    const initial = [
        route("openai", "gpt", { reasoningEffort: "low", preferWhenSessionMatches: false }),
        route("deepseek", "flash"),
    ];
    const f = fixture(initial, { revision: 19, ns: "include:fold-context-backend" });
    await startModels(f);
    const rowKeys = copy(f.controller.getSnapshot().rowKeys);
    const label = "Summary model 1 · Use the session Agent for summaries";
    switchControl(f.client.render(f.controller), label).props.onChange({
        target: { checked: true },
    });
    const enabled = [{ ...initial[0], useSessionAgent: true }, initial[1]];
    assert.deepEqual(copy(f.controller.getSnapshot().rows), enabled);
    assert.deepEqual(copy(f.controller.getSnapshot().rowKeys), rowKeys);
    assert.equal(f.controller.getSnapshot().revision, 19);
    assert.equal(f.calls.length, 0);
    assert.equal(await f.controller.save(), true);
    assert.deepEqual(f.calls[0], {
        ns: "include:fold-context-backend",
        revision: 19,
        ops: [{ op: "set", path: ["summaryModels"], value: enabled }],
    });
    assert.deepEqual(f.getEntry().value.summaryModels, enabled);
    assert.equal(typeof f.getEntry().value.summaryModels[0].useSessionAgent, "boolean");
    assert.equal(f.controller.getSnapshot().revision, 20);
    assert.equal(f.controller.getSnapshot().dirty, false);
    const control = switchControl(f.client.render(f.controller), label);
    assert.equal(control.props.checked, true);
    assert.equal(control.props["aria-checked"], true);
    control.props.onChange({ target: { checked: false } });
    assert.deepEqual(copy(f.controller.getSnapshot().rows), initial);
    assert.equal(await f.controller.save(), true);
    assert.deepEqual(f.calls[1], {
        ns: "include:fold-context-backend",
        revision: 20,
        ops: [{ op: "set", path: ["summaryModels"], value: initial }],
    });
    assert.deepEqual(f.getEntry().value.summaryModels, initial);
    assert.equal(typeof f.getEntry().value.summaryModels[0].useSessionAgent, "boolean");
    assert.equal(f.calls[0].ops[0].value[0].useSessionAgent, true);
    assert.deepEqual(copy(f.controller.getSnapshot().rowKeys), rowKeys);
    assert.equal(f.controller.getSnapshot().revision, 21);
    assert.equal(f.controller.getSnapshot().dirty, false);
});

test("nonboolean session-Agent flags reject settings without coercing or overwriting them", async (t) => {
    for (const value of ["true", "false", 1, 0, null, {}, []]) {
        await t.test(JSON.stringify(value), async () => {
            const invalid = route("deepseek", "flash", { useSessionAgent: value });
            const f = fixture([invalid]);
            await startModels(f);
            assert.equal(f.controller.getSnapshot().settingsStatus, "error");
            assert.match(visibleText(f.client.render(f.controller)), /Invalid summary settings/);
            assert.equal(f.controller.canSave(), false);
            assert.equal(await f.controller.save(), false);
            assert.deepEqual(f.getEntry().value.summaryModels, [invalid]);
            assert.equal(f.calls.length, 0);
        });
    }
});

test("add, dependent choices, toggle, reorder and delete stage one revision-fenced settings mutation", async () => {
    const f = fixture([route("deepseek", "flash")]);
    await startModels(f);
    const originalKeys = [...f.controller.getSnapshot().rowKeys];
    f.controller.add();
    assert.equal(f.controller.getSnapshot().rows[1].preferWhenSessionMatches, true);
    assert.equal(f.controller.getSnapshot().rows[1].useSessionAgent, false);
    assert.equal(f.controller.getSnapshot().rows[1].onlyWhenSessionMatches, false);
    assert.equal(
        switchControl(
            f.client.render(f.controller),
            "Summary model 2 · Use the session Agent for summaries",
        ).props.checked,
        false,
    );
    assert.equal(f.controller.canSave(), false);
    f.controller.change(1, "provider", "openai");
    f.controller.change(1, "model", "gpt");
    f.controller.change(1, "reasoningEffort", "high");
    f.controller.change(1, "preferWhenSessionMatches", false);
    const secondKey = f.controller.getSnapshot().rowKeys[1];
    f.controller.move(1, -1);
    assert.deepEqual(copy(f.controller.getSnapshot().rowKeys), [secondKey, ...originalKeys]);
    assert.equal(f.calls.length, 0, "draft interactions must not write configuration");
    assert.equal(await f.controller.save(), true);
    assert.deepEqual(f.calls, [
        {
            ns: "fold-context-backend",
            revision: 7,
            ops: [
                {
                    op: "set",
                    path: ["summaryModels"],
                    value: [
                        route("openai", "gpt", {
                            reasoningEffort: "high",
                            preferWhenSessionMatches: false,
                        }),
                        route("deepseek", "flash"),
                    ],
                },
            ],
        },
    ]);
    assert.equal(f.controller.getSnapshot().revision, 8);
    assert.equal(f.controller.getSnapshot().dirty, false);
    f.controller.remove(1);
    f.controller.remove(0);
    await f.controller.save();
    assert.deepEqual(f.calls[1].ops[0].value, [], "empty list persists the follow-session policy");
    assert.equal(f.calls[1].revision, 8);
});

test("unavailable persisted routes remain selectable and reorderable through partial catalog failure", async () => {
    const directory = {
        ...copy(catalog),
        failures: [{ id: "offline", name: "Offline provider", message: "Timed out" }],
    };
    const missing = route("offline", "retired", { reasoningEffort: "custom" });
    const f = fixture([missing, route("deepseek", "flash")], { catalog: directory });
    await startModels(f);
    let view = f.client.render(f.controller);
    assert.match(visibleText(view), /Some provider catalogs failed/);
    assert.match(visibleText(view), /Offline provider: Timed out/);
    assert.match(visibleText(view), /saved configuration is retained/);
    assert.equal(select(view, "Summary model 1 · Provider").props.value, "offline");
    assert.equal(select(view, "Summary model 1 · Model").props.value, "retired");
    assert.equal(select(view, "Summary model 1 · Reasoning effort").props.value, "custom");
    f.controller.move(0, 1);
    assert.equal(await f.controller.save(), true);
    assert.deepEqual(f.calls[0].ops[0].value[1], missing);
});

test("invalid explicit effort is retained and reported until the user deliberately selects Automatic", async () => {
    const f = fixture([route("openai", "gpt", { reasoningEffort: "retired-effort" })]);
    await startModels(f);
    f.controller.change(0, "preferWhenSessionMatches", false);
    let tree = f.client.render(f.controller);
    let effort = select(tree, "Summary model 1 · Reasoning effort");
    assert.equal(effort.props.value, "retired-effort");
    assert.equal(effort.props["aria-invalid"], true);
    assert.ok(effort.props["aria-describedby"]);
    assert.match(visibleText(tree), /does not support the selected effort/);
    assert.equal(f.controller.canSave(), false);
    f.controller.change(0, "model", "plain");
    assert.equal(f.controller.getSnapshot().rows[0].reasoningEffort, "retired-effort");
    f.controller.change(0, "provider", "deepseek");
    assert.equal(f.controller.getSnapshot().rows[0].model, "");
    assert.equal(f.controller.getSnapshot().rows[0].reasoningEffort, "retired-effort");
    f.controller.change(0, "model", "flash");
    effort = select(f.client.render(f.controller), "Summary model 1 · Reasoning effort");
    effort.props.onChange({ target: { value: "" } });
    assert.equal(Object.hasOwn(f.controller.getSnapshot().rows[0], "reasoningEffort"), false);
    assert.equal(await f.controller.save(), true);
    assert.equal(Object.hasOwn(f.calls[0].ops[0].value[0], "reasoningEffort"), false);
});

test("page controls have distinct accessible names, matching labels and stable boundary actions in both locales", async () => {
    const f = fixture([route("deepseek", "flash"), route("openai", "gpt")]);
    await startModels(f);
    const english = f.client.render(f.controller);
    assert.equal(button(english, "Summary model 1 · Move up").props.disabled, true);
    assert.equal(button(english, "Summary model 2 · Move down").props.disabled, true);
    const labels = nodes(english).filter((node) => node.type === "label");
    for (const input of nodes(english).filter((node) => ["input", "select"].includes(node.type)))
        assert.ok(labels.some((label) => label.props.htmlFor === input.props.id));
    const switches = nodes(english).filter((node) => node.props.role === "switch");
    assert.equal(switches.length, 6);
    assert.equal(new Set(switches.map((control) => control.props.id)).size, 6);
    assert.equal(new Set(switches.map((control) => control.props["aria-label"])).size, 6);
    const firstPriority = switchControl(
        english,
        "Summary model 1 · Prioritize when matching the session",
    );
    const secondPriority = switchControl(
        english,
        "Summary model 2 · Prioritize when matching the session",
    );
    assert.equal(firstPriority.props["aria-checked"], true);
    assert.equal(secondPriority.props["aria-checked"], true);
    for (const index of [1, 2])
        assert.equal(
            switchControl(english, `Summary model ${index} · Use the session Agent for summaries`)
                .props["aria-checked"],
            false,
        );
    secondPriority.props.onChange({ target: { checked: false } });
    assert.equal(f.controller.getSnapshot().rows[1].preferWhenSessionMatches, false);
    button(f.client.render(f.controller), "Summary model 2 · Move up").props.onClick();
    assert.equal(f.controller.getSnapshot().rows[0].model, "gpt");
    f.client.setLanguage("zh");
    const chinese = f.client.render(f.controller);
    assert.match(visibleText(chinese), /匹配会话时优先/);
    assert.match(visibleText(chinese), /自动（供应商默认值）/);
    assert.ok(button(chinese, "摘要模型 1 · 删除"));
    assert.doesNotMatch(visibleText(chinese), /summarySettings[A-Z]/);
});

test("session-Agent switches pair distinct ids, labels, checked state and help text in both locales", async () => {
    const f = fixture([
        route("deepseek", "flash"),
        route("openai", "gpt", { useSessionAgent: true, preferWhenSessionMatches: false }),
    ]);
    await startModels(f);
    for (const locale of ["en", "zh"]) {
        f.client.setLanguage(locale);
        const tree = f.client.render(f.controller);
        const all = nodes(tree);
        const text = locale === "zh" ? "沿用会话生成摘要" : "Use the session Agent for summaries";
        const controls = [1, 2].map((index) =>
            switchControl(
                tree,
                `${locale === "zh" ? "摘要模型" : "Summary model"} ${index} · ${text}`,
            ),
        );
        assert.equal(new Set(controls.map((control) => control.props.id)).size, 2);
        assert.equal(new Set(controls.map((control) => control.props["aria-describedby"])).size, 2);
        for (const [index, control] of controls.entries()) {
            assert.equal(control.props.type, "checkbox");
            assert.equal(control.props.checked, index === 1);
            assert.equal(control.props["aria-checked"], index === 1);
            assert.equal(control.props.disabled, false);
            assert.ok(control.props.id);
            const labels = all.filter(
                (node) => node.type === "label" && node.props.htmlFor === control.props.id,
            );
            assert.equal(labels.length, 1);
            assert.equal(visibleText(labels[0]).trim(), text);
            const help = all.find((node) => node.props?.id === control.props["aria-describedby"]);
            assert.equal(help?.type, "p");
            assert.match(visibleText(help), locale === "zh" ? /默认关闭/ : /Off by default/);
            assert.match(
                visibleText(help),
                locale === "zh" ? /匹配当前会话/ : /session provider and model/,
            );
        }
        assert.doesNotMatch(visibleText(tree), /summarySettings[A-Z]/);
    }
});

test("remote configuration changes retain the draft and original revision until explicit reload", async () => {
    const f = fixture([route("deepseek", "flash")]);
    await startModels(f);
    f.controller.change(0, "preferWhenSessionMatches", false);
    f.setEntry(descriptor([route("openai", "gpt")], 8));
    await f.controller.loadSettings();
    assert.equal(f.controller.getSnapshot().conflicted, true);
    assert.equal(f.controller.getSnapshot().revision, 7);
    assert.equal(f.controller.getSnapshot().rows[0].provider, "deepseek");
    assert.equal(await f.controller.save(), false);
    assert.equal(f.calls.length, 0);
    const tree = f.client.render(f.controller);
    assert.match(visibleText(tree), /Another page changed these settings/);
    const control = switchControl(tree, "Summary model 1 · Use the session Agent for summaries");
    assert.equal(control.props.disabled, true);
    control.props.onChange({ target: { checked: true } });
    assert.equal(f.controller.getSnapshot().rows[0].useSessionAgent, false);
    await button(tree, "Reload and discard unsaved changes").props.onClick();
    assert.equal(f.controller.getSnapshot().revision, 8);
    assert.equal(f.controller.getSnapshot().rows[0].provider, "openai");
    assert.equal(f.controller.getSnapshot().conflicted, false);
    assert.equal(f.controller.getSnapshot().dirty, false);
});

test("conflicted and rejected saves preserve every draft field and show errors without automatic overwrite", async () => {
    const f = fixture([route("openai", "gpt", { reasoningEffort: "high" })]);
    await startModels(f);
    f.controller.change(0, "preferWhenSessionMatches", false);
    const before = copy(f.controller.getSnapshot().rows);
    let attempts = 0;
    f.remote.settings.mutate = async () => {
        attempts += 1;
        return failure("settings/conflict", "Expected revision 7, got 8");
    };
    assert.equal(await f.controller.save(), false);
    assert.deepEqual(copy(f.controller.getSnapshot().rows), before);
    assert.equal(f.controller.getSnapshot().conflicted, true);
    assert.equal(await f.controller.save(), false);
    assert.equal(attempts, 1);
    await f.controller.loadSettings(true);
    f.controller.change(0, "preferWhenSessionMatches", false);
    f.remote.settings.mutate = async () =>
        failure("settings/rejected", "Host validation refused this model");
    assert.equal(await f.controller.save(), false);
    assert.match(visibleText(f.client.render(f.controller)), /Host validation refused this model/);
    assert.deepEqual(copy(f.controller.getSnapshot().rows), before);
    assert.equal(f.controller.canSave(), true, "ordinary rejection permits a deliberate retry");
});

test("catalog failure preserves saved rows, shows a retry and permits saving an explicit empty list", async () => {
    const f = fixture([route("offline", "retired", { reasoningEffort: "custom" })]);
    f.remote.session.modelCatalog = async () => failure("provider/unavailable", "Catalog offline");
    await startModels(f);
    assert.equal(f.controller.getSnapshot().catalogStatus, "error");
    assert.equal(f.controller.getSnapshot().rows[0].reasoningEffort, "custom");
    assert.match(visibleText(f.client.render(f.controller)), /Catalog offline/);
    assert.ok(button(f.client.render(f.controller), "Refresh model catalog"));
    f.controller.remove(0);
    assert.equal(await f.controller.save(), true);
    assert.deepEqual(f.calls[0].ops[0].value, []);
});

test("suffix namespace is persisted exactly and read-only or malformed settings cannot be overwritten", async () => {
    const f = fixture([route("deepseek", "flash")], { ns: "include:fold-context-backend" });
    await startModels(f);
    f.controller.remove(0);
    await f.controller.save();
    assert.equal(f.calls[0].ns, "include:fold-context-backend");
    const readOnly = fixture([route("deepseek", "flash")], { writable: false });
    await startModels(readOnly);
    readOnly.controller.remove(0);
    assert.equal(await readOnly.controller.save(), false);
    assert.equal(readOnly.calls.length, 0);
    assert.match(visibleText(readOnly.client.render(readOnly.controller)), /read-only/);
    const control = switchControl(
        readOnly.client.render(readOnly.controller),
        "Summary model 1 · Use the session Agent for summaries",
    );
    assert.equal(control.props.disabled, true);
    control.props.onChange({ target: { checked: true } });
    assert.equal(readOnly.controller.getSnapshot().rows[0].useSessionAgent, false);
    assert.equal(readOnly.calls.length, 0);
    const malformed = fixture([{ provider: "openai", model: "gpt", reasoningEffort: 42 }]);
    await startModels(malformed);
    assert.equal(malformed.controller.getSnapshot().settingsStatus, "error");
    assert.match(
        visibleText(malformed.client.render(malformed.controller)),
        /Invalid summary settings/,
    );
    assert.equal(await malformed.controller.save(), false);
});

test("overlapping saves serialize at the UI boundary and cannot mutate the submitted snapshot", async () => {
    const f = fixture([route("deepseek", "flash")]);
    await startModels(f);
    f.controller.change(0, "preferWhenSessionMatches", false);
    const pending = deferred();
    let request;
    f.remote.settings.mutate = async (ns, ops, revision) => {
        request = { ns, ops, revision };
        return pending.promise;
    };
    const save = f.controller.save();
    assert.equal(f.controller.getSnapshot().saving, true);
    const before = copy(f.controller.getSnapshot().rows);
    const control = switchControl(
        f.client.render(f.controller),
        "Summary model 1 · Use the session Agent for summaries",
    );
    assert.equal(control.props.disabled, true);
    control.props.onChange({ target: { checked: true } });
    assert.deepEqual(copy(f.controller.getSnapshot().rows), before);
    assert.equal(await f.controller.save(), false);
    f.controller.remove(0);
    assert.equal(f.controller.getSnapshot().rows.length, 1);
    pending.resolve(ok(descriptor(copy(request.ops[0].value), 8)));
    assert.equal(await save, true);
    assert.equal(f.controller.getSnapshot().saved, true);
    assert.match(
        visibleText(f.client.render(f.controller)),
        /Saved\. Changes apply at the next safe decision boundary/,
    );
});

test("late reads cannot replace newer catalog state and teardown ignores pending settlements", async () => {
    const f = fixture();
    await startModels(f);
    const first = deferred(),
        second = deferred();
    let reads = 0;
    f.remote.session.modelCatalog = () => (++reads === 1 ? first : second).promise;
    const oldRead = f.controller.loadCatalog(),
        newRead = f.controller.loadCatalog();
    second.resolve(ok({ ...copy(catalog), groups: [catalog.groups[1]] }));
    await newRead;
    first.resolve(ok({ ...copy(catalog), groups: [catalog.groups[0]] }));
    await oldRead;
    assert.equal(f.controller.getSnapshot().groups[0].id, "openai");
    const late = deferred();
    f.remote.settings.describe = () => late.promise;
    const loadSettings = f.controller.loadSettings();
    const before = f.controller.getSnapshot();
    f.controller.stop();
    late.resolve(
        ok({ writable: true, namespaces: [descriptor([route("deepseek", "flash")], 99)] }),
    );
    await loadSettings;
    assert.equal(f.controller.getSnapshot(), before);
});

test("reconnect fences an in-flight save and preserves a draft even when another Host reuses the revision", async () => {
    const f = fixture([route("deepseek", "flash")]);
    await startModels(f);
    f.controller.change(0, "preferWhenSessionMatches", false);
    const pending = deferred();
    f.remote.settings.mutate = () => pending.promise;
    const oldSave = f.controller.save();
    f.setEntry(descriptor([route("openai", "gpt")], 7));
    await f.controller.reconnect();
    assert.equal(f.controller.getSnapshot().conflicted, true);
    assert.equal(f.controller.getSnapshot().saving, false);
    assert.equal(f.controller.getSnapshot().rows[0].provider, "deepseek");
    pending.resolve(
        ok(descriptor([route("deepseek", "flash", { preferWhenSessionMatches: false })], 8)),
    );
    assert.equal(await oldSave, false);
    assert.equal(f.controller.getSnapshot().revision, 7);
    assert.equal(f.controller.getSnapshot().conflicted, true);
    await f.controller.loadSettings(true);
    assert.equal(f.controller.getSnapshot().rows[0].provider, "openai");
    assert.equal(f.controller.getSnapshot().conflicted, false);
});

test("loading states are visible and refreshing the catalog cannot bypass a known invalid effort", async () => {
    const f = fixture([route("openai", "gpt", { reasoningEffort: "unsupported" })]);
    assert.match(visibleText(f.client.render(f.controller)), /Loading summary settings/);
    assert.match(visibleText(f.client.render(f.controller)), /Loading model catalog/);
    await startModels(f);
    f.controller.change(0, "preferWhenSessionMatches", false);
    const pending = deferred();
    f.remote.session.modelCatalog = () => pending.promise;
    const refresh = f.controller.loadCatalog();
    assert.equal(f.controller.canSave(), false);
    assert.match(
        visibleText(f.client.render(f.controller)),
        /does not support the selected effort/,
    );
    pending.resolve(ok(catalog));
    await refresh;
    assert.equal(f.controller.getSnapshot().rows[0].reasoningEffort, "unsupported");
    assert.equal(f.calls.length, 0);
});

test("mounted page subscribes to configuration, adapter and reconnect events and cleans up on unmount", async () => {
    const f = fixture([route("deepseek", "flash")]);
    f.client.page();
    f.client.mount();
    await settle();
    assert.equal(f.client.remoteListeners.size, 2);
    assert.equal(f.client.localListeners.size, 1);
    button(f.client.page(), "Summary models").props.onClick();
    assert.match(visibleText(f.client.page()), /Flash/);
    f.setEntry(descriptor([route("openai", "gpt")], 8));
    f.client.remoteListeners.get("settings/document-updated")("fold-context-backend", 8);
    await settle();
    assert.match(visibleText(f.client.page()), /GPT/);
    f.setCatalog({
        ...copy(catalog),
        failures: [{ id: "offline", name: "Offline", message: "Unavailable" }],
    });
    f.client.remoteListeners.get("llm/adapters-updated")();
    await settle();
    assert.match(visibleText(f.client.page()), /Some provider catalogs failed/);
    f.client.unmount();
    assert.equal(f.client.remoteListeners.size, 0);
    assert.equal(f.client.localListeners.size, 0);
    f.client.dispose();
    assert.equal(f.calls.length, 0, "mounting, refreshing and unmounting must never save settings");
});

async function startModels(f) {
    await f.controller.start();
    assert.equal(f.controller.navigate("models"), true);
}

function policyDefaults() {
    return copy(load().plugin.normalizePolicyOverrides({}));
}

test("all policy controls render inherited, editable and localized without group switches", async () => {
    const f = fixture([route("deepseek", "flash"), route("openai", "gpt")]);
    await f.controller.start();
    assert.equal(f.controller.getSnapshot().dirty, false);
    for (const locale of ["en", "zh"]) {
        f.client.setLanguage(locale);
        const tree = f.client.render(f.controller);
        const all = nodes(tree);
        assert.equal(all.filter((node) => node.type === "details").length, 4);
        const controls = all.filter(
            (node) =>
                ["input", "select"].includes(node.type) && node.props.id?.includes("-policy-"),
        );
        assert.equal(controls.length, 7);
        assert.equal(new Set(controls.map((node) => node.props.id)).size, 7);
        assert.equal(new Set(controls.map((node) => node.props["aria-label"])).size, 7);
        for (const control of controls) {
            assert.ok(
                all.some(
                    (node) => node.type === "label" && node.props.htmlFor === control.props.id,
                ),
            );
            assert.equal(control.props.disabled, false);
            assert.equal(control.props.value, control.props.type === "range" ? 50 : "");
            assert.ok(!control.props.required);
        }
        assert.doesNotMatch(visibleText(tree), /policy_[a-z]|policySettingsTitle/);
        assert.match(
            visibleText(tree),
            locale === "zh" ? /窗口与自动摘要/ : /Window and automation/,
        );
    }
    f.controller.changePolicy("compaction", "targetTokens", "170000");
    assert.equal(f.controller.canSave(), true);
    f.controller.resetPolicy("compaction");
    assert.deepEqual(copy(f.controller.getSnapshot().policyDraft.compaction), {});
    assert.equal(f.controller.getSnapshot().dirty, false);
});

test("token units validate in the built Client, save as numbers and preserve inheritance", async () => {
    const f = fixture([route("deepseek", "flash")]);
    await f.controller.start();
    const key = "targetTokens";
    const control = nodes(f.client.render(f.controller)).find(
        (node) => node.props.id === `settings-policy-compaction-${key}`,
    );
    assert.equal(control.props.type, "text");
    for (const invalid of ["2kabc", "1.0001k", "-2k", "9007199254740992", "1e3"]) {
        f.controller.changePolicy("compaction", key, invalid);
        assert.equal(f.controller.canSave(), false, invalid);
        assert.equal(await f.controller.save(), false);
    }
    assert.equal(f.calls.length, 0);
    for (const [value, expected] of [
        ["2k", 2000],
        ["20K", 20000],
        ["1.5m", 1500000],
        ["1", 1],
    ]) {
        control.props.onChange({ target: { value } });
        assert.equal(await f.controller.save(), true);
        assert.equal(f.calls.at(-1).ops[0].value.compaction[key], expected);
        f.controller.changePolicy("compaction", key, String(expected));
        assert.equal(f.controller.getSnapshot().dirty, false);
    }
    f.controller.changePolicy("compaction", key, "   ");
    assert.equal(await f.controller.save(), true);
    assert.deepEqual(f.calls.at(-1).ops[0].value.compaction, {});
});

test("release preference slider localizes endpoints, saves integer overrides and resets inheritance", async () => {
    const f = fixture();
    await f.controller.start();
    const slider = () =>
        nodes(f.client.render(f.controller)).find(
            (node) => node.props.id === "settings-policy-scheduling-releasePreference",
        );
    assert.equal(slider().props.type, "range");
    assert.equal(slider().props.min, 0);
    assert.equal(slider().props.max, 100);
    assert.equal(slider().props.step, 1);
    assert.equal(slider().props.value, 50);
    assert.match(slider().props["aria-valuetext"], /^50 · Default preview$/);
    assert.equal(f.controller.getSnapshot().dirty, false);
    for (const locale of ["en", "zh"]) {
        f.client.setLanguage(locale);
        const text = visibleText(f.client.render(f.controller));
        assert.match(text, locale === "en" ? /Cost priority/ : /成本优先/);
        assert.match(text, locale === "en" ? /Context priority/ : /上下文优先/);
    }
    f.client.setLanguage("en");
    for (const value of ["0", "50", "100"]) {
        slider().props.onChange({ target: { value } });
        assert.ok(slider().props["aria-valuetext"].startsWith(`${value} · `));
        assert.equal(await f.controller.save(), true);
        assert.equal(f.calls.at(-1).ops[0].value.scheduling.releasePreference, Number(value));
    }
    for (const value of ["-1", "101", "0.5", "NaN", "Infinity"]) {
        f.controller.changePolicy("scheduling", "releasePreference", value);
        assert.equal(slider().props["aria-invalid"], true);
        assert.equal(await f.controller.save(), false);
    }
    button(f.client.render(f.controller), "Release preference · Use default").props.onClick();
    assert.equal(await f.controller.save(), true);
    assert.deepEqual(f.calls.at(-1).ops[0].value.scheduling, {});
    assert.equal(slider().props.value, 50);
    const readOnly = fixture([], { writable: false });
    await readOnly.controller.start();
    const locked = nodes(readOnly.client.render(readOnly.controller)).find(
        (node) => node.props.id === "settings-policy-scheduling-releasePreference",
    );
    assert.equal(locked.props.disabled, true);
    locked.props.onChange({ target: { value: "100" } });
    assert.equal(readOnly.controller.getSnapshot().dirty, false);
});

test("boolean, enum and numeric overrides round-trip and clearing restores field inheritance", async () => {
    const f = fixture([route("deepseek", "flash")]);
    await f.controller.start();
    const control = (id) =>
        nodes(f.client.render(f.controller)).find((node) => node.props.id === id);
    control("settings-policy-compaction-auto").props.onChange({ target: { value: "false" } });
    control("settings-policy-summary-images").props.onChange({ target: { value: "references" } });
    assert.equal(control("settings-policy-compaction-cacheReadRatio"), undefined);
    f.controller.changePolicy("scheduling", "releasePreference", "0");
    f.controller.changePolicy("reminders", "enabled", false);
    assert.equal(control("settings-policy-compaction-auto").props.value, "false");
    assert.equal(await f.controller.save(), true);
    assert.deepEqual(f.calls[0].ops[0].value, {
        compaction: { auto: false },
        scheduling: { releasePreference: 0 },
        summary: { images: "references" },
        reminders: { enabled: false },
    });
    assert.equal(f.calls[0].revision, 7);
    assert.deepEqual(
        f.calls[0].ops.map((op) => op.path),
        [["policy"]],
    );
    assert.deepEqual(f.getEntry().value.summaryModels, [route("deepseek", "flash")]);
    assert.equal(f.controller.getSnapshot().revision, 8);
    assert.equal(f.controller.getSnapshot().dirty, false);
    assert.match(visibleText(f.client.render(f.controller)), /next safe decision boundary/);
    for (const [group, key] of [
        ["compaction", "auto"],
        ["summary", "images"],
        ["scheduling", "releasePreference"],
        ["reminders", "enabled"],
    ])
        f.controller.changePolicy(group, key, "");
    assert.equal(await f.controller.save(), true);
    assert.deepEqual(f.calls[1].ops[0].value, policyDefaults());
    assert.equal(Object.hasOwn(f.calls[1].ops[0].value.compaction, "modelPolicies"), false);
});

test("unrelated model edits never turn inherited policy fields or model lists into explicit overrides", async () => {
    const f = fixture([route("deepseek", "flash")]);
    await f.controller.start();
    f.controller.change(0, "preferWhenSessionMatches", false);
    f.controller.change(0, "preferWhenSessionMatches", true);
    assert.equal(f.controller.getSnapshot().dirty, false);
    f.controller.changePolicy("compaction", "targetTokens", "   ");
    assert.equal(f.controller.getSnapshot().dirty, false);
    assert.ok(f.controller.navigate("models"));
    f.controller.change(0, "useSessionAgent", true);
    assert.equal(await f.controller.save(), true);
    assert.deepEqual(
        f.calls[0].ops.map((op) => op.path),
        [["summaryModels"]],
    );
    assert.deepEqual(f.getEntry().value.policy, policyDefaults());
});

test("policy validation retains invalid drafts and blocks saves", async () => {
    const f = fixture();
    await f.controller.start();
    for (const invalid of ["0", "-1", "1.5", "Infinity", "NaN", "not-a-number"]) {
        f.controller.changePolicy("compaction", "targetTokens", invalid);
        assert.equal(f.controller.canSave(), false, invalid);
        assert.equal(f.controller.getSnapshot().policyDraft.compaction.targetTokens, invalid);
        assert.equal(await f.controller.save(), false);
    }
    assert.match(visibleText(f.client.render(f.controller)), /Target window/);
    assert.equal(f.calls.length, 0);
    f.controller.changePolicy("compaction", "targetTokens", "170000");
    assert.equal(f.controller.canSave(), true);
    f.controller.changePolicy("compaction", "cacheReadRatio", "1.01");
    assert.equal(f.controller.canSave(), false);
    f.controller.changePolicy("compaction", "cacheReadRatio", "0.1");
    assert.equal(f.controller.canSave(), true);
});

test("window edits preserve mixed-route and unavailable cache prices", async () => {
    const prices = [
        { provider: "offline", model: "old", cacheReadRatio: 0 },
        { provider: "openai", model: "gpt", cacheReadRatio: 0.2 },
    ];
    const f = fixture([], { policies: { compaction: {
        auto: false, cacheReadRatio: 0.4,
        modelPolicies: [{ ...prices[0], targetTokens: 30000 }, prices[1]],
    } } });
    await f.controller.start();
    const view = () => f.client.render(f.controller);
    const byId = (id) => nodes(view()).find((node) => node.props.id === id);
    assert.equal(byId("settings-model-0-provider").props.disabled, true);
    assert.equal(byId("settings-model-0-model").props.disabled, true);
    assert.equal(byId("settings-model-0-cacheReadRatio"), undefined);
    f.controller.changePolicyModel(0, "provider", "deepseek");
    f.controller.changePolicyModel(0, "cacheReadRatio", 1);
    button(view(), "Session model policy 1 · Remove window override").props.onClick();
    assert.equal(byId("settings-model-0-targetTokens"), undefined);
    assert.deepEqual(copy(f.controller.getSnapshot().policyDraft.compaction.modelPolicies), prices);
    const picker = nodes(view()).find((node) => node.type === "select" &&
        nodes(node).some((child) => child.type === "option" && visibleText(child) === "offline / old"));
    picker.props.onChange({ target: { value: "0" } });
    byId("settings-model-0-targetTokens").props.onChange({ target: { value: "40000" } });
    f.controller.addPolicyModel();
    f.controller.changePolicyModel(2, "provider", "deepseek");
    f.controller.changePolicyModel(2, "model", "flash");
    f.controller.changePolicyModel(2, "targetTokens", "170000");
    f.controller.resetPolicy("compaction");
    assert.equal(await f.controller.save(), true);
    assert.deepEqual(f.calls.at(-1).ops[0].value.compaction, {
        cacheReadRatio: 0.4, modelPolicies: prices,
    });
    assert.equal(f.controller.navigate("cache-prices"), true);
    assert.match(visibleText(view()), /Routes outside the catalog/);
    const offline = nodes(view()).find((node) => node.props["aria-label"] ===
        "offline · old · Cache-hit / cache-miss price ratio");
    assert.equal(offline.props.defaultValue, 0);
    button(view(), "offline · old · Use fallback ratio").props.onClick();
    assert.equal(await f.controller.save(), true);
    assert.deepEqual(f.calls.at(-1).ops[0].value.compaction.modelPolicies, [prices[1]]);
});

test("duplicate per-model routes block save until corrected", async () => {
    const f = fixture();
    await f.controller.start();
    for (let i = 0; i < 2; i++) {
        f.controller.addPolicyModel();
        f.controller.changePolicyModel(i, "provider", "openai");
        f.controller.changePolicyModel(i, "model", "gpt");
    }
    assert.equal(f.controller.canSave(), false);
    assert.match(visibleText(f.client.render(f.controller)), /Session model policy 2/);
    f.controller.changePolicyModel(1, "model", "plain");
    assert.equal(f.controller.canSave(), true);
});

test("policy-only remote conflicts retain draft and revision until explicit reload", async () => {
    const f = fixture();
    await f.controller.start();
    f.controller.changePolicy("compaction", "targetTokens", "170000");
    const remote = descriptor([], 8);
    remote.value.policy.summary.images = "references";
    f.setEntry(remote);
    await f.controller.loadSettings();
    assert.equal(f.controller.getSnapshot().conflicted, true);
    assert.equal(f.controller.getSnapshot().revision, 7);
    assert.equal(f.controller.getSnapshot().policyDraft.compaction.targetTokens, "170000");
    assert.equal(f.controller.canSave(), false);
    await f.controller.loadSettings(true);
    assert.equal(f.controller.getSnapshot().revision, 8);
    assert.equal(f.controller.getSnapshot().policyDraft.summary.images, "references");
    assert.equal(f.controller.getSnapshot().dirty, false);
});

test("policy changes are frozen during save and rejected revision receipts retain the draft", async () => {
    const f = fixture();
    await f.controller.start();
    f.controller.changePolicy("compaction", "targetTokens", "170000");
    const pending = deferred();
    let request;
    f.remote.settings.mutate = async (ns, ops, revision) => {
        request = copy({ ns, ops, revision });
        return pending.promise;
    };
    const saving = f.controller.save();
    f.controller.changePolicy("compaction", "targetTokens", "180000");
    f.controller.resetPolicy("compaction");
    f.controller.inheritPolicyModels();
    assert.equal(f.controller.getSnapshot().policyDraft.compaction.targetTokens, "170000");
    assert.equal(request.ops[0].value.compaction.targetTokens, 170000);
    pending.resolve(ok(descriptor([], 6)));
    assert.equal(await saving, false);
    assert.equal(f.controller.getSnapshot().revision, 7);
    assert.equal(f.controller.getSnapshot().dirty, true);
});

for (const [kind, invalidate] of [
    ["missing", (entry) => delete entry.value.policy],
    ["undefined", (entry) => (entry.value.policy = undefined)],
    ["null", (entry) => (entry.value.policy = null)],
    ["array", (entry) => (entry.value.policy = [])],
    ["invalid value", (entry) => (entry.value.policy.summary.images = "invalid")],
    ["legacy wrapper", (entry) => (entry.value.policy.compaction = { enabled: true, values: {} })],
    ["legacy field", (entry) => (entry.value.policy.scheduling.paybackTurns = 24)],
    ["removed TTL", (entry) => (entry.value.policy.scheduling.cacheTtlMs = 0)],
    ["removed suffix", (entry) => (entry.value.policy.scheduling.immediateReleaseSuffixTokens = 0)],
]) {
    test(`${kind} policy documents reject load without saving defaults`, async () => {
        const f = fixture([route("deepseek", "flash")]);
        invalidate(f.getEntry());
        await f.controller.start();
        const state = f.controller.getSnapshot();
        assert.equal(state.settingsStatus, "error");
        assert.equal(state.policyDraft, null);
        assert.equal(f.controller.canEdit(), false);
        assert.equal(f.controller.canSave(), false);
        assert.equal(await f.controller.save(), false);
        assert.equal(f.calls.length, 0);
        if (["missing", "undefined", "null", "array"].includes(kind)) {
            assert.equal(state.settingsError.key, "summarySettingsResponse");
            assert.match(
                visibleText(f.client.render(f.controller)),
                /unrecognized settings response/,
            );
        }
    });
    test(`${kind} policy save receipts preserve draft and revision`, async () => {
        const f = fixture();
        await f.controller.start();
        f.controller.changePolicy("compaction", "targetTokens", "170000");
        f.remote.settings.mutate = async () => {
            const entry = descriptor([], 8);
            invalidate(entry);
            return ok(entry);
        };
        assert.equal(await f.controller.save(), false);
        const state = f.controller.getSnapshot();
        assert.equal(state.dirty, true);
        assert.equal(state.revision, 7);
        assert.equal(state.saved, false);
        assert.equal(state.policyDraft.compaction.targetTokens, "170000");
        assert.match(visibleText(f.client.render(f.controller)), /Could not save/);
        if (["missing", "undefined", "null", "array"].includes(kind))
            assert.equal(state.saveError.key, "summarySettingsResponse");
    });
}

test("remote canonical values matching a numeric draft acknowledge the new revision without false conflict", async () => {
    const f = fixture();
    await f.controller.start();
    f.controller.changePolicy("compaction", "targetTokens", "170000");
    const remote = descriptor([], 8);
    remote.value.policy.compaction.targetTokens = 170000;
    f.setEntry(remote);
    await f.controller.loadSettings();
    assert.equal(f.controller.getSnapshot().conflicted, false);
    assert.equal(f.controller.getSnapshot().dirty, false);
    assert.equal(f.controller.getSnapshot().revision, 8);
    assert.equal(f.controller.getSnapshot().policyDraft.compaction.targetTokens, 170000);
    assert.equal(f.calls.length, 0);
});

test("shared settings offer summary models and reject the removed model costs page", async () => {
    const f = fixture([route("openai", "gpt")]);
    await f.controller.start();
    const tree = () => f.client.render(f.controller);
    assert.equal(button(tree(), "Model costs"), undefined);
    assert.equal(f.controller.navigate("costs"), false);
    assert.equal(f.controller.getSnapshot().page, "home");
    button(tree(), "Summary models").props.onClick();
    assert.ok(select(tree(), "Summary model 1 · Provider"));
    assert.deepEqual(f.calls, []);
});

test("preset settings display explicit values, fall back to common fields and save to the preset", async () => {
    const policies = policyDefaults();
    policies.compaction.targetTokens = 200000;
    const alpha = policyDefaults();
    alpha.compaction.targetTokens = 150000;
    alpha.scheduling.releasePreference = 39;
    const f = fixture([], {
        policies,
        presetPolicies: { alpha },
        presets: [
            { id: "alpha", name: "Alpha" },
            { id: "beta", name: "Beta" },
        ],
    });
    await f.controller.start();
    const tree = () => f.client.render(f.controller);
    const scope = () =>
        nodes(tree()).find((n) => n.type === "select" && n.props.id?.endsWith("-scope"));
    const choose = (id) => scope().props.onChange({ target: { value: id } });
    const scopeRow = nodes(tree()).find((n) => n.props?.className === "fc-settings-scope-row");
    assert.equal(scopeRow.props.children[0].type, "select");
    assert.ok(button(scopeRow, "Refresh presets"));
    assert.equal(button(tree(), "Runtime policies").props["aria-current"], "true");
    choose("alpha");
    await settle();
    assert.match(visibleText(tree()), /Effective value: 150000 · Agent preset/);
    assert.match(visibleText(tree()), /39 Agent preset/);
    assert.match(visibleText(tree()), /up to about 0\.64 uncached tokens/);
    assert.match(visibleText(tree()), /Effective value: 8192 · Plugin default/);
    assert.ok(button(tree(), "Save to Alpha"));
    f.controller.changePolicy("compaction", "targetTokens", "");
    assert.match(visibleText(tree()), /Effective value: 200000 · Common configuration/);
    assert.equal(f.controller.selectPreset("beta"), false);
    assert.equal(await f.controller.save(), true);
    assert.deepEqual(f.presetCalls, [
        {
            id: "alpha",
            revision: "1",
            policy: {
                ...policyDefaults(),
                scheduling: { releasePreference: 39 },
            },
        },
    ]);
    assert.deepEqual(f.calls, []);
    assert.deepEqual(f.getEntry().value.policy, policies);
    choose("beta");
    await settle();
    assert.match(visibleText(tree()), /Effective values are unavailable/i);
    assert.equal(f.controller.canEdit(), false);
    assert.equal(await f.controller.save(), false);
});

test("a common policy update received during a preset save is loaded after the save", async () => {
    const f = fixture([], {
        presetPolicies: { alpha: policyDefaults() },
        presets: [{ id: "alpha", name: "Alpha" }],
    });
    await f.controller.start();
    f.controller.selectPreset("alpha");
    await settle();
    f.controller.changePolicy("compaction", "auto", false);

    const gate = deferred();
    const savePresetPolicy = f.remote.foldContextSettings.savePresetPolicy;
    f.remote.foldContextSettings.savePresetPolicy = async (...args) => {
        await gate.promise;
        return savePresetPolicy(...args);
    };
    const saving = f.controller.save();
    const entry = f.getEntry();
    f.setEntry({
        ...entry,
        revision: entry.revision + 1,
        value: { ...entry.value, policy: { reminders: { enabled: false } } },
    });
    await f.controller.loadSettings();
    gate.resolve();
    assert.equal(await saving, true);
    assert.equal(f.controller.state.revision, entry.revision + 1);
    assert.equal(f.controller.state.genericPolicy.reminders.enabled, false);
    assert.equal(f.controller.state.policyDraft.compaction.auto, false);
    assert.equal(f.controller.state.saved, true);
});

test("switching presets during a roster refresh loads the final selection", async () => {
    const presets = [
        { id: "alpha", name: "Alpha" },
        { id: "beta", name: "Beta" },
    ];
    const f = fixture([], { presets });
    await f.controller.start();
    const pending = deferred();
    const calls = [];
    f.remote.agentPresets.list = () => pending.promise;
    f.remote.foldContextSettings.presetPolicy = async (id) => {
        calls.push(id);
        return ok({ policy: policyDefaults(), revision: "1" });
    };
    const refresh = f.controller.loadPresets();
    assert.equal(f.controller.selectPreset("alpha"), true);
    assert.equal(f.controller.selectPreset("beta"), true);
    pending.resolve(ok({ presets }));
    await refresh;
    assert.deepEqual(calls, ["beta"]);
    assert.equal(f.controller.getSnapshot().presetStatus, "ready");
    assert.equal(f.controller.presetReadable(), true);
});

for (const source of ["preset", "generic"]) {
    test(`adding a model preserves the inherited ${source} rules`, async () => {
        const policies = policyDefaults();
        const preset = policyDefaults();
        const inherited = { provider: "deepseek", model: "flash", cacheReadRatio: 0 };
        (source === "generic" ? policies : preset).compaction.modelPolicies = [inherited];
        const f = fixture([], {
            policies,
            presetPolicies: { alpha: preset },
            presets: [{ id: "alpha" }],
        });
        await f.controller.start();
        f.controller.selectPreset("alpha");
        await settle();
        f.controller.addPolicyModel();
        const index = source === "preset" ? 1 : 0;
        f.controller.changePolicyModel(index, "provider", "openai");
        f.controller.changePolicyModel(index, "model", "gpt");
        f.controller.changePolicyModel(index, "targetTokens", "17000");
        assert.equal(await f.controller.save(), true);
        assert.deepEqual(f.presetPolicies.alpha.compaction.modelPolicies, [
            ...(source === "preset" ? [inherited] : []),
            { provider: "openai", model: "gpt", targetTokens: 17000 },
        ]);
        assert.deepEqual(f.getEntry().value.policy, policies);
    });
}

test("a late preset response cannot conflict with or reset the summary model draft", async () => {
    const f = fixture([route("deepseek", "flash")], { presets: [{ id: "alpha" }] });
    await f.controller.start();
    const pending = deferred();
    f.remote.foldContextSettings.presetPolicy = () => pending.promise;
    assert.equal(f.controller.selectPreset("alpha"), true);
    assert.equal(f.controller.navigate("models"), true);
    f.controller.change(0, "useSessionAgent", true);
    pending.resolve(ok({ policy: { compaction: { auto: false } }, revision: "1" }));
    await settle();
    assert.equal(f.controller.state.conflicted, false);
    assert.equal(f.controller.state.dirty, true);
    assert.equal(await f.controller.save(), true);
    assert.equal(f.getEntry().value.summaryModels[0].useSessionAgent, true);
    assert.equal(f.controller.navigate("home"), true);
    assert.equal(f.controller.state.policyDraft.compaction.auto, false);
});

test("undoing all summary model changes clears the draft even with an unavailable preset", async () => {
    const f = fixture([route("deepseek", "flash")], { presets: [{ id: "unavailable" }] });
    await f.controller.start();
    assert.equal(f.controller.selectPreset("unavailable"), true);
    await settle();
    assert.equal(f.controller.presetReadable(), false);
    assert.equal(f.controller.navigate("models"), true);
    f.controller.change(0, "useSessionAgent", true);
    assert.equal(f.controller.state.dirty, true);
    f.controller.change(0, "useSessionAgent", false);
    assert.equal(f.controller.state.dirty, false);
    assert.equal(f.controller.navigate("home"), true);
});

test("runtime policies can retry a failed catalog without discarding an unfinished model row", async () => {
    const f = fixture();
    await f.controller.start();
    const previous = f.remote.session.modelCatalog;
    f.controller.addPolicyModel();
    f.controller.changePolicyModel(0, "provider", "deepseek");
    f.remote.session.modelCatalog = async () => failure("provider/unavailable", "Catalog offline");
    await f.controller.loadCatalog();
    assert.equal(f.controller.state.dirty, true);
    assert.equal(f.controller.navigate("models"), false);
    const retry = button(f.client.render(f.controller), "Refresh model catalog");
    assert.equal(retry.props.disabled, false);
    f.remote.session.modelCatalog = previous;
    await retry.props.onClick();
    assert.equal(f.controller.state.catalogStatus, "ready");
    assert.equal(f.controller.state.policyDraft.compaction.modelPolicies[0].provider, "deepseek");
    f.controller.changePolicyModel(0, "model", "flash");
    assert.equal(await f.controller.save(), true);
});

test("a preset explicitly skips and restores common windows and prices together", async () => {
    const common = [{ provider: "deepseek", model: "flash", targetTokens: 17000, cacheReadRatio: 0.2 }];
    const f = fixture([], {
        policies: { compaction: { modelPolicies: common } },
        presetPolicies: { alpha: {} },
        presets: [{ id: "alpha" }],
    });
    await f.controller.start();
    f.controller.selectPreset("alpha");
    await settle();
    const view = () => f.client.render(f.controller);
    button(view(), "Skip common model overrides (window and price)").props.onClick();
    assert.equal(await f.controller.save(), true);
    assert.deepEqual(f.presetPolicies.alpha.compaction.modelPolicies, []);
    assert.equal(f.controller.navigate("cache-prices"), true);
    const ratio = () => nodes(view()).find((node) => node.props["aria-label"] ===
        "DeepSeek · Flash · Cache-hit / cache-miss price ratio");
    assert.equal(ratio().props.defaultValue, "");
    assert.equal(ratio().props.placeholder, "0.1");
    assert.equal(ratio().props.disabled, false);
    assert.equal(f.controller.navigate("home"), true);
    f.controller.resetPolicy("compaction");
    assert.equal(f.controller.getSnapshot().dirty, false);
    button(view(), "Restore common model overrides (window and price)").props.onClick();
    assert.equal(await f.controller.save(), true);
    assert.equal(f.presetPolicies.alpha.compaction.modelPolicies, undefined);
    assert.match(visibleText(view()), /deepseek \/ flash · 17000/);
    assert.deepEqual(f.getEntry().value.policy.compaction.modelPolicies, common);
});

test("YAML-protected presets display effective values and keep summary models editable", async () => {
    const f = fixture([route("deepseek", "flash")], { presets: [{ id: "alpha" }] });
    f.remote.foldContextSettings.presetPolicy = async () =>
        ok({
            policy: { compaction: { targetTokens: 150000 } },
            revision: "1",
            yamlReadOnly: true,
        });
    await f.controller.start();
    f.controller.selectPreset("alpha");
    await settle();
    const view = f.client.render(f.controller);
    assert.match(visibleText(view), /Preserve YAML references|preserve YAML references/);
    assert.match(visibleText(view), /Effective value: 150000 · Agent preset/);
    assert.equal(f.controller.canEdit(), false);
    assert.equal(f.controller.navigate("models"), true);
    f.controller.change(0, "useSessionAgent", true);
    assert.equal(await f.controller.save(), true);
});

test("Fold can copy the built-in prompt and replace a missing preset selection", async () => {
    const f = fixture([], { presets: [{ id: "alpha" }] });
    let catalog = { prompts: [], revision: "empty", references: [], writable: true };
    f.remote.foldContextSettings.summaryPrompts = async () => ok(copy(catalog));
    f.remote.foldContextSettings.saveSummaryPrompts = async (prompts, revision) => {
        assert.equal(revision, catalog.revision);
        catalog = { ...catalog, prompts: copy(prompts), revision: "saved" };
        return ok(copy(catalog));
    };
    let promptId = "removed-prompt";
    f.remote.foldContextSettings.presetPolicy = async () =>
        ok({ policy: {}, revision: "preset", promptId });
    f.remote.foldContextSettings.savePresetPolicy = async (id, _policy, revision, selected) => {
        assert.equal(id, "alpha");
        assert.equal(revision, "preset");
        promptId = selected;
        return ok({ saved: true });
    };
    const view = () => f.client.render(f.controller);
    const control = (id) => nodes(view()).find((node) => node.props?.id === id);
    await f.controller.start();
    button(view(), "Prompts").props.onClick();
    await settle();
    const builtin = control("settings-prompt-body");
    assert.equal(builtin.props.readOnly, true);
    assert.equal(button(view(), "Delete"), undefined);
    button(view(), "Copy as custom").props.onClick();
    assert.equal(control("settings-prompt-body").props.value, builtin.props.value);
    control("settings-prompt-name").props.onChange({ target: { value: "Release handoff" } });
    assert.equal(await f.controller.save(), true);
    const [prompt] = catalog.prompts;
    assert.equal(prompt.name, "Release handoff");
    catalog.references = [{ promptId: prompt.id, id: "beta", name: "Beta" }];
    await f.controller.loadPromptCatalog();
    assert.equal(button(view(), "Delete").props.disabled, true);
    assert.match(visibleText(view()), /Used by Beta/);
    assert.equal(f.controller.navigate("home"), true);
    f.controller.selectPreset("alpha");
    await settle();
    assert.match(visibleText(view()), /Missing prompt removed-prompt/);
    control("settings-summary-prompt").props.onChange({ target: { value: prompt.id } });
    assert.equal(await f.controller.save(), true);
    assert.equal(promptId, prompt.id);
    assert.doesNotMatch(visibleText(view()), /Missing prompt/);
});

test("cache prices persist model overrides through the Host policy", async () => {
    const directory = copy(catalog);
    directory.groups[1].models.push({ id: "flash", name: "Flash" });
    const f = fixture([], { catalog: directory });
    await f.controller.start();
    assert.equal(f.controller.navigate("cache-prices"), true);
    const view = () => f.client.render(f.controller);
    const ratio = (provider) => nodes(view()).find((node) => node.type === "input" &&
        node.props["aria-label"] === `${provider} · Flash · Cache-hit / cache-miss price ratio`);
    assert.equal(ratio("DeepSeek").props.defaultValue, "");
    assert.equal(ratio("DeepSeek").props.placeholder, "0.1");
    assert.equal(ratio("OpenAI").props.placeholder, "0.1");
    assert.equal(button(view(), "Save").props.disabled, true);
    ratio("DeepSeek").props.onBlur({ currentTarget: { value: "0", valueAsNumber: 0 } });
    const invalid = { valueAsNumber: 1.2, value: "1.2" };
    ratio("OpenAI").props.onBlur({ currentTarget: invalid });
    assert.equal(invalid.value, "");
    assert.deepEqual(f.calls, []);
    assert.equal(await f.controller.save(), true);
    assert.deepEqual(f.calls.at(-1).ops[0].value.compaction.modelPolicies, [
        { provider: "deepseek", model: "flash", cacheReadRatio: 0 },
    ]);
    await f.controller.reload();
    assert.equal(ratio("DeepSeek").props.defaultValue, 0);
    assert.equal(ratio("OpenAI").props.defaultValue, "");
    button(view(), "DeepSeek · Flash · Use fallback ratio").props.onClick();
    assert.equal(ratio("DeepSeek").props.defaultValue, "");
    assert.equal(ratio("DeepSeek").props.placeholder, "0.1");
    assert.equal(await f.controller.save(), true);
    assert.equal(f.calls.at(-1).ops[0].value.compaction.modelPolicies, undefined);
});

test("a preset cache edit and reset touch only the selected route and field", async () => {
    const common = [
        { provider: "deepseek", model: "flash", cacheReadRatio: 0.2, targetTokens: 17000 },
        { provider: "openai", model: "gpt", cacheReadRatio: 0.3 },
    ];
    const f = fixture([], {
        policies: { compaction: { modelPolicies: common } },
        presetPolicies: { alpha: {} },
        presets: [{ id: "alpha" }],
    });
    await f.controller.start();
    f.controller.selectPreset("alpha");
    await settle();
    assert.equal(f.controller.navigate("cache-prices"), true);
    const view = () => f.client.render(f.controller);
    const ratio = (label) => nodes(view()).find((node) => node.type === "input" &&
        node.props["aria-label"] === `${label} · Cache-hit / cache-miss price ratio`);
    const reset = () => button(view(), "DeepSeek · Flash · Use fallback ratio");
    assert.equal(ratio("DeepSeek · Flash").props.defaultValue, "");
    assert.equal(ratio("DeepSeek · Flash").props.placeholder, "0.2");
    assert.equal(reset().props.disabled, true);
    ratio("DeepSeek · Flash").props.onBlur({ currentTarget: { value: "0.20", valueAsNumber: 0.2 } });
    assert.equal(f.controller.canSave(), true);
    assert.equal(await f.controller.save(), true);
    assert.deepEqual(f.presetPolicies.alpha.compaction.modelPolicies, [
        { provider: "deepseek", model: "flash", cacheReadRatio: 0.2 },
    ]);
    const updated = copy(f.getEntry());
    updated.revision += 1;
    updated.value.policy.compaction.modelPolicies[0].cacheReadRatio = 0.4;
    updated.value.policy.compaction.modelPolicies[1].cacheReadRatio = 0.6;
    f.setEntry(updated);
    await f.controller.loadSettings();
    assert.equal(ratio("OpenAI · GPT").props.placeholder, "0.6");
    assert.equal(ratio("DeepSeek · Flash").props.defaultValue, 0.2);
    ratio("DeepSeek · Flash").props.onBlur({ currentTarget: { value: "", valueAsNumber: NaN } });
    assert.equal(ratio("DeepSeek · Flash").props.defaultValue, "");
    assert.equal(ratio("DeepSeek · Flash").props.placeholder, "0.4");
    assert.equal(await f.controller.save(), true);
    assert.equal(f.presetPolicies.alpha.compaction.modelPolicies, undefined);
});

for (const page of ["home", "cache-prices"]) {
    test(`an empty preset can add its first model override on ${page}`, async () => {
        const common = [{ provider: "deepseek", model: "flash", targetTokens: 17000, cacheReadRatio: 0.2 }];
        const f = fixture([], {
            policies: { compaction: { modelPolicies: common } },
            presetPolicies: { alpha: { compaction: { modelPolicies: [] } } },
            presets: [{ id: "alpha" }],
        });
        await f.controller.start();
        f.controller.selectPreset("alpha");
        await settle();
        assert.equal(f.controller.navigate(page), true);
        let override;
        if (page === "home") {
            const add = button(f.client.render(f.controller), "Add model policy");
            assert.equal(add.props.disabled, false);
            add.props.onClick();
            f.controller.changePolicyModel(0, "provider", "openai");
            f.controller.changePolicyModel(0, "model", "gpt");
            f.controller.changePolicyModel(0, "targetTokens", "20000");
            override = { targetTokens: 20000 };
        } else {
            const ratio = nodes(f.client.render(f.controller)).find((node) =>
                node.props["aria-label"] === "OpenAI · GPT · Cache-hit / cache-miss price ratio");
            assert.equal(ratio.props.disabled, false);
            ratio.props.onBlur({ currentTarget: { value: "0.5", valueAsNumber: 0.5 } });
            override = { cacheReadRatio: 0.5 };
        }
        assert.equal(await f.controller.save(), true);
        assert.equal(f.presetCalls.length, 1);
        assert.deepEqual(f.presetPolicies.alpha.compaction.modelPolicies, [
            { provider: "openai", model: "gpt", ...override },
        ]);
        assert.deepEqual(f.getEntry().value.policy.compaction.modelPolicies, common);
        if (page === "cache-prices") assert.equal(f.controller.navigate("home"), true);
        assert.match(visibleText(f.client.render(f.controller)), /deepseek \/ flash · 17000/);
    });
}

test("an empty common model list is omitted on save without producing a dirty draft", async () => {
    const f = fixture([], { policies: { compaction: { modelPolicies: [] } } });
    await f.controller.start();
    f.controller.resetPolicy("compaction");
    assert.equal(f.controller.getSnapshot().dirty, false);
    f.controller.addPolicyModel();
    f.controller.removePolicyModel(0);
    assert.equal(f.controller.getSnapshot().dirty, false);
    f.controller.changePolicy("compaction", "targetTokens", "20000");
    assert.equal(await f.controller.save(), true);
    assert.deepEqual(f.getEntry().value.policy.compaction, { targetTokens: 20000 });
});

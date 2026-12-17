import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const source = await readFile(new URL("../lib/client.js", import.meta.url), "utf8");
const copy = (value) => JSON.parse(JSON.stringify(value));
const ok = (value) => ({ ok: true, value: copy(value) });
const fail = (message, code = "ERROR") => ({ ok: false, error: { message, code } });
const settle = () => new Promise((done) => setImmediate(done));

const catalog = {
    groups: [
        {
            id: "anthropic",
            name: "Anthropic",
            models: [
                {
                    id: "claude-sonnet",
                    name: "Claude Sonnet",
                    reasoning: {
                        efforts: [
                            { id: "low", name: "Low" },
                            { id: "medium", name: "Medium" },
                            { id: "high", name: "High" },
                        ],
                    },
                },
            ],
        },
        {
            id: "openai",
            name: "OpenAI",
            models: [
                {
                    id: "gpt-5",
                    name: "GPT-5",
                    reasoning: {
                        efforts: [
                            { id: "minimal", name: "Minimal" },
                            { id: "high", name: "High" },
                        ],
                    },
                },
            ],
        },
        {
            id: "deepseek",
            name: "DeepSeek",
            models: [{ id: "chat", name: "DeepSeek Chat" }],
        },
    ],
    failures: [],
};

function descriptor(
    { defaults = {}, models = [], prompts = [] } = {},
    revision = 7,
    ns = "fold-context-backend",
) {
    return {
        ns,
        revision,
        value: { defaults: copy(defaults), models: copy(models), prompts: copy(prompts) },
    };
}

function load(remote = {}, { language: initialLanguage = "en", served = true } = {}) {
    let plugin;
    let language = initialLanguage;
    let counter = 0;
    let stateSlot;
    let effectSetup;
    let effectCleanup;
    const imports = [];
    const dependencies = [];
    const seats = new Map();
    const dictionaries = new Map();
    const remoteListeners = new Map();
    const localListeners = new Map();
    const cleanups = [];
    const react = {
        Fragment: Symbol("Fragment"),
        createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
        useId: () => `settings-${++counter}`,
        useState: (initial) => {
            if (stateSlot === undefined)
                stateSlot = typeof initial === "function" ? initial() : initial;
            return [stateSlot, () => {}];
        },
        useSyncExternalStore: (_subscribe, get) => get(),
        useEffect: (fn) => {
            effectSetup = fn;
        },
        useLayoutEffect: () => {},
        useRef: (initial) => ({ current: initial }),
    };
    runInNewContext(source, {
        crypto: globalThis.crypto,
        window: {
            __ModuleLoader__: {
                load(value) {
                    plugin = value.factory((name) => {
                        imports.push(name);
                        return react;
                    });
                },
            },
        },
    });
    const host = {
        effect(fn) {
            const dispose = fn();
            if (typeof dispose === "function") cleanups.push(dispose);
            return () => {};
        },
        inject(deps, fn) {
            dependencies.push([...deps]);
            if (served) return fn(host);
        },
        remote: {
            ...remote,
            $on(event, fn) {
                remoteListeners.set(event, fn);
                return () => remoteListeners.delete(event);
            },
        },
        connection: { rpc: { call: async () => ok(null) } },
        on(event, fn) {
            localListeners.set(event, fn);
            return () => localListeners.delete(event);
        },
        locale: {
            register(_ns, dicts) {
                for (const [locale, dict] of Object.entries(dicts)) dictionaries.set(locale, dict);
                return () => dictionaries.clear();
            },
            bind: () => (key) => dictionaries.get(language)[key] ?? key,
            subscribe: () => () => {},
            getSnapshot: () => language,
        },
        uiConversation: { events: { register: () => () => {} } },
        slots: {
            inject(_name, fn) {
                fn();
            },
            register(options, component) {
                const cell =
                    options.name === "conversation.session.header.utilities"
                        ? options.id
                        : options.key;
                if (typeof cell !== "string" || !cell) {
                    throw new Error(`slot "${options.name}" missing required cell identifier`);
                }
                seats.set(`${options.name}:${cell}`, component);
                return () => seats.delete(`${options.name}:${cell}`);
            },
        },
    };
    plugin.apply(host);
    const renderNode = (element) => {
        if (element == null || typeof element === "boolean") return null;
        if (typeof element === "string" || typeof element === "number") return element;
        if (Array.isArray(element)) return element.map(renderNode);
        if (typeof element.type === "function") return renderNode(element.type(element.props));
        return {
            ...element,
            props: { ...element.props, children: element.props.children.map(renderNode) },
        };
    };
    const t = (key) => dictionaries.get(language)[key] ?? key;
    return {
        plugin,
        imports,
        dependencies,
        seats,
        remoteListeners,
        localListeners,
        setLanguage: (next) => {
            language = next;
        },
        render: (controller) =>
            renderNode(plugin.renderSummarySettings(controller, controller.getSnapshot(), t, "s")),
        page: () =>
            renderNode({ type: seats.get("plugins.bundle.config:dsh-fold-context"), props: {} }),
        mount: () => {
            effectCleanup = effectSetup?.();
        },
        unmount: () => effectCleanup?.(),
        dispose: () => {
            for (const cleanup of cleanups) cleanup();
        },
    };
}

function nodes(node, out = []) {
    if (node == null || typeof node !== "object") return out;
    if (Array.isArray(node)) {
        for (const child of node) nodes(child, out);
        return out;
    }
    out.push(node);
    nodes(node.props?.children, out);
    return out;
}

function visibleText(node) {
    if (node == null || typeof node === "boolean") return "";
    if (typeof node !== "object") return String(node);
    if (Array.isArray(node)) return node.map(visibleText).join(" ");
    return node.type === "style" ? "" : visibleText(node.props?.children);
}

function fixture(initial = {}, { writable = true, language = "en" } = {}) {
    let entry = descriptor(initial);
    let currentCatalog = copy(catalog);
    const calls = [];
    const remote = {
        settings: {
            describe: async () => ok({ writable, namespaces: [entry] }),
            mutate: async (ns, ops, revision) => {
                calls.push({ ns, ops: copy(ops), revision });
                if (revision !== entry.revision)
                    return fail("Revision conflict", "settings/conflict");
                const next = copy(entry.value);
                for (const op of ops) {
                    if (op.op === "set" && op.path.length === 1) next[op.path[0]] = copy(op.value);
                }
                entry = { ...entry, revision: entry.revision + 1, value: next };
                return ok(entry);
            },
        },
        models: {
            catalog: async () => ok(currentCatalog),
        },
    };
    const client = load(remote, { language });
    const controller = new client.plugin.SummarySettingsController(remote);
    return {
        client,
        controller,
        calls,
        remote,
        getEntry: () => entry,
        setEntry: (next) => {
            entry = next;
        },
        setCatalog: (next) => {
            currentCatalog = next;
        },
    };
}

test("bundle config waits only for settings, models and connection without agentPresets", () => {
    const c = load();
    assert.deepEqual(c.imports, ["react"]);
    assert.deepEqual(c.dependencies, [
        ["remote", "remote.settings", "remote.models", "connection"],
        ["connection"],
    ]);
    assert.equal(c.seats.size, 8);
    assert.ok(c.seats.has("plugins.bundle.config:dsh-fold-context"));
    assert.ok(c.seats.has("conversation.session.header.utilities:dsh-fold-context-savings"));
    const withoutSettings = load({}, { served: false });
    assert.equal(withoutSettings.seats.size, 6);
});

test("namespace selector picks exact fold-context-backend or unique include suffix and rejects legacy shapes", () => {
    const { plugin } = load();
    const exact = descriptor();
    const included = descriptor({}, 3, "include:fold-context-backend");
    assert.equal(plugin.summarySettingsNamespace({ namespaces: [included, exact] }), exact);
    assert.equal(plugin.summarySettingsNamespace({ namespaces: [included] }), included);
    assert.throws(
        () =>
            plugin.summarySettingsNamespace({
                namespaces: [included, descriptor({}, 0, "other:fold-context-backend")],
            }),
        (err) => err.key === "summarySettingsAmbiguous",
    );
    assert.throws(
        () =>
            plugin.summarySettingsNamespace({
                namespaces: [
                    { ns: "fold-context-backend", revision: 1, value: { summaryModels: [] } },
                ],
            }),
        (err) => err.key === "summarySettingsMissing",
    );
    assert.throws(
        () => plugin.parseBackendSettingsValue({ defaults: {}, policy: {} }),
        (err) => err.key === "summarySettingsInvalid",
    );
});

test("General profile defaults to session(low) and saves defaults, per-model overrides and prompts atomically", async () => {
    const f = fixture();
    await f.controller.start();
    const tree = () => f.client.render(f.controller);
    assert.match(visibleText(tree()), /General/);
    assert.match(visibleText(tree()), /Session\(low\)/);

    // Edit General [通用] settings
    f.controller.changeField("cacheReadRatio", "0.2");
    f.controller.changeField("attentionBalance", 60);
    f.controller.changeField("targetTokens", "120k");
    assert.equal(f.controller.getSnapshot().dirty, true);
    assert.equal(f.controller.canSave(), true);

    // Add a custom prompt
    assert.equal(f.controller.navigate("prompts"), true);
    f.controller.addPrompt("XML Handoff", "Summarize in XML sections.");
    const promptId = f.controller.getSnapshot().promptsDraft[0].id;

    // Add a custom model profile and override its prompt, balance, and external summary mode
    assert.equal(f.controller.navigate("models"), true);
    f.controller.addModelProfile();
    f.controller.changeModelRoute(0, "provider", "openai");
    f.controller.changeModelRoute(0, "model", "gpt-5");
    f.controller.changeField("cacheReadRatio", "0.5");
    f.controller.changeField("attentionBalance", 35);
    f.controller.changeField("promptId", promptId);
    f.controller.changeSummaryField("mode", "other");
    // Empty external model list must block save
    assert.equal(f.controller.canSave(), false);
    f.controller.addExternalModel();
    f.controller.changeExternalModel(0, "provider", "deepseek");
    f.controller.changeExternalModel(0, "model", "chat");
    assert.equal(f.controller.canSave(), true);

    assert.equal(await f.controller.save(), true);
    assert.equal(f.calls.length, 1);
    assert.deepEqual(
        f.calls[0].ops.map((op) => op.path),
        [["defaults"], ["models"], ["prompts"]],
    );
    assert.deepEqual(f.getEntry().value, {
        defaults: {
            cacheReadRatio: 0.2,
            attentionBalance: 60,
            targetTokens: 120000,
        },
        models: [
            {
                provider: "openai",
                model: "gpt-5",
                cacheReadRatio: 0.5,
                attentionBalance: 35,
                promptId,
                summary: {
                    mode: "other",
                    models: [{ provider: "deepseek", model: "chat", reasoningEffort: "low" }],
                },
            },
        ],
        prompts: [{ id: promptId, name: "XML Handoff", body: "Summarize in XML sections." }],
    });
    assert.equal(f.controller.getSnapshot().dirty, false);
    assert.equal(f.controller.getSnapshot().revision, 8);
});

test("prompt deletion is blocked while referenced by General or a model profile and allowed once unreferenced", async () => {
    const f = fixture({
        defaults: { promptId: "custom-a" },
        models: [{ provider: "anthropic", model: "claude-sonnet", promptId: "custom-b" }],
        prompts: [
            { id: "custom-a", name: "Prompt A", body: "Body A" },
            { id: "custom-b", name: "Prompt B", body: "Body B" },
        ],
    });
    await f.controller.start();
    f.controller.navigate("prompts");
    f.controller.removePrompt("custom-a");
    f.controller.removePrompt("custom-b");
    assert.equal(f.controller.getSnapshot().promptsDraft.length, 2);

    // Switch General away from custom-a
    f.controller.navigate("models");
    f.controller.selectProfile("__defaults__");
    f.controller.changeField("promptId", "default");
    f.controller.navigate("prompts");
    f.controller.removePrompt("custom-a");
    assert.deepEqual(copy(f.controller.getSnapshot().promptsDraft.map((p) => p.id)), ["custom-b"]);
    assert.equal(await f.controller.save(), true);
});

test("duplicate model routes and out-of-range values block save without mutating backend", async () => {
    const f = fixture({
        models: [{ provider: "anthropic", model: "claude-sonnet", cacheReadRatio: 0.1 }],
    });
    await f.controller.start();
    f.controller.addModelProfile();
    f.controller.changeModelRoute(1, "provider", "anthropic");
    f.controller.changeModelRoute(1, "model", "claude-sonnet");
    assert.equal(f.controller.canSave(), false);
    assert.equal(await f.controller.save(), false);
    assert.equal(f.calls.length, 0);

    f.controller.removeModelProfile(1);
    f.controller.selectProfile("__defaults__");
    f.controller.changeField("targetTokens", "2kabc");
    assert.equal(f.controller.canSave(), false);
    f.controller.changeField("targetTokens", "150k");
    assert.equal(f.controller.canSave(), true);
});

test("localized zh/en rendering, read-only guard, conflict retention and mount/unmount lifecycle work cleanly", async () => {
    const f = fixture({
        defaults: { attentionBalance: 50 },
        models: [{ provider: "anthropic", model: "claude-sonnet", attentionBalance: 30 }],
    });
    f.client.page();
    f.client.mount();
    await settle();
    assert.equal(f.client.remoteListeners.size, 3);
    assert.equal(f.client.localListeners.size, 1);

    await f.controller.start();
    for (const locale of ["en", "zh"]) {
        f.client.setLanguage(locale);
        const text = visibleText(f.client.render(f.controller));
        assert.match(text, locale === "zh" ? /通用/ : /General/);
        assert.match(text, locale === "zh" ? /模型配置/ : /Model profiles/);
        assert.match(text, locale === "zh" ? /提示词库/ : /Prompts/);
    }

    // Remote conflict preserves draft
    f.controller.changeField("cacheReadRatio", "0.25");
    f.setEntry(descriptor({ defaults: { cacheReadRatio: 0.3 } }, 9));
    assert.equal(await f.controller.save(), false);
    assert.equal(f.controller.getSnapshot().conflicted, true);
    assert.equal(f.controller.getSnapshot().defaultsDraft.cacheReadRatio, "0.25");
    await f.controller.reload();
    assert.equal(f.controller.getSnapshot().conflicted, false);
    assert.equal(f.controller.getSnapshot().defaultsDraft.cacheReadRatio, 0.3);

    // Read-only mode blocks edits
    const ro = fixture({}, { writable: false });
    await ro.controller.start();
    assert.equal(ro.controller.canEdit(), false);
    ro.controller.changeField("cacheReadRatio", "0.5");
    assert.equal(ro.controller.getSnapshot().dirty, false);

    f.client.unmount();
    assert.equal(f.client.remoteListeners.size, 0);
    assert.equal(f.client.localListeners.size, 0);
    f.client.dispose();
});

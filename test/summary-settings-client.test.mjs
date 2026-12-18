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
    let currentPresets = {
        available: true,
        presets: [
            {
                id: "standard",
                name: "Standard",
                description: "Default coding preset",
                isDefault: true,
                enabled: true,
                state: "fold",
                engineName: "dsh-fold-context",
                editable: true,
                readOnlyReason: null,
                revision: "rev-std-1",
            },
            {
                id: "chat",
                name: "Chat",
                isDefault: false,
                enabled: false,
                state: "basic",
                engineName: "@deepseek-ai/dsh-compaction-basic",
                editable: true,
                readOnlyReason: null,
                revision: "rev-chat-1",
            },
            {
                id: "locked",
                name: "Locked",
                isDefault: false,
                enabled: false,
                state: "other",
                engineName: "custom-compaction",
                editable: false,
                readOnlyReason: "other_engine",
                revision: "rev-locked-1",
            },
        ],
    };
    const calls = [];
    const presetCalls = [];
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
        foldContextSettings: {
            presetSwitches: async () => ok(currentPresets),
            setPresetEnabled: async (presetId, enabled, revision) => {
                presetCalls.push({ presetId, enabled, revision });
                const target = currentPresets.presets.find((p) => p.id === presetId);
                if (!target || target.revision !== revision)
                    return fail("Preset configuration changed", "CONFLICT");
                target.enabled = enabled;
                target.state = enabled ? "fold" : "basic";
                target.engineName = enabled
                    ? "dsh-fold-context"
                    : "@deepseek-ai/dsh-compaction-basic";
                target.revision = `${revision}-next`;
                return ok(currentPresets);
            },
        },
    };
    const client = load(remote, { language });
    const controller = new client.plugin.SummarySettingsController(remote);
    return {
        client,
        controller,
        calls,
        presetCalls,
        remote,
        getEntry: () => entry,
        setEntry: (next) => {
            entry = next;
        },
        setCatalog: (next) => {
            currentCatalog = next;
        },
        setPresets: (next) => {
            currentPresets = next;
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
        assert.match(text, locale === "zh" ? /预设启用/ : /Agent presets/);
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

test("Agent presets tab loads switches, toggles editable presets, guards read-only items and preserves model drafts", async () => {
    const f = fixture();
    await f.controller.start();
    // Create an unsaved model draft first to verify switching to presets preserves it
    f.controller.changeField("cacheReadRatio", "0.2");
    assert.equal(f.controller.getSnapshot().dirty, true);

    assert.equal(f.controller.navigate("presets"), true);
    await settle();
    assert.equal(f.controller.getSnapshot().presetsStatus, "ready");
    assert.equal(f.controller.getSnapshot().presetItems.length, 3);
    assert.equal(f.controller.getSnapshot().dirty, true);

    for (const locale of ["en", "zh"]) {
        f.client.setLanguage(locale);
        const text = visibleText(f.client.render(f.controller));
        assert.match(text, /Standard/);
        assert.match(text, /Chat/);
        assert.match(text, /custom-compaction/);
        assert.match(text, locale === "zh" ? /未保存的修改/ : /Unsaved changes/);
    }

    // Read-only preset ignores toggle
    assert.equal(await f.controller.togglePreset("locked", true), false);
    assert.equal(f.presetCalls.length, 0);

    // Enable Fold for Chat preset
    assert.equal(await f.controller.togglePreset("chat", true), true);
    assert.deepEqual(f.presetCalls[0], { presetId: "chat", enabled: true, revision: "rev-chat-1" });
    assert.equal(f.controller.getSnapshot().presetItems.find((p) => p.id === "chat").enabled, true);
    assert.equal(f.controller.getSnapshot().presetSavedNotice.enabled, true);
    assert.equal(f.controller.getSnapshot().presetSavedNotice.name, "Chat");

    // Disable Fold for Standard preset
    assert.equal(await f.controller.togglePreset("standard", false), true);
    assert.equal(
        f.controller.getSnapshot().presetItems.find((p) => p.id === "standard").enabled,
        false,
    );

    // Conflict error is surfaced cleanly without dropping the list
    f.remote.foldContextSettings.setPresetEnabled = async () =>
        fail("Changed externally", "CONFLICT");
    assert.equal(await f.controller.togglePreset("chat", false), false);
    assert.match(f.controller.getSnapshot().presetActionError.message, /Changed externally/);
    assert.equal(f.controller.getSnapshot().presetBusyId, null);

    // Returning to models still retains the unsaved model draft
    f.controller.navigate("models");
    assert.equal(f.controller.getSnapshot().defaultsDraft.cacheReadRatio, "0.2");
    assert.equal(f.controller.getSnapshot().dirty, true);
});

async function presetFixture() {
    const f = fixture();
    await f.controller.start();
    f.controller.navigate("presets");
    await settle();
    return f;
}

test("preset refresh blocks stale writes across page changes", async () => {
    const f = await presetFixture();
    const { controller, remote, client } = f;
    assert.equal(await controller.togglePreset("chat", true), true);
    assert.equal(controller.getSnapshot().presetSavedNotice.enabled, true);

    const refresh = Promise.withResolvers();
    remote.foldContextSettings.presetSwitches = () => refresh.promise;
    const loading = controller.loadPresetSwitches();
    controller.navigate("models");
    controller.navigate("presets");
    const chatSwitch = nodes(client.render(controller)).find((n) => n.props.id === "s-preset-chat");
    assert.equal(chatSwitch.props.disabled, true);
    assert.equal(await controller.togglePreset("chat", false), false);
    assert.equal(f.presetCalls.length, 1);
    refresh.resolve(ok({ available: true, presets: [] }));
    await loading;
    assert.equal(controller.getSnapshot().presetsStatus, "ready");
    assert.equal(controller.getSnapshot().presetItems.length, 0);
});

test("failed preset writes reload the current revision and the next refresh clears the error", async () => {
    const f = await presetFixture();
    const { controller } = f;
    const chat = controller.getSnapshot().presetItems.find((row) => row.id === "chat");
    f.setPresets({ available: true, presets: [{ ...chat, revision: "rev-chat-2" }] });

    assert.equal(await controller.togglePreset("chat", true), false);
    const recovered = controller.getSnapshot();
    assert.match(recovered.presetActionError.message, /changed/);
    assert.equal(recovered.presetBusyId, null);
    assert.equal(recovered.presetsStatus, "ready");
    assert.equal(recovered.presetItems[0].revision, "rev-chat-2");
    await controller.loadPresetSwitches();
    assert.equal(controller.getSnapshot().presetActionError, null);
    assert.equal(await controller.togglePreset("chat", true), true);
    assert.equal(f.presetCalls[1].revision, "rev-chat-2");

    f.setPresets({ available: true, presets: [{ ...chat, revision: "rev-chat-3" }] });
    await controller.loadPresetSwitches();
    assert.equal(controller.getSnapshot().presetItems[0].enabled, false);
    assert.equal(controller.getSnapshot().presetSavedNotice, null);
});

test("a failed conflict refresh leaves manual reload available but prevents stale writes", async () => {
    const { controller, remote, client } = await presetFixture();
    const api = remote.foldContextSettings;
    const read = api.presetSwitches;
    let writes = 0;
    api.setPresetEnabled = async () => {
        writes++;
        return fail("changed", "CONFLICT");
    };
    api.presetSwitches = async () => fail("disconnected", "UNAVAILABLE");
    assert.equal(await controller.togglePreset("chat", true), false);
    assert.equal(controller.getSnapshot().presetsStatus, "error");
    assert.match(controller.getSnapshot().presetsError.message, /disconnected/);
    assert.match(controller.getSnapshot().presetActionError.message, /changed/);
    assert.equal(await controller.togglePreset("chat", true), false);
    assert.equal(writes, 1);
    const refresh = nodes(client.render(controller)).find(
        (n) => n.type === "button" && n.props.className === "fc-settings-primary",
    );
    assert.equal(refresh.props.disabled, false);
    api.presetSwitches = read;
    await refresh.props.onClick();
    assert.equal(controller.getSnapshot().presetsStatus, "ready");
    assert.equal(controller.getSnapshot().presetsError, null);
    assert.equal(controller.getSnapshot().presetActionError, null);
});

test("a queued preset refresh runs once after a write and supersedes the save notice", async () => {
    const { controller, remote } = await presetFixture();
    const api = remote.foldContextSettings;
    const current = await api.presetSwitches();
    const write = Promise.withResolvers();
    api.setPresetEnabled = () => write.promise;
    let reads = 0;
    api.presetSwitches = async () => {
        reads++;
        return current;
    };
    const saving = controller.togglePreset("chat", true);
    await controller.loadPresetSwitches();
    await controller.loadPresetSwitches();
    assert.equal(reads, 0);
    const chat = current.value.presets.find((row) => row.id === "chat");
    write.resolve(ok({ available: true, presets: [{ ...chat, enabled: true, state: "fold" }] }));
    assert.equal(await saving, true);
    assert.equal(reads, 1);
    const updated = controller.getSnapshot().presetItems.find((row) => row.id === "chat");
    assert.equal(updated.enabled, false);
    assert.equal(controller.getSnapshot().presetSavedNotice, null);
});

test("remounting during a preset write reloads the list and ignores the stale result", async () => {
    const { controller, remote } = await presetFixture();
    const write = Promise.withResolvers();
    remote.foldContextSettings.setPresetEnabled = () => write.promise;
    const saving = controller.togglePreset("chat", true);
    controller.stop();
    await controller.start();
    write.resolve(ok({ available: true, presets: [] }));
    assert.equal(await saving, false);
    assert.equal(controller.getSnapshot().presetBusyId, null);
    assert.equal(controller.getSnapshot().presetsStatus, "ready");
    assert.equal(controller.getSnapshot().presetItems.length, 3);
});

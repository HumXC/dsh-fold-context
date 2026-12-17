import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { ALLOCATION_SOURCE } from "../lib/domain/numbering.js";
import { SESSION_SUMMARY_SOURCE } from "../lib/domain/session-summary.js";
import { SESSION_SUMMARY_CLEANUP_SOURCE } from "../lib/domain/session-summary-controls.js";

const source = await readFile(new URL("../lib/client.js", import.meta.url), "utf8");
function client() {
    let plugin;
    let counter = 0;
    const react = {
        Fragment: Symbol("Fragment"),
        createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
        useId: () => `test-${++counter}`,
        useSyncExternalStore: (_subscribe, get) => get(),
        useState: (initial) => [initial, () => {}],
        useCallback: (fn) => fn,
        useEffect: () => {},
        useLayoutEffect: () => {},
        useRef: (initial) => ({ current: initial }),
    };
    runInNewContext(source, {
        window: {
            __ModuleLoader__: {
                load(value) {
                    plugin = value.factory((name) => {
                        assert.equal(
                            name,
                            "react",
                            "Client must use the supplied React singleton only",
                        );
                        return react;
                    });
                },
            },
        },
    });
    const views = new Map();
    const registrations = [];
    const definitions = [];
    const dictionaries = new Map();
    const rpcCalls = [];
    let language = "zh";
    const listSlots = new Set(["conversation.session.header.utilities"]);
    const keyedSlots = new Set([
        "plugins.bundle.config",
        "tool.call.toolview",
        "conversation.chat.node",
    ]);
    plugin.apply({
        effect: (callback) => callback(),
        inject(_dependencies, callback) {
            return callback(this);
        },
        connection: {
            rpc: {
                call: async (channel, endpoint, payload) => {
                    rpcCalls.push({ channel, endpoint, payload });
                    return { ok: true, value: null };
                },
            },
        },
        remote: { $on: () => () => {}, settings: {}, session: {} },
        on: () => () => {},
        locale: {
            register: (_ns, dicts) => {
                assert.deepEqual(Object.keys(dicts).sort(), ["en", "zh"]);
                for (const [locale, dict] of Object.entries(dicts)) dictionaries.set(locale, dict);
                return () => dictionaries.clear();
            },
            bind: () => (key) => dictionaries.get(language)[key] ?? key,
            subscribe: () => () => {},
            getSnapshot: () => language,
        },
        uiConversation: { events: { register: (definition) => definitions.push(definition) } },
        slots: {
            inject(_name, callback) {
                const out = callback();
                if (out?.next) [...out];
            },
            register: (options, component) => {
                if (listSlots.has(options.name)) {
                    assert.equal(
                        typeof options.id,
                        "string",
                        `list slot "${options.name}" requires options.id`,
                    );
                    assert.equal(
                        options.key,
                        undefined,
                        `list slot "${options.name}" must use options.id, not options.key`,
                    );
                    views.set(options.id, component);
                } else if (keyedSlots.has(options.name)) {
                    assert.equal(
                        typeof options.key,
                        "string",
                        `keyed slot "${options.name}" requires options.key`,
                    );
                    views.set(options.key, component);
                } else {
                    throw new Error(`unexpected slot "${options.name}"`);
                }
                registrations.push(options);
                return () => {};
            },
        },
    });
    function render(element) {
        if (element == null || typeof element === "boolean") return null;
        if (typeof element === "string" || typeof element === "number") return element;
        if (Array.isArray(element)) return element.map(render);
        if (typeof element.type === "function") return render(element.type(element.props));
        return {
            ...element,
            props: { ...element.props, children: element.props.children.map(render) },
        };
    }
    function visibleText(node) {
        if (node == null) return "";
        if (typeof node !== "object") return String(node);
        if (Array.isArray(node)) return node.map(visibleText).join(" ");
        return node.type === "style" ? "" : visibleText(node.props.children);
    }
    return {
        plugin,
        views,
        registrations,
        rpcCalls,
        definitions,
        render,
        visibleText,
        setLanguage: (value) => {
            language = value;
        },
    };
}
const outcome = (toolName, args, value, extra = {}) => ({
    toolName,
    callId: "client-test-call",
    openFile() {},
    loadImage: async () => "blob:client-test-image",
    phase: "result",
    useDisclosure: () => ({ expanded: true, toggle() {} }),
    block: {
        call: { name: toolName, argsRaw: JSON.stringify(args) },
        content: [{ type: "text", text: JSON.stringify(value) }],
        isError: false,
        ...extra,
    },
});
const queued = { accepted: true, queued: ["t2"], settled: [], unknown: [], unsupported: [] };
const normalize = (value) => JSON.parse(JSON.stringify(value));

test("five tool seats, release node, savings utility and bundle settings mount without private Client imports", () => {
    const c = client();
    assert.equal(c.views.size, 8);
    assert.ok(c.views.has("dsh-fold-context"));
    assert.ok(c.views.has("dsh-fold-context-savings"));
    assert.deepEqual(c.definitions.map(({ kind }) => kind).sort(), [
        "fold-context-chat-maintenance",
        "fold-context-release",
    ]);
    for (const name of [
        "context_release",
        "context_expand",
        "context_search",
        "context_compact",
        "context_status",
    ])
        assert.ok(c.views.has(name));
});

test("Chat exclusively consumes allocation appends regardless of notice text", () => {
    const { definitions } = client();
    const definition = definitions.find(({ kind }) => kind === "fold-context-chat-maintenance");
    assert.equal(definition.target, "chat");
    assert.deepEqual(Object.keys(definition.match).sort(), ["developer/message", "user/message"]);
    const match = definition.match["user/message"];
    const event = {
        seq: 12,
        type: "user/message",
        surfaceOp: "append",
        data: {
            source: { kind: ALLOCATION_SOURCE },
            content: [{ type: "text", text: "other wording" }],
        },
    };
    assert.deepEqual(normalize(match(event)), { id: "12", role: "start", exclusive: true });
    assert.equal(definition.buildViewNode({ state: definition.start() }), null);
    assert.equal(match({ ...event, surfaceOp: { op: "replace", startSeq: 3, endSeq: 3 } }), null);
    for (const kind of ["user", "agent-instructions", "fold-context-ptc-intent"]) {
        const data = {
            source: { kind },
            content: [{ type: "text", text: "prev: 3\nnext: 4\ntry_release: 1" }],
        };
        assert.equal(match({ ...event, data }), null, kind);
    }
});

test("only the canonical committed continuation is hidden; summary evidence stays visible", () => {
    const { match } = client().definitions.find(
        ({ kind }) => kind === "fold-context-chat-maintenance",
    );
    const continuation = [{ type: "text", text: "Continue the user's pending task." }];
    const control = { phase: "committed", checkpointId: "checkpoint" };
    const source = { kind: SESSION_SUMMARY_SOURCE, control };
    const check = (source, content = continuation, surfaceOp = "append") =>
        match["user/message"]({
            seq: 20,
            type: "user/message",
            surfaceOp,
            data: { source, content },
        });
    assert.deepEqual(normalize(check(source)), { id: "20", role: "start", exclusive: true });
    for (const phase of ["request", "reminder", "failed", "cancelled"]) {
        assert.equal(check({ ...source, control: { ...control, phase } }), null, phase);
    }
    assert.equal(
        check({ ...source, control: { ...control, reason: "A checkpoint detail" } }),
        null,
    );
    assert.equal(check({ kind: "user", control }), null);
    assert.equal(check({ kind: "another-plugin", control }), null);
    assert.equal(check(source, [{ type: "text", text: "Checkpoint findings" }]), null);
    assert.equal(
        check(source, [...continuation, { type: "text", text: "Additional findings" }]),
        null,
    );
    assert.equal(check(source, continuation, { op: "replace", startSeq: 1, endSeq: 1 }), null);
});

test("only empty Fold cleanup replacements are hidden", () => {
    const { match } = client().definitions.find(
        ({ kind }) => kind === "fold-context-chat-maintenance",
    );
    const replacement = { op: "replace", startSeq: 2, endSeq: 2 };
    const check = (kind, content, surfaceOp = replacement) =>
        match["developer/message"]({
            seq: 21,
            type: "developer/message",
            surfaceOp,
            data: { message: { source: { kind }, content } },
        });
    assert.deepEqual(normalize(check(SESSION_SUMMARY_CLEANUP_SOURCE, [])), {
        id: "21",
        role: "start",
        exclusive: true,
    });
    for (const content of [
        undefined,
        null,
        "",
        [{ type: "text", text: "" }],
        [{ type: "text", text: "Checkpoint findings" }],
    ]) {
        assert.equal(check(SESSION_SUMMARY_CLEANUP_SOURCE, content), null);
    }
    assert.equal(check(SESSION_SUMMARY_CLEANUP_SOURCE, [], "append"), null);
    assert.equal(check("another-plugin", []), null);
});

test("real wire argument and result shapes retain queued versus applied semantics", () => {
    const { plugin } = client();
    const request = outcome("context_release", { ids: ["t2"], reason: "Evidence used" }, queued);
    assert.equal(plugin.toolModel(request).label, "queued");
    assert.equal(plugin.toolModel(request).summary, "t2");
    assert.deepEqual(normalize(plugin.toolModel(request).args.ids), ["t2"]);
    const orphan = plugin.toolModel({ ...request, block: { ...request.block, call: null } });
    assert.equal(orphan.state, "result");
    assert.equal(orphan.summary, "");
    assert.equal(
        plugin.toolModel({ ...request, phase: "preparing", block: { argsRaw: '{"ids":[' } }).label,
        "preparing",
    );
    assert.equal(
        plugin.toolModel({
            ...request,
            phase: "start",
            block: { argsRaw: JSON.stringify({ ids: ["t2"] }) },
        }).label,
        "running",
    );
    assert.equal(
        plugin.toolModel(outcome("context_compact", {}, { status: "queued" })).label,
        "compactQueued",
    );
});

test("valid presentation metadata wins; unrecognized metadata falls back to recorded text", () => {
    const { plugin } = client();
    const props = outcome("context_release", {}, queued, { meta: { unrelated: true } });
    assert.equal(plugin.toolModel(props).state, "result");
    props.block.meta = { ...queued, queued: [], settled: ["t2"] };
    assert.equal(plugin.toolModel(props).label, "settled");
    props.block.isError = true;
    props.block.error = { reason: "Recorded failure" };
    assert.equal(plugin.toolModel(props).state, "error");
    assert.equal(plugin.toolModel(props).error, "Recorded failure");
});

test("release cards show compact outcome categories and the shared reason in both locales", () => {
    const c = client();
    const props = outcome(
        "context_release",
        { ids: ["t2"], reason: "Evidence used" },
        { ...queued, unknown: ["t999"] },
    );
    const view = c.views.get("context_release");
    const zh = c.visibleText(c.render({ type: view, props }));
    assert.match(zh, /标记释放/);
    assert.match(zh, /等待处理/);
    assert.match(zh, /编号不存在/);
    assert.match(zh, /Evidence used/);
    assert.doesNotMatch(zh, /"accepted"/);
    assert.match(zh, /\bt2\b/);
    assert.match(zh, /\bt999\b/);
    assert.doesNotMatch(zh, /§|\b[UATIF]\d+R?\b/);
    c.setLanguage("en");
    assert.match(c.visibleText(c.render({ type: view, props })), /Mark context for release/);
});

test("text, image and file recovery keep released status and original paging", () => {
    const c = client();
    const textProps = outcome(
        "context_expand",
        { id: "t2" },
        {
            id: "t2",
            status: "found",
            text: "original 🧠 prev: 99 next: 100",
            offset: 0,
            totalCharacters: 20,
            nextOffset: 10,
            releaseStatus: "released",
        },
    );
    const rendered = c.visibleText(
        c.render({ type: c.views.get("context_expand"), props: textProps }),
    );
    assert.match(rendered, /original 🧠 prev: 99 next: 100/);
    assert.equal(c.plugin.toolModel(textProps).summary, "t2");
    assert.equal(c.plugin.toolModel(textProps).args.id, "t2");
    assert.match(rendered, /已释放/);
    assert.match(rendered, /下一页偏移 10/);
    assert.match(rendered, /不会撤销释放状态/);
    const attachment = { attachmentId: "one", mediaType: "image/png", bytes: 1 };
    const imageProps = outcome(
        "context_expand",
        { id: "a3" },
        { id: "a3", status: "found", representation: "native-image" },
    );
    imageProps.block.content.push({ type: "image", attachment });
    assert.deepEqual(normalize(c.plugin.toolModel(imageProps).images), [
        { type: "image", attachment },
    ]);
    let opened;
    const fileProps = {
        ...outcome(
            "context_expand",
            { id: "a4" },
            {
                id: "a4",
                status: "found",
                representation: "file-handle",
                path: "/evidence.txt",
                attachment: { name: "evidence.txt" },
                verifiedBytes: 42,
            },
        ),
        openFile: (path) => {
            opened = path;
        },
    };
    const fileTree = c.render({ type: c.views.get("context_expand"), props: fileProps });
    function clickOpen(node) {
        if (!node || typeof node !== "object") return;
        if (Array.isArray(node)) return node.forEach(clickOpen);
        if (node.type === "button" && c.visibleText(node) === "打开文件") node.props.onClick();
        node.props.children.forEach(clickOpen);
    }
    clickOpen(fileTree);
    assert.equal(opened, "/evidence.txt");
});

test("search/status use structured lists and unknown old results remain inspectable", () => {
    const c = client();
    for (const [name, value, expected] of [
        [
            "context_search",
            {
                query: "needle",
                hits: [{ id: "t2", tool: "read", snippet: "needle evidence", attachments: [] }],
                hasMore: true,
            },
            /needle evidence/,
        ],
        [
            "context_status",
            {
                entries: [
                    {
                        id: "t2",
                        status: "queued",
                        pendingReason: "awaiting_evaluation",
                        preview: "evidence",
                    },
                ],
                scheduling: { decision: "wait", reason: "below_optimum" },
            },
            /等待调度评估/,
        ],
    ])
        assert.match(
            c.visibleText(c.render({ type: c.views.get(name), props: outcome(name, {}, value) })),
            expected,
        );
    const old = outcome("context_release", {}, { oldFormat: true });
    assert.equal(c.plugin.toolModel(old).state, "fallback");
    assert.match(
        c.visibleText(c.render({ type: c.views.get("context_release"), props: old })),
        /oldFormat/,
    );
});

test("status cards explain EOQ watermarks, horizon and protected constraints in both locales", () => {
    const c = client();
    const value = {
        entries: [],
        scheduling: {
            decision: "wait",
            reason: "below_optimum",
            limits: { minimumPromptTokens: 1900, thresholdTokens: 170000, safetyTokens: 226800 },
            diagnostic: {
                nextAction: "Continue working.",
                economics: {
                    recommendedAtTokens: 128000,
                    optimalCapacity: 43200,
                    horizonSteps: 11.5,
                    confidence: "observed",
                    cacheBasis: "assumed_cached",
                },
                constraints: [{ code: "fixed_overhead" }],
            },
        },
    };
    for (const language of ["zh", "en"]) {
        c.setLanguage(language);
        const text = c.visibleText(
            c.render({
                type: c.views.get("context_status"),
                props: outcome("context_status", {}, value),
            }),
        );
        assert.match(text, /128\.0k/);
        assert.match(text, /43\.2k/);
        assert.match(text, /11\.5/);
        assert.match(text, /170\.0k \/ 226\.8k/);
        assert.match(text, /1\.9k/);
        assert.match(text, language === "zh" ? /已有增长观测/ : /Observed growth/);
        assert.match(
            text,
            language === "zh" ? /尚未达到最优摘要水位/ : /Below optimal compaction watermark/,
        );
        assert.match(text, language === "zh" ? /保守假定已缓存/ : /conservatively assumed cached/);
        assert.match(
            text,
            language === "zh"
                ? /仅压缩历史无法达标/
                : /history summaries alone cannot reach the target/,
        );
        assert.match(text, language === "zh" ? /继续当前任务/ : /Continue the task/);
    }
});

test("release savings stay visible when collapsed, localize, and preserve increases", () => {
    const c = client();
    const render = (tokenEstimate) =>
        c.visibleText(
            c.render({
                type: c.views.get("fold-context-release"),
                props: {
                    node: {
                        data: {
                            released: [{ id: "t2", status: "released" }],
                            pending: [],
                            tokenEstimate,
                        },
                    },
                    useDisclosure: () => ({ expanded: false, toggle() {} }),
                },
            }),
        );
    const saving = { beforeTokens: 2000, afterTokens: 766 };
    assert.match(render(saving), /预计减少 1\.2k tokens/);
    assert.doesNotMatch(render(saving), /估算/);
    assert.match(render(saving), /1 项/);
    assert.match(render({ beforeTokens: 10, afterTokens: 10 }), /预计减少 0\.0k tokens/);
    assert.match(render({ beforeTokens: 10, afterTokens: 15 }), /预计增加 0\.0k tokens/);
    assert.match(render({ beforeTokens: 47323, afterTokens: 0 }), /预计减少 47\.3k tokens/);
    assert.match(render({ beforeTokens: 1000, afterTokens: 0 }), /预计减少 1\.0k tokens/);
    assert.deepEqual(saving, { beforeTokens: 2000, afterTokens: 766 });
    c.setLanguage("en");
    assert.match(render(saving), /Estimated reduction: 1\.2k tokens/);
    assert.match(render({ beforeTokens: 10, afterTokens: 15 }), /Estimated increase: 0\.0k tokens/);
    for (const value of [
        undefined,
        null,
        {},
        { beforeTokens: "2000", afterTokens: 766 },
        { beforeTokens: NaN, afterTokens: 0 },
        { beforeTokens: Infinity, afterTokens: 0 },
        { beforeTokens: -1, afterTokens: 0 },
        { beforeTokens: 10.5, afterTokens: 0 },
    ]) {
        const text = render(value);
        assert.match(text, /Context released/);
        assert.doesNotMatch(text, /tokens|NaN|Infinity/);
    }
});

test("only paired, completed replacements produce replayable standalone release nodes", () => {
    const c = client();
    const receipt = {
        version: 8,
        batchId: "session:42",
        completionSeq: 43,
        targetSeq: 2,
        released: [
            {
                id: "t2",
                status: "released",
                tool: "read",
                preview: "prior evidence",
                reason: "Used",
            },
        ],
        pending: [
            { id: "a3", kind: "image", status: "queued", pendingReason: "protocol_protection" },
        ],
    };
    const prune = { seq: 42, type: "compaction/prune", data: { foldContextRelease: receipt } };
    const event = {
        seq: 43,
        type: "tool/result",
        surfaceOp: { op: "replace", startSeq: 2, endSeq: 2 },
        sourceEventSeqs: [2],
        data: {},
    };
    const def = c.definitions.find(({ kind }) => kind === "fold-context-release");
    assert.equal(def.match({ type: "compaction/prune", data: {} }), null);
    assert.equal(def.match({ ...event, surfaceOp: "append" }), null);
    assert.equal(
        def.match({ ...prune, data: { foldContextRelease: { ...receipt, version: 99 } } }),
        null,
    );
    assert.equal(def.match(prune).id, "43");
    assert.equal(def.match(event).id, "43");
    const location = { kind: "surface", seq: 43 };
    const context = {
        key: "release:43",
        id: "43",
        state: def.start({}, { event: prune, location }),
    };
    assert.equal(
        def.buildViewNode(context),
        null,
        "prune intent alone never reports a completed release",
    );
    assert.equal(
        def.update(context, { event: { ...event, sourceEventSeqs: [99] }, location }),
        context.state,
    );
    context.state = def.update(context, { event, location });
    const node = normalize(def.buildViewNode(context));
    assert.equal(node.anchorSeq, 43);
    assert.equal(node.visibility, "visible");
    assert.deepEqual(node.location, location);
    const rendered = c.visibleText(
        c.render({
            type: c.views.get(node.kind),
            props: { node, useDisclosure: () => ({ expanded: true, toggle() {} }) },
        }),
    );
    assert.match(rendered, /已释放上下文/);
    assert.doesNotMatch(rendered, /prior evidence/);
    assert.match(rendered, /Used/);
    assert.match(rendered, /受协议保护/);
    assert.match(rendered, /\bt2\b/);
    assert.doesNotMatch(rendered, /§|\b[UATIF]\d+R?\b/);
    assert.equal(receipt.released[0].id, "t2");
    assert.equal(receipt.released[0].status, "released");
    assert.equal(def.match({ ...event, type: "user/message" }).id, "43");
    for (const version of [1, 6, 7])
        assert.equal(
            c.plugin.reportOf({
                ...prune,
                data: { foldContextRelease: { ...receipt, version } },
            }),
            null,
        );
    assert.equal(
        c.plugin.reportOf({
            ...prune,
            data: { foldContextRelease: { ...receipt, released: [{ id: "§T2R§" }] } },
        }),
        null,
    );
});

test("typed tool arguments and receipts use stable IDs independent of release status", () => {
    const c = client();
    const value = { id: "t1234567", status: "found", releaseStatus: "released", text: "evidence" };
    const props = outcome("context_expand", { id: "t1234567" }, value);
    assert.equal(c.plugin.toolModel(props).summary, "t1234567");
    assert.equal(c.plugin.toolModel(props).state, "result");
    for (const id of [1234567, "1234567", "§T2§", "T2", "§T2R§", 0, -1, 1.5, 9007199254740992]) {
        const model = c.plugin.toolModel(outcome("context_expand", { id }, value));
        assert.equal(model.summary, "", `invalid argument ID: ${id}`);
    }
    for (const id of ["§T2§", "T2", "2R", "02", "0", "-1", "1.5", "123", "t0", 2]) {
        assert.equal(
            c.plugin.toolModel(outcome("context_expand", { id: "t2" }, { ...value, id })).state,
            "fallback",
        );
        assert.equal(
            c.plugin.toolModel(
                outcome("context_release", { ids: ["t2"] }, { ...queued, queued: [id] }),
            ).state,
            "fallback",
        );
    }
    const rendered = c.visibleText(c.render({ type: c.views.get("context_expand"), props }));
    assert.match(rendered, /t1234567/);
    assert.match(rendered, /已释放/);
    assert.doesNotMatch(rendered, /1,234,567|1234567R/);
});

test("session savings utility registers with list slot id and renders trigger for open sessions", () => {
    const c = client();
    const savingsReg = c.registrations.find(
        (opt) => opt.name === "conversation.session.header.utilities",
    );
    assert.deepEqual(normalize(savingsReg), {
        name: "conversation.session.header.utilities",
        id: "dsh-fold-context-savings",
        order: -5,
    });
    const Action = c.views.get("dsh-fold-context-savings");
    assert.equal(
        c.render({
            type: Action,
            props: {
                sessionId: "sess-1",
                useSession: (sel) => sel({ openState: "loading", running: false }),
            },
        }),
        null,
    );
    const tree = c.render({
        type: Action,
        props: {
            sessionId: "sess-1",
            useSession: (sel) => sel({ openState: "open", running: false }),
            useDocumentPortal:
                () =>
                ({ children }) => ({ type: "portal", props: { children } }),
        },
    });
    assert.equal(tree.type, "div");
    assert.equal(tree.props.className, "dsh-fold-sav-root");
    assert.equal(tree.props.children[0].type, "button");
    assert.match(tree.props.children[0].props.className, /dsh-fold-sav-trigger/);
});

const SAVINGS_CSS = `
.dsh-fold-sav-root {
    position: relative;
    display: inline-flex;
    align-items: center;
    margin-left: 4px;
}
.dsh-fold-sav-trigger {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-width: 28px;
    height: 28px;
    padding: 0 7px;
    border: 0;
    border-radius: 999px;
    background: transparent;
    color: var(--dsw-alias-label-tertiary, #6b7280);
    font-size: 12px;
    font-weight: 500;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    transition: background-color 120ms ease, color 120ms ease;
}
.dsh-fold-sav-trigger.is-icon-only {
    width: 28px;
    padding: 0;
}
.dsh-fold-sav-trigger.is-saved {
    color: var(--dsw-alias-state-success-primary, #16a34a);
    background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #16a34a) 10%, transparent);
}
.dsh-fold-sav-trigger.is-invest {
    color: var(--dsw-alias-label-secondary, #4b5563);
    background: var(--dsw-alias-bg-layer-3, rgba(128, 128, 128, 0.1));
}
.dsh-fold-sav-trigger.is-cost {
    color: var(--dsw-alias-state-warn-label, #d97706);
    background: color-mix(in srgb, var(--dsw-alias-state-warn-label, #d97706) 12%, transparent);
}
.dsh-fold-sav-trigger:hover,
.dsh-fold-sav-trigger[aria-expanded="true"] {
    background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.14));
}
.dsh-fold-sav-trigger.is-saved:hover,
.dsh-fold-sav-trigger.is-saved[aria-expanded="true"] {
    background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #16a34a) 18%, transparent);
}
.dsh-fold-sav-trigger.is-cost:hover,
.dsh-fold-sav-trigger.is-cost[aria-expanded="true"] {
    background: color-mix(in srgb, var(--dsw-alias-state-warn-label, #d97706) 20%, transparent);
}
.dsh-fold-sav-popover {
    position: fixed;
    z-index: 1000;
    box-sizing: border-box;
    width: 360px;
    max-width: calc(100vw - 24px);
    max-height: calc(100vh - 96px);
    overflow-y: auto;
    padding: 12px 14px;
    border-radius: 14px;
    border: 1px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.22));
    background: var(--dsw-specific-menu, var(--dsw-alias-bg-layer-2, #ffffff));
    backdrop-filter: var(--dsw-menu-backdrop-filter, blur(16px));
    box-shadow: var(--dsw-elevation-prominent, 0 12px 32px rgba(0, 0, 0, 0.18));
    color: var(--dsw-alias-label-primary, #111827);
    font-size: 12px;
    line-height: 1.45;
    font-variant-numeric: tabular-nums;
}
.dsh-fold-sav-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 10px;
}
.dsh-fold-sav-title {
    font-size: 13px;
    font-weight: 600;
    color: var(--dsw-alias-label-primary, inherit);
}
.dsh-fold-sav-actions {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    margin-left: auto;
}
.dsh-fold-sav-subagents {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 0 7px;
    height: 24px;
    border: 1px solid var(--dsw-alias-border-l1, rgba(128, 128, 128, 0.22));
    border-radius: 6px;
    background: transparent;
    color: var(--dsw-alias-label-secondary, #4b5563);
    font-size: 11px;
    cursor: pointer;
}
.dsh-fold-sav-subagents::before {
    content: "";
    width: 6px;
    height: 6px;
    border: 1px solid currentColor;
    border-radius: 50%;
}
.dsh-fold-sav-subagents:hover {
    background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.14));
}
.dsh-fold-sav-subagents[aria-pressed="true"] {
    color: var(--dsw-alias-label-primary, inherit);
    background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #16a34a) 15%, transparent);
}
.dsh-fold-sav-subagents[aria-pressed="true"]::before {
    background: var(--dsw-alias-state-success-primary, #16a34a);
    border-color: transparent;
}
.dsh-fold-sav-incomplete {
    margin-bottom: 8px;
    color: var(--dsw-alias-state-warn-label, #d97706);
}
.dsh-fold-sav-iconbtn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--dsw-alias-label-tertiary, #6b7280);
    cursor: pointer;
}
.dsh-fold-sav-iconbtn:hover {
    color: var(--dsw-alias-label-primary, inherit);
    background: var(--dsw-alias-interactive-bg-hover, rgba(128, 128, 128, 0.14));
}
.dsh-fold-sav-measured {
    padding: 9px 11px;
    border-radius: 10px;
    background: var(--dsw-alias-bg-layer-3, rgba(128, 128, 128, 0.08));
    margin-bottom: 8px;
}
.dsh-fold-sav-tag-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    margin-bottom: 6px;
}
.dsh-fold-sav-pill {
    display: inline-flex;
    align-items: center;
    padding: 1px 6px;
    border-radius: 999px;
    font-size: 10px;
    font-weight: 600;
    background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.14));
    color: var(--dsw-alias-label-secondary, #4b5563);
}
.dsh-fold-sav-route {
    font-size: 10.5px;
    color: var(--dsw-alias-label-tertiary, #6b7280);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.dsh-fold-sav-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
}
.dsh-fold-sav-metric-k {
    font-size: 10.5px;
    color: var(--dsw-alias-label-tertiary, #6b7280);
}
.dsh-fold-sav-metric-v {
    font-size: 14px;
    font-weight: 600;
    color: var(--dsw-alias-label-primary, inherit);
    margin-top: 1px;
}
.dsh-fold-sav-metric-sub {
    font-size: 10px;
    color: var(--dsw-alias-label-tertiary, #6b7280);
}
.dsh-fold-sav-hero {
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--dsw-alias-bg-layer-3, rgba(128, 128, 128, 0.08));
    margin-bottom: 8px;
}
.dsh-fold-sav-hero.is-saved {
    background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #16a34a) 10%, transparent);
}
.dsh-fold-sav-hero.is-cost {
    background: color-mix(in srgb, var(--dsw-alias-state-warn-label, #d97706) 11%, transparent);
}
.dsh-fold-sav-hero-top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
}
.dsh-fold-sav-verdict {
    font-size: 11px;
    font-weight: 600;
    color: var(--dsw-alias-label-secondary, #4b5563);
}
.dsh-fold-sav-big {
    font-size: 18px;
    font-weight: 700;
    letter-spacing: -0.02em;
    margin-top: 2px;
}
.dsh-fold-sav-big.is-saved {
    color: var(--dsw-alias-state-success-primary, #16a34a);
}
.dsh-fold-sav-big.is-cost {
    color: var(--dsw-alias-state-warn-label, #d97706);
}
.dsh-fold-sav-sub {
    margin-top: 3px;
    font-size: 11px;
    color: var(--dsw-alias-label-secondary, #6b7280);
}
.dsh-fold-sav-sec {
    padding: 8px 0;
    border-top: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.14));
}
.dsh-fold-sav-sec-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 11px;
    font-weight: 600;
    color: var(--dsw-alias-label-secondary, #4b5563);
    margin-bottom: 4px;
}
.dsh-fold-sav-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 2px 0;
    font-size: 11.5px;
}
.dsh-fold-sav-k {
    color: var(--dsw-alias-label-tertiary, #6b7280);
}
.dsh-fold-sav-v {
    color: var(--dsw-alias-label-primary, inherit);
    font-weight: 500;
    text-align: right;
}
.dsh-fold-sav-v.is-pos {
    color: var(--dsw-alias-state-success-primary, #16a34a);
}
.dsh-fold-sav-v.is-neg {
    color: var(--dsw-alias-state-warn-label, #d97706);
}
.dsh-fold-sav-foot {
    margin-top: 6px;
    padding-top: 6px;
    border-top: 1px solid var(--dsw-alias-border-l2, rgba(128, 128, 128, 0.14));
    font-size: 10.5px;
    color: var(--dsw-alias-label-tertiary, #6b7280);
}
`;

Object.assign(zh, {
    savingsTitle: "上下文与缓存统计",
    savingsTriggerAria: "查看当前会话上下文与缓存统计",
    savingsRefresh: "刷新",
    savingsIncludeSubagents: "包含子代理",
    savingsIncomplete: "有 {n} 个子代理无法统计",
    savingsClose: "关闭",
    savingsLoading: "正在计算当前会话统计…",
    savingsError: "暂时无法读取会话统计",
    savingsRetry: "重试",
    savingsBadgeMeasured: "实测",
    savingsBadgeEstimate: "反事实估算",
    savingsMultiModel: "多模型",
    savingsMetricLatestHit: "最近缓存命中",
    savingsMetricAvgHit: "平均缓存命中",
    savingsMetricActual: "会话等效消耗",
    savingsMetricSteps: "{n} 步",
    savingsIdleTitle: "尚未触发压缩或释放",
    savingsIdleSub: "发生摘要压缩或内联释放后，这里会扣除插件自身开销并估算净收益。",
    savingsIdleOverhead: "当前插件常驻与标记开销约 -{tokens} tokens（{usd}）",
    savingsIdleOverheadNoUsd: "当前插件常驻与标记开销约 -{tokens} tokens",
    savingsPendingTitle: "已触发，等待后续步骤统计",
    savingsPendingSub: "压缩或释放刚完成，下一轮模型请求后会计算出净收益。",
    savingsVerdictSaved: "扣除插件开销后净节省（估算）",
    savingsVerdictInvest: "注意力优先策略投入（估算）",
    savingsVerdictCost: "扣除插件开销后净多消耗（估算）",
    savingsVerdictNeutral: "扣除插件开销后基本持平（估算）",
    savingsBillSaved: "约省 {pct}%",
    savingsBillExtra: "约增 {pct}%",
    savingsRawInputSaved: "原始输入累计减少 {tokens} tokens",
    savingsIdleTtlNote: "已排除 {n} 次空闲缓存过期，未计为插件重建惩罚",
    savingsSecCompaction: "摘要压缩",
    savingsSecRelease: "内联释放 (context_release)",
    savingsSecOverhead: "插件自身开销",
    savingsCompCount: "压缩次数",
    savingsCompDrop: "累计上下文下降",
    savingsCompSteps: "受益步数",
    savingsCompCost: "摘要 + 冷重建成本",
    savingsRelBatches: "释放批次 / 项数",
    savingsRelTokens: "累计释放内容",
    savingsRelPure: "纯释放额外步",
    savingsRelCost: "缓存重建 + 步成本",
    savingsOvStatic: "常驻提示与工具 ({static})",
    savingsOvTags: "行内 <ctx-ref> 标记 ({count} 个)",
    savingsOvReminders: "释放提醒消息 ({count} 次)",
    savingsOvControl: "混合控制 / 恢复 ({ctrl} / {rec})",
    savingsNone: "暂无",
    savingsFooter: "费率：缓存读 {r}× · 写 {w}× · 输出 {out}× · α={ab}",
    savingsFooterPrice: " · 输入 ${price}/1M",
});

Object.assign(en, {
    savingsTitle: "Context & Cache Stats",
    savingsTriggerAria: "Inspect context and cache statistics for this session",
    savingsRefresh: "Refresh",
    savingsIncludeSubagents: "Include subagents",
    savingsIncomplete: "Subagents unavailable: {n}",
    savingsClose: "Close",
    savingsLoading: "Calculating session statistics…",
    savingsError: "Unable to load session statistics",
    savingsRetry: "Retry",
    savingsBadgeMeasured: "Measured",
    savingsBadgeEstimate: "Counterfactual Est.",
    savingsMultiModel: "Multi-model",
    savingsMetricLatestHit: "Latest hit rate",
    savingsMetricAvgHit: "Avg hit rate",
    savingsMetricActual: "Session equiv.",
    savingsMetricSteps: "{n} steps",
    savingsIdleTitle: "No compaction or release yet",
    savingsIdleSub:
        "Net savings (minus plugin overhead) will be estimated once compaction or release runs.",
    savingsIdleOverhead: "Plugin prompt & tag overhead so far: -{tokens} tokens ({usd})",
    savingsIdleOverheadNoUsd: "Plugin prompt & tag overhead so far: -{tokens} tokens",
    savingsPendingTitle: "Triggered — awaiting next step",
    savingsPendingSub: "Net impact will be calculated after the next model request.",
    savingsVerdictSaved: "Net saved after overhead (est.)",
    savingsVerdictInvest: "Attention-priority spend (est.)",
    savingsVerdictCost: "Net extra cost after overhead (est.)",
    savingsVerdictNeutral: "Roughly break-even (est.)",
    savingsBillSaved: "~{pct}% saved",
    savingsBillExtra: "~{pct}% extra",
    savingsRawInputSaved: "{tokens} raw input tokens avoided",
    savingsIdleTtlNote: "{n} idle cache expiry excluded from rebuild penalty",
    savingsSecCompaction: "Summary Compaction",
    savingsSecRelease: "Inline Release (context_release)",
    savingsSecOverhead: "Plugin Overhead",
    savingsCompCount: "Compactions",
    savingsCompDrop: "Total context drop",
    savingsCompSteps: "Steps benefited",
    savingsCompCost: "Summary + rebuild cost",
    savingsRelBatches: "Batches / items",
    savingsRelTokens: "Tokens released",
    savingsRelPure: "Pure release steps",
    savingsRelCost: "Cache + step cost",
    savingsOvStatic: "System prompt & tools ({static})",
    savingsOvTags: "Inline <ctx-ref> tags ({count})",
    savingsOvReminders: "Release reminders ({count})",
    savingsOvControl: "Control / recovery ({ctrl} / {rec})",
    savingsNone: "None",
    savingsFooter: "Ratios: read {r}× · write {w}× · out {out}× · α={ab}",
    savingsFooterPrice: " · input ${price}/1M",
});

function fmtCompactTokens(n) {
    const abs = Math.abs(Number(n) || 0);
    if (abs >= 1_000_000) return `${(abs / 1_000_000).toFixed(2)}M`;
    if (abs >= 10_000) return `${(abs / 1_000).toFixed(1)}k`;
    if (abs >= 1_000) return `${(abs / 1_000).toFixed(2)}k`;
    return String(Math.round(abs));
}

function fmtSignedTokens(n) {
    const v = Number(n) || 0;
    if (v > 0) return `+${fmtCompactTokens(v)}`;
    if (v < 0) return `-${fmtCompactTokens(v)}`;
    return "0";
}

function fmtUsd(amount, signed = false) {
    const v = Number(amount) || 0;
    const abs = Math.abs(v);
    let body;
    if (abs >= 10) body = abs.toFixed(2);
    else if (abs >= 0.1) body = abs.toFixed(3);
    else body = abs.toFixed(4);
    if (!signed) return `$${body}`;
    if (v > 0) return `+$${body}`;
    if (v < 0) return `-$${body}`;
    return "$0.00";
}

function fmtPct(rate) {
    if (typeof rate !== "number" || !Number.isFinite(rate)) return "—";
    return `${(rate * 100).toFixed(1)}%`;
}

function SavingsIcon() {
    return h(
        "svg",
        {
            width: 15,
            height: 15,
            viewBox: "0 0 24 24",
            fill: "none",
            stroke: "currentColor",
            strokeWidth: 1.9,
            strokeLinecap: "round",
            strokeLinejoin: "round",
            "aria-hidden": "true",
        },
        h("path", { d: "M4 7h16" }),
        h("path", { d: "M7 12h10" }),
        h("path", { d: "M10 17h4" }),
    );
}

function RefreshIcon() {
    return h(
        "svg",
        {
            width: 14,
            height: 14,
            viewBox: "0 0 24 24",
            fill: "none",
            stroke: "currentColor",
            strokeWidth: 1.9,
            strokeLinecap: "round",
            strokeLinejoin: "round",
            "aria-hidden": "true",
        },
        h("path", { d: "M21 12a9 9 0 1 1-2.64-6.36" }),
        h("path", { d: "M21 3v6h-6" }),
    );
}

function CloseIcon() {
    return h(
        "svg",
        {
            width: 14,
            height: 14,
            viewBox: "0 0 24 24",
            fill: "none",
            stroke: "currentColor",
            strokeWidth: 1.9,
            strokeLinecap: "round",
            strokeLinejoin: "round",
            "aria-hidden": "true",
        },
        h("path", { d: "M18 6 6 18" }),
        h("path", { d: "m6 6 12 12" }),
    );
}

function createSubagentPreference() {
    const key = "dsh-fold-context.savings.includeSubagents";
    const listeners = new Set();
    let enabled = false;
    let unsaved = false;

    function readPreference(event) {
        if (event && event.key !== key && event.key !== null) return;
        try {
            const storage = window.localStorage;
            if (!storage || (event?.storageArea && event.storageArea !== storage)) return;
            const next = storage.getItem(key) === "true";
            unsaved = false;
            if (enabled === next) return;
            enabled = next;
        } catch (error) {
            console.warn("[dsh-fold-context] Cannot read subagent preference", error);
            return;
        }
        for (const listener of listeners) listener();
    }

    return {
        getSnapshot() {
            if (!listeners.size && !unsaved) readPreference();
            return enabled;
        },
        subscribe(listener) {
            if (!listeners.size) {
                window.addEventListener("storage", readPreference);
                if (!unsaved) readPreference();
            }
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
                if (!listeners.size) window.removeEventListener("storage", readPreference);
            };
        },
        toggle() {
            enabled = !enabled;
            try {
                const storage = window.localStorage;
                storage?.setItem(key, String(enabled));
                unsaved = !storage;
            } catch (error) {
                unsaved = true;
                console.warn("[dsh-fold-context] Cannot save subagent preference", error);
            }
            for (const listener of listeners) listener();
        },
    };
}

function createSessionSavingsAction(savingsCtx, useText) {
    const subagentPreference = createSubagentPreference();

    function fetchSessionSavings(sessionId, includeSubagents) {
        return savingsCtx.connection.rpc
            .call("/api", "foldContextSettings/sessionSavings", {
                args: { sessionId, includeSubagents },
            })
            .then((res) => {
                if (res && res.ok === true) return res.value;
                if (res && res.ok === false) {
                    throw new Error(res.error?.message || "RPC error");
                }
                return res;
            });
    }

    function createSavingsLoader(sessionId, includeSubagents, setResponse) {
        let disposed = false;
        let inFlight = false;
        let refreshPending = false;
        let popoverOpen;
        let wasRunning = false;
        let timer;

        async function refresh() {
            if (disposed) return;
            if (inFlight) {
                refreshPending = true;
                return;
            }
            clearTimeout(timer);
            inFlight = true;
            setResponse((previous) => (previous?.error ? null : previous));
            try {
                const data = await fetchSessionSavings(sessionId, includeSubagents);
                if (!disposed) setResponse({ sessionId, includeSubagents, data });
            } catch (error) {
                if (!disposed) setResponse({ sessionId, includeSubagents, error });
            }
            inFlight = false;
            if (disposed) return;
            if (refreshPending) {
                refreshPending = false;
                return refresh();
            }
            if (popoverOpen) timer = setTimeout(refresh, 15000);
        }

        return {
            refresh,
            update(open, running) {
                // The title badge also needs initial and end-of-run totals when closed.
                const initial = popoverOpen === undefined;
                const opened = open && !popoverOpen;
                const finished = wasRunning && !running;
                popoverOpen = open;
                wasRunning = running;
                if (!open) clearTimeout(timer);
                if (initial || finished || (opened && !inFlight)) refresh();
            },
            dispose() {
                disposed = true;
                clearTimeout(timer);
            },
        };
    }

    function StatRow({ label, value, tone }) {
        return h(
            "div",
            { className: "dsh-fold-sav-row" },
            h("span", { className: "dsh-fold-sav-k" }, label),
            h("span", { className: `dsh-fold-sav-v${tone ? ` is-${tone}` : ""}` }, value),
        );
    }

    return function SessionSavingsAction(props) {
        const t = useText();
        const sessionId = props?.sessionId;
        const openState =
            typeof props?.useSession === "function"
                ? props.useSession((s) => s?.openState)
                : "open";
        const running =
            typeof props?.useSession === "function"
                ? Boolean(props.useSession((s) => s?.running))
                : false;
        const Portal =
            typeof props?.useDocumentPortal === "function" ? props.useDocumentPortal() : null;
        const visible =
            openState === "open" && typeof sessionId === "string" && sessionId.length > 0;

        const [open, setOpen] = React.useState(false);
        const includeSubagents = React.useSyncExternalStore(
            subagentPreference.subscribe,
            subagentPreference.getSnapshot,
        );
        const [response, setResponse] = React.useState(null);
        const [pos, setPos] = React.useState({ top: 52, left: 16 });

        const rootRef = React.useRef(null);
        const triggerRef = React.useRef(null);
        const popRef = React.useRef(null);
        const loader = React.useRef(null);
        const load = () => loader.current?.refresh();

        React.useEffect(() => {
            if (!visible) return;
            const scope = createSavingsLoader(sessionId, includeSubagents, setResponse);
            loader.current = scope;
            return () => {
                scope.dispose();
                loader.current = null;
            };
        }, [visible, sessionId, includeSubagents]);

        React.useEffect(() => {
            if (!visible && open) setOpen(false);
            loader.current?.update(open, running);
        }, [visible, sessionId, includeSubagents, open, running]);

        const updatePosition = React.useCallback(() => {
            const el = triggerRef.current;
            if (!el || typeof window === "undefined") return;
            const rect = el.getBoundingClientRect();
            const width = Math.min(360, window.innerWidth - 24);
            let left = rect.right - width;
            if (left < 12) left = 12;
            if (left + width > window.innerWidth - 12) left = window.innerWidth - width - 12;
            const top = Math.max(12, rect.bottom + 6);
            setPos({ top, left });
        }, []);

        React.useEffect(() => {
            if (!open) return;
            updatePosition();
            const onPointerDown = (ev) => {
                const target = ev.target;
                if (rootRef.current?.contains(target) || popRef.current?.contains(target)) return;
                setOpen(false);
            };
            const onKeyDown = (ev) => {
                if (ev.key === "Escape") {
                    ev.preventDefault();
                    setOpen(false);
                    triggerRef.current?.focus();
                }
            };
            window.addEventListener("resize", updatePosition);
            window.addEventListener("scroll", updatePosition, true);
            document.addEventListener("mousedown", onPointerDown, true);
            document.addEventListener("keydown", onKeyDown, true);
            return () => {
                window.removeEventListener("resize", updatePosition);
                window.removeEventListener("scroll", updatePosition, true);
                document.removeEventListener("mousedown", onPointerDown, true);
                document.removeEventListener("keydown", onKeyDown, true);
            };
        }, [open, updatePosition]);

        if (!visible) return null;

        // Effects run after paint, so never render results from a different scope.
        const current =
            response?.sessionId === sessionId && response.includeSubagents === includeSubagents
                ? response
                : null;
        const data = current?.data;
        const status = data?.status || "idle";
        const attentionInvest =
            status === "cost" &&
            (data?.assumptions?.attentionBalance ?? 50) > 50 &&
            Math.abs(data?.savingsPercent ?? 0) <= 15;
        const showBadge = status === "saved" || status === "cost";
        const triggerTone =
            status === "saved"
                ? " is-saved"
                : status === "cost"
                  ? attentionInvest
                      ? " is-invest"
                      : " is-cost"
                  : "";
        const badgeText = showBadge ? fmtSignedTokens(data.netEquivTokens) : "";

        const renderPopoverBody = () => {
            if (!current) {
                return h("div", { className: "dsh-fold-sav-sub" }, t("savingsLoading"));
            }
            if ("error" in current) {
                return h(
                    "div",
                    { className: "dsh-fold-sav-hero" },
                    h("div", { className: "dsh-fold-sav-verdict" }, t("savingsError")),
                    h(
                        "div",
                        { className: "dsh-fold-sav-sub", style: { marginTop: 6 } },
                        h(
                            "button",
                            { type: "button", className: "dsh-fold-sav-trigger", onClick: load },
                            t("savingsRetry"),
                        ),
                    ),
                );
            }
            if (!data) return null;

            const isSaved = data.status === "saved";
            const isCost = data.status === "cost";
            const heroTone = isSaved ? " is-saved" : isCost && !attentionInvest ? " is-cost" : "";
            const comp = data.compaction;
            const rel = data.release;
            const ov = data.overhead || {
                promptAndToolsTokens: 0,
                promptAndToolsEquiv: 0,
                inlineTagsCount: 0,
                inlineTagsEquiv: 0,
                reminderCount: 0,
                remindersEquiv: 0,
                controlCalls: 0,
                recoveryCalls: 0,
                controlAndRecoveryEquiv: 0,
                totalEquivTokens: 0,
            };
            const cache = data.cache;
            const currency = data.currency || null;
            const assumptions = data.assumptions || {};
            const compCostTotal = comp.summaryCostEquiv + comp.coldRebuildCostEquiv;
            const relCostTotal = rel.cachePenaltyEquiv + rel.pureStepCostEquiv;
            const absPct = Math.abs(data.savingsPercent).toFixed(1);

            const routeText = assumptions.routeLabel
                ? assumptions.multiModel
                    ? `${assumptions.routeLabel} · ${t("savingsMultiModel")}`
                    : assumptions.routeLabel
                : "";

            const measuredCard = h(
                "div",
                { className: "dsh-fold-sav-measured" },
                h(
                    "div",
                    { className: "dsh-fold-sav-tag-row" },
                    h("span", { className: "dsh-fold-sav-pill" }, t("savingsBadgeMeasured")),
                    h(
                        "span",
                        { className: "dsh-fold-sav-route", title: routeText },
                        routeText || t("savingsMetricSteps").replace("{n}", String(data.stepCount)),
                    ),
                ),
                h(
                    "div",
                    { className: "dsh-fold-sav-grid" },
                    h(
                        "div",
                        null,
                        h(
                            "div",
                            { className: "dsh-fold-sav-metric-k" },
                            t("savingsMetricLatestHit"),
                        ),
                        h(
                            "div",
                            { className: "dsh-fold-sav-metric-v" },
                            fmtPct(cache.latestHitRate),
                        ),
                        h(
                            "div",
                            { className: "dsh-fold-sav-metric-sub" },
                            t("savingsMetricSteps").replace("{n}", String(data.stepCount)),
                        ),
                    ),
                    h(
                        "div",
                        null,
                        h("div", { className: "dsh-fold-sav-metric-k" }, t("savingsMetricAvgHit")),
                        h(
                            "div",
                            { className: "dsh-fold-sav-metric-v" },
                            fmtPct(cache.sessionHitRate),
                        ),
                        h(
                            "div",
                            { className: "dsh-fold-sav-metric-sub" },
                            `${fmtCompactTokens(cache.totalCacheReadTokens)} / ${fmtCompactTokens(cache.totalPromptTokens)}`,
                        ),
                    ),
                    h(
                        "div",
                        null,
                        h("div", { className: "dsh-fold-sav-metric-k" }, t("savingsMetricActual")),
                        h(
                            "div",
                            { className: "dsh-fold-sav-metric-v" },
                            currency
                                ? fmtUsd(currency.actualUsd)
                                : fmtCompactTokens(data.actualEquivTokens),
                        ),
                        h(
                            "div",
                            { className: "dsh-fold-sav-metric-sub" },
                            currency ? `${fmtCompactTokens(data.actualEquivTokens)} tok` : "equiv.",
                        ),
                    ),
                ),
            );

            const idleOverheadText =
                ov.totalEquivTokens > 0
                    ? currency
                        ? t("savingsIdleOverhead")
                              .replace("{tokens}", fmtCompactTokens(ov.totalEquivTokens))
                              .replace("{usd}", fmtUsd(currency.overheadUsd))
                        : t("savingsIdleOverheadNoUsd").replace(
                              "{tokens}",
                              fmtCompactTokens(ov.totalEquivTokens),
                          )
                    : null;

            const hero =
                data.status === "idle"
                    ? h(
                          "div",
                          { className: "dsh-fold-sav-hero" },
                          h(
                              "div",
                              { className: "dsh-fold-sav-tag-row" },
                              h(
                                  "span",
                                  { className: "dsh-fold-sav-verdict" },
                                  t("savingsIdleTitle"),
                              ),
                              h(
                                  "span",
                                  { className: "dsh-fold-sav-pill" },
                                  t("savingsBadgeEstimate"),
                              ),
                          ),
                          h("div", { className: "dsh-fold-sav-sub" }, t("savingsIdleSub")),
                          idleOverheadText
                              ? h("div", { className: "dsh-fold-sav-sub" }, idleOverheadText)
                              : null,
                      )
                    : data.status === "pending"
                      ? h(
                            "div",
                            { className: "dsh-fold-sav-hero" },
                            h(
                                "div",
                                { className: "dsh-fold-sav-verdict" },
                                t("savingsPendingTitle"),
                            ),
                            h("div", { className: "dsh-fold-sav-sub" }, t("savingsPendingSub")),
                        )
                      : h(
                            "div",
                            { className: `dsh-fold-sav-hero${heroTone}` },
                            h(
                                "div",
                                { className: "dsh-fold-sav-hero-top" },
                                h(
                                    "span",
                                    { className: "dsh-fold-sav-verdict" },
                                    t(
                                        isSaved
                                            ? "savingsVerdictSaved"
                                            : isCost
                                              ? attentionInvest
                                                  ? "savingsVerdictInvest"
                                                  : "savingsVerdictCost"
                                              : "savingsVerdictNeutral",
                                    ),
                                ),
                                (isSaved || isCost) &&
                                    h(
                                        "span",
                                        {
                                            className: `dsh-fold-sav-v${isSaved ? " is-pos" : attentionInvest ? "" : " is-neg"}`,
                                        },
                                        t(
                                            isSaved ? "savingsBillSaved" : "savingsBillExtra",
                                        ).replace("{pct}", absPct),
                                    ),
                            ),
                            h(
                                "div",
                                { className: `dsh-fold-sav-big${heroTone}` },
                                currency
                                    ? `${fmtSignedTokens(data.netEquivTokens)} tok (${fmtUsd(currency.netSavedUsd, true)})`
                                    : `${fmtSignedTokens(data.netEquivTokens)} tokens`,
                            ),
                            data.rawInputSaved > 0 &&
                                h(
                                    "div",
                                    { className: "dsh-fold-sav-sub" },
                                    t("savingsRawInputSaved").replace(
                                        "{tokens}",
                                        fmtCompactTokens(data.rawInputSaved),
                                    ),
                                ),
                            (data.idleTtlExpiries ?? 0) > 0 &&
                                h(
                                    "div",
                                    { className: "dsh-fold-sav-sub" },
                                    t("savingsIdleTtlNote").replace(
                                        "{n}",
                                        String(data.idleTtlExpiries),
                                    ),
                                ),
                        );

            const hasOverheadRows =
                ov.promptAndToolsEquiv > 0 ||
                ov.inlineTagsEquiv > 0 ||
                ov.remindersEquiv > 0 ||
                ov.controlAndRecoveryEquiv > 0;

            const footerText =
                t("savingsFooter")
                    .replace("{r}", String(assumptions.cacheReadRatio ?? 0.1))
                    .replace("{w}", String(assumptions.cacheWriteRatio ?? 1.25))
                    .replace("{out}", String(assumptions.outputPriceRatio ?? 4))
                    .replace("{ab}", String(assumptions.attentionBalance ?? 50)) +
                (assumptions.inputPricePer1M != null
                    ? t("savingsFooterPrice").replace(
                          "{price}",
                          String(assumptions.inputPricePer1M),
                      )
                    : "");

            return h(
                React.Fragment,
                null,
                measuredCard,
                hero,
                h(
                    "div",
                    { className: "dsh-fold-sav-sec" },
                    h(
                        "div",
                        { className: "dsh-fold-sav-sec-head" },
                        h("span", null, t("savingsSecCompaction")),
                        comp.count > 0
                            ? h(
                                  "span",
                                  {
                                      className: `dsh-fold-sav-v${comp.netEquivTokens > 0 ? " is-pos" : comp.netEquivTokens < 0 ? " is-neg" : ""}`,
                                  },
                                  fmtSignedTokens(comp.netEquivTokens),
                              )
                            : h("span", { className: "dsh-fold-sav-k" }, t("savingsNone")),
                    ),
                    comp.count > 0 &&
                        h(
                            React.Fragment,
                            null,
                            h(StatRow, { label: t("savingsCompCount"), value: `${comp.count}` }),
                            h(StatRow, {
                                label: t("savingsCompDrop"),
                                value: `-${fmtCompactTokens(comp.totalContextDrop)}`,
                            }),
                            h(StatRow, {
                                label: t("savingsCompSteps"),
                                value: `${comp.stepsBenefited}`,
                            }),
                            h(StatRow, {
                                label: t("savingsCompCost"),
                                value: `-${fmtCompactTokens(compCostTotal)}`,
                            }),
                        ),
                ),
                h(
                    "div",
                    { className: "dsh-fold-sav-sec" },
                    h(
                        "div",
                        { className: "dsh-fold-sav-sec-head" },
                        h("span", null, t("savingsSecRelease")),
                        rel.batchCount > 0
                            ? h(
                                  "span",
                                  {
                                      className: `dsh-fold-sav-v${rel.netEquivTokens > 0 ? " is-pos" : rel.netEquivTokens < 0 ? " is-neg" : ""}`,
                                  },
                                  fmtSignedTokens(rel.netEquivTokens),
                              )
                            : h("span", { className: "dsh-fold-sav-k" }, t("savingsNone")),
                    ),
                    rel.batchCount > 0 &&
                        h(
                            React.Fragment,
                            null,
                            h(StatRow, {
                                label: t("savingsRelBatches"),
                                value: `${rel.batchCount} / ${rel.itemCount}`,
                            }),
                            h(StatRow, {
                                label: t("savingsRelTokens"),
                                value: `-${fmtCompactTokens(rel.tokensReleased)}`,
                            }),
                            h(StatRow, {
                                label: t("savingsRelPure"),
                                value: `${rel.pureReleaseSteps}`,
                            }),
                            h(StatRow, {
                                label: t("savingsRelCost"),
                                value: `-${fmtCompactTokens(relCostTotal)}`,
                            }),
                        ),
                ),
                h(
                    "div",
                    { className: "dsh-fold-sav-sec" },
                    h(
                        "div",
                        { className: "dsh-fold-sav-sec-head" },
                        h("span", null, t("savingsSecOverhead")),
                        ov.totalEquivTokens > 0
                            ? h(
                                  "span",
                                  { className: "dsh-fold-sav-v" },
                                  `-${fmtCompactTokens(ov.totalEquivTokens)}`,
                              )
                            : h("span", { className: "dsh-fold-sav-k" }, t("savingsNone")),
                    ),
                    hasOverheadRows &&
                        h(
                            React.Fragment,
                            null,
                            ov.promptAndToolsEquiv > 0 &&
                                h(StatRow, {
                                    label: t("savingsOvStatic").replace(
                                        "{static}",
                                        fmtCompactTokens(ov.promptAndToolsTokens),
                                    ),
                                    value: `-${fmtCompactTokens(ov.promptAndToolsEquiv)}`,
                                }),
                            ov.inlineTagsEquiv > 0 &&
                                h(StatRow, {
                                    label: t("savingsOvTags").replace(
                                        "{count}",
                                        String(ov.inlineTagsCount),
                                    ),
                                    value: `-${fmtCompactTokens(ov.inlineTagsEquiv)}`,
                                }),
                            ov.remindersEquiv > 0 &&
                                h(StatRow, {
                                    label: t("savingsOvReminders").replace(
                                        "{count}",
                                        String(ov.reminderCount),
                                    ),
                                    value: `-${fmtCompactTokens(ov.remindersEquiv)}`,
                                }),
                            ov.controlCalls + ov.recoveryCalls > 0 &&
                                h(StatRow, {
                                    label: t("savingsOvControl")
                                        .replace("{ctrl}", String(ov.controlCalls))
                                        .replace("{rec}", String(ov.recoveryCalls)),
                                    value: `-${fmtCompactTokens(ov.controlAndRecoveryEquiv)}`,
                                }),
                        ),
                ),
                h("div", { className: "dsh-fold-sav-foot" }, footerText),
            );
        };

        const popoverContent = open
            ? h(
                  "div",
                  {
                      ref: popRef,
                      className: "dsh-fold-sav-popover",
                      role: "dialog",
                      "aria-label": t("savingsTitle"),
                      style: { top: `${pos.top}px`, left: `${pos.left}px` },
                  },
                  h(
                      "div",
                      { className: "dsh-fold-sav-head" },
                      h("span", { className: "dsh-fold-sav-title" }, t("savingsTitle")),
                      h(
                          "div",
                          { className: "dsh-fold-sav-actions" },
                          h(
                              "button",
                              {
                                  type: "button",
                                  className: "dsh-fold-sav-subagents",
                                  "aria-pressed": includeSubagents,
                                  onClick: subagentPreference.toggle,
                              },
                              t("savingsIncludeSubagents"),
                          ),
                          h(
                              "button",
                              {
                                  type: "button",
                                  className: "dsh-fold-sav-iconbtn",
                                  title: t("savingsRefresh"),
                                  "aria-label": t("savingsRefresh"),
                                  onClick: load,
                              },
                              h(RefreshIcon),
                          ),
                          h(
                              "button",
                              {
                                  type: "button",
                                  className: "dsh-fold-sav-iconbtn",
                                  title: t("savingsClose"),
                                  "aria-label": t("savingsClose"),
                                  onClick: () => setOpen(false),
                              },
                              h(CloseIcon),
                          ),
                      ),
                  ),
                  includeSubagents &&
                      data?.unavailableSubagents > 0 &&
                      h(
                          "div",
                          { className: "dsh-fold-sav-incomplete", role: "status" },
                          t("savingsIncomplete").replace("{n}", String(data.unavailableSubagents)),
                      ),
                  renderPopoverBody(),
              )
            : null;
        const popoverNode =
            popoverContent && Portal ? h(Portal, null, popoverContent) : popoverContent;

        return h(
            "div",
            { ref: rootRef, className: "dsh-fold-sav-root" },
            h(
                "button",
                {
                    ref: triggerRef,
                    type: "button",
                    className: `dsh-fold-sav-trigger${showBadge ? "" : " is-icon-only"}${triggerTone}`,
                    title: t("savingsTriggerAria"),
                    "aria-label": t("savingsTriggerAria"),
                    "aria-expanded": open,
                    onClick: () => setOpen((v) => !v),
                },
                h(SavingsIcon),
                showBadge ? h("span", null, badgeText) : null,
            ),
            popoverNode,
        );
    };
}

import { ALLOCATION_SOURCE } from "./numbering.js";
import {
    CONTROL_TOOLS,
    EXPAND_TOOL,
    FOLD_POLICY_PROMPT,
    PTC_INTENT_SOURCE,
    RELEASE_TOOL,
    SEARCH_TOOL,
    SUBMIT_SUMMARY_TOOL,
} from "./protocol.js";
import { RELEASE_REPORT_KEY, RELEASE_TARGET_KEY } from "./release-report.js";
import type { SummaryRoute } from "./summary-models.js";
import { readSessionSummaryIdentity } from "./summary-policy.js";

export interface SessionEventLike {
    readonly seq: number;
    readonly type: string;
    readonly time?: number;
    readonly data?: unknown;
}

export interface RoutePricing {
    readonly cacheReadRatio: number;
    readonly cacheWriteRatio: number;
    readonly outputPriceRatio: number;
    readonly inputPricePer1M: number | null;
}

export interface SessionSavingsOptions {
    /** A fork shares this prefix as visible context, not as billable operations. */
    readonly inheritedEventCount?: number;
    readonly cacheReadRatio?: number;
    readonly cacheWriteRatio?: number;
    readonly outputPriceRatio?: number;
    readonly inputPricePer1M?: number | null;
    readonly attentionBalance?: number;
    readonly resolveRoutePricing?: (route?: SummaryRoute) => Partial<RoutePricing>;
    readonly idleTtlMs?: number;
}

export interface CompactionBreakdown {
    readonly count: number;
    readonly pendingCount: number;
    readonly totalContextDrop: number;
    readonly stepsBenefited: number;
    readonly rawInputSaved: number;
    readonly grossEquivSaved: number;
    readonly summaryCostEquiv: number;
    readonly coldRebuildCostEquiv: number;
    readonly netEquivTokens: number;
}

export interface ReleaseBreakdown {
    readonly batchCount: number;
    readonly itemCount: number;
    readonly pureReleaseSteps: number;
    readonly tokensReleased: number;
    readonly stepsBenefited: number;
    readonly rawInputSaved: number;
    readonly grossEquivSaved: number;
    readonly cachePenaltyEquiv: number;
    readonly pureStepCostEquiv: number;
    readonly netEquivTokens: number;
}

export interface PluginOverheadBreakdown {
    readonly promptAndToolsTokens: number;
    readonly promptAndToolsEquiv: number;
    readonly inlineTagsCount: number;
    readonly inlineTagsEquiv: number;
    readonly reminderCount: number;
    readonly remindersEquiv: number;
    readonly controlCalls: number;
    readonly recoveryCalls: number;
    readonly controlAndRecoveryEquiv: number;
    readonly totalEquivTokens: number;
}

export interface CacheStats {
    readonly sessionHitRate: number | null;
    readonly latestHitRate: number | null;
    readonly totalPromptTokens: number;
    readonly totalCacheReadTokens: number;
    readonly totalUncachedTokens: number;
    readonly totalOutputTokens: number;
}

export interface CurrencySummary {
    readonly inputPricePer1M: number;
    readonly actualUsd: number;
    readonly netSavedUsd: number;
    readonly overheadUsd: number;
}

export type SessionSavingsStatus = "idle" | "pending" | "saved" | "cost" | "neutral";

export interface SessionSavingsSummary {
    readonly version: 1;
    readonly status: SessionSavingsStatus;
    readonly stepCount: number;
    readonly idleTtlExpiries: number;
    readonly assumptions: {
        readonly cacheReadRatio: number;
        readonly cacheWriteRatio: number;
        readonly outputPriceRatio: number;
        readonly inputPricePer1M: number | null;
        readonly attentionBalance: number;
        readonly routeLabel: string | null;
        readonly multiModel: boolean;
    };
    readonly actualEquivTokens: number;
    readonly counterfactualEquivTokens: number;
    readonly netEquivTokens: number;
    readonly savingsPercent: number;
    readonly rawInputSaved: number;
    readonly compaction: CompactionBreakdown;
    readonly release: ReleaseBreakdown;
    readonly overhead: PluginOverheadBreakdown;
    readonly cache: CacheStats;
    readonly currency: CurrencySummary | null;
}

interface ParsedUsage {
    readonly uncached: number;
    readonly cacheRead: number;
    readonly cacheWrite: number;
    readonly output: number;
}

interface StepRecord {
    readonly seq: number;
    readonly time: number | null;
    readonly turn: number | null;
    readonly step: number | null;
    readonly route: SummaryRoute | undefined;
    readonly pricing: RoutePricing;
    readonly uncached: number;
    readonly cacheRead: number;
    readonly cacheWrite: number;
    readonly output: number;
    readonly promptTokens: number;
    readonly equivCost: number;
    readonly policyTokens: number;
    readonly controlToolsTokens: number;
    pureReleaseStep: boolean;
    sessionSummaryStep: boolean;
}

interface ShadowSpec {
    readonly seq: number;
    readonly range: { start: number; end: number } | null;
    readonly seqs: ReadonlySet<number>;
}

type OverheadEvent =
    | { readonly kind: "tag"; readonly seq: number; readonly count: number }
    | { readonly kind: "reminder"; readonly seq: number; readonly tokens: number }
    | {
          readonly kind: "control-call";
          readonly seq: number;
          readonly stepKey: string | null;
          readonly callId: string;
          readonly tokens: number;
          readonly isRecovery: boolean;
      }
    | {
          readonly kind: "control-result";
          readonly seq: number;
          readonly callId: string;
          readonly tokens: number;
      }
    | { readonly kind: "shadow"; readonly seq: number; readonly shadow: ShadowSpec };

const RELEASE_STUB_TOKENS = 15;
const INLINE_TAG_TOKENS = 7;
const CHARS_PER_TOKEN_ESTIMATE = 3.5;
const DEFAULT_IDLE_TTL_MS = 5 * 60 * 1000;
const FOLD_POLICY_TOKENS = Math.ceil(FOLD_POLICY_PROMPT.length / CHARS_PER_TOKEN_ESTIMATE);

const MAINTENANCE_SOURCES = new Set<string>([
    ALLOCATION_SOURCE,
    "fold-context-session-summary",
    "fold-context-summary-cleanup",
    "fold-context-release-cleanup",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonNegNumber(value: unknown): number {
    return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

function clampRatio(value: number | undefined, fallback: number, min: number, max: number): number {
    if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
    return Math.min(max, Math.max(min, value));
}

function validPrice(value: number | null | undefined): number | null {
    if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > 10000)
        return null;
    return value;
}

function eventTime(value: unknown): number | null {
    return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseUsage(raw: unknown): ParsedUsage | null {
    if (!isRecord(raw)) return null;
    const uncached = nonNegNumber(raw.inputTokens);
    const cacheRead = nonNegNumber(raw.cacheReadTokens);
    const cacheWrite = nonNegNumber(raw.cacheWriteTokens ?? raw.cacheCreationTokens);
    const output = nonNegNumber(raw.outputTokens);
    if (uncached + cacheRead + cacheWrite + output <= 0) return null;
    return { uncached, cacheRead, cacheWrite, output };
}

function usageEquiv(usage: ParsedUsage, pricing: RoutePricing): number {
    return (
        usage.uncached +
        usage.cacheRead * pricing.cacheReadRatio +
        usage.cacheWrite * pricing.cacheWriteRatio +
        usage.output * pricing.outputPriceRatio
    );
}

function estimateTextTokens(text: string): number {
    if (!text) return 0;
    return Math.ceil(text.length / CHARS_PER_TOKEN_ESTIMATE);
}

function estimateContentTokens(content: unknown): number {
    if (typeof content === "string") return estimateTextTokens(content);
    if (!Array.isArray(content)) return 0;
    let chars = 0;
    for (const part of content) {
        if (isRecord(part) && typeof part.text === "string") chars += part.text.length;
    }
    return chars > 0 ? Math.ceil(chars / CHARS_PER_TOKEN_ESTIMATE) : 0;
}

function countAttachmentBlocks(content: unknown): number {
    if (!Array.isArray(content)) return 0;
    let count = 0;
    for (const part of content) {
        if (isRecord(part) && (part.type === "image" || part.type === "file")) count += 1;
    }
    return count;
}

function extractSystemText(data: Record<string, unknown>): string {
    const msg = isRecord(data.message) ? data.message : data;
    const content = msg.content;
    if (typeof content === "string") return content;
    if (!Array.isArray(content)) return "";
    let out = "";
    for (const part of content) {
        if (isRecord(part) && typeof part.text === "string") out += part.text + "\n";
    }
    return out;
}

function hasFoldPolicyPrompt(text: string): boolean {
    if (!text) return false;
    if (text.includes(FOLD_POLICY_PROMPT)) return true;
    return text.includes("context_release") && text.includes("<ctx-ref");
}

function estimateControlToolsTokens(tools: unknown): number {
    if (!Array.isArray(tools)) return 0;
    let chars = 0;
    for (const tool of tools) {
        if (!isRecord(tool)) continue;
        const name = typeof tool.name === "string" ? tool.name : "";
        if (!CONTROL_TOOLS.has(name)) continue;
        try {
            chars += JSON.stringify(tool).length;
        } catch {
            chars += name.length + 200;
        }
    }
    return chars > 0 ? Math.ceil(chars / CHARS_PER_TOKEN_ESTIMATE) : 0;
}

function parseShadowSpec(seq: number, data: Record<string, unknown>): ShadowSpec | null {
    const seqs = new Set<number>();
    if (Array.isArray(data.shadowedSeqs)) {
        for (const item of data.shadowedSeqs) {
            const n = Number(item);
            if (Number.isFinite(n)) seqs.add(n);
        }
    }
    let range: { start: number; end: number } | null = null;
    if (isRecord(data.shadowedRange)) {
        const start = Number(data.shadowedRange.start);
        const end = Number(data.shadowedRange.end);
        if (Number.isFinite(start) && Number.isFinite(end)) range = { start, end };
    }
    if (seqs.size === 0 && range === null) return null;
    return { seq, range, seqs };
}

function matchesShadow(seq: number, shadow: ShadowSpec): boolean {
    if (shadow.seqs.has(seq)) return true;
    if (shadow.range !== null && seq >= shadow.range.start && seq <= shadow.range.end) return true;
    return false;
}

function isSessionExecutionSummary(data: Record<string, unknown>): boolean {
    const compactionId = typeof data.compactionId === "string" ? data.compactionId : null;
    const summary = data.summary;
    if (compactionId === null || !Array.isArray(summary)) return false;
    const first = summary[0];
    if (!isRecord(first) || first.type !== "text" || typeof first.text !== "string") return false;
    return readSessionSummaryIdentity(first.text, compactionId)?.execution === "session";
}

function extractSummaryChars(data: Record<string, unknown>): number {
    const summary = data.summary;
    if (typeof summary === "string") return summary.length;
    if (!Array.isArray(summary)) return 0;
    const compactionId = typeof data.compactionId === "string" ? data.compactionId : null;
    let total = 0;
    for (let i = 0; i < summary.length; i++) {
        const part = summary[i];
        if (!isRecord(part) || typeof part.text !== "string") continue;
        if (
            i === 0 &&
            compactionId !== null &&
            readSessionSummaryIdentity(part.text, compactionId) !== null
        )
            continue;
        total += part.text.length;
    }
    return total;
}

function hasVisibleAssistantText(message: unknown): boolean {
    if (!isRecord(message) || !Array.isArray(message.content)) return false;
    for (const part of message.content) {
        if (
            isRecord(part) &&
            part.type === "text" &&
            typeof part.text === "string" &&
            part.text.trim()
        ) {
            return true;
        }
    }
    return false;
}

function median(values: readonly number[]): number {
    if (values.length === 0) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function stepKey(turn: unknown, step: unknown): string | null {
    if (typeof turn !== "number" || typeof step !== "number") return null;
    return `${turn}:${step}`;
}

function routeKey(route: SummaryRoute | undefined): string | null {
    return route ? `${route.provider}/${route.model}` : null;
}

class TokenCost {
    private raw = 0;
    private priced = 0;
    private unpriced = 0;

    add(tokens: number, pricing: RoutePricing): void {
        this.raw += tokens;
        if (pricing.inputPricePer1M === null) this.unpriced += tokens;
        else this.priced += tokens * pricing.inputPricePer1M;
    }

    // Missing prices apply only to their own steps, never to the entire session.
    at(reference: number | null): number {
        return reference === null ? this.raw : this.priced / reference + this.unpriced;
    }
}

interface SessionCharges {
    readonly actualCost: TokenCost;
    readonly compGross: TokenCost;
    readonly compSummary: TokenCost;
    readonly compColdRebuild: TokenCost;
    readonly relGross: TokenCost;
    readonly relPenalty: TokenCost;
    readonly relPure: TokenCost;
    readonly staticCost: TokenCost;
    readonly tagCost: TokenCost;
    readonly reminderCost: TokenCost;
    readonly controlCost: TokenCost;
}

function projectCharges(charges: SessionCharges, reference: number | null, settled: boolean) {
    const compGross = charges.compGross.at(reference);
    const summary = charges.compSummary.at(reference);
    const rebuild = charges.compColdRebuild.at(reference);
    const compNet = compGross - summary - rebuild;
    const releaseGross = charges.relGross.at(reference);
    const penalty = charges.relPenalty.at(reference);
    const pure = charges.relPure.at(reference);
    const releaseNet = releaseGross - penalty - pure;
    const promptAndToolsEquiv = charges.staticCost.at(reference);
    const inlineTagsEquiv = charges.tagCost.at(reference);
    const remindersEquiv = charges.reminderCost.at(reference);
    const controlAndRecoveryEquiv = charges.controlCost.at(reference);
    const totalEquivTokens =
        promptAndToolsEquiv + inlineTagsEquiv + remindersEquiv + controlAndRecoveryEquiv;
    return {
        actualEquivTokens: charges.actualCost.at(reference),
        netEquivTokens: (settled ? compNet + releaseNet : 0) - totalEquivTokens,
        compaction: {
            grossEquivSaved: compGross,
            summaryCostEquiv: summary,
            coldRebuildCostEquiv: rebuild,
            netEquivTokens: compNet,
        },
        release: {
            grossEquivSaved: releaseGross,
            cachePenaltyEquiv: penalty,
            pureStepCostEquiv: pure,
            netEquivTokens: releaseNet,
        },
        overhead: {
            promptAndToolsEquiv,
            inlineTagsEquiv,
            remindersEquiv,
            controlAndRecoveryEquiv,
            totalEquivTokens,
        },
    };
}

interface SessionMeasurement extends SessionSavingsSummary {
    readonly charges: SessionCharges;
}

function savingsOutcome(
    actual: number,
    net: number,
    active: boolean,
    settled: boolean,
): Pick<SessionSavingsSummary, "status" | "counterfactualEquivTokens" | "savingsPercent"> {
    let status: SessionSavingsStatus;
    if (!active) status = "idle";
    else if (!settled) status = "pending";
    else if (net > 0.5) status = "saved";
    else if (net < -0.5) status = "cost";
    else status = "neutral";

    const counterfactualEquivTokens = Math.max(0, actual + net);
    const baseline = counterfactualEquivTokens || actual;
    return {
        status,
        counterfactualEquivTokens,
        savingsPercent: baseline > 0 ? (net / baseline) * 100 : 0,
    };
}

export function analyzeSessionSavings(
    events: readonly SessionEventLike[],
    options: SessionSavingsOptions = {},
): SessionSavingsSummary {
    return aggregateSessionSavings([measureSessionSavings(events, options)]);
}

/** Keep fractional equivalents until every independent session is measured. */
export function measureSessionSavings(
    events: readonly SessionEventLike[],
    options: SessionSavingsOptions = {},
): SessionMeasurement {
    const fallbackPricing: RoutePricing = {
        cacheReadRatio: clampRatio(options.cacheReadRatio, 0.1, 0, 1),
        cacheWriteRatio: clampRatio(options.cacheWriteRatio, 1.25, 0, 5),
        outputPriceRatio: clampRatio(options.outputPriceRatio, 4.0, 0, 50),
        inputPricePer1M: validPrice(options.inputPricePer1M),
    };
    const attentionBalance = clampRatio(options.attentionBalance, 50, 0, 100);
    const idleTtlMs =
        typeof options.idleTtlMs === "number" &&
        Number.isFinite(options.idleTtlMs) &&
        options.idleTtlMs > 0
            ? options.idleTtlMs
            : DEFAULT_IDLE_TTL_MS;

    const pricingFor = (route?: SummaryRoute): RoutePricing => {
        const resolved = options.resolveRoutePricing?.(route);
        if (!resolved) return fallbackPricing;
        return {
            cacheReadRatio: clampRatio(
                resolved.cacheReadRatio,
                fallbackPricing.cacheReadRatio,
                0,
                1,
            ),
            cacheWriteRatio: clampRatio(
                resolved.cacheWriteRatio,
                fallbackPricing.cacheWriteRatio,
                0,
                5,
            ),
            outputPriceRatio: clampRatio(
                resolved.outputPriceRatio,
                fallbackPricing.outputPriceRatio,
                0,
                50,
            ),
            inputPricePer1M:
                resolved.inputPricePer1M !== undefined
                    ? validPrice(resolved.inputPricePer1M)
                    : fallbackPricing.inputPricePer1M,
        };
    };

    const steps: StepRecord[] = [];
    const compactions: {
        seq: number;
        time: number | null;
        summaryChars: number;
        sessionExecution: boolean;
        route: SummaryRoute | undefined;
        usage: ParsedUsage | null;
    }[] = [];
    const releasePrunes: {
        seq: number;
        time: number | null;
        itemCount: number;
        tokens: number;
    }[] = [];
    const overheadEvents: OverheadEvent[] = [];

    const stepTools = new Map<
        string,
        { hasRelease: boolean; hasOther: boolean; hasVisibleText: boolean; hasRunCode: boolean }
    >();
    const ensureStepTools = (key: string) => {
        let entry = stepTools.get(key);
        if (!entry) {
            entry = {
                hasRelease: false,
                hasOther: false,
                hasVisibleText: false,
                hasRunCode: false,
            };
            stepTools.set(key, entry);
        }
        return entry;
    };
    const runCodeCallIdToStepKey = new Map<string, string>();
    const runCodeHadOtherPtc = new Set<string>();
    const runCodeHadReleasePtc = new Set<string>();
    const controlCallIds = new Set<string>();
    const seenRouteKeys = new Set<string>();

    let currentRoute: SummaryRoute | undefined;
    let currentPolicyTokens = 0;
    let currentControlToolsTokens = 0;
    let foldTaggingActive = false;

    const inheritedCount = options.inheritedEventCount ?? 0;
    const firstOwnSeq = Number(events[inheritedCount]?.seq ?? Number.POSITIVE_INFINITY);
    for (const [index, event] of events.entries()) {
        const inherited = index < inheritedCount;
        const seq = Number(event.seq);
        const time = eventTime(event.time);
        const data = isRecord(event.data) ? event.data : null;
        if (!data) continue;

        if (event.type === "request/header") {
            const header = isRecord(data.header) ? data.header : null;
            const cfg = header && isRecord(header.config) ? header.config : null;
            if (
                cfg &&
                typeof cfg.provider === "string" &&
                cfg.provider.trim() &&
                typeof cfg.model === "string" &&
                cfg.model.trim()
            ) {
                currentRoute = { provider: cfg.provider.trim(), model: cfg.model.trim() };
                if (!inherited) seenRouteKeys.add(`${currentRoute.provider}/${currentRoute.model}`);
            }
            if (header && "tools" in header) {
                currentControlToolsTokens = estimateControlToolsTokens(header.tools);
                if (currentControlToolsTokens > 0) foldTaggingActive = true;
            }
        } else if (event.type === "system/message") {
            const text = extractSystemText(data);
            currentPolicyTokens = hasFoldPolicyPrompt(text) ? FOLD_POLICY_TOKENS : 0;
            if (currentPolicyTokens > 0) foldTaggingActive = true;
        } else if (event.type === "user/message") {
            const msg = isRecord(data.message) ? data.message : data;
            const src = isRecord(msg.source) ? msg.source : null;
            const sourceKind = src && typeof src.kind === "string" ? src.kind : null;
            if (sourceKind === ALLOCATION_SOURCE) {
                foldTaggingActive = true;
                const tokens = estimateContentTokens(msg.content);
                if (tokens > 0) {
                    overheadEvents.push({ kind: "reminder", seq, tokens });
                }
            } else if (sourceKind === null || !MAINTENANCE_SOURCES.has(sourceKind)) {
                const count = 1 + countAttachmentBlocks(msg.content);
                overheadEvents.push({ kind: "tag", seq, count });
            }
        } else if (event.type === "assistant/message") {
            if (inherited) continue;
            const key = stepKey(data.turn, data.step);
            if (key && hasVisibleAssistantText(data.message))
                ensureStepTools(key).hasVisibleText = true;
            const usage = parseUsage(data.usage);
            if (usage) {
                const pricing = pricingFor(currentRoute);
                if (currentRoute)
                    seenRouteKeys.add(`${currentRoute.provider}/${currentRoute.model}`);
                const promptTokens = usage.uncached + usage.cacheRead + usage.cacheWrite;
                const equivCost = usageEquiv(usage, pricing);
                steps.push({
                    seq,
                    time,
                    turn: typeof data.turn === "number" ? data.turn : null,
                    step: typeof data.step === "number" ? data.step : null,
                    route: currentRoute,
                    pricing,
                    uncached: usage.uncached,
                    cacheRead: usage.cacheRead,
                    cacheWrite: usage.cacheWrite,
                    output: usage.output,
                    promptTokens,
                    equivCost,
                    policyTokens: currentPolicyTokens,
                    controlToolsTokens: currentControlToolsTokens,
                    pureReleaseStep: false,
                    sessionSummaryStep: false,
                });
            }
        } else if (event.type === "tool/call") {
            const key = stepKey(data.turn, data.step);
            const name = typeof data.name === "string" ? data.name : "";
            const callId = typeof data.callId === "string" ? data.callId : "";
            if (!inherited && key) {
                const entry = ensureStepTools(key);
                if (name === RELEASE_TOOL) entry.hasRelease = true;
                else if (name === "run_code") {
                    entry.hasRunCode = true;
                    if (callId) runCodeCallIdToStepKey.set(callId, key);
                } else if (name) entry.hasOther = true;
            }
            if (CONTROL_TOOLS.has(name)) {
                foldTaggingActive = true;
                if (name !== SUBMIT_SUMMARY_TOOL) {
                    if (callId) controlCallIds.add(callId);
                    let argLen = 0;
                    if (typeof data.arguments === "string") argLen = data.arguments.length;
                    else if (typeof data.argsRaw === "string") argLen = data.argsRaw.length;
                    else if (data.args !== undefined) {
                        try {
                            argLen = JSON.stringify(data.args).length;
                        } catch {
                            argLen = 32;
                        }
                    }
                    const tokens = Math.ceil(
                        (name.length + argLen + 24) / CHARS_PER_TOKEN_ESTIMATE,
                    );
                    overheadEvents.push({
                        kind: "control-call",
                        seq,
                        stepKey: key,
                        callId,
                        tokens,
                        isRecovery: name === SEARCH_TOOL || name === EXPAND_TOOL,
                    });
                }
            }
        } else if (event.type === "tool/result") {
            const msg = isRecord(data.message) ? data.message : null;
            const callId =
                typeof data.callId === "string"
                    ? data.callId
                    : typeof msg?.toolCallId === "string"
                      ? msg.toolCallId
                      : "";
            const toolName =
                typeof data.name === "string"
                    ? data.name
                    : typeof msg?.name === "string"
                      ? msg.name
                      : "";
            const isControl =
                (callId !== "" && controlCallIds.has(callId)) ||
                (toolName !== "" && CONTROL_TOOLS.has(toolName));
            const content = msg?.content ?? data.content;
            if (isControl) {
                const tokens = estimateContentTokens(content);
                if (tokens > 0) {
                    overheadEvents.push({ kind: "control-result", seq, callId, tokens });
                }
            } else {
                const count = 1 + countAttachmentBlocks(content);
                overheadEvents.push({ kind: "tag", seq, count });
            }
        } else if (event.type === "tool/ptc-dispatch" || event.type === "tool/ptc-dispatch-start") {
            const rootCallId = typeof data.rootCallId === "string" ? data.rootCallId : "";
            const name =
                typeof data.toolName === "string"
                    ? data.toolName
                    : typeof data.name === "string"
                      ? data.name
                      : "";
            if (!inherited && rootCallId && name) {
                if (name === RELEASE_TOOL) {
                    runCodeHadReleasePtc.add(rootCallId);
                    foldTaggingActive = true;
                } else {
                    runCodeHadOtherPtc.add(rootCallId);
                }
            }
        } else if (event.type === "developer/message") {
            const msg = isRecord(data.message) ? data.message : null;
            const src = msg && isRecord(msg.source) ? msg.source : null;
            if (src && src.kind === PTC_INTENT_SOURCE) {
                foldTaggingActive = true;
                const key = stepKey(data.turn, data.step);
                if (!inherited && key) ensureStepTools(key).hasRelease = true;
                const tokens = estimateContentTokens(msg?.content);
                if (tokens > 0) {
                    overheadEvents.push({ kind: "reminder", seq, tokens });
                }
            }
        } else if (event.type === "compaction/summary") {
            const provider = typeof data.provider === "string" ? data.provider.trim() : "";
            const model = typeof data.model === "string" ? data.model.trim() : "";
            const summaryRoute: SummaryRoute | undefined =
                provider && model ? { provider, model } : undefined;
            const sessionExecution = isSessionExecutionSummary(data);
            if (sessionExecution) foldTaggingActive = true;
            const shadow = parseShadowSpec(seq, data);
            if (shadow) overheadEvents.push({ kind: "shadow", seq, shadow });
            if (inherited) continue;
            compactions.push({
                seq,
                time,
                summaryChars: extractSummaryChars(data),
                sessionExecution,
                route: summaryRoute,
                usage: parseUsage(data.usage),
            });
        } else if (event.type === "compaction/prune") {
            const shadow = parseShadowSpec(seq, data);
            if (shadow) overheadEvents.push({ kind: "shadow", seq, shadow });
            const target = isRecord(data[RELEASE_TARGET_KEY])
                ? (data[RELEASE_TARGET_KEY] as Record<string, unknown>)
                : null;
            const report = isRecord(data[RELEASE_REPORT_KEY])
                ? (data[RELEASE_REPORT_KEY] as Record<string, unknown>)
                : null;
            if (target || report) {
                foldTaggingActive = true;
                if (inherited) continue;
                const count =
                    target && Array.isArray(target.ids)
                        ? target.ids.length
                        : report && Array.isArray(report.released)
                          ? report.released.length
                          : 0;
                const tokens = Math.max(
                    0,
                    nonNegNumber(data.shadowedTokenCount) - count * RELEASE_STUB_TOKENS,
                );
                if (count > 0 || tokens > 0) {
                    releasePrunes.push({ seq, time, itemCount: count, tokens });
                }
            }
        }
    }

    for (const [callId, key] of runCodeCallIdToStepKey.entries()) {
        const entry = stepTools.get(key);
        if (!entry) continue;
        if (runCodeHadReleasePtc.has(callId)) entry.hasRelease = true;
        if (runCodeHadOtherPtc.has(callId)) entry.hasOther = true;
        if (!runCodeHadReleasePtc.has(callId) && !runCodeHadOtherPtc.has(callId))
            entry.hasOther = true;
    }
    for (const s of steps) {
        const key = stepKey(s.turn, s.step);
        if (!key) continue;
        const entry = stepTools.get(key);
        if (entry && entry.hasRelease && !entry.hasOther && !entry.hasVisibleText) {
            s.pureReleaseStep = true;
        }
    }

    const lastStep = steps.length > 0 ? steps[steps.length - 1] : undefined;
    const displayRoute = lastStep?.route ?? currentRoute;
    const displayPricing = lastStep?.pricing ?? pricingFor(displayRoute);
    const refPrice = displayPricing.inputPricePer1M;

    const findNextStepIndex = (afterSeq: number): number => {
        let lo = 0;
        let hi = steps.length;
        while (lo < hi) {
            const mid = (lo + hi) >>> 1;
            if (steps[mid]!.seq <= afterSeq) lo = mid + 1;
            else hi = mid;
        }
        return lo;
    };

    const releaseBatches: {
        seq: number;
        time: number | null;
        itemCount: number;
        tokensReleased: number;
    }[] = [];
    let currentBatch: {
        seq: number;
        time: number | null;
        itemCount: number;
        tokensReleased: number;
        nextStepIdx: number;
    } | null = null;
    for (const pr of releasePrunes) {
        const nextStepIdx = findNextStepIndex(pr.seq);
        if (currentBatch && currentBatch.nextStepIdx === nextStepIdx) {
            currentBatch.seq = pr.seq;
            currentBatch.time = pr.time ?? currentBatch.time;
            currentBatch.itemCount += pr.itemCount;
            currentBatch.tokensReleased += pr.tokens;
        } else {
            if (currentBatch) {
                releaseBatches.push({
                    seq: currentBatch.seq,
                    time: currentBatch.time,
                    itemCount: currentBatch.itemCount,
                    tokensReleased: currentBatch.tokensReleased,
                });
            }
            currentBatch = {
                seq: pr.seq,
                time: pr.time,
                itemCount: pr.itemCount,
                tokensReleased: pr.tokens,
                nextStepIdx,
            };
        }
    }
    if (currentBatch) {
        releaseBatches.push({
            seq: currentBatch.seq,
            time: currentBatch.time,
            itemCount: currentBatch.itemCount,
            tokensReleased: currentBatch.tokensReleased,
        });
    }

    const eventPostStepIndices = new Set<number>();
    for (const c of compactions) {
        const idx = findNextStepIndex(c.seq);
        if (idx < steps.length) eventPostStepIndices.add(idx);
    }
    for (const b of releaseBatches) {
        const idx = findNextStepIndex(b.seq);
        if (idx < steps.length) eventPostStepIndices.add(idx);
    }
    const normalUncachedValues: number[] = [];
    for (let i = 1; i < steps.length; i++) {
        if (!eventPostStepIndices.has(i) && steps[i]!.cacheRead > 0) {
            normalUncachedValues.push(steps[i]!.uncached);
        }
    }
    const baselineUncachedDelta = median(normalUncachedValues);

    let idleTtlExpiries = 0;
    let allPriced = true;
    let hasBillableUsage = steps.length > 0;

    let compPendingCount = 0;
    let totalContextDrop = 0;
    let compStepsBenefited = 0;
    let compRawSaved = 0;
    const actualCost = new TokenCost();
    const compGross = new TokenCost();
    const compSummary = new TokenCost();
    const compColdRebuild = new TokenCost();

    for (let i = 0; i < compactions.length; i++) {
        const c = compactions[i]!;
        const nextCompSeq =
            i + 1 < compactions.length ? compactions[i + 1]!.seq : Number.POSITIVE_INFINITY;
        const postIdx = findNextStepIndex(c.seq);
        const preStep = postIdx - 1 >= 0 ? steps[postIdx - 1] : undefined;
        const postStep =
            postIdx < steps.length && steps[postIdx]!.seq < nextCompSeq
                ? steps[postIdx]
                : undefined;
        // A completed summary is billable even if the surrounding steps are not observable.
        const contextDrop =
            preStep && postStep ? Math.max(0, preStep.promptTokens - postStep.promptTokens) : null;
        if (c.sessionExecution) {
            if (preStep) {
                preStep.sessionSummaryStep = true;
                compSummary.add(preStep.equivCost, preStep.pricing);
            }
        } else {
            const pricing = pricingFor(c.route ?? preStep?.route);
            let cost: number | null = null;
            if (c.usage) cost = usageEquiv(c.usage, pricing);
            else if (preStep && contextDrop !== null) {
                const output = Math.ceil(c.summaryChars / CHARS_PER_TOKEN_ESTIMATE);
                const input = Math.min(preStep.promptTokens, contextDrop + output);
                cost = input + output * pricing.outputPriceRatio;
            }
            if (cost !== null) {
                hasBillableUsage = true;
                if (pricing.inputPricePer1M === null) allPriced = false;
                compSummary.add(cost, pricing);
                actualCost.add(cost, pricing);
            }
        }
        if (!preStep || !postStep || contextDrop === null) {
            compPendingCount++;
            continue;
        }
        let endIdx = postIdx;
        while (endIdx < steps.length && steps[endIdx]!.seq < nextCompSeq) endIdx++;
        const k = endIdx - postIdx;
        const rawSaved = contextDrop * k;
        for (let j = postIdx; j < endIdx; j++) {
            const pricing = steps[j]!.pricing;
            compGross.add(contextDrop * pricing.cacheReadRatio, pricing);
        }

        const refTime = c.time ?? preStep.time;
        const idleExpired =
            refTime !== null && postStep.time !== null && postStep.time - refTime > idleTtlMs;
        if (idleExpired) {
            idleTtlExpiries += 1;
        } else {
            const extraUncached = Math.max(0, postStep.uncached - baselineUncachedDelta);
            const postR = postStep.pricing.cacheReadRatio;
            const postW = postStep.pricing.cacheWriteRatio;
            compColdRebuild.add(
                extraUncached * (1 - postR) + postStep.cacheWrite * Math.max(0, postW - postR),
                postStep.pricing,
            );
        }

        totalContextDrop += contextDrop;
        compStepsBenefited += k;
        compRawSaved += rawSaved;
    }

    let relItemCount = 0;
    let relPureSteps = 0;
    let relTokensReleased = 0;
    let relStepsBenefited = 0;
    let relRawSaved = 0;
    const relGross = new TokenCost();
    const relPenalty = new TokenCost();
    const relPure = new TokenCost();

    for (const b of releaseBatches) {
        relItemCount += b.itemCount;
        relTokensReleased += b.tokensReleased;
        const nextComp = compactions.find((c) => c.seq > b.seq);
        const limitSeq = nextComp ? nextComp.seq : Number.POSITIVE_INFINITY;
        const postIdx = findNextStepIndex(b.seq);
        const preStep = postIdx - 1 >= 0 ? steps[postIdx - 1] : undefined;
        const postStep =
            postIdx < steps.length && steps[postIdx]!.seq < limitSeq ? steps[postIdx] : undefined;

        if (preStep && preStep.pureReleaseStep) {
            relPureSteps++;
            relPure.add(preStep.equivCost, preStep.pricing);
        }
        if (!postStep) continue;

        let endIdx = postIdx;
        while (endIdx < steps.length && steps[endIdx]!.seq < limitSeq) endIdx++;
        const k = endIdx - postIdx;
        const rawSaved = b.tokensReleased * k;
        for (let j = postIdx; j < endIdx; j++) {
            const s = steps[j]!;
            relGross.add(b.tokensReleased * s.pricing.cacheReadRatio, s.pricing);
        }

        const refTime = b.time ?? preStep?.time ?? null;
        const idleExpired =
            refTime !== null && postStep.time !== null && postStep.time - refTime > idleTtlMs;
        if (idleExpired) {
            idleTtlExpiries += 1;
        } else {
            const extraUncached = Math.max(0, postStep.uncached - baselineUncachedDelta);
            const postR = postStep.pricing.cacheReadRatio;
            const postW = postStep.pricing.cacheWriteRatio;
            relPenalty.add(
                extraUncached * (1 - postR) + postStep.cacheWrite * Math.max(0, postW - postR),
                postStep.pricing,
            );
        }

        relStepsBenefited += k;
        relRawSaved += rawSaved;
    }

    // Pass 2: measure plugin's own context overhead (excluding pureReleaseStep & sessionSummaryStep
    // whose full equivCost is already accounted for above).
    const stepByKey = new Map<string, StepRecord>();
    for (const s of steps) {
        const k = stepKey(s.turn, s.step);
        if (k) stepByKey.set(k, s);
    }

    const activeTagged = new Map<number, { count: number; seen: boolean }>();
    const activeReminders = new Map<number, { tokens: number; seen: boolean }>();
    const activeControlItems = new Map<number, { tokens: number; seen: boolean }>();

    const staticCost = new TokenCost();
    let inlineTagsCount = 0;
    const tagCost = new TokenCost();
    let reminderCount = 0;
    const reminderCost = new TokenCost();
    let controlCalls = 0;
    let recoveryCalls = 0;
    const controlCost = new TokenCost();

    let ovIdx = 0;
    const applyOverheadEvent = (ev: OverheadEvent) => {
        const inherited = ev.seq < firstOwnSeq;
        if (ev.kind === "tag") {
            if (foldTaggingActive) {
                if (!inherited) inlineTagsCount += ev.count;
                activeTagged.set(ev.seq, { count: ev.count, seen: false });
            }
        } else if (ev.kind === "reminder") {
            if (!inherited) reminderCount += 1;
            activeReminders.set(ev.seq, { tokens: ev.tokens, seen: false });
        } else if (ev.kind === "control-call") {
            if (inherited) {
                activeControlItems.set(ev.seq, { tokens: ev.tokens, seen: false });
                return;
            }
            const ownerStep = ev.stepKey ? stepByKey.get(ev.stepKey) : undefined;
            if (ownerStep && (ownerStep.pureReleaseStep || ownerStep.sessionSummaryStep)) return;
            if (ev.isRecovery) recoveryCalls += 1;
            else controlCalls += 1;
            const callPricing = ownerStep?.pricing ?? displayPricing;
            controlCost.add(ev.tokens * callPricing.outputPriceRatio, callPricing);
            activeControlItems.set(ev.seq, { tokens: ev.tokens, seen: false });
        } else if (ev.kind === "control-result") {
            activeControlItems.set(ev.seq, { tokens: ev.tokens, seen: false });
        } else if (ev.kind === "shadow") {
            for (const seq of activeTagged.keys()) {
                if (matchesShadow(seq, ev.shadow)) activeTagged.delete(seq);
            }
            for (const seq of activeReminders.keys()) {
                if (matchesShadow(seq, ev.shadow)) activeReminders.delete(seq);
            }
            for (const seq of activeControlItems.keys()) {
                if (matchesShadow(seq, ev.shadow)) activeControlItems.delete(seq);
            }
        }
    };

    for (const s of steps) {
        while (ovIdx < overheadEvents.length && overheadEvents[ovIdx]!.seq < s.seq) {
            applyOverheadEvent(overheadEvents[ovIdx]!);
            ovIdx += 1;
        }
        const alreadyAccounted = s.pureReleaseStep || s.sessionSummaryStep;
        const coldRate = s.cacheWrite > 0 ? s.pricing.cacheWriteRatio : 1;
        const warmRate = s.cacheRead > 0 ? s.pricing.cacheReadRatio : coldRate;

        if (!alreadyAccounted) {
            const staticTokens = s.policyTokens + s.controlToolsTokens;
            if (staticTokens > 0) {
                staticCost.add(staticTokens * warmRate, s.pricing);
            }
        }

        for (const item of activeTagged.values()) {
            const rate = item.seen ? warmRate : coldRate;
            if (!alreadyAccounted) {
                tagCost.add(item.count * INLINE_TAG_TOKENS * rate, s.pricing);
            }
            item.seen = true;
        }
        for (const item of activeReminders.values()) {
            const rate = item.seen ? warmRate : coldRate;
            if (!alreadyAccounted) {
                reminderCost.add(item.tokens * rate, s.pricing);
            }
            item.seen = true;
        }
        for (const item of activeControlItems.values()) {
            const rate = item.seen ? warmRate : coldRate;
            if (!alreadyAccounted) {
                controlCost.add(item.tokens * rate, s.pricing);
            }
            item.seen = true;
        }
    }
    while (ovIdx < overheadEvents.length) {
        applyOverheadEvent(overheadEvents[ovIdx]!);
        ovIdx += 1;
    }

    let totalPromptTokens = 0;
    let totalCacheReadTokens = 0;
    let totalUncachedTokens = 0;
    let totalOutputTokens = 0;
    for (const s of steps) {
        if (s.pricing.inputPricePer1M === null) allPriced = false;
        totalPromptTokens += s.promptTokens;
        totalCacheReadTokens += s.cacheRead;
        totalUncachedTokens += s.uncached;
        totalOutputTokens += s.output;
        actualCost.add(s.equivCost, s.pricing);
    }

    const sessionHitRate = totalPromptTokens > 0 ? totalCacheReadTokens / totalPromptTokens : null;
    const latestHitRate =
        lastStep && lastStep.promptTokens > 0 ? lastStep.cacheRead / lastStep.promptTokens : null;

    const charges = {
        actualCost,
        compGross,
        compSummary,
        compColdRebuild,
        relGross,
        relPenalty,
        relPure,
        staticCost,
        tagCost,
        reminderCost,
        controlCost,
    };
    const active = compactions.length > 0 || releaseBatches.length > 0;
    const settled = compStepsBenefited > 0 || relStepsBenefited > 0 || relPureSteps > 0;
    const costs = projectCharges(charges, refPrice, settled);
    const { actualEquivTokens, netEquivTokens } = costs;

    const currency: CurrencySummary | null =
        hasBillableUsage && allPriced && refPrice !== null
            ? {
                  inputPricePer1M: refPrice,
                  actualUsd: (actualEquivTokens * refPrice) / 1_000_000,
                  netSavedUsd: (netEquivTokens * refPrice) / 1_000_000,
                  overheadUsd: (costs.overhead.totalEquivTokens * refPrice) / 1_000_000,
              }
            : null;

    const latestStaticTokens =
        lastStep !== undefined
            ? lastStep.policyTokens + lastStep.controlToolsTokens
            : currentPolicyTokens + currentControlToolsTokens;

    return {
        version: 1,
        charges,
        ...savingsOutcome(actualEquivTokens, netEquivTokens, active, settled),
        stepCount: steps.length,
        idleTtlExpiries,
        assumptions: {
            cacheReadRatio: displayPricing.cacheReadRatio,
            cacheWriteRatio: displayPricing.cacheWriteRatio,
            outputPriceRatio: displayPricing.outputPriceRatio,
            inputPricePer1M: displayPricing.inputPricePer1M,
            attentionBalance,
            routeLabel: routeKey(displayRoute),
            multiModel: seenRouteKeys.size > 1,
        },
        actualEquivTokens,
        netEquivTokens,
        rawInputSaved: compRawSaved + relRawSaved,
        compaction: {
            count: compactions.length,
            pendingCount: compPendingCount,
            totalContextDrop,
            stepsBenefited: compStepsBenefited,
            rawInputSaved: compRawSaved,
            ...costs.compaction,
        },
        release: {
            batchCount: releaseBatches.length,
            itemCount: relItemCount,
            pureReleaseSteps: relPureSteps,
            tokensReleased: relTokensReleased,
            stepsBenefited: relStepsBenefited,
            rawInputSaved: relRawSaved,
            ...costs.release,
        },
        overhead: {
            promptAndToolsTokens: latestStaticTokens,
            inlineTagsCount,
            reminderCount,
            controlCalls,
            recoveryCalls,
            ...costs.overhead,
        },
        cache: {
            sessionHitRate,
            latestHitRate,
            totalPromptTokens,
            totalCacheReadTokens,
            totalUncachedTokens,
            totalOutputTokens,
        },
        currency,
    };
}

type Metric = (session: SessionSavingsSummary) => number;

function sumBreakdowns(
    main: SessionSavingsSummary,
    sum: (select: Metric) => number,
): Pick<SessionSavingsSummary, "compaction" | "release" | "overhead"> {
    return {
        compaction: {
            count: sum((s) => s.compaction.count),
            pendingCount: sum((s) => s.compaction.pendingCount),
            totalContextDrop: Math.round(sum((s) => s.compaction.totalContextDrop)),
            stepsBenefited: sum((s) => s.compaction.stepsBenefited),
            rawInputSaved: Math.round(sum((s) => s.compaction.rawInputSaved)),
            grossEquivSaved: Math.round(sum((s) => s.compaction.grossEquivSaved)),
            summaryCostEquiv: Math.round(sum((s) => s.compaction.summaryCostEquiv)),
            coldRebuildCostEquiv: Math.round(sum((s) => s.compaction.coldRebuildCostEquiv)),
            netEquivTokens: Math.round(sum((s) => s.compaction.netEquivTokens)),
        },
        release: {
            batchCount: sum((s) => s.release.batchCount),
            itemCount: sum((s) => s.release.itemCount),
            pureReleaseSteps: sum((s) => s.release.pureReleaseSteps),
            tokensReleased: Math.round(sum((s) => s.release.tokensReleased)),
            stepsBenefited: sum((s) => s.release.stepsBenefited),
            rawInputSaved: Math.round(sum((s) => s.release.rawInputSaved)),
            grossEquivSaved: Math.round(sum((s) => s.release.grossEquivSaved)),
            cachePenaltyEquiv: Math.round(sum((s) => s.release.cachePenaltyEquiv)),
            pureStepCostEquiv: Math.round(sum((s) => s.release.pureStepCostEquiv)),
            netEquivTokens: Math.round(sum((s) => s.release.netEquivTokens)),
        },
        overhead: {
            promptAndToolsTokens: main.overhead.promptAndToolsTokens,
            promptAndToolsEquiv: Math.round(sum((s) => s.overhead.promptAndToolsEquiv)),
            inlineTagsCount: sum((s) => s.overhead.inlineTagsCount),
            inlineTagsEquiv: Math.round(sum((s) => s.overhead.inlineTagsEquiv)),
            reminderCount: sum((s) => s.overhead.reminderCount),
            remindersEquiv: Math.round(sum((s) => s.overhead.remindersEquiv)),
            controlCalls: sum((s) => s.overhead.controlCalls),
            recoveryCalls: sum((s) => s.overhead.recoveryCalls),
            controlAndRecoveryEquiv: Math.round(sum((s) => s.overhead.controlAndRecoveryEquiv)),
            totalEquivTokens: Math.round(sum((s) => s.overhead.totalEquivTokens)),
        },
    };
}

function sumCurrency(
    sessions: readonly SessionSavingsSummary[],
    reference: number | null,
): CurrencySummary | null {
    if (reference === null || !sessions.some((s) => s.currency !== null)) return null;
    let actualUsd = 0;
    let netSavedUsd = 0;
    let overheadUsd = 0;
    for (const session of sessions) {
        const { currency } = session;
        if (!currency) {
            // An empty fork has no bill and must not hide known charges.
            if (
                session.stepCount ||
                session.actualEquivTokens ||
                session.netEquivTokens ||
                session.overhead.totalEquivTokens
            )
                return null;
            continue;
        }
        actualUsd += currency.actualUsd;
        netSavedUsd += currency.netSavedUsd;
        overheadUsd += currency.overheadUsd;
    }
    return { inputPricePer1M: reference, actualUsd, netSavedUsd, overheadUsd };
}

function inDisplayUnits(
    measurement: SessionMeasurement,
    reference: number | null,
): SessionSavingsSummary {
    if (measurement.assumptions.inputPricePer1M === reference) return measurement;
    const settled = measurement.status !== "idle" && measurement.status !== "pending";
    const costs = projectCharges(measurement.charges, reference, settled);
    return {
        ...measurement,
        actualEquivTokens: costs.actualEquivTokens,
        netEquivTokens: costs.netEquivTokens,
        compaction: { ...measurement.compaction, ...costs.compaction },
        release: { ...measurement.release, ...costs.release },
        overhead: { ...measurement.overhead, ...costs.overhead },
    };
}

/** Aggregate disjoint measurements, using the main session for display units and latest-step values. */
export function aggregateSessionSavings(
    measurements: readonly SessionMeasurement[],
): SessionSavingsSummary {
    const main = measurements[0];
    if (!main) throw new RangeError("Session savings require a main session");
    const reference = main.assumptions.inputPricePer1M;
    const summaries = measurements.map((s) => inDisplayUnits(s, reference));
    const sum = (read: Metric) => summaries.reduce((total, s) => total + read(s), 0);
    const actual = sum((s) => s.actualEquivTokens);
    const net = sum((s) => s.netEquivTokens);
    const active = summaries.some((s) => s.status !== "idle");
    const settled = summaries.some((s) => s.status !== "idle" && s.status !== "pending");
    const outcome = summaries.length === 1 ? main : savingsOutcome(actual, net, active, settled);
    const routes = new Set(
        summaries.map((s) => s.assumptions.routeLabel).filter((r) => r !== null),
    );
    const prompts = sum((s) => s.cache.totalPromptTokens);
    const hits = sum((s) => s.cache.totalCacheReadTokens);

    return {
        version: 1,
        status: outcome.status,
        stepCount: sum((s) => s.stepCount),
        idleTtlExpiries: sum((s) => s.idleTtlExpiries),
        assumptions: {
            ...main.assumptions,
            multiModel: routes.size > 1 || summaries.some((s) => s.assumptions.multiModel),
        },
        actualEquivTokens: Math.round(actual) || 0,
        counterfactualEquivTokens: Math.round(outcome.counterfactualEquivTokens) || 0,
        netEquivTokens: Math.round(net) || 0,
        savingsPercent: Math.round(outcome.savingsPercent * 10) / 10 || 0,
        rawInputSaved: Math.round(sum((s) => s.rawInputSaved)) || 0,
        ...sumBreakdowns(main, sum),
        cache: {
            sessionHitRate: prompts > 0 ? hits / prompts : null,
            latestHitRate: main.cache.latestHitRate,
            totalPromptTokens: Math.round(prompts),
            totalCacheReadTokens: Math.round(hits),
            totalUncachedTokens: Math.round(sum((s) => s.cache.totalUncachedTokens)),
            totalOutputTokens: Math.round(sum((s) => s.cache.totalOutputTokens)),
        },
        currency: sumCurrency(summaries, reference),
    };
}

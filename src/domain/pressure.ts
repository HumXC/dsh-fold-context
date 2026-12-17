import { z } from "zod";
import type { Message, TokenUsage } from "@deepseek-ai/dsh-llm";
import type { SessionEvent } from "@deepseek-ai/dsh-session";
import type { ProjectionDefinition } from "@deepseek-ai/dsh-session-projection";
import { appendOne, CONTROL_TOOLS } from "./protocol.js";
import { summarySnapshot } from "./summary-evidence.js";

const MAX_DENSITY_SCALE = 3;
const DENSITY_SCALE_MIN_EXCESS = 1024;
const DENSITY_SCALE_MIN_RATIO = 0.15;
const MAX_GROWTH_SAMPLES = 8;

const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const routeSchema = z.object({ provider: z.string(), model: z.string() });
const nodeSchema = z.object({
    seq: count,
    tokens: count,
    outputTokens: count,
    replayRoute: routeSchema.nullable(),
    snapshotEvidence: z.boolean().nullable(),
});
export const pressureStateSchema = z.object({
    route: routeSchema.nullable(),
    toolsTokens: count,
    nodes: z.array(nodeSchema),
    snapshots: z.record(z.string(), z.string()),
    nativeAnchor: z.object({ route: routeSchema, replayExtra: count }).nullable(),
    sample: z
        .object({
            seq: count,
            route: routeSchema,
            promptTokens: count,
            surfaceTokens: count,
            toolsTokens: count,
        })
        .nullable(),
    growthSamples: z.array(count).default([]),
    growthAnchor: z
        .object({
            route: routeSchema,
            promptTokens: count,
            replaced: z.boolean(),
            controlOnly: z.boolean(),
        })
        .nullable()
        .default(null),
    effect: z
        .object({
            seq: count,
            compactionId: z.string(),
            route: routeSchema.nullable(),
            beforeTokens: count,
            afterTokens: count.nullable(),
            afterSurfaceTokens: count.nullable(),
            afterToolsTokens: count.nullable(),
            observedPromptTokens: count.nullable(),
            minObservedPromptTokens: count.nullable().default(null),
            normalizedObservedTokens: z.number().finite().nullable(),
            observedSavingsTokens: z.number().finite().nullable(),
            status: z.enum([
                "awaiting_replacement",
                "awaiting_usage",
                "effective",
                "ineffective",
                "route_changed",
            ]),
        })
        .nullable(),
    retentionPenalty: count,
});
export type PressureState = z.infer<typeof pressureStateSchema>;
type Route = z.infer<typeof routeSchema>;
interface NativeMeasurement {
    readonly totalTokens: number;
    readonly nodes: readonly { readonly seq: number; readonly tokens: number }[];
}
const sameRoute = (a: Route | null, b: Route | null) =>
    a !== null && b !== null && a.provider === b.provider && a.model === b.model;
const safe = (value: number) => Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.ceil(value)));
function cost(node: PressureState["nodes"][number], route: Route | null): number {
    // Output usage is a conservative selection price, not exact replay billing.
    return sameRoute(node.replayRoute, route)
        ? Math.max(node.tokens, node.outputTokens)
        : node.tokens;
}
interface PressureTotalsCache {
    owner: PressureState;
    surface: number;
    replayExtra: number;
}
const pressureTotalsCache = new WeakMap<PressureState, PressureTotalsCache>();

function totals(state: PressureState) {
    const cached = pressureTotalsCache.get(state);
    if (cached !== undefined && cached.owner === state) {
        return { surface: safe(cached.surface), replayExtra: safe(cached.replayExtra) };
    }
    let surface = 0;
    let replayExtra = 0;
    for (let i = 0; i < state.nodes.length; i++) {
        const node = state.nodes[i]!;
        const priced = cost(node, state.route);
        surface += priced;
        replayExtra += priced - node.tokens;
    }
    pressureTotalsCache.set(state, { owner: state, surface, replayExtra });
    return { surface: safe(surface), replayExtra: safe(replayExtra) };
}
function carryTotals(
    prev: PressureState,
    next: PressureState,
    deltaSurface = 0,
    deltaReplayExtra = 0,
): void {
    const cached = pressureTotalsCache.get(prev);
    if (cached !== undefined && cached.owner === prev) {
        pressureTotalsCache.delete(prev);
        cached.owner = next;
        cached.surface += deltaSurface;
        cached.replayExtra += deltaReplayExtra;
        pressureTotalsCache.set(next, cached);
    }
}
function isControlOnlyAssistant(message: Message | null): boolean {
    if (message?.role !== "assistant") return false;
    const calls = message.content.filter((block) => block.type === "tool-call");
    return calls.length > 0 && calls.every((call) => CONTROL_TOOLS.has(call.name));
}
export function planningPressure(state: PressureState, native?: NativeMeasurement) {
    const { surface, replayExtra } = totals(state);
    const anchored = state.sample !== null && sameRoute(state.sample.route, state.route);
    const removedReplayTokens =
        state.nativeAnchor !== null && sameRoute(state.nativeAnchor.route, state.route)
            ? Math.max(0, state.nativeAnchor.replayExtra - replayExtra)
            : 0;
    const routePrices = new Map(native?.nodes.map((node) => [node.seq, node.tokens]));
    const rawNodes = state.nodes.map((node) => ({
        seq: node.seq,
        tokens: Math.max(routePrices.get(node.seq) ?? node.tokens, cost(node, state.route)),
    }));
    const rawPricedSurface = safe(rawNodes.reduce((sum, node) => sum + node.tokens, 0));

    // Separate systematic token-density underestimation (e.g. CJK/code vs chars/4)
    // from fixed provider framing overhead so message bias does not masquerade as header overhead.
    let densityScale = 1;
    let hiddenOverhead = 0;
    if (anchored) {
        const sampleEstimated = state.sample!.surfaceTokens + state.sample!.toolsTokens;
        const excess = state.sample!.promptTokens - sampleEstimated;
        if (
            sampleEstimated > 0 &&
            excess > DENSITY_SCALE_MIN_EXCESS &&
            excess / sampleEstimated > DENSITY_SCALE_MIN_RATIO
        ) {
            densityScale = Math.min(
                MAX_DENSITY_SCALE,
                state.sample!.promptTokens / sampleEstimated,
            );
            hiddenOverhead = Math.max(
                0,
                state.sample!.promptTokens - Math.round(sampleEstimated * densityScale),
            );
        } else {
            hiddenOverhead = Math.max(0, excess);
        }
    }

    const nodes =
        densityScale === 1
            ? rawNodes
            : rawNodes.map((node) => ({
                  seq: node.seq,
                  tokens: safe(Math.round(node.tokens * densityScale)),
              }));
    const pricedSurface =
        densityScale === 1
            ? rawPricedSurface
            : safe(nodes.reduce((sum, node) => sum + node.tokens, 0));
    const calibratedToolsTokens =
        densityScale === 1 ? state.toolsTokens : safe(Math.round(state.toolsTokens * densityScale));

    const calibrated = anchored
        ? densityScale === 1
            ? state.sample!.promptTokens +
              surface -
              state.sample!.surfaceTokens +
              state.toolsTokens -
              state.sample!.toolsTokens
            : hiddenOverhead + pricedSurface + calibratedToolsTokens
        : 0;

    // When density scaling is active and surface shrank since the usage anchor (e.g. after
    // compaction/release), native.totalTokens retains additive bias from deleted messages.
    const useNativeTotal =
        native !== undefined &&
        !(anchored && densityScale > 1 && surface < state.sample!.surfaceTokens);

    return {
        totalTokens: safe(
            Math.max(
                pricedSurface + calibratedToolsTokens,
                calibrated,
                useNativeTotal ? native.totalTokens - removedReplayTokens : 0,
            ),
        ),
        surfaceTokens: pricedSurface,
        densityScale,
        replayExtraTokens: replayExtra,
        removedReplayTokens,
        providerPromptTokens: anchored ? state.sample!.promptTokens : null,
        usageSeq: anchored ? state.sample!.seq : null,
        nodes,
    };
}
function messageOf(event: SessionEvent): Message | null {
    switch (event.type) {
        case "user/message":
            return event.data;
        case "developer/message":
            return event.data.message.content.length === 0 ? null : event.data.message;
        case "system/message":
        case "assistant/message":
        case "tool/result":
            return event.data.message;
        default:
            return null;
    }
}
function usageOf(event: SessionEvent): TokenUsage | null {
    if (event.type !== "assistant/message" && event.type !== "assistant/attempt") return null;
    if (event.type === "assistant/message" && event.data.usage !== undefined)
        return event.data.usage;
    for (let index = event.data.stream.length - 1; index >= 0; index--) {
        const record = event.data.stream[index];
        if (record?.type === "chunk" && record.chunk.type === "usage") return record.chunk.usage;
    }
    return null;
}
/** Selection-only prices; never writes native shadow-price claims. */
export function createPressureProjection(
    estimateMessage: (message: Message) => number,
): ProjectionDefinition<"contextCompressionPressure", PressureState> {
    return {
        key: "contextCompressionPressure",
        stateVersion: 2,
        stateSchema: pressureStateSchema,
        init: () => ({
            route: null,
            toolsTokens: 0,
            nodes: [],
            snapshots: {},
            nativeAnchor: null,
            sample: null,
            growthSamples: [],
            growthAnchor: null,
            effect: null,
            retentionPenalty: 0,
        }),
        apply(state, event) {
            if (event.type === "request/header") {
                const { config, tools } = event.data.header;
                const route = { provider: config.provider, model: config.model };
                const toolsTokens = tools?.length
                    ? Math.ceil(JSON.stringify(tools).length / 4) + 4
                    : 0;
                const changedRoute = !sameRoute(route, state.route);
                if (!changedRoute && toolsTokens === state.toolsTokens) return state;
                const next: PressureState = {
                    ...state,
                    route,
                    toolsTokens,
                    growthSamples: changedRoute ? [] : state.growthSamples,
                    growthAnchor: changedRoute ? null : state.growthAnchor,
                    retentionPenalty: changedRoute ? 0 : state.retentionPenalty,
                    effect:
                        changedRoute && state.effect !== null
                            ? { ...state.effect, status: "route_changed" }
                            : state.effect,
                };
                if (!changedRoute) carryTotals(state, next);
                return next;
            }
            let next = state;
            const usage = usageOf(event);
            if (usage !== null && state.route !== null) {
                const message = messageOf(event);
                const route =
                    message?.role === "assistant"
                        ? { provider: message.source.provider, model: message.source.model }
                        : state.route;
                if (sameRoute(route, state.route)) {
                    const { surface } = totals(state);
                    const usageWithCreation = usage as TokenUsage & {
                        cacheCreationTokens?: number;
                    };
                    const promptTokens = safe(
                        usage.inputTokens +
                            (usage.cacheReadTokens ?? 0) +
                            (usage.cacheWriteTokens ?? usageWithCreation.cacheCreationTokens ?? 0),
                    );
                    let effect = state.effect;
                    let retentionPenalty = state.retentionPenalty;
                    let growthSamples = state.growthSamples;
                    let growthAnchor = state.growthAnchor;
                    // Only settled primary assistant messages verify compaction effect and growth.
                    if (event.type === "assistant/message") {
                        if (
                            effect?.status === "awaiting_usage" &&
                            effect.afterSurfaceTokens !== null &&
                            effect.afterToolsTokens !== null
                        ) {
                            if (sameRoute(effect.route, route)) {
                                const movement =
                                    surface -
                                    effect.afterSurfaceTokens +
                                    state.toolsTokens -
                                    effect.afterToolsTokens;
                                const normalizedObservedTokens = promptTokens - movement;
                                const observedSavingsTokens =
                                    effect.beforeTokens - normalizedObservedTokens;
                                effect = {
                                    ...effect,
                                    observedPromptTokens: promptTokens,
                                    minObservedPromptTokens: promptTokens,
                                    normalizedObservedTokens,
                                    observedSavingsTokens,
                                    status: observedSavingsTokens > 0 ? "effective" : "ineffective",
                                };
                                retentionPenalty =
                                    observedSavingsTokens > 0
                                        ? 0
                                        : Math.min(4, retentionPenalty + 1);
                            } else effect = { ...effect, status: "route_changed" };
                        } else if (
                            effect !== null &&
                            (effect.status === "effective" || effect.status === "ineffective") &&
                            sameRoute(effect.route, route)
                        ) {
                            const prevMin =
                                effect.minObservedPromptTokens ?? effect.observedPromptTokens;
                            const nextMin =
                                prevMin === null ? promptTokens : Math.min(prevMin, promptTokens);
                            if (nextMin !== effect.minObservedPromptTokens) {
                                effect = { ...effect, minObservedPromptTokens: nextMin };
                            }
                        }
                        if (
                            growthAnchor !== null &&
                            sameRoute(growthAnchor.route, route) &&
                            !growthAnchor.replaced &&
                            !growthAnchor.controlOnly
                        ) {
                            const delta = promptTokens - growthAnchor.promptTokens;
                            if (delta > 0) {
                                growthSamples = [...growthSamples, safe(delta)].slice(
                                    -MAX_GROWTH_SAMPLES,
                                );
                            }
                        }
                        growthAnchor = {
                            route,
                            promptTokens,
                            replaced: false,
                            controlOnly: isControlOnlyAssistant(message),
                        };
                    }
                    const prev = next;
                    next = {
                        ...next,
                        effect,
                        retentionPenalty,
                        growthSamples,
                        growthAnchor,
                        sample: {
                            seq: event.seq,
                            route,
                            promptTokens,
                            surfaceTokens: surface,
                            toolsTokens: state.toolsTokens,
                        },
                    };
                    carryTotals(prev, next);
                }
            }
            if (event.type === "compaction/summary") {
                const summaryNext: PressureState = {
                    ...next,
                    effect: {
                        seq: event.seq,
                        compactionId: event.data.compactionId,
                        route: state.route,
                        beforeTokens: planningPressure(state).totalTokens,
                        afterTokens: null,
                        afterSurfaceTokens: null,
                        afterToolsTokens: null,
                        observedPromptTokens: null,
                        minObservedPromptTokens: null,
                        normalizedObservedTokens: null,
                        observedSavingsTokens: null,
                        status: "awaiting_replacement",
                    },
                };
                carryTotals(next, summaryNext);
                return summaryNext;
            }
            if (event.surfaceOp === undefined) return next;
            const message = messageOf(event);
            const outputTokens =
                message?.role === "assistant" &&
                message.source.replayState !== undefined &&
                usage !== null
                    ? safe(usage.outputTokens)
                    : 0;
            const snapshot = message === null ? null : summarySnapshot(message);
            const previous = snapshot === null ? undefined : next.snapshots[snapshot.kind];
            const snapshotEvidence =
                snapshot === null
                    ? null
                    : previous === undefined
                      ? snapshot.initialEvidence
                      : previous !== snapshot.fingerprint;
            const snapshots =
                snapshot === null
                    ? next.snapshots
                    : { ...next.snapshots, [snapshot.kind]: snapshot.fingerprint };
            const node = {
                seq: event.seq,
                tokens: message === null ? 0 : estimateMessage(message),
                outputTokens,
                snapshotEvidence,
                replayRoute:
                    outputTokens > 0 && message?.role === "assistant"
                        ? { provider: message.source.provider, model: message.source.model }
                        : null,
            };
            let nodes: PressureState["nodes"];
            let growthAnchor = next.growthAnchor;
            const op = event.surfaceOp;
            const isAppend = op === "append";
            if (op === "append") {
                nodes = appendOne(next.nodes, node);
            } else {
                const first = next.nodes.findIndex((item) => item.seq === op.startSeq);
                const last = next.nodes.findIndex((item) => item.seq === op.endSeq);
                if (first < 0 || last < first)
                    throw new Error("fold-context pressure: replacement span missing from surface");
                nodes = [...next.nodes.slice(0, first), node, ...next.nodes.slice(last + 1)];
                if (growthAnchor !== null) growthAnchor = { ...growthAnchor, replaced: true };
            }
            const beforeNodes = next;
            next = { ...next, nodes, snapshots, growthAnchor };
            if (isAppend) {
                const priced = cost(node, next.route);
                carryTotals(beforeNodes, next, priced, priced - node.tokens);
            }
            if (event.type === "assistant/message") {
                // Match the SDK's settled-message anchor; an attempt updates only prompt calibration.
                const prev = next;
                next = {
                    ...next,
                    nativeAnchor:
                        event.data.usage !== undefined && next.route !== null
                            ? { route: next.route, replayExtra: totals(next).replayExtra }
                            : null,
                };
                carryTotals(prev, next);
            }
            if (
                next.effect?.status === "awaiting_replacement" &&
                message !== null &&
                message.source?.kind === "compact-checkpoint" &&
                (message.source as { compactionId?: string }).compactionId ===
                    next.effect.compactionId
            ) {
                const prev = next;
                next = {
                    ...next,
                    effect: {
                        ...next.effect,
                        afterTokens: planningPressure(next).totalTokens,
                        afterSurfaceTokens: totals(next).surface,
                        afterToolsTokens: next.toolsTokens,
                        status: "awaiting_usage",
                    },
                };
                carryTotals(prev, next);
            }
            return next;
        },
    };
}

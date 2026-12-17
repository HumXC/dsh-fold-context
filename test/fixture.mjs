import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { Context } from "@deepseek-ai/cordis";
import { SessionId, SessionLogOffset, SessionSeq, buildForkSeed } from "@deepseek-ai/dsh-session";
import { Session, SessionStore } from "@deepseek-ai/dsh-session-store";
import { PersistedSessionDataService } from "@deepseek-ai/dsh-session-data-persisted";
import { SessionProjectionRegistry } from "@deepseek-ai/dsh-session-projection";
import { TokenMeter } from "@deepseek-ai/dsh-token-meter";
import { ToolsService } from "@deepseek-ai/dsh-tools";
import { apply as mountNativeExecutor } from "@deepseek-ai/dsh-tool-registry-native";
import { SystemPrompt } from "@deepseek-ai/dsh-system-prompt";
import {
    createAssistantMessage,
    createToolResultMessage,
    createUserMessage,
} from "@deepseek-ai/dsh-llm";
import foldContext from "../lib/index.js";
import { LocalSessionQuery } from "./query-fixture.mjs";
import { installPtcStub } from "./ptc-fixture.mjs";
import { FoldContextSettings } from "../lib/integration/settings.js";

/** Create and enter a live store-owned Session under DSH 0.3.0-rc.2. */
export async function createLiveSession(ctx, id = randomUUID(), options = {}) {
    const sessionId = SessionId(id);
    const seed = options.seed ?? [];
    const headerOrId = options.header ?? sessionId;
    const createOptions = {
        ...(seed.length > 0 ? { seed } : {}),
        ...(options.inheritedEventCount !== undefined
            ? { inheritedEventCount: SessionLogOffset(options.inheritedEventCount) }
            : {}),
    };
    const data =
        typeof headerOrId === "string"
            ? await ctx.sessionData.create(headerOrId, options.meta, createOptions)
            : await ctx.sessionData.create(headerOrId, createOptions);
    const mode = options.mode ?? (seed.length > 0 && !data.header.isSeeded ? "restore" : "create");
    const session = ctx.sessions.prepare(data, { mode });
    ctx.sessions.enter(session);
    ctx.sessions.announce(session);
    return session;
}

/** Fork a live Session under DSH 0.3.0-rc.2. */
export async function forkLiveSession(ctx, parent, id = randomUUID()) {
    const events = parent.snapshotEvents();
    const sessionId = SessionId(id);
    if (events.length === 0) {
        return createLiveSession(ctx, sessionId, { meta: { parentSession: parent.id } });
    }
    const boundary = SessionSeq(events.at(-1).seq);
    const seed = buildForkSeed(events, boundary);
    const inheritedEventCount = SessionLogOffset(boundary + 1);
    const data = await ctx.sessionData.create(
        sessionId,
        { parentSession: parent.id, isSeeded: true },
        { seed, inheritedEventCount },
    );
    const session = ctx.sessions.prepare(data, { mode: "create" });
    ctx.sessions.enter(session);
    ctx.sessions.announce(session);
    return session;
}

/** Construct a detached Session over a seed log for cold-replay assertions. */
export async function createDetachedSession(
    ctx,
    id = randomUUID(),
    seed = [],
    header,
    inheritedEventCount,
    projections,
) {
    const sessionId = SessionId(id);
    const createOptions = {
        ...(seed.length > 0 ? { seed } : {}),
        ...(inheritedEventCount !== undefined
            ? { inheritedEventCount: SessionLogOffset(inheritedEventCount) }
            : {}),
    };
    const data =
        header !== undefined
            ? await ctx.sessionData.create(header, createOptions)
            : await ctx.sessionData.create(sessionId, undefined, createOptions);
    const mode = seed.length > 0 && !data.header.isSeeded ? "restore" : "create";
    return Session.fromData(data, {
        mode,
        ...(projections === undefined ? {} : { projections }),
    });
}

/** Translate test fixture shorthand options into model-centric FoldBackendSettings. */
export function buildFixtureSettings(
    options = {},
    {
        defaultSummaryModel = "summary-fixture",
        defaultMaxTokens = 1024,
        sessionModel = "fixture",
    } = {},
) {
    if (options.settings) {
        return {
            defaults: options.settings.defaults ?? {},
            models: options.settings.models ?? [],
            prompts: options.settings.prompts ?? [],
        };
    }
    const baseSummary = {
        inputReasoning: options.reasoning ?? "omit-from-summary",
        inputImages: options.images ?? "auto",
    };
    const explicitSummary =
        typeof options.summary === "object" && options.summary !== null
            ? options.summary
            : undefined;
    let summary = { ...baseSummary, ...explicitSummary };
    if (explicitSummary === undefined) {
        if (options.summaryModels === undefined) {
            summary = {
                ...baseSummary,
                mode: "other",
                models: [{ provider: "test", model: defaultSummaryModel, reasoningEffort: "auto" }],
            };
        } else if (options.summaryModels.length === 0) {
            summary = {
                ...baseSummary,
                mode: "other",
                models: [{ provider: "test", model: sessionModel, reasoningEffort: "auto" }],
            };
        } else {
            const list = options.summaryModels;
            const matchesSession = (m) => m.provider === "test" && m.model === sessionModel;
            const sessionOnly = list.find((m) => m.onlyWhenSessionMatches && matchesSession(m));
            const sessionFirst =
                sessionOnly ??
                list.find(
                    (m) =>
                        m.useSessionAgent &&
                        matchesSession(m) &&
                        m.preferWhenSessionMatches !== false,
                ) ??
                (list[0]?.useSessionAgent && matchesSession(list[0]) ? list[0] : undefined);
            const standalone = list
                .filter((m) => !m.onlyWhenSessionMatches)
                .map((m) => ({
                    provider: m.provider,
                    model: m.model,
                    reasoningEffort: m.reasoningEffort ?? "auto",
                }));
            if (sessionFirst) {
                const fallbacks = sessionOnly
                    ? standalone
                    : standalone.filter(
                          (m) =>
                              !(
                                  m.provider === sessionFirst.provider &&
                                  m.model === sessionFirst.model
                              ),
                      );
                summary = {
                    ...baseSummary,
                    mode: "session",
                    reasoningEffort: sessionFirst.reasoningEffort ?? "auto",
                    fallback: sessionOnly
                        ? fallbacks.length > 0
                            ? "models"
                            : "none"
                        : fallbacks.length > 0
                          ? "models"
                          : "self",
                    ...(fallbacks.length > 0 ? { models: fallbacks } : {}),
                };
            } else {
                summary = {
                    ...baseSummary,
                    mode: "other",
                    models: standalone,
                };
            }
        }
    }
    const defaults = {
        auto: options.compaction?.auto ?? options.auto ?? false,
        summaryMaxTokens: options.compaction?.summaryMaxTokens ?? defaultMaxTokens,
        ...(options.compaction?.cacheReadRatio !== undefined
            ? { cacheReadRatio: options.compaction.cacheReadRatio }
            : {}),
        ...(options.compaction?.targetTokens !== undefined
            ? { targetTokens: options.compaction.targetTokens }
            : {}),
        ...(options.scheduling?.attentionBalance !== undefined
            ? { attentionBalance: options.scheduling.attentionBalance }
            : {}),
        ...(options.reminders?.enabled !== undefined
            ? { reminders: options.reminders.enabled }
            : {}),
        ...(options.summaryPromptId !== undefined ? { promptId: options.summaryPromptId } : {}),
        summary,
        ...options.defaults,
    };
    const models =
        options.models ??
        (options.compaction?.modelPolicies ?? []).map((row) => ({
            provider: row.provider,
            model: row.model,
            ...(row.targetTokens !== undefined ? { targetTokens: row.targetTokens } : {}),
            ...(row.cacheReadRatio !== undefined ? { cacheReadRatio: row.cacheReadRatio } : {}),
            ...(row.attentionBalance !== undefined
                ? { attentionBalance: row.attentionBalance }
                : {}),
        }));
    const prompts = options.prompts ?? options.summaryPrompts ?? [];
    return { defaults, models, prompts };
}

/** Execute one model tool call outside the driver's automatic step logging. */
export async function executeTool(executor, input) {
    const batch = await executor.execute({
        calls: [
            {
                type: "tool-call",
                id: input.callId,
                name: input.name,
                arguments: JSON.stringify(input.arguments),
            },
        ],
        agent: input.agent,
        signal: input.signal ?? new AbortController().signal,
    });
    const [call] = batch.results;
    if (batch.results.length !== 1 || call.callId !== input.callId)
        throw new Error("Tool fixture could not correlate result for " + input.callId);
    return call.result;
}

/** Fresh Cordis world, RAM sessions and mock stream only: no network, storage backend, profile or Web. */
export async function fixture(options = {}) {
    const ctx = new Context();
    await ctx.plugin(PersistedSessionDataService).await();
    await ctx.plugin(SessionStore).await();
    await ctx.plugin(SessionProjectionRegistry).await();
    await ctx.plugin(LocalSessionQuery).await();
    await ctx.plugin(TokenMeter).await();
    const sessions = ctx.sessions;
    const query = ctx.sessionQuery;
    const meter = ctx.tokenMeter;
    const querySessions = new Map();
    const getSession = sessions.get.bind(sessions);
    sessions.get = (id) => querySessions.get(id) ?? getSession(id);
    const calls = [];
    const llm = {
        imageRequestPricing: () => undefined,
        fileRequestText: () => {
            throw new Error("unexpected attachment resolution in test");
        },
        resolveModelInfo: async () => ({
            context: { contextWindow: 131072 },
            ...(options.inputModalities === null
                ? {}
                : { inputModalities: options.inputModalities ?? ["text", "image"] }),
            defaultMaxTokens: 1024,
        }),
        async *stream(input) {
            calls.push(input);
            await options.onStream?.(input);
            yield { type: "block-start", index: 0, blockType: "text" };
            yield {
                type: "block-end",
                index: 0,
                block: {
                    type: "text",
                    text: options.summary ?? "Checkpoint: continue the requested work.",
                },
            };
            yield {
                type: "usage",
                usage: { inputTokens: 100, outputTokens: 8, cacheReadTokens: 20 },
            };
            yield { type: "finish", reason: { kind: options.finish ?? "stop" } };
        },
    };
    ctx.provide("llm", llm);
    await ctx.plugin(SystemPrompt).await();
    await ctx.plugin(ToolsService).await();
    const ptc =
        options.ptc === undefined
            ? (mountNativeExecutor(ctx), undefined)
            : installPtcStub(ctx, options.ptc, tmpdir());
    if (options.pruner !== undefined) {
        const { ToolResultPruner } = await import("@deepseek-ai/dsh-compaction-tool-result-pruner");
        await ctx.plugin(ToolResultPruner, options.pruner).await();
    }
    const readSettings = () =>
        buildFixtureSettings(options, {
            defaultSummaryModel: "summary-fixture",
            defaultMaxTokens: 1024,
            sessionModel: "fixture",
        });
    new FoldContextSettings(
        ctx,
        { get: () => readSettings().defaults },
        { get: () => readSettings().models },
        { get: () => readSettings().prompts },
    );
    const fiber = ctx.plugin(foldContext, {});
    await fiber.await();
    const engine = ctx.compaction;
    const session = await createLiveSession(ctx);
    session.append("request/header", {
        header: { config: { provider: "test", model: "fixture", maxTokens: 1024 } },
        reason: "initial",
    });
    const agent = {
        ctx,
        session,
        options: { provider: "test", model: "fixture" },
        runMaintenance: (task) => task(new AbortController().signal),
    };
    const execute = (input) =>
        executeTool(ctx.tools, {
            agent,
            ...input,
        });
    let flushes = 0;
    ctx.on("session/flush", () => {
        flushes += 1;
    });
    const appendUser = (text) =>
        session.append(
            "user/message",
            createUserMessage({ content: [{ type: "text", text }], source: { kind: "user" } }),
            { surfaceOp: "append" },
        );
    let steps = 0;
    function toolRound(name, content, callId = `call-${session.seq}`) {
        const step = ++steps;
        session.append("step/start", { turn: 1, step });
        const assistant = createAssistantMessage({
            source: { provider: "test", model: "fixture" },
            content: [{ type: "tool-call", id: callId, name, arguments: "{}" }],
        });
        session.append(
            "assistant/message",
            { turn: 1, step, message: assistant, stream: [] },
            { surfaceOp: "append" },
        );
        session.append("tool/call", { turn: 1, step, callId, name, arguments: "{}" });
        const result = session.append(
            "tool/result",
            {
                turn: 1,
                step,
                message: createToolResultMessage({
                    callId,
                    content: [{ type: "text", text: content }],
                    isError: false,
                }),
            },
            { surfaceOp: "append" },
        );
        session.append("step/end", { turn: 1, step });
        return result;
    }
    async function invoke(name, args) {
        const step = ++steps;
        const callId = `control-${session.seq}`;
        session.append("step/start", { turn: 1, step });
        session.append(
            "assistant/message",
            {
                turn: 1,
                step,
                message: createAssistantMessage({
                    source: { provider: "test", model: "fixture" },
                    content: [
                        { type: "tool-call", id: callId, name, arguments: JSON.stringify(args) },
                    ],
                }),
                stream: [],
            },
            { surfaceOp: "append" },
        );
        session.append("tool/call", {
            turn: 1,
            step,
            callId,
            name,
            arguments: JSON.stringify(args),
        });
        const outcome = await execute({ name, arguments: args, callId });
        session.append(
            "tool/result",
            {
                turn: 1,
                step,
                message: createToolResultMessage({
                    callId,
                    content: outcome.content,
                    isError: outcome.isError,
                }),
                ...(outcome.meta === undefined ? {} : { meta: outcome.meta }),
            },
            { surfaceOp: "append" },
        );
        session.append("step/end", { turn: 1, step });
        return outcome;
    }
    const idFor = (event) => {
        const slot = engine
            .state(session)
            .numbering.slots.find((slot) => slot.sourceSeq === event.seq);
        if (slot === undefined) throw new Error("test event has no numbered binding");
        return slot.id;
    };
    return {
        ctx,
        engine,
        pluginFiber: fiber,
        sessions,
        session,
        createSession: (id, opts) => createLiveSession(ctx, id, opts),
        forkSession: (parent, id) => forkLiveSession(ctx, parent, id),
        restoreSession: (id, seed, header, inheritedEventCount, projections) =>
            createDetachedSession(ctx, id, seed, header, inheritedEventCount, projections),
        agent,
        meter,
        query,
        withSessionQuery: async (observed, task) => {
            const previous = querySessions.get(observed.id);
            querySessions.set(observed.id, observed);
            try {
                return await task();
            } finally {
                if (previous === undefined) querySessions.delete(observed.id);
                else querySessions.set(observed.id, previous);
            }
        },
        calls,
        llm,
        appendUser,
        toolRound,
        invoke,
        execute,
        idFor,
        advanceSteps: (step) => {
            steps = Math.max(steps, step);
        },
        flushes: () => flushes,
        close: () => ctx.fiber.dispose(),
    };
}

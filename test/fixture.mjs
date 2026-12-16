import { tmpdir } from "node:os";
import { Context } from "@deepseek-ai/cordis";
import { SessionStore } from "@deepseek-ai/dsh-session-store";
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
    new FoldContextSettings(
        ctx,
        {
            get: () =>
                options.profileSettings?.summaryModels ??
                options.summaryModels ?? [{ provider: "test", model: "summary-fixture" }],
        },
        { get: () => options.profileSettings?.policy },
        () => options.profileSettings?.summaryPrompts ?? [],
    );
    const fiber = ctx.plugin(foldContext, {
        summaryPromptId: options.summaryPromptId,
        policy: options.presetPolicy ?? {
            compaction: { auto: false, summaryMaxTokens: 1024, ...options.compaction },
            scheduling: options.scheduling ?? {},
            reminders: options.reminders ?? {},
            summary: {
                reasoning: options.reasoning ?? "omit-from-summary",
                images: options.images ?? "auto",
            },
        },
    });
    await fiber.await();
    const engine = ctx.compaction;
    const session = sessions.create();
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
        executeTool(input.name === "run_code" ? (ptc ?? ctx.tools) : ctx.tools, {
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

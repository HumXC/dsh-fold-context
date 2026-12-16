import { randomUUID } from "node:crypto";
import { lstat } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { Context } from "@deepseek-ai/cordis";
import { SessionId } from "@deepseek-ai/dsh-session";
import { SessionStore } from "@deepseek-ai/dsh-session-store";
import { PersistedSessionDataService } from "@deepseek-ai/dsh-session-data-persisted";
import { SessionProjectionRegistry } from "@deepseek-ai/dsh-session-projection";
import { AgentRegistry } from "@deepseek-ai/dsh-agent";
import { AgentLoop } from "@deepseek-ai/dsh-agent-loop";
import { SystemPrompt } from "@deepseek-ai/dsh-system-prompt";
import { ToolsService, defineTool } from "@deepseek-ai/dsh-tools";
import { apply as mountNativeExecutor } from "@deepseek-ai/dsh-tool-registry-native";
import {
    LlmRuntime,
    LlmAdapter,
    createUserMessage,
    isAgentLoopRequest,
} from "@deepseek-ai/dsh-llm";
import { TokenMeter } from "@deepseek-ai/dsh-token-meter";
import * as jsonlSessionPersistence from "@deepseek-ai/dsh-session-persistence-jsonl";
import foldContext from "../lib/index.js";
import { executeTool } from "./fixture.mjs";
import backend from "../lib/backend.js";
import { LocalAttachmentStore } from "@deepseek-ai/dsh-attachment-local";
import { LocalFileSystem } from "@deepseek-ai/dsh-fs-local";
import { LocalSessionQuery } from "./query-fixture.mjs";
import { installPtcStub } from "./ptc-fixture.mjs";

/** Guard every filesystem test before any backend is constructed or directory removed. */
export async function assertTestRoot(root) {
    if (
        resolve(root) !== root ||
        dirname(root) !== resolve(tmpdir()) ||
        !/^fold-context-test-[A-Za-z0-9]+$/.test(basename(root))
    )
        throw new Error("refusing a non-test persistence root");
    const stat = await lstat(root);
    if (!stat.isDirectory() || stat.isSymbolicLink())
        throw new Error("refusing a non-directory test root");
}

/** Full public AgentLoop and real LLM runtime; the only adapter is deterministic and local. */
export async function loopFixture(root, options = {}) {
    await assertTestRoot(root);
    const ctx = new Context();
    const handles = [];
    const requests = [];
    const summaries = [];
    const responses = [...(options.responses ?? [])];
    await ctx.plugin(PersistedSessionDataService).await();
    await ctx.plugin(SessionStore).await();
    await ctx.plugin(SessionProjectionRegistry).await();
    await ctx.plugin(AgentRegistry).await();
    await ctx.plugin(SystemPrompt).await();
    await ctx.plugin(ToolsService).await();
    const ptc = options.ptc === undefined ? undefined : installPtcStub(ctx, options.ptc, root);
    if (ptc === undefined || options.startWithNativeExecutor) mountNativeExecutor(ctx);
    else ctx.tools.setExecutor(ptc);
    await ctx.plugin(LocalSessionQuery).await();
    const sessions = ctx.sessions;
    const query = ctx.sessionQuery;
    if (options.attachments) {
        new LocalAttachmentStore(ctx, { dshHome: root });
        new LocalFileSystem(ctx, { cwd: root, diffBasisMaxBytes: 10 * 1024 * 1024 });
        const mapper = ctx.fs.processPathFromHostPath.bind(ctx.fs);
        ctx.fs.processPathFromHostPath = (path) => {
            if (!resolve(path).startsWith(`${root}/`))
                throw new Error("attachment fixture path escaped test root");
            return mapper(path);
        };
    }
    const originalCalls = [];
    ctx.on("llm/stream", (request, next) => {
        originalCalls.push({ request, ordinary: isAgentLoopRequest(request) });
        return next();
    });
    await ctx.plugin(LlmRuntime).await();
    const llm = ctx.llm;
    let world;
    class LocalAdapter extends LlmAdapter {
        async resolveModel(provider, model, signal) {
            signal?.throwIfAborted();
            return {
                provider,
                id: model,
                name: "Isolated local mock",
                context: {
                    contextWindow:
                        options.modelContextWindows?.[model] ?? options.contextWindow ?? 131072,
                },
                ...(options.inputModalities === undefined
                    ? {}
                    : { inputModalities: options.inputModalities }),
                defaultMaxTokens: 128,
                ...(options.modelReasoning === undefined
                    ? {}
                    : { reasoning: options.modelReasoning }),
            };
        }
        async *stream(request) {
            request.signal?.throwIfAborted();
            const ordinary = request.purpose !== "compaction";
            (ordinary ? requests : summaries).push(request);
            let response = ordinary ? responses.shift() : undefined;
            if (typeof response === "function") response = await response(request, world);
            await options.onStream?.(request, world, ordinary);
            request.signal?.throwIfAborted();
            if (!ordinary && options.failSummary) throw new Error("isolated summary failure");
            const blocks = response?.blocks ?? [
                {
                    type: "text",
                    text: ordinary
                        ? "Completed isolated work."
                        : "Checkpoint: preserve the user objective and original evidence IDs.",
                },
            ];
            for (let index = 0; index < blocks.length; index += 1) {
                const block = blocks[index];
                yield { type: "block-start", index, blockType: block.type };
                yield { type: "block-end", index, block };
            }
            yield {
                type: "usage",
                usage: response?.usage ??
                    options.usage ?? { inputTokens: 100, outputTokens: 8, cacheReadTokens: 20 },
            };
            yield {
                type: "finish",
                reason: {
                    kind:
                        response?.finish ??
                        (blocks.some((block) => block.type === "tool-call")
                            ? "tool-calls"
                            : "stop"),
                },
                ...(response?.replayState === undefined
                    ? {}
                    : { replayState: response.replayState }),
            };
        }
    }
    llm.registerAdapter(["test"], new LocalAdapter());
    await ctx.plugin(TokenMeter).await();
    await ctx
        .plugin(jsonlSessionPersistence, {
            root: join(root, "sessions"),
            compression: "none",
        })
        .await();
    const compressionConfig = {
        summaryPromptId: options.summaryPromptId,
        policy: {
            compaction: {
                auto: options.auto ?? false,
                summaryMaxTokens: 128,
                ...options.compaction,
            },
            summary: {
                reasoning: options.reasoning ?? "omit-from-summary",
                images: options.images ?? "auto",
            },
            scheduling: options.scheduling ?? {},
            reminders: options.reminders ?? {},
        },
    };
    await ctx
        .plugin(backend, {
            summaryPrompts: options.summaryPrompts ?? [],
            summaryModels: options.summaryModels ?? [
                { provider: "test", model: "summary-mock", preferWhenSessionMatches: true },
            ],
        })
        .await();
    const compressionFiber = ctx.plugin(foldContext, compressionConfig);
    await compressionFiber.await();
    for (const [name, execute] of Object.entries(options.tools ?? {}))
        ctx.tools.register(
            defineTool({
                name,
                description: "Isolated test tool",
                parameters: {},
                output: {
                    schema: { type: "json" },
                    render: (_args, value) => [
                        {
                            type: "text",
                            text: typeof value === "string" ? value : JSON.stringify(value),
                        },
                    ],
                },
                execute: async (args, exec) => execute(args, exec, world),
            }),
        );
    await ctx.plugin(AgentLoop, { agents: [], maxParallelToolCalls: 1 }).await();
    const agentOptions = { provider: "test", model: "mock", maxTokens: 128 };
    world = {
        ctx,
        sessions,
        query,
        usePtcExecutor(agent) {
            if (ptc === undefined) throw new Error("fixture requires a configured PTC runtime");
            agent.ctx.tools.setExecutor(ptc);
        },
        engine: ctx.compaction,
        execute: (input) => executeTool(ctx.tools, input),
        originalCalls,
        attachments: ctx.get("attachments"),
        requests,
        summaries,
        root,
        disposeCompression: () => compressionFiber.dispose(),
        create: async (extra = {}) => {
            const handle = await ctx.agents.create({
                sessionId: SessionId(randomUUID()),
                meta: { cwd: root },
                agentOptions,
                ...extra,
            });
            handles.push(handle);
            return handle;
        },
        resume: async (sessionId, extra = {}) => {
            const handle = await ctx.agents.resume({
                resumeSessionId: sessionId,
                agentOptions,
                ...extra,
            });
            handles.push(handle);
            return handle;
        },
        followup: async (handle, text) => {
            handle.agent.followup(
                createUserMessage({
                    source: { kind: "user" },
                    content: Array.isArray(text) ? text : [{ type: "text", text }],
                }),
            );
            await handle.agent.whenIdle();
            const lastEnd = handle.agent.session
                .snapshotEvents()
                .findLast((event) => event.type === "turn/end");
            if (lastEnd?.data.reason.kind !== "completed")
                throw new Error(
                    `isolated turn did not complete: ${JSON.stringify(lastEnd?.data.reason)}`,
                );
        },
        flush: async (handle) => {
            await ctx.sessions.flush(handle.agent.session);
        },
        close: async () => {
            try {
                for (const handle of handles) await handle.dispose();
            } finally {
                await ctx.fiber.dispose();
            }
        },
    };
    return world;
}

export function call(name, args = {}, id = randomUUID()) {
    return { blocks: [{ type: "tool-call", id, name, arguments: JSON.stringify(args) }] };
}

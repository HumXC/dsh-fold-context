import type { Context } from "@deepseek-ai/cordis";
import type { Agent } from "@deepseek-ai/dsh-agent";
import {
    BlockAssembler,
    LlmError,
    type ContentBlock,
    type GenerateOptions,
    type Message,
    type ReasoningEffortId,
    type ToolSchema,
} from "@deepseek-ai/dsh-llm";
import {
    resolveModelReasoningEffort,
    type SummaryCandidate,
    type SummaryRoute,
} from "../domain/summary-models.js";
import { DEFAULT_SUMMARY_PROMPT } from "../domain/summary-prompts.js";

export interface SummaryInput {
    readonly tools?: readonly ToolSchema[];
    readonly messages: readonly Message[];
}
/** A model failure may advance the candidate list. Consumer and commit errors may not. */
export class SummaryModelFailure extends Error {
    constructor(message: string, options?: ErrorOptions) {
        super(message, options);
    }
}
export function independentSummaryInstruction(body = DEFAULT_SUMMARY_PROMPT): string {
    return `${body}\n\nOutput only the checkpoint text. Do not call tools, execute work, or discuss this request. Do not copy or invent internal source labels.`;
}

export function conversationRoute(agent: Agent): SummaryRoute {
    const current = agent.session.requestHeader()?.config ?? agent.options;
    if (!current.provider || !current.model)
        throw new Error("fold-context: no conversation provider/model available for summarization");
    return {
        provider: current.provider,
        model: current.model,
    };
}

export function isSummaryModelFailure(error: unknown): boolean {
    if (error instanceof LlmError)
        return !["ABORTED", "INVARIANT", "INVALID_PREPARED_CALL"].includes(error.code);
    return (
        error instanceof SummaryModelFailure ||
        (error instanceof Error && error.name === "TimeoutError")
    );
}

/** The caller owns this auxiliary request; it never enters the Agent turn or inbox. */
export async function requestSummary(
    ctx: Context,
    input: SummaryInput,
    agent: Agent,
    target: SummaryCandidate,
    maxTokens: number,
    signal?: AbortSignal,
    promptBody?: string,
) {
    signal?.throwIfAborted();
    const info = await ctx.llm.resolveModelInfo(target.provider, target.model, signal);
    signal?.throwIfAborted();
    const resolvedEffort = resolveModelReasoningEffort(
        target.reasoningEffort,
        info.reasoning?.efforts,
        undefined,
        { allowInherit: false },
    );
    if (!resolvedEffort.ok) throw new SummaryModelFailure(resolvedEffort.reason);
    const reasoningEffort = resolvedEffort.effort;
    const options: GenerateOptions = {
        provider: target.provider,
        model: target.model,
        ...(reasoningEffort === undefined
            ? {}
            : { reasoningEffort: reasoningEffort as ReasoningEffortId }),
        messages: [
            ...input.messages,
            {
                role: "user",
                content: [{ type: "text", text: independentSummaryInstruction(promptBody) }],
            },
        ],
        ...(input.tools === undefined ? {} : { tools: [...input.tools] }),
        toolHistory: agent.session.toolHistory(),
        maxTokens,
        purpose: "compaction",
        ...(signal === undefined ? {} : { signal }),
    };
    const window = info.context?.contextWindow;
    if (window !== undefined && Number.isSafeInteger(window) && window > 0) {
        const promptTokens =
            options.messages.reduce(
                (total, message) => total + ctx.tokenMeter.estimateMessage(message as Message),
                0,
            ) +
            (options.tools === undefined
                ? 0
                : Math.ceil(JSON.stringify(options.tools).length / 3)) +
            256;
        const available = Math.floor(window - promptTokens);
        // TokenMeter is an estimate. Only the provider can reject input as too large.
        options.maxTokens = Math.min(maxTokens, available > 0 ? available : window);
    }
    const assembler = new BlockAssembler();
    let finished = false;
    for await (const chunk of ctx.llm.stream(options)) {
        signal?.throwIfAborted();
        if (chunk.type === "finish") finished = true;
        assembler.push(chunk);
    }
    signal?.throwIfAborted();
    if (!finished) throw new SummaryModelFailure("summary stream ended without a terminal result");
    const finish = assembler.finish;
    if (finish.kind === "error") {
        const error = LlmError.fromFailure(finish.failure);
        if (!isSummaryModelFailure(error)) throw error;
        throw new SummaryModelFailure(finish.failure.message, { cause: error });
    }
    if (finish.kind === "aborted") throw new Error(finish.failure.message);
    if (finish.kind === "max-tokens")
        throw new SummaryModelFailure(
            "summarization truncated at the token cap (incomplete checkpoint)",
        );
    const rawOutput = assembler.blocks();
    if (
        finish.kind === "tool-calls" ||
        rawOutput.some(
            (block) =>
                block.type === "tool-call" || block.type === "image" || block.type === "file",
        )
    )
        throw new SummaryModelFailure("fold-context: summary model returned unsupported output");
    const summary: ContentBlock[] = rawOutput.filter((block) => block.type === "text");
    if (!summary.some((block) => block.type === "text" && block.text.trim().length > 0))
        throw new SummaryModelFailure("summarization produced no text summary content");
    return {
        summary,
        rawOutput,
        llmStreamCall: true as const,
        provider: target.provider,
        model: target.model,
        maxTokens: options.maxTokens!,
        ...(assembler.usage === undefined ? {} : { usage: assembler.usage }),
    };
}

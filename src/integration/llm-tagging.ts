import type { Context } from "@deepseek-ai/cordis";
import {
    isAgentLoopRequest,
    markAgentLoopRequest,
    type ContentBlock,
    type GenerateOptions,
    type RequestMessage,
    type UserMessage,
} from "@deepseek-ai/dsh-llm";
import type { ContextCompressionEngine } from "./engine.js";
import type { LedgerState } from "../domain/ledger.js";
import { isNumberedInput, type NumberSlot } from "../domain/numbering.js";
import { CONTROL_TOOLS, ctxRefTag } from "../domain/protocol.js";

const taggedRequests = new WeakSet<GenerateOptions>();

function appendInlineTags(
    content: readonly ContentBlock[],
    ownerId: string | null,
    attachmentsByBlockIndex: ReadonlyMap<number, string> | undefined,
): ContentBlock[] | null {
    if (
        ownerId === null &&
        (attachmentsByBlockIndex === undefined || attachmentsByBlockIndex.size === 0)
    )
        return null;
    const next: ContentBlock[] = [];
    for (let i = 0; i < content.length; i += 1) {
        const block = content[i]!;
        next.push(block);
        const attachmentId = attachmentsByBlockIndex?.get(i);
        if (attachmentId !== undefined) {
            next.push({ type: "text", text: ctxRefTag(attachmentId) });
        }
    }
    if (ownerId !== null) {
        next.push({ type: "text", text: ctxRefTag(ownerId) });
    }
    return next;
}

/**
 * Projection-time inline tagging for LLM requests only.
 * Never mutates persisted session events or frozen input messages, so UI remains completely clean.
 */
export function tagMessagesForLlm(
    messages: readonly RequestMessage[],
    state: LedgerState,
): RequestMessage[] {
    const toolSlotByCallId = new Map<string, NumberSlot>();
    const userSlotByMessageId = new Map<string, NumberSlot>();
    for (const slot of state.numbering.slots) {
        if (slot.status !== "bound" || slot.currentSeq === null) continue;
        if (slot.role === "tool" && slot.callId !== null) {
            toolSlotByCallId.set(slot.callId, slot);
        } else if (slot.role === "user" && slot.messageId !== null) {
            userSlotByMessageId.set(slot.messageId, slot);
        }
    }
    const releasedIds = new Set<string>();
    for (const entry of state.entries) {
        if (entry.status === "released") releasedIds.add(entry.id);
    }
    const attachmentsByOwner = new Map<string, Map<number, string>>();
    for (const att of state.numbering.attachments) {
        if (
            att.status !== "bound" ||
            att.currentSeq === null ||
            att.currentBlockIndex === null ||
            releasedIds.has(att.id)
        )
            continue;
        let byBlock = attachmentsByOwner.get(att.ownerId);
        if (byBlock === undefined) {
            byBlock = new Map<number, string>();
            attachmentsByOwner.set(att.ownerId, byBlock);
        }
        byBlock.set(att.currentBlockIndex, att.id);
    }

    let changed = false;
    const out: RequestMessage[] = new Array(messages.length);
    for (let i = 0; i < messages.length; i += 1) {
        const message = messages[i]!;
        if (message.role === "tool") {
            const slot = toolSlotByCallId.get(message.toolCallId);
            if (
                slot !== undefined &&
                (message.id === undefined ||
                    slot.messageId === null ||
                    slot.messageId === message.id) &&
                !releasedIds.has(slot.id) &&
                (slot.tool === null || !CONTROL_TOOLS.has(slot.tool))
            ) {
                const taggedContent = appendInlineTags(
                    message.content,
                    slot.id,
                    attachmentsByOwner.get(slot.id),
                );
                if (taggedContent !== null) {
                    out[i] = { ...message, content: taggedContent };
                    changed = true;
                    continue;
                }
            }
        } else if (
            message.role === "user" &&
            message.id !== undefined &&
            "source" in message &&
            message.source !== undefined &&
            isNumberedInput(message as UserMessage)
        ) {
            const slot = userSlotByMessageId.get(message.id);
            if (slot !== undefined) {
                const taggedContent = appendInlineTags(
                    message.content,
                    slot.id,
                    attachmentsByOwner.get(slot.id),
                );
                if (taggedContent !== null) {
                    out[i] = { ...message, content: taggedContent };
                    changed = true;
                    continue;
                }
            }
        }
        out[i] = message;
    }
    return changed ? out : (messages as RequestMessage[]);
}

export function registerLlmTagging(ctx: Context, engine: ContextCompressionEngine): void {
    ctx.on(
        "llm/stream",
        function (options, next) {
            if (
                typeof this?.stream !== "function" ||
                !isAgentLoopRequest(options) ||
                taggedRequests.has(options)
            )
                return next();
            const sessionId = options.sessionId;
            if (sessionId === undefined) return next();
            const session = ctx.sessions.get(sessionId);
            if (session === undefined) return next();
            const taggedMessages = tagMessagesForLlm(options.messages, engine.state(session));
            if (taggedMessages === options.messages) return next();
            const taggedOptions: GenerateOptions = markAgentLoopRequest(
                Object.freeze({
                    ...options,
                    messages: taggedMessages,
                }),
            );
            taggedRequests.add(taggedOptions);
            return this.stream(taggedOptions);
        },
        { prepend: true },
    );
}

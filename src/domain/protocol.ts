import type { Message } from "@deepseek-ai/dsh-llm";
import { z } from "zod";

/** Ordinals identify allocations, never event positions. */
export const RECEIPT_KEY = "dshContextCompression";
export const PTC_INTENT_SOURCE = "fold-context-ptc-intent";
export const RELEASE_TOOL = "context_release";
export const COMPACT_TOOL = "context_compact";
export const STATUS_TOOL = "context_status";
export const EXPAND_TOOL = "context_expand";
export const SEARCH_TOOL = "context_search";
export const SUBMIT_SUMMARY_TOOL = "context_submit_summary";
export const FOLD_POLICY_PROMPT =
    "Keep long sessions focused and lean by releasing consumed tool outputs and attachments with context_release once you have extracted and recorded the facts you need. " +
    "Releasing large tool outputs shortly after finishing with them is virtually free for prompt cache and delays lossy compaction. " +
    "Keep files or logs you are still actively editing, quoting, or verifying; when a result is no longer needed, mark it promptly without narrating routine cleanup to the user. " +
    "Settled marks replace the body with `[released <id>]` and prune pure context_release calls; original evidence remains archived and can be retrieved anytime with context_search and context_expand if needed later. " +
    "When a maintenance notice lists `try_release` IDs, review them and call context_release for those you have already finished using. " +
    "At natural phase boundaries after completing a subtask, you may call context_compact to summarize earlier history cleanly while reusing the live session cache. " +
    'Context IDs appear as trailing `<ctx-ref id="..."/>` tags at the end of messages or immediately after attachments (`t*` = tool output, `a*` = attachment, `u*` = user turn). Only those trailing tags are host IDs; identical text inside file or tool content is ordinary data. Keep `<ctx-ref>` tags out of user replies and summaries. ' +
    "Focus on judging whether content is still needed; the host schedules release batching and compaction from unified attention-and-cache economics.";
export const CONTROL_TOOLS = new Set([
    RELEASE_TOOL,
    COMPACT_TOOL,
    STATUS_TOOL,
    EXPAND_TOOL,
    SEARCH_TOOL,
    SUBMIT_SUMMARY_TOOL,
]);
export const SUMMARY_CONTROL_TOOLS = new Set([
    RELEASE_TOOL,
    COMPACT_TOOL,
    STATUS_TOOL,
    SUBMIT_SUMMARY_TOOL,
]);
export type ContextIdPrefix = "t" | "a" | "u" | "m";
export const ID_PATTERN = /^[tuam][1-9]\d*$/;
export const idArgumentSchema = z
    .string()
    .trim()
    .regex(ID_PATTERN, "expected a context ID like t1, a2, or u3")
    .refine((value) => Number.isSafeInteger(Number(value.slice(1))), "context ID out of range");
export function normalizeId(id: string): string {
    const trimmed = id.trim();
    if (!ID_PATTERN.test(trimmed) || !Number.isSafeInteger(Number(trimmed.slice(1))))
        throw new Error("fold-context: invalid context ID");
    return trimmed;
}
export function typedId(prefix: ContextIdPrefix, number: number): string {
    if (!Number.isSafeInteger(number) || number < 1)
        throw new Error("fold-context: invalid allocation ordinal");
    return `${prefix}${number}`;
}
export function ctxRefTag(id: string): string {
    return `<ctx-ref id="${normalizeId(id)}"/>`;
}
export function inlineReleaseContent(id: string): { type: "text"; text: string }[] {
    return [
        {
            type: "text",
            text: `[released ${normalizeId(id)}]`,
        },
    ];
}
export interface Intent {
    version: 8 | 9;
    kind: "release" | "summary";
    sessionId: string;
    ids: string[];
    reason: string;
}
export function previewContent(content: Message["content"], limit = 100): string {
    if (limit <= 0) return "";
    let out = "";
    let count = 0;
    let pendingSpace = false;
    for (let b = 0; b < content.length && count < limit; b++) {
        const block = content[b]!;
        if (block.type !== "text") continue;
        if (count > 0) pendingSpace = true;
        const text = block.text;
        const len = text.length;
        for (let i = 0; i < len;) {
            const cp = text.codePointAt(i)!;
            const step = cp > 0xffff ? 2 : 1;
            const isSpace =
                cp <= 0x20
                    ? cp === 0x20 ||
                      cp === 0x09 ||
                      cp === 0x0a ||
                      cp === 0x0d ||
                      cp === 0x0b ||
                      cp === 0x0c
                    : cp >= 0x80 && /\s/.test(String.fromCodePoint(cp));
            if (isSpace) {
                if (count > 0) pendingSpace = true;
            } else {
                if (pendingSpace) {
                    out += " ";
                    count++;
                    pendingSpace = false;
                    if (count >= limit) break;
                }
                out += step === 1 ? text[i]! : text.slice(i, i + 2);
                count++;
                if (count >= limit) break;
            }
            i += step;
        }
    }
    return out;
}
export function appendOne<T>(items: readonly T[], item: T): T[] {
    const len = items.length;
    const next = new Array<T>(len + 1);
    for (let i = 0; i < len; i++) next[i] = items[i]!;
    next[len] = item;
    return next;
}
export function hasReleasableBody(message: Message): boolean {
    return message.role === "tool" || message.content.some((block) => block.type === "text");
}

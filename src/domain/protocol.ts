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
export const ID_PATTERN = /^[1-9]\d*$/;
export const idArgumentSchema = z.number().int().positive().safe().transform(String);
export function normalizeId(id: string): string {
    if (!ID_PATTERN.test(id) || !Number.isSafeInteger(Number(id)))
        throw new Error("fold-context: invalid context ID");
    return id;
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
export function entryId(number: number): string {
    if (!Number.isSafeInteger(number) || number < 1)
        throw new Error("fold-context: invalid allocation ordinal");
    return String(number);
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

import type { Context } from "@deepseek-ai/cordis";
import { isDeepStrictEqual } from "node:util";
import {
    freezeMessage,
    type ContentBlock,
    type ImageBlock,
    type LlmImageRequestPrice,
    type Message,
} from "@deepseek-ai/dsh-llm";
import type { Session, SessionEvent } from "@deepseek-ai/dsh-session";
import type { LedgerState } from "../domain/ledger.js";
import type { ReleaseBatchPlan } from "../domain/scheduler.js";
import { inlineReleaseContent } from "../domain/protocol.js";
import { canReleaseInline } from "../domain/release.js";
import {
    RELEASE_REPORT_KEY,
    RELEASE_TARGET_KEY,
    RELEASE_REPORT_VERSION,
    releaseReport,
} from "../domain/release-report.js";
import type { SessionCut } from "./session-cut.js";

export { RELEASE_CLEANUP_SOURCE } from "../domain/release-controls.js";

type Entry = LedgerState["entries"][number];

type AttachmentEntry = LedgerState["numbering"]["attachments"][number];

interface Replacement {
    event: SessionEvent<"tool/result" | "user/message">;
    content: ContentBlock[];
    releasedIds: string[];
    whole: boolean;
    blocks: { id: string; index: number }[];
}

function attachmentMap(state: LedgerState): Map<string, AttachmentEntry> {
    return new Map(state.numbering.attachments.map((item) => [item.id, item]));
}

function matchedAttachmentIndex(
    attachments: ReadonlyMap<string, AttachmentEntry>,
    original: { readonly content: readonly ContentBlock[] },
    seq: number,
    id: string,
): number | null {
    const item = attachments.get(id);
    if (item?.currentBlockIndex == null || item.currentSeq !== seq) return null;
    const block = original.content[item.currentBlockIndex];
    if (
        (block?.type === "image" || block?.type === "file") &&
        block.type === item.block.type &&
        isDeepStrictEqual(block.attachment, item.block.attachment)
    )
        return item.currentBlockIndex;
    return null;
}

function priceReplacement(
    ctx: Context,
    session: Session,
    event: SessionEvent<"tool/result" | "user/message">,
    content: ContentBlock[],
    imagePrices?: ReadonlyMap<number, LlmImageRequestPrice>,
) {
    const original = event.type === "tool/result" ? event.data.message : event.data;
    const derived = session.deriveEventMessage(event) ?? original;
    return {
        original,
        beforeTokens: priceRouteMessage(ctx, derived, imagePrices),
        afterTokens: priceRouteMessage(ctx, freezeMessage({ ...original, content }), imagePrices),
    };
}

export function priceRouteMessage(
    ctx: Context,
    message: Message,
    imagePrices?: ReadonlyMap<number, LlmImageRequestPrice>,
    route?: { readonly provider?: string; readonly model?: string },
): number {
    const llm = ctx.get("llm");
    const fileText =
        llm !== undefined && typeof llm.fileRequestText === "function"
            ? (block: Extract<ContentBlock, { type: "file" }>) =>
                  llm.fileRequestText(block.attachment)
            : undefined;
    let resolvedImagePrices = imagePrices;
    if (resolvedImagePrices === undefined && route?.provider && route.model) {
        const pricing =
            typeof llm?.imageRequestPricing === "function"
                ? llm.imageRequestPricing(route.provider, route.model)
                : undefined;
        if (pricing !== undefined) {
            const images: { index: number; block: ImageBlock }[] = [];
            message.content.forEach((block, index) => {
                if (block.type === "image") images.push({ index, block });
            });
            if (images.length > 0) {
                const priced = pricing.priceImages(images.map((item) => item.block));
                if (priced.length === images.length) {
                    resolvedImagePrices = new Map(
                        images.map((item, offset) => [item.index, priced[offset]!]),
                    );
                }
            }
        }
    }
    const hasFiles =
        fileText !== undefined && message.content.some((block) => block.type === "file");
    const hasPricedImages =
        resolvedImagePrices !== undefined &&
        resolvedImagePrices.size > 0 &&
        message.content.some(
            (block, index) => block.type === "image" && resolvedImagePrices!.has(index),
        );
    if (!hasFiles && !hasPricedImages) return ctx.tokenMeter.estimateMessage(message);
    let visualTokens = 0;
    const projected: ContentBlock[] = message.content.map((block, index) => {
        if (block.type === "file" && fileText !== undefined) {
            return { type: "text", text: fileText(block) };
        }
        if (block.type === "image") {
            const price = resolvedImagePrices?.get(index);
            if (price !== undefined) {
                visualTokens += price.visualTokens;
                return { type: "text", text: price.text };
            }
        }
        return block;
    });
    return (
        visualTokens +
        ctx.tokenMeter.estimateMessage(freezeMessage({ ...message, content: projected }))
    );
}

function surfaceImagePrices(
    ctx: Context,
    session: Session,
    cut: SessionCut,
): Map<number, Map<number, LlmImageRequestPrice>> {
    const result = new Map<number, Map<number, LlmImageRequestPrice>>();
    const route = session.requestHeader()?.config;
    const llm = ctx.get("llm");
    const pricing =
        route?.provider && route.model && typeof llm?.imageRequestPricing === "function"
            ? llm.imageRequestPricing(route.provider, route.model)
            : undefined;
    if (pricing === undefined) return result;
    const occurrences: { seq: number; blockIndex: number; block: ImageBlock }[] = [];
    for (const seq of cut.surface) {
        const event = cut.events.get(seq);
        if (event === undefined) continue;
        const message = session.deriveEventMessage(event);
        if (message === null) continue;
        message.content.forEach((block, blockIndex) => {
            if (block.type === "image") occurrences.push({ seq: Number(seq), blockIndex, block });
        });
    }
    if (occurrences.length === 0) return result;
    const prices = pricing.priceImages(occurrences.map((item) => item.block));
    if (prices.length !== occurrences.length) return result;
    occurrences.forEach((item, offset) => {
        let perSeq = result.get(item.seq);
        if (perSeq === undefined) {
            perSeq = new Map<number, LlmImageRequestPrice>();
            result.set(item.seq, perSeq);
        }
        perSeq.set(item.blockIndex, prices[offset]!);
    });
    return result;
}

function planReplacements(
    session: Session,
    state: LedgerState,
    cut: SessionCut,
    mode: "queued" | "available_tools" | "available" = "queued",
): Replacement[] {
    const groups = new Map<number, Entry[]>();
    for (const entry of state.entries) {
        if (
            (mode === "queued"
                ? entry.status !== "queued" || entry.releaseMode !== "inline"
                : mode === "available_tools"
                  ? entry.status !== "available" || entry.role !== "tool"
                  : entry.status !== "available") ||
            !canReleaseInline(state, entry)
        )
            continue;
        const entries = groups.get(entry.currentSeq!) ?? [];
        entries.push(entry);
        groups.set(entry.currentSeq!, entries);
    }
    const attachments = attachmentMap(state);
    const plans: Replacement[] = [];
    for (const [seq, entries] of groups) {
        const event = cut.events.get(seq);
        if (event?.type !== "tool/result" && event?.type !== "user/message") continue;
        if (session.deriveEventMessage(event) === null) continue;
        // Edit persisted native blocks; file projections may expose text handles instead.
        const original = event.type === "user/message" ? event.data : event.data.message;
        const whole = entries.find((entry) => entry.role === "tool");
        if (whole !== undefined && event.type === "tool/result") {
            plans.push({
                event,
                content: inlineReleaseContent(whole.id),
                whole: true,
                blocks: [],
                releasedIds: [
                    whole.id,
                    ...state.entries
                        .filter(
                            (entry) =>
                                entry.ownerId === whole.id &&
                                entry.status !== "released" &&
                                entry.status !== "summarized",
                        )
                        .map((entry) => entry.id),
                ],
            });
            continue;
        }
        const byIndex = new Map<number, string>();
        for (const entry of entries) {
            const index = matchedAttachmentIndex(attachments, original, seq, entry.id);
            if (index !== null) byIndex.set(index, entry.id);
        }
        if (byIndex.size > 0)
            plans.push({
                event,
                whole: false,
                blocks: [...byIndex.entries()].map(([index, id]) => ({ id, index })),
                releasedIds: [...byIndex.values()],
                content: original.content.flatMap((block, index) => {
                    const id = byIndex.get(index);
                    return id === undefined ? [block] : inlineReleaseContent(id);
                }),
            });
    }
    return plans;
}

interface InlineReleaseEstimate {
    readonly revision: number;
    readonly replacementCount: number;
    readonly replacements: readonly {
        seq: number;
        beforeTokens: number;
        afterTokens: number;
        releasableTokens: number;
    }[];
    readonly releasedIds: readonly string[];
    readonly beforeTokens: number;
    readonly afterTokens: number;
}

/** Preflight prices each rewritten message once, even for owner + attachment marks. */
export function estimateInlineReleases(
    ctx: Context,
    session: Session,
    state: LedgerState,
    cut: SessionCut,
    mode: "queued" | "available_tools" | "available" = "queued",
): InlineReleaseEstimate {
    if (!cut.current(session)) throw new Error("fold-context: release observation changed");
    const plans = state.activeStart === null ? planReplacements(session, state, cut, mode) : [];
    const imagePricesBySeq = surfaceImagePrices(ctx, session, cut);
    const replacements = plans.map(({ event, content, whole, blocks }) => {
        const imagePrices = imagePricesBySeq.get(Number(event.seq));
        const { original, beforeTokens, afterTokens } = priceReplacement(
            ctx,
            session,
            event,
            content,
            imagePrices,
        );
        let retainedTokens = 0;
        if (!whole) {
            const removed = new Set(blocks.map((block) => block.index));
            const retainedContent: ContentBlock[] = [];
            const retainedImagePrices = new Map<number, LlmImageRequestPrice>();
            content.forEach((block, index) => {
                if (removed.has(index)) return;
                const price = imagePrices?.get(index);
                if (price !== undefined) retainedImagePrices.set(retainedContent.length, price);
                retainedContent.push(block);
            });
            retainedTokens = priceRouteMessage(
                ctx,
                freezeMessage({ ...original, content: retainedContent }),
                retainedImagePrices,
            );
        }
        return {
            seq: Number(event.seq),
            beforeTokens,
            afterTokens,
            releasableTokens: Math.max(0, beforeTokens - retainedTokens),
        };
    });
    const estimate = replacements.reduce(
        (total, replacement) => ({
            beforeTokens: total.beforeTokens + replacement.beforeTokens,
            afterTokens: total.afterTokens + replacement.afterTokens,
        }),
        { beforeTokens: 0, afterTokens: 0 },
    );
    return {
        revision: cut.revision,
        replacementCount: plans.length,
        replacements,
        releasedIds: [...new Set(plans.flatMap((plan) => plan.releasedIds))],
        ...estimate,
    };
}

/** Price each available inline-releasable attachment individually (excluding those owned by an available tool body). */
export function estimateAvailableAttachmentReleases(
    ctx: Context,
    session: Session,
    state: LedgerState,
    cut: SessionCut,
): Map<string, { seq: number; beforeTokens: number; afterTokens: number }> {
    if (!cut.current(session)) throw new Error("fold-context: release observation changed");
    const result = new Map<string, { seq: number; beforeTokens: number; afterTokens: number }>();
    if (state.activeStart !== null) return result;
    const availableTools = new Set(
        state.entries
            .filter((entry) => entry.role === "tool" && entry.status === "available")
            .map((entry) => entry.id),
    );
    const eligible = state.entries.filter(
        (entry) =>
            (entry.role === "image" || entry.role === "file") &&
            entry.status === "available" &&
            (entry.ownerId === null || !availableTools.has(entry.ownerId)) &&
            canReleaseInline(state, entry),
    );
    if (eligible.length === 0) return result;
    const attachments = attachmentMap(state);
    const imagePricesBySeq = surfaceImagePrices(ctx, session, cut);
    for (const entry of eligible) {
        const seq = entry.currentSeq!;
        const event = cut.events.get(seq);
        if (event?.type !== "tool/result" && event?.type !== "user/message") continue;
        if (session.deriveEventMessage(event) === null) continue;
        const original = event.type === "user/message" ? event.data : event.data.message;
        const blockIndex = matchedAttachmentIndex(attachments, original, seq, entry.id);
        if (blockIndex === null) continue;
        const content = original.content.flatMap((candidate, index) =>
            index === blockIndex ? inlineReleaseContent(entry.id) : [candidate],
        );
        const { beforeTokens, afterTokens } = priceReplacement(
            ctx,
            session,
            event,
            content,
            imagePricesBySeq.get(seq),
        );
        result.set(entry.id, { seq, beforeTokens, afterTokens });
    }
    return result;
}

/** One synchronous boundary pass: no model request or await can observe a half-applied batch. */
export function commitInlineReleases(
    ctx: Context,
    session: Session,
    state: LedgerState,
    signal: AbortSignal,
    permit: ReleaseBatchPlan,
    cut: SessionCut,
): number {
    signal.throwIfAborted();
    if (
        state.activeStart !== null ||
        permit.decision !== "execute" ||
        permit.revision !== session.seq ||
        !cut.current(session)
    )
        return 0;
    const permitted = new Set(permit.selectedSeqs);
    const plans = planReplacements(session, state, cut).filter((plan) =>
        permitted.has(Number(plan.event.seq)),
    );
    if (plans.length === 0 || plans.length !== permitted.size) return 0;
    const releasedIds = new Set(plans.flatMap((plan) => plan.releasedIds));
    const imagePricesBySeq = surfaceImagePrices(ctx, session, cut);
    const report = {
        ...releaseReport(state, releasedIds, `${session.id}:${session.seq}`, permit.pendingReasons),
        // Price each rewritten native message once, including route visual/file prices and placeholders.
        tokenEstimate: plans.reduce(
            (total, { event, content }) => {
                const { beforeTokens, afterTokens } = priceReplacement(
                    ctx,
                    session,
                    event,
                    content,
                    imagePricesBySeq.get(Number(event.seq)),
                );
                return {
                    beforeTokens: total.beforeTokens + beforeTokens,
                    afterTokens: total.afterTokens + afterTokens,
                };
            },
            { beforeTokens: 0, afterTokens: 0 },
        ),
    };
    signal.throwIfAborted();
    if (!cut.current(session)) return 0;
    for (const [index, { event, content, releasedIds: targetIds, blocks }] of plans.entries()) {
        const final = index === plans.length - 1;
        const seq = event.seq;
        const original = session.deriveEventMessage(event)!;
        const prune = {
            shadowedRange: { start: seq, end: seq },
            shadowedSeqs: [seq],
            shadowedTokenCount: ctx.tokenMeter.estimateMessage(original),
            [RELEASE_TARGET_KEY]: {
                version: RELEASE_REPORT_VERSION,
                sourceSeq: seq,
                ids: targetIds,
                blocks,
            },
            ...(final
                ? {
                      [RELEASE_REPORT_KEY]: {
                          ...report,
                          completionSeq: Number(session.seq) + 1,
                          targetSeq: seq,
                      },
                  }
                : {}),
        };
        session.append("compaction/prune", prune);
        const opts = {
            surfaceOp: { op: "replace" as const, startSeq: seq, endSeq: seq },
            sourceEventSeqs: [seq],
        };
        if (event.type === "tool/result") {
            session.append(
                "tool/result",
                {
                    ...event.data,
                    message: freezeMessage({
                        ...event.data.message,
                        content,
                        source: event.data.message.source,
                    }),
                },
                opts,
            );
        } else {
            session.append(
                "user/message",
                freezeMessage({
                    ...event.data,
                    content,
                    source: event.data.source,
                }),
                opts,
            );
        }
    }
    return plans.length;
}

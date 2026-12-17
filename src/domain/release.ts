import type { LedgerState } from "./ledger.js";
import { attachmentById, slotById } from "./numbering.js";

type Entry = LedgerState["entries"][number];
/** Inline edits preserve assistant provider replay records and all conversation text. */
export function canReleaseInline(state: LedgerState, entry: Entry): boolean {
    if (entry.currentSeq === null || !state.surface.includes(entry.currentSeq)) return false;
    if (entry.role === "tool") return true;
    if (entry.role !== "image" && entry.role !== "file") return false;
    const owner = entry.ownerId === null ? undefined : slotById(state.numbering, entry.ownerId);
    const attachment = attachmentById(state.numbering, entry.id);
    return (
        owner !== undefined &&
        owner.role !== "assistant" &&
        owner.currentSeq === entry.currentSeq &&
        attachment?.currentBlockIndex != null &&
        owner.summaryShape[attachment.currentBlockIndex]?.offloaded !== true
    );
}

export function pendingReleaseReason(
    state: LedgerState,
    entry: Entry,
    selectable: ReadonlySet<string>,
    reasons: Readonly<Record<number, string>> = {},
): string | null {
    if (entry.status !== "queued") return null;
    if (entry.releaseMode === "inline") {
        if (state.activeStart !== null) return "summary_in_progress";
        if (!canReleaseInline(state, entry)) return "protocol_protection";
        return reasons[entry.currentSeq!] ?? "awaiting_evaluation";
    }
    if (!selectable.has(entry.id)) return "protocol_protection";
    if (state.activeStart !== null) return "summary_in_progress";
    if (
        state.lastSummary !== null &&
        entry.queuedAt !== null &&
        entry.queuedAt < state.lastSummary.seq
    )
        return "outside_selection";
    if (state.summaryRequests.at(-1)?.status === "failed") return "summary_failed";
    return "awaiting_covering_summary";
}

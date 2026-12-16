import type { LedgerState } from "./ledger.js";
import { selectedExclusions } from "./exclusion.js";
import { pendingReleaseReason } from "./release.js";

/** Presentation metadata on the final prune; Client waits for its paired replacement. */
export const RELEASE_REPORT_KEY = "foldContextRelease";
export const RELEASE_REPORT_VERSION = 8;
export const RELEASE_TARGET_KEY = "foldContextReleaseTarget";

export function releaseReport(
    state: LedgerState,
    releasedIds: ReadonlySet<string>,
    batchId: string,
    pendingReasons: Readonly<Record<number, string>> = {},
) {
    const selectable = new Set(
        selectedExclusions(
            state,
            new Set(state.surface),
            Number.MAX_SAFE_INTEGER,
            "transcript",
        ).map((entry) => entry.id),
    );
    const entryById = new Map(state.entries.map((entry) => [entry.id, entry]));
    const item = (entry: LedgerState["entries"][number], released: boolean) => ({
        id: entry.id,
        tool: entry.tool,
        kind: entry.role,
        ownerId: entry.ownerId,
        preview: Array.from(entry.preview).slice(0, 120).join(""),
        reason:
            entry.reason ??
            (entry.ownerId !== null ? entryById.get(entry.ownerId)?.reason : null) ??
            null,
        pendingReason: released
            ? null
            : pendingReleaseReason(state, entry, selectable, pendingReasons),
        sourceSeq: entry.sourceSeq,
    });
    return {
        version: RELEASE_REPORT_VERSION,
        batchId,
        released: state.entries
            .filter((entry) => releasedIds.has(entry.id))
            .map((entry) => item(entry, true)),
        pending: state.entries
            .filter((entry) => entry.status === "queued" && !releasedIds.has(entry.id))
            .map((entry) => item(entry, false)),
    };
}

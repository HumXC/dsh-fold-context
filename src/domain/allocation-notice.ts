import type { ReleaseReminderPlan } from "./reminder.js";

export interface ReleaseReminderAnchor {
    readonly id: string;
    readonly tool: string | null;
    readonly tokens: number;
}

function formatCompactTokens(tokens: number): string {
    if (tokens >= 1000) return `${(tokens / 1000).toFixed(1)}k`;
    return `${Math.max(0, Math.round(tokens))}`;
}

export function formatReminderAnchor(anchor: ReleaseReminderAnchor): string {
    const label = anchor.tool ?? (anchor.id.startsWith("a") ? "attachment" : "item");
    return anchor.tokens > 0
        ? `${anchor.id}(${label} ${formatCompactTokens(anchor.tokens)})`
        : `${anchor.id}(${label})`;
}

export function releaseReminderNoticeText(
    reminder: Pick<ReleaseReminderPlan, "ids" | "reason" | "pressureBand"> & {
        readonly anchors?: readonly ReleaseReminderAnchor[];
    },
    anchors?: ReadonlyMap<string, ReleaseReminderAnchor>,
): string {
    const anchorMap =
        anchors ??
        (reminder.anchors
            ? new Map(reminder.anchors.map((anchor) => [anchor.id, anchor]))
            : undefined);
    const items = reminder.ids.map((id) => {
        const anchor = anchorMap?.get(id);
        return anchor ? formatReminderAnchor(anchor) : id;
    });
    const guidance =
        reminder.reason === "high_pressure" || reminder.pressureBand >= 1
            ? "Context is approaching compaction; call context_release on consumed try_release items after keeping needed conclusions."
            : "Call context_release on consumed try_release items once their key findings are retained.";
    return `<system-reminder>\ntry_release: ${items.join(" ")}\n${guidance}\n</system-reminder>`;
}

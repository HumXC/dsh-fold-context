import type { AllocationPlan } from "./numbering.js";

/** Rendering is presentation only; provenance always comes from the source metadata. */
export function allocationNoticeText(
    plan: AllocationPlan,
    candidates: readonly string[] = [],
): string {
    const lines: string[] = [];
    if (plan.announcedIds.length > 0) lines.push(`prev: ${plan.announcedIds.join(" ")}`);
    lines.push(`next: ${plan.assistantId}`);
    if (plan.attachments.length > 0) {
        lines.push("attachments:");
        for (const item of plan.attachments) {
            lines.push(`${item.id} ${item.ownerId} ${item.ordinal}`);
        }
    }
    if (candidates.length > 0) {
        lines.push("", "Context maintenance — optional review");
        lines.push(`try_release: ${candidates.join(" ")}`);
        lines.push(
            "Optional candidates for context_release. Mark only items you are completely done with; " +
                "keep files you still plan to edit, compare, or verify, and skip if unsure. " +
                "Recent marks may immediately become [released <id>] before the next request (and release reasons are pruned), " +
                "so avoid releasing anything you might need to context_expand.",
        );
    }
    return lines.join("\n");
}

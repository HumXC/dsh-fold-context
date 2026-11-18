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
        lines.push("", "Context maintenance — action requested");
        lines.push(`try_release: ${candidates.join(" ")}`);
        lines.push(
            "In your next tool batch, review these candidates and mark consumed items with context_release. " +
                "Keep anything still needed for the work ahead. Marking queues release; the plugin decides when to apply it.",
        );
    }
    return lines.join("\n");
}

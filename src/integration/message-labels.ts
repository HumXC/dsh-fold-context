import { createUserMessage, type UserMessage } from "@deepseek-ai/dsh-llm";
import { ALLOCATION_SOURCE } from "../domain/numbering.js";
import {
    releaseReminderNoticeText,
    type ReleaseReminderAnchor,
} from "../domain/allocation-notice.js";
import type { ReleaseReminderPlan } from "../domain/reminder.js";

/** Emit a hidden maintenance reminder only when try_release fires; normal steps emit nothing. */
export function createReleaseReminderNotice(
    reminder: ReleaseReminderPlan,
    anchors?: ReadonlyMap<string, ReleaseReminderAnchor>,
): UserMessage {
    return createUserMessage({
        content: [
            {
                type: "text",
                text: releaseReminderNoticeText(reminder, anchors),
            },
        ],
        source: {
            kind: ALLOCATION_SOURCE,
            form: "notice",
            summary: "Context release reminder",
            releaseReminderState: reminder.nextState,
        },
    });
}

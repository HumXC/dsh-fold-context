import type { Context } from "@deepseek-ai/cordis";
import { createReleaseReminderNotice } from "./message-labels.js";
import type { ContextCompressionEngine } from "./engine.js";
import { ALLOCATION_SOURCE } from "../domain/numbering.js";
import type { ReminderState } from "../domain/reminder.js";

declare module "../domain/numbering.js" {
    interface AllocationNoticeExtras {
        releaseReminderState?: ReminderState;
    }
}

/**
 * Only injects a reminder notice when release economics actually recommends releasing items.
 * Normal steps emit zero synthetic user messages; IDs are attached inline in llm/stream.
 */
export function registerAllocation(ctx: Context, engine: ContextCompressionEngine): void {
    ctx.on(
        "agent/pre-step",
        async ({ agent, messages, step, signal }, next) => {
            const decision = await next();
            if (decision.kind !== "enter") return decision;
            const admitted = decision.messages.filter(
                (message) => message.source.kind !== ALLOCATION_SOURCE,
            );
            if (admitted.length === 0 && (step === 1 || messages.length > 0))
                return admitted.length === decision.messages.length
                    ? decision
                    : { ...decision, messages: admitted };
            signal.throwIfAborted();
            const reminder = await engine.releaseReminder(agent, signal);
            signal.throwIfAborted();
            if (!reminder.shouldEmit || reminder.ids.length === 0) {
                return admitted.length === decision.messages.length
                    ? decision
                    : { ...decision, messages: admitted };
            }
            const notice = createReleaseReminderNotice(reminder);
            return { ...decision, messages: [...admitted, notice] };
        },
        { prepend: true },
    );
}

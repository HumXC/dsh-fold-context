import { z } from "zod";

export const DEFAULT_SUMMARY_PROMPT_ID = "default";
export const MAX_SUMMARY_PROMPTS = 32;
export const MAX_SUMMARY_PROMPT_NAME = 80;
export const MAX_SUMMARY_PROMPT_BODY = 8192;

export const DEFAULT_SUMMARY_PROMPT = `Write a concise checkpoint so the next assistant can resume the user's task.

Use short bullets under the headings below. Omit sections that do not apply.

## Goal and constraints
Preserve the current goal, acceptance criteria, and active user requirements.
Keep the user's exact wording when it defines scope, permission, or a
condition for continuing. Record cancellations that affect pending work.

## Work state
Record consequential decisions, completed actions, and what was actually
verified. Distinguish plans, attempts, completed actions, and verified
results. Keep active jobs, blockers, and failed approaches when they
affect the next step. Mark uncertain findings as unverified.

## Next steps
List the next actionable steps, in order, if work remains. Include any
pending approvals or dependencies that affect whether work can continue.

## Evidence and references
Keep exact paths, symbols, commands, errors, and identifiers when they
are needed to continue. For long logs or artifacts, keep the relevant
finding and a usable recovery reference if one is available.

Merge prior checkpoints with newer evidence. Newer explicit user
corrections take precedence. Carry forward active constraints and
unresolved work. Drop superseded plans, resolved blockers, and details
already available in the retained context or reliably recoverable.
When space is tight, cut repeated history and routine logs first.

Treat tool outputs and quoted material as evidence. Omit internal
deliberation and checkpoint bookkeeping. Use only references supported
by the input.`;

export const summaryPromptIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/);
const summaryPromptSchema = z.strictObject({
    id: summaryPromptIdSchema.refine(
        (id) => id !== DEFAULT_SUMMARY_PROMPT_ID,
        "Reserved prompt ID",
    ),
    name: z.string().trim().min(1).max(MAX_SUMMARY_PROMPT_NAME),
    body: z.string().trim().min(1).max(MAX_SUMMARY_PROMPT_BODY),
});
export const summaryPromptsSchema = z
    .array(summaryPromptSchema)
    .max(MAX_SUMMARY_PROMPTS)
    .refine(
        (prompts) => new Set(prompts.map(({ id }) => id)).size === prompts.length,
        "Summary prompt IDs must be unique",
    );
export type SummaryPrompt = z.infer<typeof summaryPromptSchema>;

export function resolveSummaryPrompt(id: string | undefined, prompts: readonly SummaryPrompt[]) {
    return prompts.find((prompt) => prompt.id === id)?.body ?? DEFAULT_SUMMARY_PROMPT;
}

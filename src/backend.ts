import type { Context, Volatile } from "@deepseek-ai/cordis";
import z from "@deepseek-ai/schemastery";
import { summaryModelConfigSchema } from "./config.js";
import type { PolicyOverrides } from "./domain/settings-catalog.js";
import type { SummaryModel } from "./domain/summary-models.js";
import {
    MAX_SUMMARY_PROMPT_BODY,
    MAX_SUMMARY_PROMPT_NAME,
    MAX_SUMMARY_PROMPTS,
    summaryPromptsSchema,
    type SummaryPrompt,
} from "./domain/summary-prompts.js";
import { FoldContextSettings } from "./integration/settings.js";
import { policySchema, strictConfig } from "./settings-config.js";

export const name = "fold-context-backend";
export interface Config {
    policy: Volatile<PolicyOverrides>;
    summaryModels: Volatile<SummaryModel[]>;
    summaryPrompts: SummaryPrompt[];
}
export const Config = strictConfig({
    policy: policySchema.volatile(),
    summaryModels: z.array(summaryModelConfigSchema).max(32).default([]).volatile(),
    summaryPrompts: z
        .transform(
            z
                .array(
                    z.object({
                        id: z.string().required(),
                        name: z.string().max(MAX_SUMMARY_PROMPT_NAME).required(),
                        body: z.string().max(MAX_SUMMARY_PROMPT_BODY).required(),
                    }),
                )
                .max(MAX_SUMMARY_PROMPTS),
            (value) => summaryPromptsSchema.parse(value),
            true,
        )
        .default([]),
});

export function apply(ctx: Context, config: Config) {
    new FoldContextSettings(ctx, config.summaryModels, config.policy, () => config.summaryPrompts);
}

export default { name, Config, apply };

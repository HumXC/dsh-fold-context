import type { Context, Volatile } from "@deepseek-ai/cordis";
import z from "@deepseek-ai/schemastery";
import { summaryModelConfigSchema } from "./config.js";
import type { PolicyOverrides } from "./domain/settings-catalog.js";
import type { SummaryModel } from "./domain/summary-models.js";
import { FoldContextSettings } from "./integration/settings.js";
import { policySchema, strictConfig } from "./settings-config.js";

export const name = "fold-context-backend";
export interface Config {
    policy: Volatile<PolicyOverrides>;
    summaryModels: Volatile<SummaryModel[]>;
}
export const Config = strictConfig({
    policy: policySchema.volatile(),
    summaryModels: z.array(summaryModelConfigSchema).max(32).default([]).volatile(),
});

export function apply(ctx: Context, config: Config) {
    new FoldContextSettings(ctx, config.summaryModels, config.policy);
}

export default { name, Config, apply };

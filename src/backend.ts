import type { Context, Volatile } from "@deepseek-ai/cordis";
import type { ModelProfile, ProfileSettings } from "./domain/settings-catalog.js";
import type { SummaryPrompt } from "./domain/summary-prompts.js";
import { FoldContextSettings } from "./integration/settings.js";
import { defaultsSchema, modelsSchema, promptsSchema, strictConfig } from "./settings-config.js";

export const name = "fold-context-backend";

export interface Config {
    defaults: Volatile<ProfileSettings>;
    models: Volatile<ModelProfile[]>;
    prompts: Volatile<SummaryPrompt[]>;
}

export const Config = strictConfig({
    defaults: defaultsSchema.volatile(),
    models: modelsSchema.volatile(),
    prompts: promptsSchema.volatile(),
});

export function apply(ctx: Context, config: Config) {
    new FoldContextSettings(ctx, config.defaults, config.models, config.prompts);
}

export default { name, Config, apply };

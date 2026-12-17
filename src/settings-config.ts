import z from "@deepseek-ai/schemastery";
import {
    normalizeModelProfiles,
    normalizeProfileSettings,
    type ModelProfile,
    type ProfileSettings,
} from "./domain/settings-catalog.js";
import { summaryPromptsSchema, type SummaryPrompt } from "./domain/summary-prompts.js";

export const defaultsSchema: Schemastery<any, ProfileSettings, "defined"> = z
    .transform(z.any(), (value: unknown) => normalizeProfileSettings(value, "defaults"), true)
    .default({});

export const modelsSchema: Schemastery<any, ModelProfile[], "defined"> = z
    .transform(z.any(), (value: unknown) => normalizeModelProfiles(value), true)
    .default([]);

export const promptsSchema: Schemastery<any, SummaryPrompt[], "defined"> = z
    .transform(z.any(), (value: unknown) => summaryPromptsSchema.parse(value ?? []), true)
    .default([]);

export function strictConfig(fields: Record<string, Schemastery>): Schemastery {
    const validate = (input: unknown) => {
        if (input === undefined) return;
        if (input === null || typeof input !== "object" || Array.isArray(input))
            throw new Error("Expected fold configuration object");
        for (const key of Object.keys(input))
            if (!Object.hasOwn(fields, key))
                throw new Error("Unknown fold configuration field: " + key);
    };
    return new Proxy(z.object(fields), {
        get(target, key, receiver) {
            if (key !== "~standard") return Reflect.get(target, key, receiver);
            const standard = target["~standard"];
            return {
                ...standard,
                validate(input: unknown) {
                    try {
                        validate(input);
                    } catch (error) {
                        return {
                            issues: [
                                { message: String(error instanceof Error ? error.message : error) },
                            ],
                        };
                    }
                    return standard.validate(input);
                },
            };
        },
        apply(target, receiver, args) {
            validate(args[0]);
            return Reflect.apply(target, receiver, args);
        },
        construct(target, args, receiver) {
            validate(args[0]);
            return Reflect.construct(target, args, receiver);
        },
    });
}

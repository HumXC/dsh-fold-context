import z from "@deepseek-ai/schemastery";
import { parseTokenCount } from "./domain/token-count.js";
import {
    POLICY_GROUPS,
    mergeModelPolicies,
    normalizePolicyOverrides,
    type PolicyField,
    type PolicyOverrides,
} from "./domain/settings-catalog.js";
function fieldSchema(field: PolicyField): Schemastery {
    if (field.type === "tokens") {
        const schema: Schemastery = z.transform(
            z.union([z.number(), z.string()]),
            (value: unknown) => {
                const tokens = parseTokenCount(value);
                if (
                    (field.min !== undefined && tokens < field.min) ||
                    (field.max !== undefined && tokens > field.max)
                )
                    throw new Error("Invalid token count: " + field.key);
                return tokens;
            },
            true,
        );
        return schema;
    }
    const schema: Schemastery =
        field.type === "boolean"
            ? z.boolean()
            : field.type === "enum"
              ? z.union(field.choices!.map((choice) => choice.value))
              : field.type === "integer"
                ? z.number().step(1)
                : z.number();
    if (field.min !== undefined) schema.min(field.min);
    if (field.max !== undefined) schema.max(field.max);
    return schema;
}
function groups() {
    return Object.fromEntries(
        POLICY_GROUPS.map((group) => {
            const fields: Record<string, Schemastery> = Object.fromEntries(
                group.fields.map((field) => [field.key, fieldSchema(field)]),
            );
            if (group.key === "compaction")
                fields.modelPolicies = z
                    .array(
                        z.object({
                            provider: z.string().min(1).required(),
                            model: z.string().min(1).required(),
                            ...Object.fromEntries(
                                group.fields
                                    .filter((field) => field.perModel)
                                    .map((field) => [field.key, fieldSchema(field)]),
                            ),
                        }),
                    )
                    .max(128);
            if (fields.modelPolicies) delete fields.modelPolicies.meta.default;
            return [group.key, z.object(fields).default({})];
        }),
    );
}
const validateKeys = z.transform(
    z.any(),
    (value: unknown) => {
        normalizePolicyOverrides(value);
        return {};
    },
    true,
);
// Both configuration owners validate the same sparse policy fields.
export const policySchema: Schemastery<any, PolicyOverrides, "defined"> = z
    .transform(z.intersect([validateKeys, z.object(groups())]), normalizePolicyOverrides, true)
    .default({});

export function strictConfig(fields: Record<string, Schemastery>): Schemastery {
    const validate = (input: unknown) => {
        if (input === undefined) return;
        if (input === null || typeof input !== "object" || Array.isArray(input))
            throw new Error("Expected fold configuration object");
        for (const key of Object.keys(input))
            if (!Object.hasOwn(fields, key))
                throw new Error("Unknown fold configuration field: " + key);
    };
    // Preserve the object topology used by the Loader to discover volatile fields.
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

export function mergePolicy(
    common: PolicyOverrides | undefined,
    preset: PolicyOverrides,
): PolicyOverrides {
    const modelPolicies = mergeModelPolicies(common?.compaction.modelPolicies, preset.compaction.modelPolicies);
    return structuredClone({
        compaction: {
            ...common?.compaction,
            ...preset.compaction,
            ...(modelPolicies === undefined ? {} : { modelPolicies }),
        },
        summary: { ...common?.summary, ...preset.summary },
        scheduling: { ...common?.scheduling, ...preset.scheduling },
        reminders: { ...common?.reminders, ...preset.reminders },
    });
}

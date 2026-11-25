import { createHash } from "node:crypto";
import type { Context, Volatile } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { resolveSummaryModels, type SummaryModel } from "../domain/summary-models.js";
import { normalizePolicyOverrides, type PolicyOverrides } from "../domain/settings-catalog.js";
import { canEditPresetYaml } from "./preset-yaml.js";

type RecordValue = Record<string, unknown>;
interface ConfigEntry {
    readonly disabled: boolean;
    options: { id: string; name: string; config?: RecordValue };
}
// The Host is responsible for locking, persisting, and reconciling the profile patch.
interface ConfigEditor {
    readonly documentPath: string;
    entries(): ConfigEntry[];
    edit(entry: ConfigEntry, change: (current: RecordValue) => RecordValue): Promise<void>;
}

declare module "@deepseek-ai/cordis" {
    interface Context {
        foldContextSettings: FoldContextSettings;
        configEditor: ConfigEditor;
    }
}

function record(value: unknown): value is RecordValue {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

const presetModule = "@deepseek-ai/dsh-agent-preset";
const engineModule = "dsh-fold-context";

function foldRows(plugins: unknown, path: number[] = []): { row: RecordValue; path: number[] }[] {
    if (!Array.isArray(plugins)) return [];
    return plugins.flatMap((row, index) => {
        if (!record(row)) return [];
        const { disabled } = row;
        // Keep conditionally mounted entries in the native profile editor.
        if (disabled != null && disabled !== false) return [];
        const childPath = [...path, index];
        if (row.name === engineModule) return [{ row, path: childPath }];
        if (row.group === true) return foldRows(row.config, childPath);
        return [];
    });
}

function presetTarget(entry: ConfigEntry, config: RecordValue, id: string) {
    if (config.id !== id) return null;
    const matches = foldRows(config.plugins);
    if (matches.length !== 1) return null;
    const { row, path } = matches[0]!;
    // Expressions and malformed policies belong in the native profile editor.
    if (row.config !== undefined && (!record(row.config) || Object.hasOwn(row.config, "__jsExpr")))
        return null;
    let policy: PolicyOverrides;
    try {
        policy = normalizePolicyOverrides(
            (row.config as RecordValue | undefined)?.policy ?? undefined,
        );
    } catch {
        return null;
    }
    const revision = createHash("sha256")
        .update(JSON.stringify([entry.options.id, path, row.id, policy]))
        .digest("hex");
    return { path, policy, revision };
}

function replacePolicy(plugins: unknown[], [index, ...rest]: number[], policy: PolicyOverrides) {
    const next = [...plugins];
    const row = next[index!] as RecordValue;
    next[index!] = {
        ...row,
        config: rest.length
            ? replacePolicy(row.config as unknown[], rest, policy)
            : { ...(row.config as RecordValue | undefined), policy },
    };
    return next;
}

/** Profile-level Fold configuration shared by preset-scoped engines. */
export class FoldContextSettings extends TypertRemoteService {
    constructor(
        ctx: Context,
        private readonly models: Volatile<SummaryModel[]>,
        private readonly common: Volatile<PolicyOverrides>,
    ) {
        super(ctx, "foldContextSettings");
    }

    current(): SummaryModel[] {
        return resolveSummaryModels(this.models.get());
    }

    policies(): PolicyOverrides {
        return normalizePolicyOverrides(this.common.get());
    }

    private declaration(editor: ConfigEditor, id: string): ConfigEntry | undefined {
        if (typeof id !== "string" || !id.trim()) return undefined;
        const matches = editor
            .entries()
            .filter(
                (entry) =>
                    entry.options.name === presetModule &&
                    entry.options.config?.id === id &&
                    !entry.disabled,
            );
        return matches.length === 1 ? matches[0] : undefined;
    }

    @Remote("presetPolicy")
    presetPolicy(
        id: string,
    ): { policy: PolicyOverrides; revision: string; yamlReadOnly?: true } | null {
        const editor = this.ctx.get("configEditor");
        const entry = editor && this.declaration(editor, id);
        if (!editor || !entry) return null;
        const target = presetTarget(entry, entry.options.config ?? {}, id);
        if (!target) return null;
        const { policy, revision } = target;
        return canEditPresetYaml(editor.documentPath, entry.options.id)
            ? { policy, revision }
            : { policy, revision, yamlReadOnly: true };
    }

    @Remote("savePresetPolicy")
    async savePresetPolicy(
        id: string,
        policy: PolicyOverrides,
        revision: string,
    ): Promise<{ saved: true }> {
        const editor = this.ctx.get("configEditor");
        const entry = editor && this.declaration(editor, id);
        if (!editor || !entry)
            throw new Error("Fold policy is unavailable for the selected preset");
        if (!record(policy)) throw new Error("Expected a Fold policy object");
        const next = normalizePolicyOverrides(policy);
        await editor.edit(entry, (current) => {
            const target = presetTarget(entry, current, id);
            if (!target || target.revision !== revision)
                throw new Error(
                    "Fold policy changed since it was loaded. Reload the preset and retry.",
                );
            if (!canEditPresetYaml(editor.documentPath, entry.options.id))
                throw new Error(
                    "This preset must be edited in the profile YAML to preserve its YAML references.",
                );
            return {
                ...current,
                plugins: replacePolicy(current.plugins as unknown[], target.path, next),
            };
        });
        return { saved: true };
    }
}

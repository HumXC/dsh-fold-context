import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { Context, Volatile } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { resolveSummaryModels, type SummaryModel } from "../domain/summary-models.js";
import { normalizePolicyOverrides, type PolicyOverrides } from "../domain/settings-catalog.js";
import { canEditPresetYaml } from "./preset-yaml.js";
import {
    changeCompression,
    changeRow,
    foldModule,
    presetCompression,
    record,
    staticDisabled,
    type CompressionMode,
    type PresetRow as RecordValue,
} from "./preset-compression.js";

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

const presetModule = "@deepseek-ai/dsh-agent-preset";

function foldRows(plugins: unknown, path: number[] = []): { row: RecordValue; path: number[] }[] {
    if (!Array.isArray(plugins)) return [];
    return plugins.flatMap((row, index) => {
        if (!record(row) || staticDisabled(row) !== false) return [];
        const childPath = [...path, index];
        if (row.name === foldModule) return [{ row, path: childPath }];
        return row.group === true ? foldRows(row.config, childPath) : [];
    });
}

function presetTarget(entry: ConfigEntry, config: RecordValue, id: string) {
    if (config.id !== id || !Array.isArray(config.plugins)) return null;
    // The entire composition determines whether adding or switching providers is safe.
    let revision: string;
    try {
        revision = createHash("sha256")
            .update(JSON.stringify([entry.options.id, config]))
            .digest("hex");
    } catch {
        return null;
    }
    const plugins = config.plugins as unknown[];
    const compression = presetCompression(plugins);
    const matches = compression ? [] : foldRows(plugins);
    if (!compression && matches.length !== 1) return null;
    const row = compression ? compression.fold : matches[0]?.row;
    if (row?.config !== undefined && (!record(row.config) || Object.hasOwn(row.config, "__jsExpr")))
        return null;
    let policy: PolicyOverrides;
    try {
        policy = normalizePolicyOverrides(
            (row?.config as RecordValue | undefined)?.policy ?? undefined,
        );
    } catch {
        return null;
    }
    return { plugins, compression, policy, revision, path: matches[0]?.path };
}

type PresetPolicySnapshot = {
    policy: PolicyOverrides;
    revision: string;
    compression: { mode: CompressionMode; modes: CompressionMode[]; hasFold: boolean } | null;
    yamlReadOnly?: true;
};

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
    presetPolicy(id: string): PresetPolicySnapshot | null {
        const editor = this.ctx.get("configEditor");
        const entry = editor && this.declaration(editor, id);
        if (!editor || !entry) return null;
        const target = presetTarget(entry, entry.options.config ?? {}, id);
        if (!target) return null;
        const { policy, revision, compression } = target;
        return {
            policy,
            revision,
            compression: compression && {
                mode: compression.mode,
                modes: compression.modes,
                hasFold: compression.fold !== undefined,
            },
            ...(!canEditPresetYaml(editor.documentPath, entry.options.id) && {
                yamlReadOnly: true,
            }),
        };
    }

    @Remote("savePresetPolicy")
    async savePresetPolicy(
        id: string,
        policy: PolicyOverrides,
        revision: string,
        mode?: CompressionMode,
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
            const { compression } = target;
            let { plugins } = target;
            if (mode !== undefined) {
                if (!compression?.modes.includes(mode))
                    throw new Error(
                        "This preset's compression configuration must be edited in the profile YAML.",
                    );
                plugins = changeCompression(plugins, compression, mode);
            }
            if (!isDeepStrictEqual(next, target.policy)) {
                const planned = compression && presetCompression(plugins);
                const index =
                    planned?.group && (planned.group.row.config as unknown[]).indexOf(planned.fold);
                const path =
                    planned?.group && index !== undefined && index >= 0
                        ? [...planned.group.path, index]
                        : target.path;
                if (!path) throw new Error("Enable Fold compression before saving its policy.");
                plugins = changeRow(plugins, path, (row) => ({
                    ...row,
                    config: { ...(row.config as RecordValue | undefined), policy: next },
                }));
            }
            return { ...current, plugins };
        });
        return { saved: true };
    }
}

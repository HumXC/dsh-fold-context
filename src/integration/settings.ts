import { createHash } from "node:crypto";
import type { Context, Volatile } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { resolveSummaryModels, type SummaryModel } from "../domain/summary-models.js";
import { normalizePolicyOverrides, type PolicyOverrides } from "../domain/settings-catalog.js";
import { canEditPresetYaml } from "./preset-yaml.js";
import {
    DEFAULT_SUMMARY_PROMPT_ID,
    summaryPromptIdSchema,
    summaryPromptsSchema,
    type SummaryPrompt,
} from "../domain/summary-prompts.js";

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

function foldRows(
    plugins: unknown,
    path: number[] = [],
    includeInactive = false,
): { row: RecordValue; path: number[] }[] {
    if (!Array.isArray(plugins)) return [];
    return plugins.flatMap((row, index) => {
        if (!record(row)) return [];
        const { disabled } = row;
        // Keep conditionally mounted entries in the native profile editor.
        if (!includeInactive && disabled != null && disabled !== false) return [];
        const childPath = [...path, index];
        if (row.name === engineModule) return [{ row, path: childPath }];
        if (row.group === true) return foldRows(row.config, childPath, includeInactive);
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
    const local = row.config as RecordValue | undefined;
    let policy: PolicyOverrides;
    let promptId: string;
    try {
        promptId = summaryPromptIdSchema.parse(local?.summaryPromptId ?? DEFAULT_SUMMARY_PROMPT_ID);
        policy = normalizePolicyOverrides(
            (row.config as RecordValue | undefined)?.policy ?? undefined,
        );
    } catch {
        return null;
    }
    const revision = createHash("sha256")
        .update(JSON.stringify([entry.options.id, path, row.id, policy, promptId]))
        .digest("hex");
    return { path, policy, promptId, revision };
}

function replaceFoldConfig(plugins: unknown[], [index, ...rest]: number[], changes: RecordValue) {
    const next = [...plugins];
    const row = next[index!] as RecordValue;
    next[index!] = {
        ...row,
        config: rest.length
            ? replaceFoldConfig(row.config as unknown[], rest, changes)
            : { ...(row.config as RecordValue | undefined), ...changes },
    };
    return next;
}

function promptReferences(editor: ConfigEditor) {
    const references: { promptId: string; id: string; name: string }[] = [];
    const unknownPresets = new Set<string>();
    for (const { options } of editor.entries()) {
        if (options.name !== presetModule) continue;
        const config = options.config;
        const id = typeof config?.id === "string" ? config.id : options.id;
        const name = typeof config?.name === "string" ? config.name : id;
        const ids = new Set<string>();
        const unknown = () => unknownPresets.add(name);
        const scan = (plugins: unknown) => {
            if (!Array.isArray(plugins)) {
                if (plugins !== undefined) unknown();
                return;
            }
            for (const row of plugins) {
                if (!record(row) || Object.hasOwn(row, "__jsExpr") || typeof row.name !== "string") {
                    unknown();
                } else if (row.name === engineModule) {
                    if (row.config == null) continue;
                    if (!record(row.config) || Object.hasOwn(row.config, "__jsExpr")) {
                        unknown();
                    } else if (typeof row.config.summaryPromptId === "string") {
                        ids.add(row.config.summaryPromptId);
                    } else if (row.config.summaryPromptId != null) {
                        unknown();
                    }
                } else if (row.name === "cordis:include" || row.name.endsWith("/cordis-plugin-include")) {
                    unknown();
                } else if (row.group === true || row.name === "cordis:group") {
                    scan(row.config);
                } else if (row.group != null && typeof row.group !== "boolean") {
                    unknown();
                }
            }
        };
        if (config && Object.hasOwn(config, "__jsExpr")) unknown();
        else scan(config?.plugins);
        for (const promptId of ids) references.push({ promptId, id, name });
    }
    return { references, unknownPresets: [...unknownPresets] };
}

const catalogRevision = (prompts: SummaryPrompt[]) =>
    createHash("sha256").update(JSON.stringify(prompts)).digest("hex");

/** Profile-level Fold configuration shared by preset-scoped engines. */
export class FoldContextSettings extends TypertRemoteService {
    constructor(
        ctx: Context,
        private readonly models: Volatile<SummaryModel[]>,
        private readonly common: Volatile<PolicyOverrides>,
        private readonly readPromptCatalog: () => SummaryPrompt[],
    ) {
        super(ctx, "foldContextSettings");
    }

    current(): SummaryModel[] {
        return resolveSummaryModels(this.models.get());
    }

    policies(): PolicyOverrides {
        return normalizePolicyOverrides(this.common.get());
    }

    prompts(): SummaryPrompt[] {
        return summaryPromptsSchema.parse(this.readPromptCatalog());
    }

    @Remote("summaryPrompts")
    summaryPrompts() {
        const editor = this.ctx.get("configEditor");
        return this.catalogSnapshot(this.prompts(), editor);
    }

    private catalogSnapshot(prompts: SummaryPrompt[], editor?: ConfigEditor) {
        const entry = editor && this.catalogEntry(editor);
        return {
            prompts,
            revision: catalogRevision(prompts),
            writable: !!editor && !!entry &&
                summaryPromptsSchema.safeParse(entry.options.config?.summaryPrompts ?? []).success &&
                canEditPresetYaml(editor.documentPath, entry.options.id),
            ...(editor ? promptReferences(editor) : { references: [], unknownPresets: [] }),
        };
    }

    private catalogEntry(editor: ConfigEditor) {
        const matches = editor
            .entries()
            .filter(
                ({ options, disabled }) => !disabled && options.name === "dsh-fold-context/backend",
            );
        return matches.length === 1 ? matches[0] : undefined;
    }

    @Remote("saveSummaryPrompts")
    async saveSummaryPrompts(prompts: SummaryPrompt[], revision: string) {
        const editor = this.ctx.get("configEditor");
        const entry = editor && this.catalogEntry(editor);
        if (!editor || !entry) throw new Error("The Fold prompt catalog is unavailable");
        const next = summaryPromptsSchema.parse(prompts);
        const ids = new Set(next.map(({ id }) => id));
        await editor.edit(entry, (current) => {
            if (!canEditPresetYaml(editor.documentPath, entry.options.id))
                throw new Error(
                    "Edit the catalog in profile YAML to preserve its YAML references.",
                );
            const parsed = summaryPromptsSchema.safeParse(current.summaryPrompts ?? []);
            if (!parsed.success) throw new Error("Edit the expression-backed catalog in profile YAML.");
            const previous = parsed.data;
            if (catalogRevision(previous) !== revision)
                throw new Error("The Fold prompt catalog changed. Reload it before saving.");
            const removed = new Set(previous.filter(({ id }) => !ids.has(id)).map(({ id }) => id));
            const { references, unknownPresets } = promptReferences(editor);
            const used = references.filter(({ promptId }) => removed.has(promptId));
            if (removed.size && unknownPresets.length)
                throw new Error(`Cannot verify prompt references for: ${unknownPresets.join(", ")}`);
            if (used.length)
                throw new Error(
                    `Prompts are still in use by: ${used.map(({ name }) => name).join(", ")}`,
                );
            return { ...current, summaryPrompts: next };
        });
        // The ordinary config field can replace this service during reconciliation.
        return this.catalogSnapshot(next, editor);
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
    ): { policy: PolicyOverrides; promptId: string; revision: string; yamlReadOnly?: true } | null {
        const editor = this.ctx.get("configEditor");
        const entry = editor && this.declaration(editor, id);
        if (!editor || !entry) return null;
        const target = presetTarget(entry, entry.options.config ?? {}, id);
        if (!target) return null;
        const { policy, promptId, revision } = target;
        return canEditPresetYaml(editor.documentPath, entry.options.id)
            ? { policy, promptId, revision }
            : { policy, promptId, revision, yamlReadOnly: true };
    }

    @Remote("savePresetPolicy")
    async savePresetPolicy(
        id: string,
        policy: PolicyOverrides,
        revision: string,
        promptId?: string,
    ): Promise<{ saved: true }> {
        const editor = this.ctx.get("configEditor");
        const entry = editor && this.declaration(editor, id);
        if (!editor || !entry)
            throw new Error("Fold policy is unavailable for the selected preset");
        if (!record(policy)) throw new Error("Expected a Fold policy object");
        const next = normalizePolicyOverrides(policy);
        const selected = promptId === undefined ? undefined : summaryPromptIdSchema.parse(promptId);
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
            const changes: RecordValue = { policy: next };
            if (selected !== undefined && selected !== target.promptId) {
                if (
                    selected !== DEFAULT_SUMMARY_PROMPT_ID &&
                    !this.prompts().some(({ id }) => id === selected)
                )
                    throw new Error(
                        "The selected summary prompt no longer exists. Reload and choose another prompt.",
                    );
                changes.summaryPromptId = selected;
            }
            return {
                ...current,
                plugins: replaceFoldConfig(current.plugins as unknown[], target.path, changes),
            };
        });
        return { saved: true };
    }
}

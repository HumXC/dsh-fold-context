import type { Context, Volatile } from "@deepseek-ai/cordis";
import { Remote, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import "@deepseek-ai/dsh-session-query";
import { SessionId } from "@deepseek-ai/dsh-session";
import { sessionSavingsReport, type SavingsReport } from "./session-savings.js";
import type { SummaryRoute } from "../domain/summary-models.js";
import {
    normalizeModelProfiles,
    normalizeProfileSettings,
    resolveProfileForRoute,
    type FoldBackendSettings,
    type ModelProfile,
    type ProfileSettings,
    type ResolvedModelProfile,
} from "../domain/settings-catalog.js";
import {
    resolveSummaryPrompt,
    summaryPromptsSchema,
    type SummaryPrompt,
} from "../domain/summary-prompts.js";
import {
    PRESET_MODULE,
    inspectPresetPlugins,
    presetSwitchRevision,
    togglePresetCompaction,
    type PresetSwitchItem,
    type PresetSwitchesSnapshot,
    type RecordValue,
} from "../domain/preset-switches.js";
import { presetYamlGuard } from "./preset-yaml.js";

interface ConfigEntry {
    readonly disabled?: boolean;
    options: { id: string; name: string; config?: RecordValue };
}

interface ConfigEditorLike {
    readonly documentPath: string;
    entries(): ConfigEntry[];
    edit(
        entry: ConfigEntry,
        change: (current: RecordValue, inherited: RecordValue) => RecordValue,
    ): Promise<void>;
}

interface AgentPresetRowLike {
    readonly id: string;
    readonly name?: string;
    readonly description?: string;
    readonly order?: number;
}

interface AgentPresetRegistryLike {
    readonly defaultId?: string;
    list(): Promise<readonly AgentPresetRowLike[]>;
}

declare module "@deepseek-ai/cordis" {
    interface Context {
        foldContextSettings: FoldContextSettings;
        configEditor?: ConfigEditorLike;
        profileContext?: { readonly home: string };
        agentPresets?: AgentPresetRegistryLike;
    }
}

function isRecord(value: unknown): value is RecordValue {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Profile-level model-centric Fold configuration shared by mounted engines. */
export class FoldContextSettings extends TypertRemoteService {
    constructor(
        ctx: Context,
        private readonly defaultsRef: Volatile<ProfileSettings>,
        private readonly modelsRef: Volatile<ModelProfile[]>,
        private readonly promptsRef: Volatile<SummaryPrompt[]>,
    ) {
        super(ctx, "foldContextSettings");
    }

    snapshot(): FoldBackendSettings {
        return {
            defaults: normalizeProfileSettings(this.defaultsRef.get(), "defaults"),
            models: normalizeModelProfiles(this.modelsRef.get()),
            prompts: summaryPromptsSchema.parse(this.promptsRef.get() ?? []),
        };
    }

    resolveForRoute(route?: SummaryRoute): ResolvedModelProfile {
        return resolveProfileForRoute(this.snapshot(), route);
    }

    promptBody(promptId: string): string {
        return resolveSummaryPrompt(promptId, this.snapshot().prompts);
    }

    private presetEntriesById(editor: ConfigEditorLike): Map<string, ConfigEntry[]> {
        const grouped = new Map<string, ConfigEntry[]>();
        for (const entry of editor.entries()) {
            if (entry.disabled || entry.options.name !== PRESET_MODULE) continue;
            const cfg = entry.options.config;
            const presetId = isRecord(cfg) && typeof cfg.id === "string" ? cfg.id : undefined;
            if (!presetId) continue;
            const bucket = grouped.get(presetId);
            if (bucket) bucket.push(entry);
            else grouped.set(presetId, [entry]);
        }
        return grouped;
    }

    @Remote("presetSwitches")
    async presetSwitches(): Promise<PresetSwitchesSnapshot> {
        const editor = this.ctx.get("configEditor") as ConfigEditorLike | undefined;
        const registry = this.ctx.get("agentPresets") as AgentPresetRegistryLike | undefined;
        const roster = registry ? await registry.list() : [];
        const defaultId = registry?.defaultId;

        if (!editor) {
            return {
                available: false,
                presets: roster.map((row) => ({
                    id: row.id,
                    name: row.name?.trim() || row.id,
                    ...(row.description ? { description: row.description } : {}),
                    isDefault: row.id === defaultId,
                    enabled: false,
                    state: "unreadable",
                    engineName: null,
                    editable: false,
                    readOnlyReason: "editor_unavailable",
                    revision: null,
                })),
            };
        }

        const canEdit = presetYamlGuard(editor.documentPath, this.ctx.get("profileContext")?.home);
        const byId = this.presetEntriesById(editor);
        const rosterById = new Map(roster.map((row) => [row.id, row]));
        const orderedIds: string[] = [];
        for (const row of roster) {
            if (!orderedIds.includes(row.id)) orderedIds.push(row.id);
        }
        for (const id of byId.keys()) {
            if (!orderedIds.includes(id)) orderedIds.push(id);
        }

        const presets: PresetSwitchItem[] = orderedIds.map((id) => {
            const meta = rosterById.get(id);
            const matches = byId.get(id) ?? [];
            const fallbackName =
                matches.length === 1 && typeof matches[0]!.options.config?.name === "string"
                    ? (matches[0]!.options.config.name as string).trim()
                    : "";
            const name = meta?.name?.trim() || fallbackName || id;
            const description =
                meta?.description ||
                (matches.length === 1 && typeof matches[0]!.options.config?.description === "string"
                    ? (matches[0]!.options.config.description as string)
                    : undefined);
            const isDefault = id === defaultId;

            if (matches.length !== 1) {
                return {
                    id,
                    name,
                    ...(description ? { description } : {}),
                    isDefault,
                    enabled: false,
                    state: "unreadable",
                    engineName: null,
                    editable: false,
                    readOnlyReason: "ambiguous_entry",
                    revision: null,
                };
            }

            const entry = matches[0]!;
            const cfg = isRecord(entry.options.config) ? entry.options.config : {};
            const inspection = inspectPresetPlugins(cfg.plugins);
            const yamlSafe = canEdit(entry.options.id);
            const editable = inspection.editable && yamlSafe;
            const readOnlyReason = !inspection.editable
                ? inspection.readOnlyReason
                : !yamlSafe
                  ? "yaml_references"
                  : null;
            return {
                id,
                name,
                ...(description ? { description } : {}),
                isDefault,
                enabled: inspection.enabled,
                state: inspection.state,
                engineName: inspection.engineName,
                editable,
                readOnlyReason,
                revision: presetSwitchRevision(entry.options.id, cfg),
            };
        });

        return { available: true, presets };
    }

    @Remote("setPresetEnabled")
    async setPresetEnabled(
        presetId: string,
        enabled: boolean,
        revision: string,
    ): Promise<PresetSwitchesSnapshot> {
        if (typeof presetId !== "string" || !presetId.trim()) {
            throw new Error("Invalid preset ID");
        }
        if (typeof enabled !== "boolean") {
            throw new Error("Expected boolean enabled flag");
        }
        if (typeof revision !== "string" || !revision.trim()) {
            throw new Error("Expected preset revision");
        }
        const editor = this.ctx.get("configEditor") as ConfigEditorLike | undefined;
        if (!editor) {
            throw new Error("Preset editor is unavailable in this runtime");
        }
        const matches = this.presetEntriesById(editor).get(presetId) ?? [];
        if (matches.length !== 1) {
            throw new Error(`Preset "${presetId}" is unavailable or ambiguous`);
        }
        const entry = matches[0]!;
        await editor.edit(entry, (current, inherited) => {
            const canEdit = presetYamlGuard(
                editor.documentPath,
                this.ctx.get("profileContext")?.home,
            );
            if (!canEdit(entry.options.id)) {
                throw new Error(
                    "This preset must be edited in YAML to preserve its YAML references.",
                );
            }
            const currentRevision = presetSwitchRevision(entry.options.id, current);
            if (currentRevision !== revision) {
                throw new Error(
                    "Preset configuration changed since it was loaded. Reload presets and retry.",
                );
            }
            return togglePresetCompaction(current, inherited, enabled);
        });
        return this.presetSwitches();
    }

    @Remote("sessionSavings")
    async sessionSavings(
        sessionId: string,
        includeSubagents?: boolean,
    ): Promise<SavingsReport | null> {
        if (typeof sessionId !== "string" || !sessionId.trim()) return null;
        if (includeSubagents !== undefined && typeof includeSubagents !== "boolean") {
            throw new TypeError("Expected a boolean includeSubagents");
        }
        const sessionQuery = this.ctx.get("sessionQuery");
        if (!sessionQuery || typeof sessionQuery.observeSession !== "function") return null;
        return sessionSavingsReport(
            sessionQuery,
            SessionId(sessionId),
            includeSubagents === true,
            this.snapshot(),
        );
    }
}

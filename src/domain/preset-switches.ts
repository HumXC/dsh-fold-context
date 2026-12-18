import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

export const PRESET_MODULE = "@deepseek-ai/dsh-agent-preset";
export const FOLD_ENGINE_MODULE = "dsh-fold-context";
export const BASIC_COMPACTION_MODULE = "@deepseek-ai/dsh-compaction-basic";
export const COMMAND_COMPACT_MODULE = "@deepseek-ai/dsh-command-compact";

const KNOWN_COMPACTION_COMPANIONS = new Set([
    FOLD_ENGINE_MODULE,
    BASIC_COMPACTION_MODULE,
    COMMAND_COMPACT_MODULE,
    "@deepseek-ai/dsh-compaction-tool-result-pruner",
    "@deepseek-ai/dsh-compaction-image-offload",
]);

export type RecordValue = Record<string, unknown>;

export type PresetCompactionState = "fold" | "basic" | "none" | "other" | "unreadable";

export type PresetReadOnlyReason =
    | "yaml_references"
    | "expression_or_include"
    | "other_engine"
    | "ambiguous_entry"
    | "editor_unavailable";

export interface PresetSwitchItem {
    readonly id: string;
    readonly name: string;
    readonly description?: string;
    readonly isDefault: boolean;
    readonly enabled: boolean;
    readonly state: PresetCompactionState;
    readonly engineName: string | null;
    readonly editable: boolean;
    readonly readOnlyReason: PresetReadOnlyReason | null;
    readonly revision: string | null;
}

export interface PresetSwitchesSnapshot {
    readonly available: boolean;
    readonly presets: readonly PresetSwitchItem[];
}

interface PluginLocation {
    readonly path: readonly number[];
    readonly row: RecordValue;
    readonly next?: unknown;
}

type EditTarget =
    | { kind: "append" }
    | { kind: "insert"; group: PluginLocation }
    | { kind: "replace"; engine: PluginLocation; group: PluginLocation | null };

type PresetInspection =
    | {
          state: "unreadable" | "other";
          enabled: false;
          engineName: string | null;
          editable: false;
          readOnlyReason: PresetReadOnlyReason;
      }
    | {
          state: "basic" | "fold" | "none";
          enabled: boolean;
          engineName: string | null;
          editable: true;
          readOnlyReason: null;
          target: EditTarget;
      };

interface Inventory {
    readonly ids: Set<string>;
    readonly groups: PluginLocation[];
    readonly engines: PluginLocation[];
    readonly other: string[];
}

const FOLD_ID = "fold-context";
const BASIC_ID = "compaction-basic";
// ConfigEditor replaces the whole plugins list. The Fold ID records which rows we added
// so removing an override never resurrects a Basic engine omitted by the user.
const PAIRED_FOLD_ID = "fold-context-with-basic";
const INSERTED_FOLD_ID = "fold-context-inserted";
const NEW_GROUP_FOLD_ID = "fold-context-new-group";
const NEW_PLUGINS_FOLD_ID = "fold-context-new-plugins";

function isRecord(value: unknown): value is RecordValue {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isJsExpr(value: unknown): boolean {
    return isRecord(value) && Object.hasOwn(value, "__jsExpr");
}

function isGroupRow(row: RecordValue): boolean {
    return row.group === true || row.name === "cordis:group";
}

function isIncludeRow(row: RecordValue): boolean {
    return (
        typeof row.name === "string" &&
        (row.name === "cordis:include" || row.name.endsWith("/cordis-plugin-include"))
    );
}

function isCompactionGroup(row: RecordValue): boolean {
    if (!isGroupRow(row)) return false;
    if (row.id === "compaction") return true;
    return isRecord(row.isolate) && row.isolate.compaction === true;
}

function looksLikeOtherCompactionEngine(name: string, insideCompactionGroup: boolean): boolean {
    if (KNOWN_COMPACTION_COMPANIONS.has(name)) return false;
    if (name.toLowerCase().includes("compaction")) return true;
    if (!insideCompactionGroup) return false;
    // Unknown non-companion plugins inside an isolated compaction group may provide compaction.
    return !name.startsWith("@deepseek-ai/dsh-command-");
}

function scanPlugins(
    rows: readonly unknown[],
    parent: readonly number[],
    inGroup: boolean,
    conditional: boolean,
    inventory: Inventory,
): "expression_or_include" | "ambiguous_entry" | null {
    for (const [index, row] of rows.entries()) {
        if (!isRecord(row) || isJsExpr(row) || isIncludeRow(row) || typeof row.name !== "string") {
            return "expression_or_include";
        }
        if (row.group !== undefined && typeof row.group !== "boolean")
            return "expression_or_include";
        if (typeof row.id === "string") {
            if (inventory.ids.has(row.id)) return "ambiguous_entry";
            inventory.ids.add(row.id);
        }
        if (row.disabled === true) continue;
        const dynamic = conditional || (row.disabled != null && row.disabled !== false);
        const path = [...parent, index];
        if (isGroupRow(row)) {
            const compaction = isCompactionGroup(row);
            if (compaction && dynamic) return "expression_or_include";
            if (compaction) inventory.groups.push({ path, row });
            if (!compaction && row.config === undefined) continue;
            if (!Array.isArray(row.config)) return "expression_or_include";
            const reason = scanPlugins(row.config, path, inGroup || compaction, dynamic, inventory);
            if (reason) return reason;
        } else if (row.name === FOLD_ENGINE_MODULE || row.name === BASIC_COMPACTION_MODULE) {
            if (dynamic) return "expression_or_include";
            inventory.engines.push({ path, row, next: rows[index + 1] });
        } else if (looksLikeOtherCompactionEngine(row.name, inGroup)) {
            if (dynamic) return "expression_or_include";
            inventory.other.push(row.name);
        }
    }
    return null;
}

function isParkedBasic(row: unknown): row is RecordValue {
    return isRecord(row) && row.name === BASIC_COMPACTION_MODULE && row.disabled === true;
}

function blocked(
    readOnlyReason: PresetReadOnlyReason,
    engineName: string | null = null,
): PresetInspection {
    return {
        state: readOnlyReason === "other_engine" ? "other" : "unreadable",
        enabled: false,
        engineName,
        editable: false,
        readOnlyReason,
    };
}

export function inspectPresetPlugins(plugins: unknown = []): PresetInspection {
    if (!Array.isArray(plugins)) return blocked("expression_or_include");
    const inventory: Inventory = { ids: new Set(), groups: [], engines: [], other: [] };
    const reason = scanPlugins(plugins, [], false, false, inventory);
    if (reason) return blocked(reason);
    const { ids, groups, engines, other } = inventory;
    if (other.length || engines.length > 1) {
        return blocked("other_engine", other[0] ?? engines.map(({ row }) => row.name).join(" + "));
    }
    const group = groups[0] ?? null;
    const engine = engines[0];
    if (
        groups.length > 1 ||
        (engine && group && !group.path.every((i, depth) => engine.path[depth] === i))
    ) {
        return blocked("ambiguous_entry");
    }
    const fold = engine?.row.name === FOLD_ENGINE_MODULE;
    const reserved = fold
        ? [BASIC_ID]
        : [FOLD_ID, PAIRED_FOLD_ID, INSERTED_FOLD_ID, NEW_GROUP_FOLD_ID, NEW_PLUGINS_FOLD_ID];
    if (!engine && !group) reserved.push("compaction", "command-compact");
    if (engine?.row.id === PAIRED_FOLD_ID) {
        if (!fold || !isParkedBasic(engine.next)) return blocked("ambiguous_entry");
    } else if (reserved.some((id) => ids.has(id) && engine?.row.id !== id)) {
        return blocked("ambiguous_entry");
    }
    return {
        state: engine ? (fold ? "fold" : "basic") : "none",
        enabled: fold,
        engineName: engine ? (fold ? FOLD_ENGINE_MODULE : BASIC_COMPACTION_MODULE) : null,
        editable: true,
        readOnlyReason: null,
        target: engine
            ? { kind: "replace", engine, group }
            : group
              ? { kind: "insert", group }
              : { kind: "append" },
    };
}

export function presetSwitchRevision(entryId: string, config: RecordValue): string {
    return createHash("sha256")
        .update(JSON.stringify([entryId, config]))
        .digest("hex");
}

function editRows(
    rows: unknown[],
    path: readonly number[],
    change: (siblings: unknown[], index: number) => void,
): void {
    const [index, ...rest] = path;
    if (index === undefined || index >= rows.length) throw new Error("Invalid preset path");
    if (!rest.length) return change(rows, index);
    const row = rows[index];
    if (!isRecord(row) || !Array.isArray(row.config)) throw new Error("Invalid preset group path");
    editRows(row.config, rest, change);
}

function buildStandardCompactionGroup(foldId: string): RecordValue {
    return {
        id: "compaction",
        name: "cordis:group",
        group: true,
        disabled: false,
        isolate: { compaction: true },
        config: [
            { id: foldId, name: FOLD_ENGINE_MODULE },
            { id: "command-compact", name: COMMAND_COMPACT_MODULE },
        ],
    };
}

function enableFold(
    plugins: unknown[],
    target: EditTarget,
    inheritedBasic: RecordValue | undefined,
    hadPlugins: boolean,
): void {
    const fold = { id: FOLD_ID, name: FOLD_ENGINE_MODULE };
    if (target.kind === "append") {
        const id = hadPlugins ? NEW_GROUP_FOLD_ID : NEW_PLUGINS_FOLD_ID;
        plugins.push(buildStandardCompactionGroup(id));
    } else if (target.kind === "insert") {
        const children = target.group.row.config;
        if (!Array.isArray(children)) throw new Error("Invalid compaction group");
        children.unshift({ ...fold, id: INSERTED_FOLD_ID });
    } else {
        const { row, path } = target.engine;
        editRows(plugins, path, (siblings, index) => {
            if (isDeepStrictEqual(row, inheritedBasic)) {
                siblings[index] = fold;
                return;
            }
            // Keep custom engine settings in the preset, including across host restarts.
            const active = {
                ...fold,
                id: PAIRED_FOLD_ID,
                ...("disabled" in row ? { disabled: row.disabled } : {}),
            };
            siblings.splice(index, 1, active, { ...row, disabled: true });
        });
    }
}

function restoreBasic(siblings: unknown[], index: number): void {
    const parked = siblings[index + 1];
    const active = siblings[index];
    if (!isRecord(active) || !isParkedBasic(parked)) {
        throw new Error("Cannot restore the paired Basic engine");
    }
    if ("disabled" in active) parked.disabled = active.disabled;
    else delete parked.disabled;
    siblings.splice(index, 2, parked);
}

function disableFold(
    current: RecordValue,
    plugins: unknown[],
    target: Extract<EditTarget, { kind: "replace" }>,
    inherited: RecordValue | undefined,
    base: PresetInspection | undefined,
): void {
    const { engine, group } = target;
    if (engine.row.id === PAIRED_FOLD_ID) {
        editRows(plugins, engine.path, restoreBasic);
        return;
    }
    const id = engine.row.id;
    const generated = id === NEW_GROUP_FOLD_ID || id === NEW_PLUGINS_FOLD_ID;
    if (base && (base.state === "none" || generated || id === INSERTED_FOLD_ID)) {
        // Keep a generated group if the user has since changed it.
        const removeGroup =
            generated && group && isDeepStrictEqual(group.row, buildStandardCompactionGroup(id));
        editRows(plugins, removeGroup ? group.path : engine.path, (rows, index) =>
            rows.splice(index, 1),
        );
        if (
            !plugins.length &&
            (id === NEW_PLUGINS_FOLD_ID || (!generated && inherited?.plugins === undefined))
        ) {
            delete current.plugins;
        }
        return;
    }
    const basic =
        base?.editable && base.state === "basic" && base.target.kind === "replace"
            ? structuredClone(base.target.engine.row)
            : { id: BASIC_ID, name: BASIC_COMPACTION_MODULE };
    editRows(plugins, engine.path, (siblings, index) => {
        siblings[index] = basic;
    });
}

export function togglePresetCompaction(
    currentConfig: RecordValue,
    inheritedConfig: RecordValue | undefined,
    enabled: boolean,
): RecordValue {
    const current = structuredClone(currentConfig);
    const inspection = inspectPresetPlugins(current.plugins);
    if (!inspection.editable) {
        throw new Error(
            inspection.readOnlyReason === "other_engine"
                ? `Preset uses another compaction configuration (${inspection.engineName ?? "unknown"})`
                : "Preset plugins cannot be safely edited automatically",
        );
    }
    if (enabled === inspection.enabled) return current;
    const plugins: unknown[] = Array.isArray(current.plugins) ? current.plugins : [];
    const base = inheritedConfig && inspectPresetPlugins(inheritedConfig.plugins);
    const hadPlugins = current.plugins !== undefined;
    current.plugins = plugins;
    if (enabled) {
        const basic =
            base?.state === "basic" && base.target.kind === "replace"
                ? base.target.engine.row
                : undefined;
        enableFold(plugins, inspection.target, basic, hadPlugins);
    } else if (inspection.target.kind === "replace") {
        disableFold(current, plugins, inspection.target, inheritedConfig, base);
    }
    const result = inspectPresetPlugins(current.plugins);
    if (!result.editable || result.enabled !== enabled)
        throw new Error("Unsafe preset engine transition");
    return current;
}

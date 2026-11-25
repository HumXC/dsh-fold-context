export type PresetRow = Record<string, unknown>;
export const foldModule = "dsh-fold-context";
const basicModule = "@deepseek-ai/dsh-compaction-basic";
const commandModule = "@deepseek-ai/dsh-command-compact";
const prunerModule = "@deepseek-ai/dsh-compaction-tool-result-pruner";
const members = new Set([foldModule, basicModule, commandModule, prunerModule]);

export type CompressionMode = "off" | "fold" | "basic";

export function record(value: unknown): value is PresetRow {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function staticDisabled(row: PresetRow): boolean | null {
    return row.disabled == null || row.disabled === false
        ? false
        : row.disabled === true
          ? true
          : null;
}

export function changeRow(
    plugins: unknown[],
    [index, ...rest]: number[],
    change: (row: PresetRow) => PresetRow,
): unknown[] {
    return plugins.map((row, i) => {
        if (i !== index) return row;
        const entry = row as PresetRow;
        return rest.length
            ? { ...entry, config: changeRow(entry.config as unknown[], rest, change) }
            : change(entry);
    });
}

/** Only manage compaction groups whose members and isolation are understood. */
export function presetCompression(plugins: unknown) {
    if (!Array.isArray(plugins)) return null;
    const groups: Array<{
        row: PresetRow;
        path: number[];
        engines: PresetRow[];
        mode: CompressionMode;
    }> = [];
    function scan(rows: unknown[], path: number[], ancestors: Set<unknown[]>): boolean {
        if (ancestors.has(rows)) return false;
        const next = new Set(ancestors).add(rows);
        return rows.every((row, index) => {
            if (!record(row) || typeof row.name !== "string") return false;
            const current = [...path, index];
            if (record(row.isolate) && Object.hasOwn(row.isolate, "compaction")) {
                if (
                    row.name !== "cordis:group" ||
                    row.group !== true ||
                    row.isolate.compaction !== true ||
                    Object.keys(row.isolate).some(
                        (key) => key !== "compaction" && key !== "toolResultPruner",
                    ) ||
                    path.length !== 0 ||
                    staticDisabled(row) === null ||
                    !Array.isArray(row.config)
                )
                    return false;
                if (
                    !row.config.every(
                        (child) =>
                            record(child) &&
                            typeof child.name === "string" &&
                            members.has(child.name) &&
                            child.group !== true &&
                            !child.isolate &&
                            staticDisabled(child) !== null,
                    )
                )
                    return false;
                const children = row.config as PresetRow[];
                if (new Set(children.map((child) => child.name)).size !== children.length)
                    return false;
                if (
                    children.some((child) => child.name === prunerModule) &&
                    row.isolate.toolResultPruner !== true
                )
                    return false;
                const engines = children.filter(
                    (child) => child.name === foldModule || child.name === basicModule,
                );
                const active = engines.filter((engine) => staticDisabled(engine) === false);
                if (
                    active.length > 1 ||
                    (!staticDisabled(row) &&
                        !active.length &&
                        children.some((child) => staticDisabled(child) === false))
                )
                    return false;
                const mode =
                    staticDisabled(row) || !active.length
                        ? "off"
                        : active[0]!.name === foldModule
                          ? "fold"
                          : "basic";
                groups.push({ row, path: current, engines, mode });
                return true;
            }
            if (
                members.has(row.name) ||
                /(?:compaction|fold-context|command-compact)/i.test(row.name) ||
                row.id === "compaction" ||
                row.name === "cordis:include"
            )
                return false;
            if (staticDisabled(row) === true) return true;
            return (
                row.group !== true ||
                (row.name === "cordis:group" &&
                    Array.isArray(row.config) &&
                    scan(row.config, current, next))
            );
        });
    }
    if (!scan(plugins, [], new Set()) || groups.length > 1) return null;
    const group = groups[0];
    const fold = group?.engines.find((row) => row.name === foldModule);
    const modes: CompressionMode[] = ["off", "fold"];
    if (group?.engines.some((row) => row.name === basicModule)) modes.push("basic");
    return { mode: group?.mode ?? "off", modes, group, fold } as const;
}

function setDisabled(row: PresetRow, disabled: boolean) {
    return Boolean(row.disabled) === disabled ? row : { ...row, disabled };
}

export function changeCompression(
    plugins: unknown[],
    target: NonNullable<ReturnType<typeof presetCompression>>,
    mode: CompressionMode,
) {
    if (mode === target.mode) return plugins;
    const group = target.group;
    if (!group) {
        return [
            ...plugins,
            {
                id: "compaction",
                name: "cordis:group",
                group: true,
                isolate: { compaction: true },
                config: [
                    { id: "fold-context", name: foldModule },
                    { id: "command-compact", name: commandModule },
                ],
            },
        ];
    }
    return changeRow(plugins, group.path, (row) => {
        if (mode === "off") return setDisabled(row, true);
        const children = row.config as PresetRow[];
        const engines = group.engines;
        const config = children.map((child) => {
            if (!engines.includes(child)) return child;
            return setDisabled(child, child.name !== (mode === "fold" ? foldModule : basicModule));
        });
        if (mode === "fold" && !target.fold) {
            const ids = new Set(children.map((child) => child.id));
            let id = "fold-context";
            for (let suffix = 2; ids.has(id); suffix++) id = `fold-context-${suffix}`;
            config.unshift({ id, name: foldModule });
        }
        return { ...setDisabled(row, false), config };
    });
}

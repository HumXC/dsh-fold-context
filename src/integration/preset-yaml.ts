import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isMap, isSeq, parseDocument, visit, type Alias, type Node } from "yaml";
import { PRESET_MODULE } from "../domain/preset-switches.js";

function readPatch(path: string) {
    let source: string;
    try {
        source = readFileSync(path, "utf8");
    } catch (error) {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
        throw new Error(`Unable to inspect preset patch ${path}`, { cause: error });
    }
    const document = parseDocument(source, {
        customTags: [
            { tag: "tag:yaml.org,2002:js", resolve: (value: string) => ({ __jsExpr: value }) },
        ],
    });
    if (document.errors.length || !isSeq(document.contents)) return { valid: false } as const;

    // ConfigEditor selects rows by their resolved values, but edits the original YAML nodes.
    let rows: unknown;
    try {
        rows = document.toJS();
    } catch (error) {
        if (error instanceof ReferenceError) return { valid: false } as const;
        throw new Error(`Unable to resolve preset patch ${path}`, { cause: error });
    }
    if (!Array.isArray(rows)) return { valid: false } as const;
    const overrides = new Map<string, number[]>();
    for (const [index, row] of rows.entries()) {
        if (!isPresetOverride(row)) continue;
        const indices = overrides.get(row.id) ?? [];
        indices.push(index);
        overrides.set(row.id, indices);
    }
    return { valid: true, document, items: document.contents.items, overrides } as const;
}

function isPresetOverride(row: unknown): row is { id: string } {
    return (
        typeof row === "object" &&
        row !== null &&
        "id" in row &&
        typeof row.id === "string" &&
        (!("insert" in row) || row.insert === undefined) &&
        (!("name" in row) || !row.name || row.name === PRESET_MODULE) &&
        Object.hasOwn(row, "config")
    );
}

/** ConfigEditor writes the home patch when it overrides a preset declared below it. */
export function presetYamlGuard(path: string, home?: string) {
    const profile = readPatch(path);
    const shared = home ? readPatch(join(home, "cordis.patch.yml")) : undefined;
    return (id: string): boolean => {
        if (shared && !shared.valid) return false;
        const target = shared?.overrides.has(id) ? shared : profile;
        return !target || (target.valid && safeReferences(target, id));
    };
}

type ParsedPatch = Extract<ReturnType<typeof readPatch>, { valid: true }>;

function safeReferences({ document, items, overrides }: ParsedPatch, id: string): boolean {
    const boundaries: Set<Node>[] = [];
    const collect = (root: Node) => {
        const nodes = new Set<Node>();
        visit(root, {
            Node: (_key, node) => {
                nodes.add(node);
            },
        });
        boundaries.push(nodes);
    };
    for (const index of overrides.get(id) ?? []) {
        const row = items[index];
        if (!isMap(row) || !row.has("config")) return false;
        const config = row.get("config", true);
        if (config) collect(config);
        if (row.items.length === 2 + Number(row.has("name"))) collect(row);
    }
    if (!boundaries.length) return true;

    const aliases: Alias[] = [];
    visit(document, {
        Alias: (_key, alias) => {
            aliases.push(alias);
        },
    });
    return aliases.every((alias) => {
        const target = alias.resolve(document);
        return target && boundaries.every((nodes) => nodes.has(alias) === nodes.has(target));
    });
}

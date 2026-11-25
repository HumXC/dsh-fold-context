import { readFileSync } from "node:fs";
import { isMap, isSeq, parseDocument, visit, type Alias, type Node } from "yaml";

/** ConfigEditor can replace the whole config or remove a redundant profile row. */
export function canEditPresetYaml(path: string, id: string): boolean {
    let source: string;
    try {
        source = readFileSync(path, "utf8");
    } catch (error) {
        return (error as NodeJS.ErrnoException).code === "ENOENT";
    }
    const document = parseDocument(source, {
        customTags: [{ tag: "tag:yaml.org,2002:js", resolve: (value: string) => value }],
    });
    if (document.errors.length || !isSeq(document.contents)) return false;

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
    for (const row of document.contents.items) {
        if (!isMap(row) || row.has("insert")) continue;
        const rowId: unknown = row.get("id");
        if (rowId !== id) continue;
        const config = row.get("config", true);
        if (config) collect(config);
        if (row.items.length === 1 + Number(row.has("name")) + Number(row.has("config")))
            collect(row);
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

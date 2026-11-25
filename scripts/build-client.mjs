import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Script } from "node:vm";

const root = fileURLToPath(new URL("../", import.meta.url));
const target = process.argv[2] ? resolve(process.argv[2]) : resolve(root, "lib/client.js");
const { POLICY_GROUPS, normalizePolicyOverrides } = await import(
    pathToFileURL(resolve(dirname(target), "domain/settings-catalog.js"))
);
const { parseTokenCount } = await import(
    pathToFileURL(resolve(dirname(target), "domain/token-count.js"))
);
const original = await readFile(resolve(root, "src/client.js"), "utf8");
const marker = "/*__FOLD_POLICY_SETTINGS__*/";
const releaseMarker = "/*__FOLD_RELEASE_VIEWS__*/";
if (original.split(marker).length !== 2)
    throw new Error("Expected one policy settings injection point");
if (original.split(releaseMarker).length !== 2)
    throw new Error("Expected one release views injection point");
const policyClient = (
    await Promise.all(
        ["client-policy.js", "client-scopes.js"].map((name) =>
            readFile(resolve(root, "src", name), "utf8"),
        ),
    )
).join("\n");
const releaseClient = await readFile(resolve(root, "src/client-release.js"), "utf8");
const source = original
    .replace(
        marker,
        () =>
            `const POLICY_GROUPS = ${JSON.stringify(POLICY_GROUPS)};\nconst parseTokenCount = ${parseTokenCount.toString()};\nconst normalizePolicyOverrides = ${normalizePolicyOverrides.toString()};\n${policyClient}`,
    )
    .replace(releaseMarker, () => releaseClient);
new Script(source, { filename: "dsh-fold-context/client.js" });
await mkdir(dirname(target), { recursive: true });
await writeFile(target, source);
console.log(`Built Client half: ${target}`);

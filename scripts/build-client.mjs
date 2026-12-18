import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Script } from "node:vm";

const root = fileURLToPath(new URL("../", import.meta.url));
const target = process.argv[2] ? resolve(process.argv[2]) : resolve(root, "lib/client.js");
const {
    DEFAULT_PROFILE,
    MAX_MODEL_PROFILES,
    MAX_EXTERNAL_SUMMARY_MODELS,
    normalizeProfileSettings,
    normalizeModelProfiles,
    findPromptReferences,
} = await import(pathToFileURL(resolve(dirname(target), "domain/settings-catalog.js")));
const { ATTENTION_LAMBDA_MAX } = await import(
    pathToFileURL(resolve(dirname(target), "domain/economics.js"))
);
const { parseTokenCount } = await import(
    pathToFileURL(resolve(dirname(target), "domain/token-count.js"))
);
const promptSettings = await import(
    pathToFileURL(resolve(dirname(target), "domain/summary-prompts.js"))
);
const promptConstants = Object.fromEntries(
    [
        "DEFAULT_SUMMARY_PROMPT_ID",
        "DEFAULT_SUMMARY_PROMPT",
        "MAX_SUMMARY_PROMPTS",
        "MAX_SUMMARY_PROMPT_NAME",
        "MAX_SUMMARY_PROMPT_BODY",
    ].map((name) => [name, promptSettings[name]]),
);
const original = await readFile(resolve(root, "src/client.js"), "utf8");
const marker = "/*__FOLD_POLICY_SETTINGS__*/";
const releaseMarker = "/*__FOLD_RELEASE_VIEWS__*/";
const savingsMarker = "/*__FOLD_SAVINGS_VIEW__*/";
if (original.split(marker).length !== 2)
    throw new Error("Expected one policy settings injection point");
if (original.split(releaseMarker).length !== 2)
    throw new Error("Expected one release views injection point");
if (original.split(savingsMarker).length !== 2)
    throw new Error("Expected one savings view injection point");
const policyClient = (
    await Promise.all(
        ["client-policy.js", "client-prompts.js", "client-presets.js", "client-settings.js"].map(
            (name) => readFile(resolve(root, "src", name), "utf8"),
        ),
    )
).join("\n");
const releaseClient = await readFile(resolve(root, "src/client-release.js"), "utf8");
const savingsClient = await readFile(resolve(root, "src/client-savings.js"), "utf8");
const source = original
    .replace(
        marker,
        () =>
            `const DEFAULT_PROFILE = ${JSON.stringify(DEFAULT_PROFILE)};\nconst MAX_MODEL_PROFILES = ${JSON.stringify(MAX_MODEL_PROFILES)};\nconst MAX_EXTERNAL_SUMMARY_MODELS = ${JSON.stringify(MAX_EXTERNAL_SUMMARY_MODELS)};\nconst ATTENTION_LAMBDA_MAX = ${JSON.stringify(ATTENTION_LAMBDA_MAX)};\nconst { ${Object.keys(promptConstants).join(", ")} } = ${JSON.stringify(promptConstants)};\nconst parseTokenCount = ${parseTokenCount.toString()};\nconst normalizeProfileSettings = ${normalizeProfileSettings.toString()};\nconst normalizeModelProfiles = ${normalizeModelProfiles.toString()};\nconst findPromptReferences = ${findPromptReferences.toString()};\n${policyClient}`,
    )
    .replace(releaseMarker, () => releaseClient)
    .replace(savingsMarker, () => savingsClient);
new Script(source, { filename: "dsh-fold-context/client.js" });
await mkdir(dirname(target), { recursive: true });
await writeFile(target, source);
console.log(`Built Client half: ${target}`);

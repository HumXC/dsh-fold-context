import assert from "node:assert/strict";
import { mkdir, mkdtempDisposable, readFile, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LocalSessionQuery } from "./query-fixture.mjs";

const runtimeDir = process.env.FOLD_TEST_DSH_RUNTIME;
const fromDsh = (pkg) =>
    import(pathToFileURL(join(runtimeDir, "node_modules/@deepseek-ai", pkg, "lib/index.js")));

test(
    "real DSH profile editor switches preset compression and retains existing revisions",
    {
        skip: !runtimeDir && "Set FOLD_TEST_DSH_RUNTIME to the installed DSH package directory",
    },
    async () => {
        const [
            { boot, readProfilePatches },
            { default: ConfigEditor },
            { default: Registry },
            { SessionStore },
            { SessionProjectionRegistry },
            { SystemPrompt },
            { ToolRuntime },
            { TokenMeter },
            { InvariantRegistry },
            { CommandRuntime },
            { createScope, scopeParentOf },
        ] = await Promise.all(
            [
                "dsh-app-boot",
                "dsh-config-editor",
                "dsh-agent-preset-registry",
                "dsh-session",
                "dsh-session-projection",
                "dsh-system-prompt",
                "dsh-tools",
                "dsh-token-meter",
                "dsh-invariants",
                "dsh-commands",
                "dsh-scope",
            ].map(fromDsh),
        );
        const stage = fileURLToPath(new URL("../", import.meta.url));
        await using scratch = await mkdtempDisposable(join(tmpdir(), "fold-preset-runtime-"));
        const dir = scratch.path;
        const modules = join(dir, "node_modules");
        await mkdir(modules);
        await symlink(stage, join(modules, "dsh-fold-context"), "dir");
        await symlink(
            join(runtimeDir, "node_modules/@deepseek-ai"),
            join(modules, "@deepseek-ai"),
            "dir",
        );
        const installAnchor = join(dir, "package.json");
        const patchPath = join(dir, "cordis.patch.yml");
        const base = join(dir, "base.yml");
        const bundleName = "fold-test-presets";
        const bundle = join(modules, bundleName);
        await mkdir(bundle);
        await writeFile(
            installAnchor,
            JSON.stringify({ dsh: { profile: { bundles: [bundleName] } } }),
        );
        await writeFile(
            join(bundle, "package.json"),
            JSON.stringify({
                name: bundleName,
                dsh: { bundle: { patch: "presets.yml" } },
            }),
        );
        await writeFile(base, "[]\n");
        await writeFile(
            patchPath,
            `
- insert:
    - id: fold-backend
      name: dsh-fold-context/backend
    - id: preset-empty
      name: '@deepseek-ai/dsh-agent-preset'
      config:
        id: empty
        plugins: []
`,
        );
        await writeFile(
            join(bundle, "presets.yml"),
            `
- insert:
    - id: preset-basic
      name: '@deepseek-ai/dsh-agent-preset'
      config:
        id: basic
        plugins:
          - id: compaction
            name: cordis:group
            group: true
            isolate: { compaction: true, toolResultPruner: true }
            config:
              - id: compaction-basic
                name: '@deepseek-ai/dsh-compaction-basic'
              - id: command-compact
                name: '@deepseek-ai/dsh-command-compact'
              - id: tool-result-pruner
                name: '@deepseek-ai/dsh-compaction-tool-result-pruner'
`,
        );
        const profile = {
            name: "fold-test",
            dir,
            patchPath,
            installAnchor,
            cwd: dir,
            home: join(dir, "home"),
            startedBundles: [],
            overlays: [],
        };
        const ctx = await boot(
            "dsh",
            base,
            readProfilePatches("dsh", profile),
            (ctx) => {
                ctx.provide("profileContext", profile);
                ctx.provide("llm", {});
                new SessionStore(ctx);
                new SessionProjectionRegistry(ctx);
                new LocalSessionQuery(ctx);
                new TokenMeter(ctx);
                new InvariantRegistry(ctx);
                new SystemPrompt(ctx, {});
                new ToolRuntime(ctx, {});
                new CommandRuntime(ctx);
                ctx.plugin(ConfigEditor);
                ctx.plugin(Registry, { default: "empty" });
            },
            pathToFileURL(installAnchor).href,
        );
        try {
            const service = ctx.foldContextSettings;
            const registry = ctx.agentPresets;
            const snapshot = (id) => service.presetPolicy(id);
            const save = (id, mode, policy = snapshot(id).policy) =>
                service.savePresetPolicy(id, policy, snapshot(id).revision, mode);
            const inventory = async (id) => {
                const preset = (await registry.compositionInventory()).find(
                    (item) => item.id === id,
                );
                assert.equal(preset.broken, undefined);
                return preset.rows;
            };
            const assertActive = async (id, name) => {
                const row = (await inventory(id)).find((item) => item.moduleName === name);
                assert.equal(row?.enabled, true, name);
                assert.equal(row.fiberState, 2, name);
            };
            const fold = "dsh-fold-context";
            const command = "@deepseek-ai/dsh-command-compact";
            const basic = "@deepseek-ai/dsh-compaction-basic";
            assert.equal(snapshot("empty").compression.mode, "off");
            assert.equal(snapshot("basic").compression.mode, "basic");
            await assertActive("basic", basic);
            await save("empty", "fold", { compaction: { targetTokens: 170000 } });
            assert.equal(snapshot("empty").policy.compaction.targetTokens, 170000);
            await assertActive("empty", fold);
            await assertActive("empty", command);
            const existingKey = {};
            const { ctx: existing } = createScope(ctx, existingKey);
            await registry.mount(existing, "empty");
            const existingRevision = scopeParentOf(existingKey);
            assert.ok(existingRevision);
            assert.ok(registry.serviceFor({ ctx: existing }, "compaction"));
            await save("empty", "off");
            assert.equal(snapshot("empty").compression.mode, "off");
            const { ctx: fresh } = createScope(ctx, {});
            await registry.mount(fresh, "empty");
            assert.ok(
                registry.serviceFor({ ctx: fresh }, "compaction") === undefined,
                "Fresh scope should have no compaction engine",
            );
            assert.equal(scopeParentOf(existingKey), existingRevision);
            assert.ok(registry.serviceFor({ ctx: existing }, "compaction"));
            await save("empty", "fold");
            assert.equal(snapshot("empty").policy.compaction.targetTokens, 170000);
            await assertActive("empty", fold);
            await save("basic", "fold");
            await assertActive("basic", fold);
            assert.equal(
                (await inventory("basic")).find((row) => row.moduleName === basic)?.enabled,
                false,
            );
            await save("basic", "off");
            assert.equal(
                (await inventory("basic")).find((row) => row.moduleName === command)?.enabled ??
                    false,
                false,
            );
            await save("basic", "basic");
            await assertActive("basic", basic);
            await assertActive("basic", command);
            assert.match(await readFile(patchPath, "utf8"), /preset-basic/);
        } finally {
            await ctx.fiber.dispose();
        }
    },
);

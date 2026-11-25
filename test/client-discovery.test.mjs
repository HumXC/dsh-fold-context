import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempDisposable, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const runtimeDir = process.env.FOLD_TEST_DSH_RUNTIME;

// Exercise the installed DSH registry when its package directory is available.
test(
    "the bundle exposes its Web client without a preset mounting the engine",
    {
        skip: runtimeDir
            ? false
            : "Set FOLD_TEST_DSH_RUNTIME to the installed DSH package directory",
    },
    async () => {
        const fromDsh = (pkg) =>
            import(
                pathToFileURL(join(runtimeDir, "node_modules/@deepseek-ai", pkg, "lib/index.js"))
            );
        const [{ boot, loadOverlayPatches }, { ClientModuleRegistry }] = await Promise.all([
            fromDsh("dsh-app-boot"),
            fromDsh("dsh-client-modules"),
        ]);
        const stage = new URL("../", import.meta.url);
        await using scratch = await mkdtempDisposable(join(tmpdir(), "fold-client-discovery-"));
        const config = join(scratch.path, "entries.yml");
        await writeFile(config, "[]\n");
        const patch = loadOverlayPatches(
            "fold-test",
            fileURLToPath(new URL("cordis.patch.yml", stage)),
        );
        const ctx = await boot(
            "fold-test",
            config,
            patch,
            (ctx) => ctx.plugin(ClientModuleRegistry),
            stage.href,
        );
        try {
            assert.ok(ctx.get("foldContextSettings"));
            assert.equal(ctx.get("compaction"), undefined);
            const modules = ctx.get("clientModules");
            const entries = modules.graph().entries.filter(({ id }) => id === "dsh-fold-context");
            assert.equal(entries.length, 1);
            assert.equal(
                modules.clientPath("dsh-fold-context"),
                fileURLToPath(new URL("lib/client.js", stage)),
            );
            const response = await modules.fetchBundle(
                new Request(new URL(entries[0].url, "http://localhost")),
            );
            assert.equal(response.status, 200);
            const script = await response.text();
            assert.match(script, /context_release: \["release", "archive"\]/);
            assert.match(script, /ctx\.slots\.register\(\{ name: "tool\.call\.toolview", key \}/);
        } finally {
            await ctx.fiber.dispose();
        }
    },
);

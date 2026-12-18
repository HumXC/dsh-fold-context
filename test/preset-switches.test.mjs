import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Context } from "@deepseek-ai/cordis";
import {
    BASIC_COMPACTION_MODULE,
    COMMAND_COMPACT_MODULE,
    FOLD_ENGINE_MODULE,
    PRESET_MODULE,
    inspectPresetPlugins,
    presetSwitchRevision,
    togglePresetCompaction,
} from "../lib/domain/preset-switches.js";
import { presetYamlGuard } from "../lib/integration/preset-yaml.js";
import backend from "../lib/backend.js";

function standardPresetConfig(compactionModule = BASIC_COMPACTION_MODULE) {
    return {
        id: "standard",
        name: "Standard",
        order: 1,
        plugins: [
            { id: "persona", name: "@deepseek-ai/dsh-persona", config: { prefix: "Hi" } },
            {
                id: "tool-bash",
                name: "@deepseek-ai/dsh-tool-bash",
                disabled: { __jsExpr: "process.platform === 'win32'" },
            },
            {
                id: "compaction",
                name: "cordis:group",
                group: true,
                disabled: false,
                isolate: { compaction: true, toolResultPruner: true },
                config: [
                    {
                        id:
                            compactionModule === FOLD_ENGINE_MODULE
                                ? "fold-context"
                                : "compaction-basic",
                        name: compactionModule,
                        ...(compactionModule === BASIC_COMPACTION_MODULE
                            ? { config: { thresholdRatio: 0.7 } }
                            : {}),
                    },
                    { id: "command-compact", name: COMMAND_COMPACT_MODULE },
                    {
                        id: "tool-result-pruner",
                        name: "@deepseek-ai/dsh-compaction-tool-result-pruner",
                        config: { thresholdChars: 8192 },
                    },
                ],
            },
        ],
    };
}

test("inspectPresetPlugins classifies basic, fold, none, other and unreadable while allowing sibling !!js expressions", () => {
    const basic = inspectPresetPlugins(standardPresetConfig(BASIC_COMPACTION_MODULE).plugins);
    assert.equal(basic.state, "basic");
    assert.equal(basic.enabled, false);
    assert.equal(basic.editable, true);
    assert.equal(basic.engineName, BASIC_COMPACTION_MODULE);

    const fold = inspectPresetPlugins(standardPresetConfig(FOLD_ENGINE_MODULE).plugins);
    assert.equal(fold.state, "fold");
    assert.equal(fold.enabled, true);
    assert.equal(fold.editable, true);
    assert.equal(fold.engineName, FOLD_ENGINE_MODULE);

    const none = inspectPresetPlugins([{ id: "persona", name: "@deepseek-ai/dsh-persona" }]);
    assert.equal(none.state, "none");
    assert.equal(none.enabled, false);
    assert.equal(none.editable, true);

    const thirdParty = inspectPresetPlugins([
        {
            id: "compaction",
            name: "cordis:group",
            group: true,
            isolate: { compaction: true },
            config: [{ id: "custom", name: "custom-compaction-engine" }],
        },
    ]);
    assert.equal(thirdParty.state, "other");
    assert.equal(thirdParty.editable, false);
    assert.equal(thirdParty.readOnlyReason, "other_engine");
    assert.equal(thirdParty.engineName, "custom-compaction-engine");

    const duplicate = inspectPresetPlugins([
        { id: "a", name: FOLD_ENGINE_MODULE },
        { id: "b", name: BASIC_COMPACTION_MODULE },
    ]);
    assert.equal(duplicate.state, "other");
    assert.equal(duplicate.editable, false);
    assert.equal(duplicate.readOnlyReason, "other_engine");

    const withInclude = inspectPresetPlugins([
        { id: "inc", name: "cordis:include", config: { path: "./other.yml" } },
    ]);
    assert.equal(withInclude.state, "unreadable");
    assert.equal(withInclude.readOnlyReason, "expression_or_include");

    const exprPlugins = inspectPresetPlugins({ __jsExpr: "buildPlugins()" });
    assert.equal(exprPlugins.state, "unreadable");
    assert.equal(exprPlugins.readOnlyReason, "expression_or_include");

    const exprInCompaction = inspectPresetPlugins([
        {
            id: "compaction",
            name: "cordis:group",
            group: true,
            disabled: { __jsExpr: "env.NO_COMPACT" },
            config: [{ id: "basic", name: BASIC_COMPACTION_MODULE }],
        },
    ]);
    assert.equal(exprInCompaction.state, "unreadable");
    assert.equal(exprInCompaction.readOnlyReason, "expression_or_include");
});

test("togglePresetCompaction switches basic -> fold preserving siblings and restores inherited config cleanly", () => {
    const inherited = standardPresetConfig(BASIC_COMPACTION_MODULE);
    const enabled = togglePresetCompaction(inherited, inherited, true);

    assert.equal(inspectPresetPlugins(enabled.plugins).state, "fold");
    // Sibling !!js expression and companion plugins are preserved untouched
    assert.deepEqual(enabled.plugins[1].disabled, { __jsExpr: "process.platform === 'win32'" });
    const compactionGroup = enabled.plugins[2];
    assert.deepEqual(compactionGroup.isolate, { compaction: true, toolResultPruner: true });
    assert.deepEqual(
        compactionGroup.config.map((row) => row.name),
        [
            FOLD_ENGINE_MODULE,
            COMMAND_COMPACT_MODULE,
            "@deepseek-ai/dsh-compaction-tool-result-pruner",
        ],
    );
    assert.equal(compactionGroup.config[0].config, undefined);

    // Disabling restores the inherited compaction group verbatim so ConfigEditor can drop the override
    const restored = togglePresetCompaction(enabled, inherited, false);
    assert.deepEqual(restored, inherited);

    // Idempotent when already in target state
    assert.deepEqual(togglePresetCompaction(enabled, inherited, true), enabled);
    assert.deepEqual(togglePresetCompaction(inherited, inherited, false), inherited);
});

test("togglePresetCompaction inserts compaction group when absent and removes it on disable if inherited had none", () => {
    const inherited = {
        id: "minimal-custom",
        plugins: [{ id: "persona", name: "@deepseek-ai/dsh-persona" }],
    };
    const enabled = togglePresetCompaction(inherited, inherited, true);
    assert.equal(inspectPresetPlugins(enabled.plugins).state, "fold");
    assert.equal(enabled.plugins.length, 2);
    assert.equal(enabled.plugins[1].id, "compaction");

    const disabled = togglePresetCompaction(enabled, inherited, false);
    assert.deepEqual(disabled, inherited);

    // Pure custom preset with no inherited layer falls back to compaction-basic on disable
    const disabledWithoutInherited = togglePresetCompaction(enabled, undefined, false);
    assert.equal(inspectPresetPlugins(disabledWithoutInherited.plugins).state, "basic");
});

test("a preset with no engine keeps its own overrides after a persisted toggle", () => {
    const inherited = standardPresetConfig();
    const withoutBasic = structuredClone(inherited);
    withoutBasic.plugins[2].config.shift();
    const withoutGroup = structuredClone(inherited);
    withoutGroup.plugins.pop();
    for (const current of [
        withoutBasic,
        withoutGroup,
        { id: "standard", plugins: [] },
        { id: "standard" },
    ]) {
        const enabled = togglePresetCompaction(current, inherited, true);
        assert.equal(inspectPresetPlugins(enabled.plugins).state, "fold");
        const restarted = JSON.parse(JSON.stringify(enabled));
        assert.deepEqual(togglePresetCompaction(restarted, inherited, false), current);
    }
});

test("turning off a generated Fold group keeps later changes to its companions", () => {
    const inherited = standardPresetConfig();
    const current = { id: "standard", plugins: [] };
    const enabled = togglePresetCompaction(current, inherited, true);
    const group = enabled.plugins[0];
    group.config[1].config = { custom: true };
    const restarted = JSON.parse(JSON.stringify(enabled));
    const disabled = togglePresetCompaction(restarted, inherited, false);
    assert.deepEqual(disabled.plugins, [{ ...group, config: [group.config[1]] }]);
});

test("toggle preserves current sibling, group and engine overrides across a restart", () => {
    const inherited = standardPresetConfig();
    for (const customEngine of [false, true]) {
        const current = structuredClone(inherited);
        const group = current.plugins[2];
        group.config[2].config.thresholdChars = 16384;
        group.isolate.other = true;
        if (customEngine) {
            group.config[0].config.thresholdRatio = 0.5;
            group.config[0].disabled = false;
        }
        const enabled = togglePresetCompaction(current, inherited, true);
        assert.equal(enabled.plugins[2].config[0].name, FOLD_ENGINE_MODULE);
        assert.equal(enabled.plugins[2].config[0].config, undefined);
        const restarted = JSON.parse(JSON.stringify(enabled));
        assert.deepEqual(togglePresetCompaction(restarted, inherited, false), current);
    }
});

test("a split engine, multiple targets or occupied IDs never produce a second engine", () => {
    const group = standardPresetConfig().plugins[2];
    const fold = { id: "fold-context", name: FOLD_ENGINE_MODULE };
    const empty = { ...group, config: [] };
    for (const plugins of [
        [empty, fold],
        [{ ...fold, id: "fold-context-with-basic" }],
        [empty, { ...empty, id: "other" }],
        [{ ...group, disabled: true }],
        [{ ...group, config: [...group.config, { ...fold, disabled: true }] }],
        [{ id: "command-compact", name: COMMAND_COMPACT_MODULE, disabled: true }],
        [fold, { id: "compaction-basic", name: BASIC_COMPACTION_MODULE, disabled: true }],
    ]) {
        assert.equal(inspectPresetPlugins(plugins).editable, false);
        assert.throws(
            () =>
                togglePresetCompaction(
                    { plugins },
                    standardPresetConfig(),
                    !plugins.includes(fold),
                ),
            /safely edited/,
        );
    }
});

test("dynamic engine and ancestor conditions block editing but unrelated conditions do not", () => {
    const disabled = { __jsExpr: "false" };
    for (const name of [FOLD_ENGINE_MODULE, BASIC_COMPACTION_MODULE]) {
        const engine = { id: "engine", name };
        for (const plugins of [
            [{ ...engine, disabled }],
            [{ name: "cordis:group", disabled, config: [engine] }],
        ]) {
            assert.equal(inspectPresetPlugins(plugins).readOnlyReason, "expression_or_include");
            assert.throws(
                () => togglePresetCompaction({ plugins }, undefined, true),
                /safely edited/,
            );
        }
    }
    const other = { name: "cordis:group", disabled, config: [{ name: "tool" }] };
    assert.equal(inspectPresetPlugins([other]).editable, true);
});

test("absent plugins and a pre-existing empty group both round-trip without new options", () => {
    for (const current of [
        { id: "no-plugins" },
        { plugins: [{ id: "compaction", name: "cordis:group", config: [] }] },
    ]) {
        const enabled = togglePresetCompaction(current, current, true);
        assert.deepEqual(togglePresetCompaction(enabled, current, false), current);
    }
});

test("presetYamlGuard allows normal/!!js YAML and blocks cross-boundary YAML aliases", async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "fold-preset-yaml-"));
    t.after(() => rm(dir, { recursive: true, force: true }));

    assert.equal(presetYamlGuard(join(dir, "missing.yml"))("preset-standard"), true);

    const safeFile = join(dir, "safe.yml");
    await writeFile(
        safeFile,
        `- id: preset-standard
  name: "@deepseek-ai/dsh-agent-preset"
  config:
    id: standard
    plugins:
      - id: bash
        name: "@deepseek-ai/dsh-tool-bash"
        disabled: !!js process.platform === 'win32'
`,
        "utf8",
    );
    assert.equal(presetYamlGuard(safeFile)("preset-standard"), true);

    const aliasFile = join(dir, "alias.yml");
    await writeFile(
        aliasFile,
        `- id: shared-anchor
  name: other
  config: &shared
    foo: bar
- id: preset-standard
  name: "@deepseek-ai/dsh-agent-preset"
  config:
    id: standard
    extra: *shared
`,
        "utf8",
    );
    assert.equal(presetYamlGuard(aliasFile)("preset-standard"), false);
});

test("presetYamlGuard checks the effective layer and resolves aliased patch IDs", async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "fold-preset-layers-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const profile = join(dir, "profile.yml");
    const home = join(dir, "cordis.patch.yml");
    const id = "preset-standard";
    const sharedTools = [
        "- id: another-preset",
        "  config: {plugins: &tools [{id: bash, name: shell}]}",
    ];
    const config = "  config: {id: standard, plugins: *tools}";
    const aliased = [...sharedTools, `- id: &std ${id}`, "  disabled: false", "- id: *std", config];
    await writeFile(profile, aliased.join("\n"));
    assert.equal(presetYamlGuard(profile)(id), false);

    await writeFile(profile, [...sharedTools, `- id: ${id}`, config].join("\n"));
    await writeFile(home, `- id: ${id}\n  name: unrelated\n  config: {id: ignored}`);
    assert.equal(presetYamlGuard(profile, dir)(id), false);

    await writeFile(home, `- id: ${id}\n  name: "${PRESET_MODULE}"\n  config: {id: standard}`);
    assert.equal(presetYamlGuard(profile, dir)(id), true);

    await writeFile(profile, "[]");
    await writeFile(home, aliased.join("\n"));
    assert.equal(presetYamlGuard(profile, dir)(id), false);
});

test("FoldContextSettings.presetSwitches and setPresetEnabled toggle presets with revision fencing", async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "fold-preset-rpc-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const patchPath = join(dir, "cordis.patch.yml");
    await writeFile(patchPath, "[]\n", "utf8");

    const standardInherited = standardPresetConfig(BASIC_COMPACTION_MODULE);
    const chatInherited = {
        id: "chat",
        plugins: [
            {
                id: "compaction",
                name: "cordis:group",
                group: true,
                isolate: { compaction: true },
                config: [{ id: "compaction-basic", name: BASIC_COMPACTION_MODULE }],
            },
        ],
    };
    const thirdPartyInherited = {
        id: "custom-third",
        plugins: [
            {
                id: "compaction",
                name: "cordis:group",
                group: true,
                isolate: { compaction: true },
                config: [{ id: "alt", name: "acme-compaction-engine" }],
            },
        ],
    };

    const entries = [
        {
            disabled: false,
            options: {
                id: "preset-standard",
                name: PRESET_MODULE,
                config: structuredClone(standardInherited),
            },
            inherited: standardInherited,
        },
        {
            disabled: false,
            options: {
                id: "preset-chat",
                name: PRESET_MODULE,
                config: structuredClone(chatInherited),
            },
            inherited: chatInherited,
        },
        {
            disabled: false,
            options: {
                id: "preset-third",
                name: PRESET_MODULE,
                config: structuredClone(thirdPartyInherited),
            },
            inherited: thirdPartyInherited,
        },
    ];

    const ctx = new Context();
    const home = await mkdtemp(join(tmpdir(), "fold-preset-home-"));
    t.after(() => rm(home, { recursive: true, force: true }));
    ctx.provide("profileContext", { home });
    t.after(() => ctx.fiber.dispose());
    ctx.provide("configEditor", {
        documentPath: patchPath,
        entries: () => entries,
        edit: async (entry, change) => {
            const next = change(
                structuredClone(entry.options.config),
                structuredClone(entry.inherited),
            );
            entry.options.config = next;
        },
    });
    ctx.provide("agentPresets", {
        defaultId: "standard",
        list: async () => [
            { id: "standard", name: "Standard", description: "Default coding preset" },
            { id: "chat", name: "Chat" },
            { id: "custom-third", name: "Third Party" },
        ],
    });
    backend.apply(ctx, backend.Config({}));

    const initial = await ctx.foldContextSettings.presetSwitches();
    assert.equal(initial.available, true);
    assert.deepEqual(
        initial.presets.map((p) => [
            p.id,
            p.isDefault,
            p.state,
            p.enabled,
            p.editable,
            p.readOnlyReason,
        ]),
        [
            ["standard", true, "basic", false, true, null],
            ["chat", false, "basic", false, true, null],
            ["custom-third", false, "other", false, false, "other_engine"],
        ],
    );

    const stdItem = initial.presets[0];
    const afterEnable = await ctx.foldContextSettings.setPresetEnabled(
        "standard",
        true,
        stdItem.revision,
    );
    assert.equal(afterEnable.presets[0].enabled, true);
    assert.equal(afterEnable.presets[0].state, "fold");
    assert.notEqual(afterEnable.presets[0].revision, stdItem.revision);

    // Stale revision must be rejected without modifying config
    await assert.rejects(
        () => ctx.foldContextSettings.setPresetEnabled("standard", false, stdItem.revision),
        /changed since it was loaded/,
    );
    assert.equal(inspectPresetPlugins(entries[0].options.config.plugins).state, "fold");

    // Disable with current revision restores inherited config identically
    const afterDisable = await ctx.foldContextSettings.setPresetEnabled(
        "standard",
        false,
        afterEnable.presets[0].revision,
    );
    assert.equal(afterDisable.presets[0].enabled, false);
    assert.equal(afterDisable.presets[0].state, "basic");
    assert.deepEqual(entries[0].options.config, standardInherited);

    // A new home override must also be rechecked under the edit lock.
    await writeFile(
        join(home, "cordis.patch.yml"),
        [
            "- id: shared",
            "  config: &shared { value: 1 }",
            "- id: preset-standard",
            "  config: { id: standard, extra: *shared }",
        ].join("\n"),
    );
    const guarded = await ctx.foldContextSettings.presetSwitches();
    assert.equal(guarded.presets[0].readOnlyReason, "yaml_references");
    assert.equal(guarded.presets[1].editable, true);
    await assert.rejects(
        () =>
            ctx.foldContextSettings.setPresetEnabled(
                "standard",
                true,
                afterDisable.presets[0].revision,
            ),
        /preserve its YAML references/,
    );
    assert.deepEqual(entries[0].options.config, standardInherited);

    // Third-party compaction engine refuses toggle
    const thirdRev = presetSwitchRevision("preset-third", entries[2].options.config);
    await assert.rejects(
        () => ctx.foldContextSettings.setPresetEnabled("custom-third", true, thirdRev),
        /another compaction configuration/,
    );
});

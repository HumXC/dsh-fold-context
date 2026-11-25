import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Context } from "@deepseek-ai/cordis";
import fold from "../lib/index.js";
import backend from "../lib/backend.js";
import { fixture } from "./fixture.mjs";
import { parse } from "yaml";
import { mergePolicy } from "../lib/settings-config.js";
import { FoldContextSettings } from "../lib/integration/settings.js";

function presetConfigFixture(t) {
    const ctx = new Context();
    t.after(() => ctx.fiber.dispose());
    const dir = mkdtempSync(join(tmpdir(), "fold-preset-"));
    t.after(() => rmSync(dir, { recursive: true }));
    const documentPath = join(dir, "cordis.patch.yml");
    const preset = (id, policy) => ({
        disabled: false,
        options: {
            id: `preset-row-${id}`,
            name: "@deepseek-ai/dsh-agent-preset",
            config: {
                id,
                order: 2,
                plugins: [
                    {
                        name: "cordis:group",
                        group: true,
                        config: [
                            { id: "fold", name: "dsh-fold-context", config: { policy } },
                            { name: "other-plugin", config: { conditional: { __jsExpr: "true" } } },
                        ],
                    },
                ],
            },
        },
    });
    const alpha = preset("alpha", { compaction: { auto: false, cacheReadRatio: 0 } });
    const beta = preset("beta", {});
    const profile = {
        disabled: false,
        options: {
            id: "fold-context-backend",
            name: "dsh-fold-context/backend",
            config: { policy: { reminders: { enabled: false } } },
        },
    };
    const entries = [alpha, beta, profile];
    const config = backend.Config(profile.options.config);
    ctx.provide("configEditor", {
        documentPath,
        entries: () => entries,
        async edit(entry, change) {
            entry.options.config = change(structuredClone(entry.options.config));
        },
    });
    const service = new FoldContextSettings(ctx, config.summaryModels, config.policy,
        () => profile.options.config.summaryPrompts ?? []);
    assert.ok(Array.isArray(config.summaryPrompts), "SettingsForms must not expose the catalog as volatile");
    return { alpha, beta, ctx, entries, documentPath, profile, service };
}

test("model candidates belong only to the profile backend, and the legacy override map is rejected", () => {
    for (const legacy of ["modelCosts", "policyOverrides", "presetPolicyOverrides", "uiOnly"])
        for (const plugin of [fold, backend])
            assert.throws(
                () => plugin.Config({ [legacy]: {} }),
                /Unknown fold configuration field/,
            );
    assert.throws(() => fold.Config({ summaryModels: [] }), /Unknown fold configuration field/);
    assert.deepEqual(backend.Config({ summaryModels: [] }).summaryModels.get(), []);
});

test("shared prompts can be renamed, but referenced IDs cannot be deleted", async (t) => {
    const { service, alpha } = presetConfigFixture(t);
    const initial = service.summaryPrompts();
    const prompt = { id: "handoff", name: "Handoff", body: "Summarize deployment state first." };
    assert.equal(initial.writable, true);
    assert.equal(service.presetPolicy("alpha").promptId, "default");
    await assert.rejects(
        service.saveSummaryPrompts([{ ...prompt, id: "default" }], initial.revision),
        /Reserved prompt ID/,
    );
    await assert.rejects(service.saveSummaryPrompts([prompt, prompt], initial.revision), /unique/);
    const created = await service.saveSummaryPrompts([prompt], initial.revision);
    await assert.rejects(service.saveSummaryPrompts([], initial.revision), /changed/);
    const before = service.presetPolicy("alpha");
    await assert.rejects(
        service.savePresetPolicy("alpha", before.policy, before.revision, "missing"),
        /no longer exists/,
    );
    await service.savePresetPolicy("alpha", before.policy, before.revision, prompt.id);
    assert.equal(service.presetPolicy("alpha").promptId, prompt.id);
    assert.deepEqual(service.presetPolicy("alpha").policy, before.policy);
    assert.deepEqual(service.summaryPrompts().references, [
        { promptId: prompt.id, id: "alpha", name: "alpha" },
    ]);
    await assert.rejects(service.saveSummaryPrompts([], created.revision), /in use by: alpha/);
    const renamed = await service.saveSummaryPrompts(
        [{ ...prompt, name: "Continued work" }],
        created.revision,
    );
    assert.equal(service.presetPolicy("alpha").promptId, prompt.id);
    assert.equal(renamed.prompts[0].name, "Continued work");
    alpha.options.config.plugins[0].config[0].config.summaryPromptId = "imported-missing";
    const imported = service.presetPolicy("alpha");
    assert.equal(imported.promptId, "imported-missing");
    await service.savePresetPolicy("alpha", imported.policy, imported.revision, "default");
    assert.equal(service.presetPolicy("alpha").promptId, "default");
    assert.deepEqual((await service.saveSummaryPrompts([], renamed.revision)).prompts, []);
});

test("opaque preset references block deletion but allow editing existing prompts", async (t) => {
    const { service, beta } = presetConfigFixture(t);
    const prompt = { id: "handoff", name: "Handoff", body: "Summarize the deployment." };
    const created = await service.saveSummaryPrompts([prompt], service.summaryPrompts().revision);
    beta.options.config.plugins[0].config[0].config.summaryPromptId = { __jsExpr: '"handoff"' };
    assert.deepEqual(service.summaryPrompts().unknownPresets, ["beta"]);
    await assert.rejects(service.saveSummaryPrompts([], created.revision), /Cannot verify.*beta/);
    const edited = await service.saveSummaryPrompts([{ ...prompt, name: "Renamed" }], created.revision);
    assert.equal(edited.prompts[0].name, "Renamed");
});

test("saving a preset changes only its Fold policy, guarding against a stale draft", async (t) => {
    const { alpha, beta, entries, service } = presetConfigFixture(t);
    const oldBeta = structuredClone(beta);
    const oldAlpha = structuredClone(alpha);
    const snapshot = service.presetPolicy("alpha");
    assert.deepEqual(snapshot.policy.compaction, { auto: false, cacheReadRatio: 0 });
    const policy = { compaction: { cacheReadRatio: 0.3 }, reminders: { enabled: false } };
    await service.savePresetPolicy("alpha", policy, snapshot.revision);
    const after = service.presetPolicy("alpha");
    assert.deepEqual(after.policy, { ...policy, summary: {}, scheduling: {} });
    oldAlpha.options.config.plugins[0].config[0].config.policy = after.policy;
    assert.deepEqual(alpha, oldAlpha);
    assert.deepEqual(beta, oldBeta);
    assert.deepEqual(service.policies().reminders, { enabled: false });
    await assert.rejects(service.savePresetPolicy("alpha", {}, snapshot.revision), /changed/);
    assert.deepEqual(service.presetPolicy("alpha"), after);
    await assert.rejects(service.savePresetPolicy("alpha", null, after.revision), /object/);
    entries.push(structuredClone(alpha));
    assert.equal(service.presetPolicy("alpha"), null);
    assert.equal(service.presetPolicy("unknown"), null);
});

test("the preset editor uses effective Loader disabled state and accepts a null policy", async (t) => {
    const { alpha, entries, service } = presetConfigFixture(t);
    const inactive = structuredClone(alpha);
    inactive.options.id = "inactive-alpha";
    inactive.options.disabled = { __jsExpr: "true" };
    inactive.disabled = true;
    entries.push(inactive);
    alpha.options.disabled = { __jsExpr: "false" };
    alpha.options.config.plugins[0].config[0].config.policy = null;
    const snapshot = service.presetPolicy("alpha");
    assert.deepEqual(fold.Config({ policy: null }).policy, snapshot.policy);
    assert.deepEqual(snapshot.policy, {
        compaction: {},
        summary: {},
        scheduling: {},
        reminders: {},
    });
    await service.savePresetPolicy("alpha", { compaction: { auto: true } }, snapshot.revision);
    assert.equal(service.presetPolicy("alpha").policy.compaction.auto, true);
    assert.equal(inactive.options.config.plugins[0].config[0].config.policy.compaction.auto, false);
});

const safeYaml = `
- id: preset-row-alpha
  config:
    example: &local { active: true }
    instance: *local
- id: preset-row-beta
  config: &unrelated { active: false }
- id: preset-row-gamma
  config: *unrelated
`;

test("cross-preset YAML references make only the affected preset read-only, even if added after loading", async (t) => {
    const { alpha, documentPath, service } = presetConfigFixture(t);
    writeFileSync(documentPath, safeYaml);
    const snapshot = service.presetPolicy("alpha");
    assert.equal(snapshot.yamlReadOnly, undefined);
    const original = structuredClone(alpha);
    // YAML would silently rebind beta's alias to the earlier anchor if alpha's config were replaced.
    const outgoingAlias = `
- id: earlier
  config: &shared { active: false }
- id: preset-row-alpha
  config: { example: &shared { active: true } }
- id: preset-row-beta
  config: { example: *shared }
- id: unrelated
  config: { plain: true }
`;
    writeFileSync(documentPath, outgoingAlias);
    assert.equal(service.presetPolicy("alpha").yamlReadOnly, true);
    assert.equal(service.presetPolicy("beta").yamlReadOnly, true);
    await assert.rejects(
        service.savePresetPolicy("alpha", {}, snapshot.revision),
        /preserve its YAML references/,
    );
    assert.deepEqual(alpha, original);
    assert.equal(readFileSync(documentPath, "utf8"), outgoingAlias);
    writeFileSync(documentPath, safeYaml);
    assert.equal(service.presetPolicy("alpha").yamlReadOnly, undefined);
    await service.savePresetPolicy("alpha", {}, snapshot.revision);
});

test("a preset whose whole patch row is referenced also avoids automatic removal", (t) => {
    const { documentPath, service } = presetConfigFixture(t);
    writeFileSync(
        documentPath,
        `
- &preset
  id: preset-row-alpha
  config: {}
- id: preset-row-beta
  config: { example: *preset }
`,
    );
    assert.equal(service.presetPolicy("alpha").yamlReadOnly, true);
});

test("a preset save leaves siblings alone when two groups share the same Fold row", async (t) => {
    const { alpha, service } = presetConfigFixture(t);
    const plugins = alpha.options.config.plugins;
    plugins.push({ ...plugins[0], disabled: true });
    const old = structuredClone(plugins[1]);
    const { revision } = service.presetPolicy("alpha");
    await service.savePresetPolicy("alpha", { compaction: { auto: true } }, revision);
    assert.equal(service.presetPolicy("alpha").policy.compaction.auto, true);
    assert.deepEqual(alpha.options.config.plugins[1], old);
});

test("null disabled flags leave both the Fold row and its group editable", async (t) => {
    const { alpha, service } = presetConfigFixture(t);
    const [group] = alpha.options.config.plugins;
    const [foldRow] = group.config;
    group.disabled = null;
    foldRow.disabled = null;
    const snapshot = service.presetPolicy("alpha");
    assert.equal(snapshot.policy.compaction.auto, false);
    await service.savePresetPolicy("alpha", { compaction: { auto: true } }, snapshot.revision);
    assert.equal(service.presetPolicy("alpha").policy.compaction.auto, true);

    alpha.options.config.plugins[0].config[0].disabled = true;
    assert.equal(service.presetPolicy("alpha"), null);
});

test("the installation fragment inherits common scalar and per-model settings", () => {
    const [group] = parse(
        readFileSync(new URL("../examples/compaction-group.fragment.yml", import.meta.url), "utf8"),
    );
    const row = group.config.find(({ name }) => name === "dsh-fold-context");
    const common = backend
        .Config({
            policy: {
                compaction: {
                    cacheReadRatio: 0.3,
                    modelPolicies: [{ provider: "deepseek", model: "flash", cacheReadRatio: 0.5 }],
                },
            },
        })
        .policy.get();
    assert.deepEqual(mergePolicy(common, fold.Config(row.config ?? {}).policy), common);
});

test("declared preset fields win over current backend values for every safe operation", async (t) => {
    const profileSettings = {
        policy: {
            compaction: { auto: true, cacheReadRatio: 0.4, summaryMaxTokens: 1024 },
            scheduling: { releasePreference: 46, summaryInputRatio: 0.5, summaryOutputRatio: 3 },
        },
    };
    const f = await fixture({
        profileSettings,
        presetPolicy: {
            compaction: { auto: false, cacheReadRatio: 0 },
            scheduling: { releasePreference: 0 },
        },
    });
    t.after(f.close);
    let { policy, releaseBatch } = await f.engine.schedulingStatus(f.agent);
    assert.equal(policy.releasePreference, 0);
    assert.equal(releaseBatch.releasePreference, 0);
    assert.equal(policy.cacheReadRatio, 0);
    assert.equal(policy.summaryInputRatio, 0.5);
    assert.equal(policy.summaryOutputRatio, 3);
    profileSettings.policy.scheduling = { releasePreference: 100, summaryOutputRatio: 2 };
    await f.engine.compactIfNeeded(f.agent, "pressure", new AbortController().signal);
    ({ policy } = await f.engine.schedulingStatus(f.agent));
    assert.equal(policy.releasePreference, 0);
    assert.equal(policy.summaryOutputRatio, 2);
    assert.equal(policy.summaryInputRatio, 1);
});

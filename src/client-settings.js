// Staged settings controller and renderer for model-centric Fold configuration.
function summarySettingsNamespace(description) {
    const candidates = list(description?.namespaces).filter(
        (entry) =>
            (entry.ns === "fold-context-backend" ||
                text(entry.ns).endsWith(":fold-context-backend")) &&
            object(entry.value) &&
            (Object.hasOwn(entry.value, "defaults") ||
                Object.hasOwn(entry.value, "models") ||
                Object.hasOwn(entry.value, "prompts")),
    );
    const exact = candidates.filter((entry) => entry.ns === "fold-context-backend");
    const matches = exact.length ? exact : candidates;
    if (matches.length !== 1)
        throw settingsProblem(
            matches.length ? "summarySettingsAmbiguous" : "summarySettingsMissing",
        );
    if (!Number.isSafeInteger(matches[0].revision) || matches[0].revision < 0)
        throw settingsProblem("summarySettingsInvalid");
    return matches[0];
}

function parseBackendSettingsValue(value) {
    if (!object(value)) throw settingsProblem("summarySettingsResponse");
    for (const key of Object.keys(value)) {
        if (key !== "defaults" && key !== "models" && key !== "prompts")
            throw settingsProblem("summarySettingsInvalid");
    }
    try {
        const defaults = normalizeProfileSettings(value.defaults ?? {}, "defaults");
        const models = normalizeModelProfiles(value.models ?? []);
        const rawPrompts = value.prompts ?? [];
        if (!Array.isArray(rawPrompts) || rawPrompts.length > MAX_SUMMARY_PROMPTS)
            throw settingsProblem("summarySettingsInvalid");
        const seen = new Set();
        const prompts = rawPrompts.map((row) => {
            if (
                !object(row) ||
                !text(row.id).trim() ||
                row.id === DEFAULT_SUMMARY_PROMPT_ID ||
                !/^[a-z0-9][a-z0-9-]{0,63}$/.test(row.id) ||
                seen.has(row.id) ||
                !text(row.name).trim() ||
                row.name.length > MAX_SUMMARY_PROMPT_NAME ||
                !text(row.body).trim() ||
                row.body.length > MAX_SUMMARY_PROMPT_BODY
            )
                throw settingsProblem("summarySettingsInvalid");
            seen.add(row.id);
            return { id: row.id, name: row.name.trim(), body: row.body.trim() };
        });
        return { defaults, models, prompts };
    } catch (error) {
        if (error?.key) throw error;
        throw settingsProblem("summarySettingsInvalid", text(error?.message));
    }
}

function summarySettingsCatalog(value) {
    if (!Array.isArray(value?.groups) || !Array.isArray(value.failures))
        throw settingsProblem("summarySettingsResponse");
    const groups = value.groups.map((group) => {
        if (!text(group.id) || !text(group.name) || !Array.isArray(group.models))
            throw settingsProblem("summarySettingsResponse");
        return {
            id: group.id,
            name: group.name,
            models: group.models.map((model) => {
                if (
                    !text(model.id) ||
                    !text(model.name) ||
                    (model.reasoning !== undefined && !Array.isArray(model.reasoning?.efforts))
                )
                    throw settingsProblem("summarySettingsResponse");
                const efforts = list(model.reasoning?.efforts).map((effort) => {
                    if (!text(effort.id) || !text(effort.name))
                        throw settingsProblem("summarySettingsResponse");
                    return {
                        id: effort.id,
                        name: effort.name,
                        description: text(effort.description),
                    };
                });
                return { id: model.id, name: model.name, efforts };
            }),
        };
    });
    return {
        groups,
        failures: value.failures.map((failure) => ({
            id: text(failure.id),
            name: text(failure.name),
            message: text(failure.message),
        })),
    };
}

function cloneJson(value) {
    return JSON.parse(JSON.stringify(value));
}

function validateSettingsCompleteness(payload) {
    const checkProfile = (defaults, model, pathPrefix) => {
        const effMode =
            model?.summary?.mode ?? defaults.summary?.mode ?? DEFAULT_PROFILE.summary.mode;
        const effFallback =
            model?.summary?.fallback ??
            defaults.summary?.fallback ??
            DEFAULT_PROFILE.summary.fallback;
        const effModels =
            model?.summary?.models ?? defaults.summary?.models ?? DEFAULT_PROFILE.summary.models;
        const needsExternal =
            effMode === "other" || (effMode === "session" && effFallback === "models");
        if (needsExternal && (!Array.isArray(effModels) || effModels.length === 0)) {
            throw Object.assign(new Error("Target summary model list cannot be empty"), {
                path: `${pathPrefix}.summary.models`,
                key: "settingsExternalModelsEmpty",
            });
        }
    };
    checkProfile(payload.defaults, null, "defaults");
    for (let i = 0; i < payload.models.length; i += 1) {
        checkProfile(payload.defaults, payload.models[i], `models.${i}`);
    }
}

class SummarySettingsController {
    constructor(remote) {
        this.remote = remote;
        this.listeners = new Set();
        this.active = false;
        this.generations = { settings: 0, catalog: 0, save: 0, presets: 0 };
        this.settingsRefreshPending = false;
        this.presetsRefreshPending = false;
        this.keySequence = 0;
        this.state = {
            page: "models",
            selectedKey: GENERIC_PROFILE_KEY,
            activePrompt: DEFAULT_SUMMARY_PROMPT_ID,
            settingsStatus: "loading",
            catalogStatus: "loading",
            presetsStatus: "idle",
            presetsAvailable: false,
            presetItems: [],
            presetsError: null,
            presetBusyId: null,
            presetActionError: null,
            presetSavedNotice: null,
            namespace: null,
            revision: null,
            writable: false,
            baseSettings: null,
            defaultsDraft: null,
            modelsDraft: [],
            modelKeys: [],
            promptsDraft: [],
            dirty: false,
            conflicted: false,
            saving: false,
            saved: false,
            settingsError: null,
            catalogError: null,
            saveError: null,
            groups: [],
            failures: [],
        };
    }
    getSnapshot() {
        return this.state;
    }
    subscribe(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }
    publish(patch) {
        if (!this.active) return;
        this.state = { ...this.state, ...patch };
        for (const listener of this.listeners) listener();
    }
    bump(...keys) {
        let last = 0;
        for (const key of keys) last = ++this.generations[key];
        return last;
    }
    isCurrent(key, generation) {
        return this.active && generation === this.generations[key];
    }
    start() {
        this.active = true;
        return this.reconnect();
    }
    stop() {
        this.active = false;
        this.bump("settings", "catalog", "save", "presets");
    }
    async reconnect() {
        if (!this.active) return;
        this.bump("settings", "catalog", "save", "presets");
        this.publish({
            saving: false,
            saved: false,
            presetBusyId: null,
            presetActionError: null,
            presetSavedNotice: null,
            conflicted: this.state.dirty,
            groups: [],
            failures: [],
            saveError: null,
        });
        await Promise.all([
            this.loadSettings(),
            this.loadCatalog(),
            this.state.page === "presets" || this.state.presetsStatus !== "idle"
                ? this.loadPresetSwitches()
                : undefined,
        ]);
    }
    navigate(page) {
        if (!["models", "prompts", "presets"].includes(page) || this.state.saving) return false;
        this.publish({
            page,
            saved: false,
            saveError: null,
            presetActionError: null,
            presetSavedNotice: null,
        });
        if (page === "presets" && this.state.presetsStatus === "idle") {
            void this.loadPresetSwitches();
        }
        return true;
    }
    selectProfile(key) {
        if (key !== GENERIC_PROFILE_KEY && !this.state.modelKeys.includes(key)) return false;
        this.publish({ selectedKey: key });
        return true;
    }
    canEdit() {
        return (
            this.active &&
            this.state.settingsStatus === "ready" &&
            this.state.writable &&
            !this.state.saving &&
            !this.state.conflicted
        );
    }
    async loadSettings(discard = false) {
        if (!this.active) return;
        if (this.state.saving) {
            this.settingsRefreshPending = true;
            return;
        }
        this.settingsRefreshPending = false;
        const generation = this.bump("settings");
        this.publish({ settingsStatus: "loading", settingsError: null });
        try {
            if (!this.remote?.settings?.describe) throw settingsProblem("summarySettingsTransport");
            const description = settingsValue(await this.remote.settings.describe());
            if (!this.isCurrent("settings", generation)) return;
            const entry = summarySettingsNamespace(description);
            const parsed = parseBackendSettingsValue(entry.value);
            const { state } = this;
            if (!discard && state.dirty) {
                let sameAsRemote = false;
                try {
                    sameAsRemote =
                        JSON.stringify(buildSettingsPayload(state)) === JSON.stringify(parsed);
                } catch {
                    sameAsRemote = false;
                }
                if (!sameAsRemote) {
                    this.publish({
                        settingsStatus: "ready",
                        writable: description.writable === true,
                        conflicted:
                            state.conflicted ||
                            entry.ns !== state.namespace ||
                            entry.revision !== state.revision,
                    });
                    return;
                }
            }
            const modelKeys = parsed.models.map(() => `m-${++this.keySequence}`);
            const selectedKey =
                state.selectedKey === GENERIC_PROFILE_KEY
                    ? GENERIC_PROFILE_KEY
                    : GENERIC_PROFILE_KEY;
            this.publish({
                settingsStatus: "ready",
                namespace: entry.ns,
                revision: entry.revision,
                writable: description.writable === true,
                baseSettings: cloneJson(parsed),
                defaultsDraft: cloneJson(parsed.defaults),
                modelsDraft: cloneJson(parsed.models),
                modelKeys,
                promptsDraft: cloneJson(parsed.prompts),
                selectedKey,
                dirty: false,
                conflicted: false,
                saveError: null,
                saved: !discard && state.saved,
            });
        } catch (error) {
            if (this.isCurrent("settings", generation))
                this.publish({ settingsStatus: "error", settingsError: error });
        }
    }
    async reload() {
        await this.loadSettings(true);
    }
    async loadCatalog() {
        if (!this.active) return;
        const generation = this.bump("catalog");
        this.publish({ catalogStatus: "loading", catalogError: null });
        try {
            if (!this.remote?.models?.catalog) throw settingsProblem("summarySettingsTransport");
            const value = settingsValue(await this.remote.models.catalog());
            if (!this.isCurrent("catalog", generation)) return;
            this.publish({ ...summarySettingsCatalog(value), catalogStatus: "ready" });
        } catch (error) {
            if (this.isCurrent("catalog", generation))
                this.publish({ catalogStatus: "error", catalogError: error });
        }
    }
    async loadPresetSwitches() {
        if (!this.active) return;
        if (this.state.presetBusyId) {
            this.presetsRefreshPending = true;
            return;
        }
        return this.refreshPresetSnapshot();
    }
    async refreshPresetSnapshot(actionError = null) {
        this.presetsRefreshPending = false;
        const generation = this.bump("presets");
        this.publish({
            presetsStatus: "loading",
            presetsError: null,
            presetBusyId: null,
            presetActionError: actionError,
            presetSavedNotice: null,
        });
        try {
            if (!this.remote?.foldContextSettings?.presetSwitches) {
                if (!this.isCurrent("presets", generation)) return;
                this.publish({
                    presetsStatus: "ready",
                    presetsAvailable: false,
                    presetItems: [],
                });
                return;
            }
            const parsed = parsePresetSwitches(
                settingsValue(await this.remote.foldContextSettings.presetSwitches()),
            );
            if (!this.isCurrent("presets", generation)) return;
            this.publish({
                presetsStatus: "ready",
                presetsAvailable: parsed.available,
                presetItems: parsed.presets,
                presetsError: null,
            });
        } catch (error) {
            if (this.isCurrent("presets", generation))
                this.publish({ presetsStatus: "error", presetsError: error });
        }
    }
    canTogglePreset(item) {
        return (
            this.active &&
            this.state.presetsStatus === "ready" &&
            this.state.presetsAvailable &&
            !this.state.presetBusyId &&
            !!item?.editable &&
            !!item.revision &&
            typeof this.remote?.foldContextSettings?.setPresetEnabled === "function"
        );
    }
    async togglePreset(presetId, enabled) {
        const item = this.state.presetItems.find((row) => row.id === presetId);
        if (!this.canTogglePreset(item)) return false;
        const generation = this.bump("presets");
        this.publish({
            presetBusyId: presetId,
            presetActionError: null,
            presetSavedNotice: null,
        });
        try {
            const parsed = parsePresetSwitches(
                settingsValue(
                    await this.remote.foldContextSettings.setPresetEnabled(
                        presetId,
                        enabled,
                        item.revision,
                    ),
                ),
            );
            if (!this.isCurrent("presets", generation)) return false;
            this.publish({
                presetsStatus: "ready",
                presetsAvailable: parsed.available,
                presetItems: parsed.presets,
                presetBusyId: null,
                presetActionError: null,
                presetSavedNotice: { enabled, name: item.name },
            });
            return true;
        } catch (error) {
            // A rejected RPC may be a revision conflict without a distinct error code.
            if (this.isCurrent("presets", generation)) await this.refreshPresetSnapshot(error);
            return false;
        } finally {
            if (this.isCurrent("presets", generation) && this.presetsRefreshPending) {
                await this.loadPresetSwitches();
            }
        }
    }
    applyDraft(patch) {
        if (!this.canEdit()) return;
        const next = { ...this.state, ...patch };
        this.publish({
            ...patch,
            dirty: settingsDraftDirty(next),
            saved: false,
            saveError: null,
        });
    }
    activeModelIndex() {
        if (this.state.selectedKey === GENERIC_PROFILE_KEY) return -1;
        return this.state.modelKeys.indexOf(this.state.selectedKey);
    }
    addModelProfile() {
        if (!this.canEdit() || this.state.modelsDraft.length >= MAX_MODEL_PROFILES) return;
        const key = `m-${++this.keySequence}`;
        this.applyDraft({
            modelsDraft: [...this.state.modelsDraft, { provider: "", model: "" }],
            modelKeys: [...this.state.modelKeys, key],
            selectedKey: key,
        });
    }
    removeModelProfile(index) {
        if (!this.canEdit() || !this.state.modelsDraft[index]) return;
        const modelsDraft = this.state.modelsDraft.filter((_row, i) => i !== index);
        const modelKeys = this.state.modelKeys.filter((_key, i) => i !== index);
        const selectedKey =
            this.state.modelKeys[index] === this.state.selectedKey
                ? (modelKeys[Math.min(index, modelKeys.length - 1)] ?? GENERIC_PROFILE_KEY)
                : this.state.selectedKey;
        this.applyDraft({ modelsDraft, modelKeys, selectedKey });
    }
    changeModelRoute(index, field, value) {
        if (!this.canEdit() || !this.state.modelsDraft[index]) return;
        if (field !== "provider" && field !== "model") return;
        const modelsDraft = this.state.modelsDraft.map((row, i) => {
            if (i !== index) return row;
            const next = { ...row, [field]: value };
            if (field === "provider" && value !== row.provider) next.model = "";
            return next;
        });
        this.applyDraft({ modelsDraft });
    }
    updateActiveProfile(updater) {
        const index = this.activeModelIndex();
        if (index < 0) {
            const defaultsDraft = updater({ ...(this.state.defaultsDraft ?? {}) }, false);
            this.applyDraft({ defaultsDraft });
        } else {
            const modelsDraft = this.state.modelsDraft.map((row, i) =>
                i === index ? updater({ ...row }, true) : row,
            );
            this.applyDraft({ modelsDraft });
        }
    }
    changeField(key, value) {
        if (!this.canEdit()) return;
        this.updateActiveProfile((draft) => {
            if (value === undefined) delete draft[key];
            else draft[key] = value;
            return draft;
        });
    }
    changeSummaryField(key, value) {
        if (!this.canEdit()) return;
        this.updateActiveProfile((draft) => {
            const summary = { ...(draft.summary ?? {}) };
            if (value === undefined) delete summary[key];
            else summary[key] = value;
            if (Object.keys(summary).length === 0) delete draft.summary;
            else draft.summary = summary;
            return draft;
        });
    }
    materializeExternalModels(draft, isModel) {
        if (draft.summary?.models !== undefined) return [...draft.summary.models];
        if (isModel && this.state.defaultsDraft?.summary?.models !== undefined)
            return cloneJson(this.state.defaultsDraft.summary.models);
        return [];
    }
    addExternalModel() {
        if (!this.canEdit()) return;
        this.updateActiveProfile((draft, isModel) => {
            const models = this.materializeExternalModels(draft, isModel);
            if (models.length >= MAX_EXTERNAL_SUMMARY_MODELS) return draft;
            models.push({ provider: "", model: "", reasoningEffort: "low" });
            return { ...draft, summary: { ...(draft.summary ?? {}), models } };
        });
    }
    changeExternalModel(index, field, value) {
        if (!this.canEdit()) return;
        if (!["provider", "model", "reasoningEffort"].includes(field)) return;
        this.updateActiveProfile((draft, isModel) => {
            const models = this.materializeExternalModels(draft, isModel);
            if (!models[index]) return draft;
            const row = { ...models[index] };
            if (field === "provider" && value !== row.provider) row.model = "";
            if (field === "reasoningEffort" && value === "") delete row.reasoningEffort;
            else row[field] = value;
            models[index] = row;
            return { ...draft, summary: { ...(draft.summary ?? {}), models } };
        });
    }
    moveExternalModel(index, offset) {
        if (!this.canEdit() || ![-1, 1].includes(offset)) return;
        this.updateActiveProfile((draft, isModel) => {
            const models = this.materializeExternalModels(draft, isModel);
            const target = index + offset;
            if (index < 0 || index >= models.length || target < 0 || target >= models.length)
                return draft;
            [models[index], models[target]] = [models[target], models[index]];
            return { ...draft, summary: { ...(draft.summary ?? {}), models } };
        });
    }
    removeExternalModel(index) {
        if (!this.canEdit()) return;
        this.updateActiveProfile((draft, isModel) => {
            const models = this.materializeExternalModels(draft, isModel).filter(
                (_row, i) => i !== index,
            );
            return { ...draft, summary: { ...(draft.summary ?? {}), models } };
        });
    }
    addPrompt(name, body = "") {
        if (!this.canEdit() || this.state.promptsDraft.length >= MAX_SUMMARY_PROMPTS) return;
        const bytes = globalThis.crypto.getRandomValues(new Uint8Array(8));
        const id = `prompt-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
        this.applyDraft({
            promptsDraft: [...this.state.promptsDraft, { id, name, body }],
            activePrompt: id,
        });
    }
    editPrompt(id, field, value) {
        if (!this.canEdit() || (field !== "name" && field !== "body")) return;
        this.applyDraft({
            promptsDraft: this.state.promptsDraft.map((row) =>
                row.id === id ? { ...row, [field]: value } : row,
            ),
        });
    }
    removePrompt(id) {
        if (!this.canEdit()) return;
        const refs = findPromptReferences(this.state.defaultsDraft, this.state.modelsDraft);
        if (refs.some((ref) => ref.promptId === id)) return;
        this.applyDraft({
            promptsDraft: this.state.promptsDraft.filter((row) => row.id !== id),
            activePrompt: DEFAULT_SUMMARY_PROMPT_ID,
        });
    }
    validationError() {
        if (!this.state.defaultsDraft) return null;
        try {
            const payload = buildSettingsPayload(this.state);
            validateSettingsCompleteness(payload);
            return null;
        } catch (error) {
            return error;
        }
    }
    canSave() {
        return this.canEdit() && this.state.dirty && this.validationError() === null;
    }
    async save() {
        if (!this.canSave()) return false;
        const generation = this.bump("save");
        this.bump("settings");
        const { namespace, revision } = this.state;
        const payload = buildSettingsPayload(this.state);
        validateSettingsCompleteness(payload);
        const operations = [
            { op: "set", path: ["defaults"], value: payload.defaults },
            { op: "set", path: ["models"], value: payload.models },
            { op: "set", path: ["prompts"], value: payload.prompts },
        ];
        this.publish({ saving: true, saved: false, saveError: null });
        try {
            if (!this.remote?.settings?.mutate) throw settingsProblem("summarySettingsTransport");
            const entry = settingsValue(
                await this.remote.settings.mutate(namespace, operations, revision),
            );
            if (!this.isCurrent("save", generation)) return false;
            if (
                entry?.ns !== namespace ||
                !Number.isSafeInteger(entry.revision) ||
                entry.revision < revision
            )
                throw settingsProblem("summarySettingsResponse");
            const accepted = parseBackendSettingsValue(entry.value);
            const modelKeys = accepted.models.map(
                (_row, i) => this.state.modelKeys[i] ?? `m-${++this.keySequence}`,
            );
            const selectedKey =
                this.state.selectedKey === GENERIC_PROFILE_KEY ||
                modelKeys.includes(this.state.selectedKey)
                    ? this.state.selectedKey
                    : GENERIC_PROFILE_KEY;
            this.publish({
                revision: entry.revision,
                baseSettings: cloneJson(accepted),
                defaultsDraft: cloneJson(accepted.defaults),
                modelsDraft: cloneJson(accepted.models),
                modelKeys,
                promptsDraft: cloneJson(accepted.prompts),
                selectedKey,
                dirty: false,
                conflicted: false,
                saving: false,
                saved: true,
            });
            return true;
        } catch (error) {
            if (this.isCurrent("save", generation))
                this.publish({
                    saving: false,
                    saveError: error,
                    conflicted: error?.code === "settings/conflict",
                });
            return false;
        } finally {
            if (this.isCurrent("save", generation) && this.settingsRefreshPending) {
                await this.loadSettings();
            }
        }
    }
}

const summarySettingsCss = `
.fc-settings{display:flex;flex-direction:column;max-block-size:min(76dvh,58rem);min-width:0;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:1.55}
.fc-settings h3,.fc-settings h4,.fc-settings p{margin:0}
.fc-settings h4{font-size:14px;font-weight:600}
.fc-settings-note{color:var(--dsw-alias-label-secondary)}
.fc-settings-scroll{flex:1;min-height:0;overflow:auto;display:grid;gap:12px;padding-bottom:12px}
.fc-settings-tabs{display:flex;gap:6px;border-bottom:1px solid var(--dsw-alias-border-l1);padding-bottom:8px}
.fc-settings-tabs button[aria-current="true"]{background:var(--dsw-alias-bg-layer-3,var(--dsw-alias-bg-layer-2));border-color:var(--dsw-alias-brand-primary);font-weight:600}
.fc-settings-layout{display:grid;grid-template-columns:220px minmax(0,1fr);gap:14px;align-items:start}
.fc-settings-sidebar{display:grid;gap:8px;min-width:0;position:sticky;top:0}
.fc-settings-profile-list{list-style:none;margin:0;padding:0;display:grid;gap:6px}
.fc-settings-profile-item{width:100%;text-align:left;display:grid;gap:2px;padding:8px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);cursor:pointer}
.fc-settings-profile-item.fc-active{border-color:var(--dsw-alias-brand-primary);background:var(--dsw-alias-bg-layer-2)}
.fc-settings-profile-title{font-weight:500;display:flex;align-items:center;gap:6px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fc-settings-profile-sub{font-size:11.5px;color:var(--dsw-alias-label-secondary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.fc-settings-badge{font-size:11px;padding:1px 6px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);font-weight:400}
.fc-settings-add-profile{width:100%;justify-content:center}
.fc-settings-detail{display:grid;gap:12px;min-width:0}
.fc-settings-detail-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.fc-settings-route-box{padding:10px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1)}
.fc-settings-list{display:grid;gap:10px;list-style:none;padding:0;margin:0}
.fc-settings-list>li{min-width:0}
.fc-settings-row{min-width:0;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:12px 16px;margin:0;background:var(--dsw-alias-bg-layer-1);display:grid;gap:10px}
.fc-settings-row legend{font-weight:500;padding:0 5px}
.fc-settings-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.fc-settings-field{display:grid;gap:5px;min-width:0;align-content:start}
.fc-settings-effort{grid-column:1/-1}
.fc-settings select,.fc-settings input[type="text"],.fc-settings input[type="number"],.fc-settings textarea{box-sizing:border-box;min-width:0;max-width:100%;width:100%;padding:7px 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit}
.fc-settings textarea{resize:vertical;min-height:140px}
.fc-settings button{padding:6px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer}
.fc-settings button:disabled,.fc-settings select:disabled,.fc-settings input:disabled{opacity:.55;cursor:default}
.fc-settings :is(button,select,input,textarea):focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}
.fc-settings-primary{font-weight:500;margin-inline-start:auto}
.fc-settings-reset{padding:2px 7px;font-size:11.5px;margin-inline-start:6px}
.fc-settings-slider-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.fc-settings-slider-val{margin-inline-start:auto;font-size:12px;color:var(--dsw-alias-label-secondary)}
.fc-settings-range-row{display:flex;align-items:center;gap:10px}
.fc-settings-range-row input[type="range"]{flex:1;margin:0;accent-color:var(--dsw-alias-brand-primary)}
.fc-settings-range-end{font-size:12px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.fc-settings-inline-meta{display:flex;align-items:center;gap:4px;flex-wrap:wrap}
.fc-settings-source{color:var(--dsw-alias-label-secondary)}
.fc-settings-advanced{border-top:1px solid var(--dsw-alias-border-l1);padding-top:8px;display:grid;gap:10px}
.fc-settings-advanced summary{cursor:pointer;font-weight:500;color:var(--dsw-alias-label-secondary)}
.fc-settings-subpanel{display:grid;gap:8px;padding:10px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-layer-2)}
.fc-settings-subhead{display:flex;align-items:center;gap:8px}
.fc-settings-label{font-weight:500}
.fc-settings-ext-row{border:1px solid var(--dsw-alias-border-l1);border-radius:6px;padding:10px;background:var(--dsw-alias-bg-layer-1)}
.fc-settings-prompt-preview{margin:6px 0 0;padding:8px 10px;border-radius:6px;background:var(--dsw-alias-bg-layer-2);white-space:pre-wrap;word-break:break-word;font:inherit;font-size:12px;color:var(--dsw-alias-label-secondary);max-height:220px;overflow:auto}
.fc-prompts{display:grid;gap:12px}
.fc-presets{display:grid;gap:12px}
.fc-preset-row{display:flex;align-items:center;justify-content:space-between;gap:14px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:12px 14px;background:var(--dsw-alias-bg-layer-1)}
.fc-preset-info{display:grid;gap:4px;min-width:0;flex:1}
.fc-preset-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.fc-preset-name{font-weight:600;cursor:pointer}
.fc-preset-id{font-size:11.5px;color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2);padding:1px 6px;border-radius:4px}
.fc-badge-active{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}
.fc-preset-switch{display:inline-flex;align-items:center;gap:8px;flex:none;padding:5px 10px;border-radius:999px}
.fc-preset-switch-track{position:relative;display:inline-block;width:32px;height:18px;border-radius:999px;background:var(--dsw-alias-border-l1);transition:background-color .15s}
.fc-preset-switch.is-on .fc-preset-switch-track{background:var(--dsw-alias-brand-primary)}
.fc-preset-switch-thumb{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-bg-base,#fff);transition:transform .15s}
.fc-preset-switch.is-on .fc-preset-switch-thumb{transform:translateX(14px)}
.fc-preset-switch-text{font-size:12px;min-width:36px;text-align:left}
.fc-settings-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.fc-settings-row-actions{justify-content:flex-end;margin-top:8px}
.fc-settings-footer{border-top:1px solid var(--dsw-alias-border-l1);padding-top:10px;margin-top:4px}
.fc-settings-help{font-size:12px;color:var(--dsw-alias-label-secondary)}
.fc-settings-error{color:var(--dsw-alias-state-error-primary)}
.fc-settings-warning{color:var(--dsw-alias-state-warn-primary)}
@media(max-width:640px){.fc-settings-layout{grid-template-columns:minmax(0,1fr)}.fc-settings-sidebar{position:static}.fc-settings-fields{grid-template-columns:minmax(0,1fr)}}`;

function renderSummarySettings(controller, state, t, id) {
    const errorText = (error) =>
        [error?.key ? t(error.key) : "", text(error?.message)].filter(Boolean).join(": ");
    const message = (key, role = "status", detail = "") =>
        h(
            "p",
            {
                role,
                className: role === "alert" ? "fc-settings-error" : "fc-settings-note",
            },
            t(key),
            detail ? ` ${detail}` : "",
        );
    const validationErr = state.dirty ? controller.validationError() : null;
    const navBtn = (page, labelKey) =>
        h(
            "button",
            {
                type: "button",
                disabled: state.saving,
                "aria-current": state.page === page ? "true" : undefined,
                onClick: () => controller.navigate(page),
            },
            t(labelKey),
        );

    return h(
        "section",
        {
            className: "fc-settings",
            "aria-label": t("settingsTitle"),
            "aria-busy": state.saving || state.settingsStatus === "loading",
        },
        h("style", null, summarySettingsCss),
        h(
            "div",
            { className: "fc-settings-scroll" },
            h(
                "nav",
                { className: "fc-settings-tabs", "aria-label": t("settingsTitle") },
                navBtn("models", "settingsTabModels"),
                navBtn("prompts", "settingsTabPrompts"),
                navBtn("presets", "settingsTabPresets"),
            ),
            state.page !== "presets"
                ? h("p", { className: "fc-settings-note" }, t("settingsApplies"))
                : null,
            state.page !== "presets" && state.settingsStatus === "loading"
                ? message("summarySettingsLoading")
                : null,
            state.page !== "presets" && state.settingsError
                ? message("summarySettingsLoadFailed", "alert", errorText(state.settingsError))
                : null,
            state.page !== "presets" && state.settingsStatus === "ready" && !state.writable
                ? message("summarySettingsReadOnly")
                : null,
            state.page === "models" && state.catalogStatus === "loading"
                ? message("summarySettingsCatalogLoading")
                : null,
            state.page === "models" && state.catalogError
                ? message("summarySettingsCatalogFailed", "alert", errorText(state.catalogError))
                : null,
            state.page === "models" && state.catalogStatus === "ready" && state.failures.length > 0
                ? message("summarySettingsCatalogPartial")
                : null,
            state.settingsStatus === "ready" && state.page === "models"
                ? renderModelProfilesTab(controller, state, t, id)
                : null,
            state.settingsStatus === "ready" && state.page === "prompts"
                ? renderPromptTab(controller, state, t, id)
                : null,
            state.page === "presets" ? renderPresetsTab(controller, state, t, id) : null,
        ),
        state.page === "presets"
            ? h(
                  "div",
                  { className: "fc-settings-actions fc-settings-footer" },
                  state.presetActionError
                      ? message("presetsToggleFailed", "alert", errorText(state.presetActionError))
                      : null,
                  state.presetSavedNotice && !state.presetActionError
                      ? h(
                            "p",
                            { role: "status", className: "fc-settings-note" },
                            t(
                                state.presetSavedNotice.enabled
                                    ? "presetsEnabledNotice"
                                    : "presetsDisabledNotice",
                            ).replace("{name}", state.presetSavedNotice.name),
                        )
                      : null,
                  h(
                      "button",
                      {
                          type: "button",
                          className: "fc-settings-primary",
                          disabled: state.presetsStatus === "loading" || !!state.presetBusyId,
                          onClick: () => controller.loadPresetSwitches(),
                      },
                      t("presetsRefresh"),
                  ),
              )
            : h(
                  "div",
                  { className: "fc-settings-actions fc-settings-footer" },
                  state.conflicted ? message("summarySettingsConflict", "alert") : null,
                  state.saveError && !state.conflicted
                      ? message("summarySettingsSaveFailed", "alert", errorText(state.saveError))
                      : null,
                  validationErr && !state.conflicted && !state.saveError
                      ? message(
                            "settingsInvalidSummary",
                            "alert",
                            validationErr.key
                                ? t(validationErr.key)
                                : text(validationErr.path || validationErr.message),
                        )
                      : null,
                  state.dirty && !validationErr && !state.conflicted && !state.saveError
                      ? message("settingsDraft")
                      : null,
                  state.saved ? message("settingsSaved") : null,
                  state.page === "models"
                      ? h(
                            "button",
                            {
                                type: "button",
                                disabled: state.catalogStatus === "loading" || state.saving,
                                onClick: () => controller.loadCatalog(),
                            },
                            t("summarySettingsRefreshCatalog"),
                        )
                      : null,
                  state.settingsStatus === "error"
                      ? h(
                            "button",
                            {
                                type: "button",
                                disabled: state.saving,
                                onClick: () => controller.loadSettings(),
                            },
                            t("summarySettingsRetry"),
                        )
                      : null,
                  state.dirty || state.conflicted
                      ? h(
                            "button",
                            {
                                type: "button",
                                disabled: state.saving || state.settingsStatus === "loading",
                                onClick: () => controller.reload(),
                            },
                            t("summarySettingsReload"),
                        )
                      : null,
                  h(
                      "button",
                      {
                          type: "button",
                          className: "fc-settings-primary",
                          disabled: !controller.canSave(),
                          onClick: () => controller.save(),
                      },
                      t(state.saving ? "summarySettingsSaving" : "summarySettingsSave"),
                  ),
              ),
    );
}

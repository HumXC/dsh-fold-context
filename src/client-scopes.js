// Client-only settings pages. All persistence goes through the staged controller.
Object.assign(en, {
    settingsRouteOptions: "Summary mode",
    settingsAllPresets: "Common configuration",
    settingsSaveTo: "Save to {preset}",
    settingsScope: "Policy scope",
    settingsGeneric: "Common configuration",
    settingsSharedModels: "Summary models",
    settingsDraft: "Save or discard this draft before changing pages or presets.",
    settingsUnknown: "Unavailable",
    settingsUnavailable:
        "The preset configuration could not be read. Effective values are unavailable.",
    settingsYamlReadOnly:
        "To preserve YAML references, edit this preset using General Settings → Open configuration file.",
    settingsDiscovery: "Preset discovery unavailable",
    settingsRefresh: "Refresh presets",
    settingsDiscovering: "Loading presets…",
    settingsEffective: "Effective value",
    settingsBaseline: "Agent preset",
    settingsDefault: "Plugin default",
    settingsPresetSaved: "Preset saved. Existing sessions keep their preset revision.",
    settingsUnset: "Not configured",
});
Object.assign(zh, {
    settingsRouteOptions: "摘要方式",
    settingsAllPresets: "通用配置",
    settingsSaveTo: "保存到「{preset}」",
    settingsScope: "策略配置范围",
    settingsGeneric: "通用配置",
    settingsSharedModels: "摘要模型",
    settingsDraft: "请先保存或放弃草稿，再切换页面或预设。",
    settingsUnknown: "不可用",
    settingsUnavailable: "无法读取该预设的配置，不能确定实际生效值。",
    settingsYamlReadOnly: "为保留 YAML 引用，请通过「通用设置 → 打开配置文件」编辑此预设。",
    settingsDiscovery: "无法发现预设",
    settingsRefresh: "刷新预设",
    settingsDiscovering: "正在读取预设…",
    settingsEffective: "生效值",
    settingsBaseline: "Agent 预设",
    settingsDefault: "插件默认值",
    settingsPresetSaved: "预设已保存。现有会话继续使用其绑定的预设版本。",
    settingsUnset: "未配置",
});
function effectivePolicyField(state, group, key, draft, perModel, route) {
    const present = (v) => v !== undefined && !(typeof v === "string" && !v.trim());
    const overrideSource = state.selectedPreset ? "settingsBaseline" : "settingsGeneric";
    if (present(draft)) return { value: draft, source: overrideSource };
    if (route && state.policyDraft.compaction.modelPolicies?.length !== 0) {
        const inherited = inheritedPolicyModels(state).rows.find(
            (row) => row.provider === route.provider && row.model === route.model,
        );
        const value = inherited?.[key];
        if (present(value)) return { value, source: "settingsGeneric" };
    }
    const localField = state.policyDraft[group]?.[key];
    if (perModel && present(localField)) return { value: localField, source: overrideSource };
    if (state.selectedPreset) {
        const generic = state.genericPolicy[group]?.[key];
        if (present(generic)) return { value: generic, source: "settingsGeneric" };
    }
    const fallback = POLICY_GROUPS.find((g) => g.key === group)?.fields.find(
        (f) => f.key === key,
    )?.default;
    return {
        value: fallback ?? undefined,
        source: state.selectedPreset ? "settingsDefault" : "policyDefaultPreview",
    };
}
function inheritedPolicyModels(state) {
    if (state.selectedPreset) {
        const generic = state.genericPolicy.compaction.modelPolicies;
        if (generic !== undefined) return { rows: generic, source: "settingsGeneric" };
    }
    return { rows: [], source: "settingsDefault" };
}
function renderSettingsNavigation(controller, state, t, id) {
    const disabled = state.dirty || state.saving;
    const go = (page, key) =>
        h(
            "button",
            {
                type: "button",
                disabled: disabled && state.page !== page,
                "aria-current": state.page === page ? "true" : undefined,
                onClick: () => controller.navigate(page),
            },
            t(key),
        );
    return h(
        "div",
        { className: "fc-settings-navigation fc-policy-models" },
        h(
            "nav",
            { className: "fc-settings-tabs", "aria-label": t("policySettingsTitle") },
            go("home", "policyTitle"),
            go("models", "settingsSharedModels"),
            go("prompts", "promptTab"),
            go("cache-prices", "cachePricesTab"),
        ),
        !["home", "cache-prices"].includes(state.page)
            ? null
            : h(
                  "div",
                  { className: "fc-settings-field" },
                  h("label", { htmlFor: `${id}-scope` }, t("settingsScope")),
                  h(
                      "div",
                      { className: "fc-settings-scope-row" },
                      h(
                          "select",
                          {
                              id: `${id}-scope`,
                              value: state.selectedPreset,
                              disabled: disabled || !state.genericPolicy,
                              onChange: (event) => controller.selectPreset(event.target.value),
                          },
                          h("option", { value: "" }, t("settingsAllPresets")),
                          ...(state.selectedPreset && !controller.preset()
                              ? [
                                    h(
                                        "option",
                                        { key: state.selectedPreset, value: state.selectedPreset },
                                        `${state.selectedPreset} (${t("settingsUnknown")})`,
                                    ),
                                ]
                              : []),
                          ...state.presets.map((p) =>
                              h("option", { key: p.id, value: p.id }, p.name || p.id),
                          ),
                      ),
                      h(
                          "button",
                          {
                              type: "button",
                              className: "fc-settings-refresh",
                              disabled: disabled || state.presetStatus === "loading",
                              "aria-label": t("settingsRefresh"),
                              "aria-busy": state.presetStatus === "loading",
                              title: t("settingsRefresh"),
                              onClick: () => controller.loadPresets(),
                          },
                          h("span", { "aria-hidden": true }, "↻"),
                      ),
                  ),
                  state.presetStatus === "loading"
                      ? h("p", { role: "status" }, t("settingsDiscovering"))
                      : null,
                  state.presetStatus === "error"
                      ? h(
                            "p",
                            { role: "alert", className: "fc-settings-error" },
                            t("settingsDiscovery"),
                            ": ",
                            state.presetError?.message || t("settingsUnknown"),
                        )
                      : null,
                  state.selectedPreset && !controller.presetReadable()
                      ? h("p", { role: "status" }, t("settingsUnavailable"))
                      : state.selectedPreset && state.presetYamlReadOnly
                        ? h("p", { role: "status" }, t("settingsYamlReadOnly"))
                        : null,
              ),
    );
}

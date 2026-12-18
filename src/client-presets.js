// Agent preset enable/disable tab; applies immediately per preset via foldContextSettings RPC.
Object.assign(zh, {
    settingsTabPresets: "预设启用",
    presetsDescription:
        "选择哪些 Agent 预设使用 dsh-fold-context 压缩引擎。开关即时写入配置并对新建会话生效；已有会话保留创建时绑定的预设版本。",
    presetsLoading: "正在读取 Agent 预设…",
    presetsLoadFailed: "无法读取 Agent 预设",
    presetsUnavailable: "当前运行环境未提供预设配置编辑器，暂无法在此切换预设。",
    presetsEmpty: "当前 profile 中没有可管理的 Agent 预设。",
    presetsRefresh: "刷新预设",
    presetsDefaultBadge: "默认预设",
    presetsStateFold: "已启用 Fold",
    presetsStateBasic: "默认压缩 (compaction-basic)",
    presetsStateNone: "未配置压缩",
    presetsStateOther: "其他引擎：{engine}",
    presetsStateUnreadable: "结构不可自动编辑",
    presetsReadOnlyYaml:
        "为保留跨节点 YAML 锚点/别名，请通过「通用设置 → 打开配置文件」编辑此预设。",
    presetsReadOnlyExpr: "此预设包含动态表达式或 include 引用，请直接编辑配置文件。",
    presetsReadOnlyOther: "此预设已挂载其他压缩配置，未自动覆盖。",
    presetsReadOnlyAmbiguous: "无法唯一定位此预设的配置声明。",
    presetsReadOnlyUnavailable: "当前环境不支持编辑预设配置。",
    presetsToggleOn: "已启用",
    presetsToggleOff: "未启用",
    presetsToggleBusy: "更新中…",
    presetsEnabledNotice: "已为「{name}」启用 Fold（新会话生效）。",
    presetsDisabledNotice: "已为「{name}」停用 Fold 并恢复原压缩配置（新会话生效）。",
    presetsToggleFailed: "切换预设失败",
    presetsDraftReminder: "「模型配置 / 提示词库」中仍有未保存的修改，切回对应标签页后可保存。",
});

Object.assign(en, {
    settingsTabPresets: "Agent presets",
    presetsDescription:
        "Choose which Agent presets mount dsh-fold-context. Toggles apply immediately to new sessions; existing sessions keep their bound preset revision.",
    presetsLoading: "Loading Agent presets…",
    presetsLoadFailed: "Could not load Agent presets",
    presetsUnavailable:
        "Preset configuration editor is unavailable in this runtime; toggles are read-only.",
    presetsEmpty: "No Agent presets were found in this profile.",
    presetsRefresh: "Refresh presets",
    presetsDefaultBadge: "Default",
    presetsStateFold: "Fold enabled",
    presetsStateBasic: "Default compaction (compaction-basic)",
    presetsStateNone: "No compaction engine",
    presetsStateOther: "Other engine: {engine}",
    presetsStateUnreadable: "Not auto-editable",
    presetsReadOnlyYaml:
        "To preserve YAML anchors/aliases, edit this preset via General Settings → Open configuration file.",
    presetsReadOnlyExpr:
        "This preset uses dynamic expressions or include rows; edit the profile YAML directly.",
    presetsReadOnlyOther:
        "This preset mounts a different compaction configuration and will not be overwritten automatically.",
    presetsReadOnlyAmbiguous: "Could not locate a unique configuration entry for this preset.",
    presetsReadOnlyUnavailable: "Preset editing is unavailable in this runtime.",
    presetsToggleOn: "Enabled",
    presetsToggleOff: "Off",
    presetsToggleBusy: "Updating…",
    presetsEnabledNotice: "Enabled Fold for “{name}” (applies to new sessions).",
    presetsDisabledNotice:
        "Disabled Fold and restored compaction for “{name}” (applies to new sessions).",
    presetsToggleFailed: "Could not update preset",
    presetsDraftReminder:
        "Unsaved changes remain in Model profiles / Prompts; return to those tabs to save them.",
});

const PRESET_STATES = new Set(["fold", "basic", "none", "other", "unreadable"]);

function parsePresetSwitches(value) {
    if (!object(value) || typeof value.available !== "boolean" || !Array.isArray(value.presets))
        throw settingsProblem("summarySettingsResponse");
    const presets = value.presets.map((row) => {
        if (
            !object(row) ||
            !text(row.id) ||
            !text(row.name) ||
            typeof row.isDefault !== "boolean" ||
            typeof row.enabled !== "boolean" ||
            !PRESET_STATES.has(row.state) ||
            typeof row.editable !== "boolean" ||
            (row.engineName !== null && !text(row.engineName)) ||
            (row.readOnlyReason !== null && !text(row.readOnlyReason)) ||
            (row.revision !== null && !text(row.revision))
        )
            throw settingsProblem("summarySettingsResponse");
        return {
            id: row.id,
            name: row.name,
            ...(text(row.description) ? { description: row.description } : {}),
            isDefault: row.isDefault,
            enabled: row.enabled,
            state: row.state,
            engineName: row.engineName,
            editable: row.editable,
            readOnlyReason: row.readOnlyReason,
            revision: row.revision,
        };
    });
    return { available: value.available, presets };
}

function presetStateLabel(item, t) {
    if (item.state === "fold") return t("presetsStateFold");
    if (item.state === "basic") return t("presetsStateBasic");
    if (item.state === "none") return t("presetsStateNone");
    if (item.state === "other")
        return t("presetsStateOther").replace("{engine}", item.engineName || "?");
    return t("presetsStateUnreadable");
}

function presetReadOnlyMessage(reason, t) {
    if (reason === "yaml_references") return t("presetsReadOnlyYaml");
    if (reason === "expression_or_include") return t("presetsReadOnlyExpr");
    if (reason === "other_engine") return t("presetsReadOnlyOther");
    if (reason === "ambiguous_entry") return t("presetsReadOnlyAmbiguous");
    if (reason === "editor_unavailable") return t("presetsReadOnlyUnavailable");
    return "";
}

function renderPresetsTab(controller, state, t, id) {
    const items = list(state.presetItems);
    return h(
        "div",
        { className: "fc-presets" },
        h("p", { className: "fc-settings-note" }, t("presetsDescription")),
        state.dirty
            ? h(
                  "p",
                  { className: "fc-settings-warning", role: "status" },
                  t("presetsDraftReminder"),
              )
            : null,
        state.presetsStatus === "loading" && items.length === 0
            ? h("p", { className: "fc-settings-note", role: "status" }, t("presetsLoading"))
            : null,
        state.presetsStatus === "error"
            ? h(
                  "p",
                  { className: "fc-settings-error", role: "alert" },
                  t("presetsLoadFailed"),
                  state.presetsError?.message ? `: ${state.presetsError.message}` : "",
              )
            : null,
        state.presetsStatus === "ready" && !state.presetsAvailable
            ? h("p", { className: "fc-settings-note", role: "status" }, t("presetsUnavailable"))
            : null,
        state.presetsStatus === "ready" && state.presetsAvailable && items.length === 0
            ? h("p", { className: "fc-settings-note", role: "status" }, t("presetsEmpty"))
            : null,
        items.length > 0
            ? h(
                  "ul",
                  { className: "fc-settings-list fc-preset-list" },
                  ...items.map((item) => {
                      const busy = state.presetBusyId === item.id;
                      const switchId = `${id}-preset-${item.id}`;
                      const roHint = !item.editable
                          ? presetReadOnlyMessage(item.readOnlyReason, t)
                          : "";
                      return h(
                          "li",
                          { key: item.id, className: "fc-preset-row" },
                          h(
                              "div",
                              { className: "fc-preset-info" },
                              h(
                                  "div",
                                  { className: "fc-preset-head" },
                                  h(
                                      "label",
                                      { htmlFor: switchId, className: "fc-preset-name" },
                                      item.name,
                                  ),
                                  item.name !== item.id
                                      ? h("code", { className: "fc-preset-id" }, item.id)
                                      : null,
                                  item.isDefault
                                      ? h(
                                            "span",
                                            { className: "fc-settings-badge" },
                                            t("presetsDefaultBadge"),
                                        )
                                      : null,
                                  h(
                                      "span",
                                      {
                                          className: `fc-settings-badge${item.enabled ? " fc-badge-active" : ""}`,
                                      },
                                      presetStateLabel(item, t),
                                  ),
                              ),
                              item.description
                                  ? h("p", { className: "fc-settings-help" }, item.description)
                                  : null,
                              roHint
                                  ? h(
                                        "p",
                                        { className: "fc-settings-help fc-settings-warning" },
                                        roHint,
                                    )
                                  : null,
                          ),
                          h(
                              "button",
                              {
                                  id: switchId,
                                  type: "button",
                                  role: "switch",
                                  className: `fc-preset-switch${item.enabled ? " is-on" : ""}`,
                                  "aria-checked": item.enabled ? "true" : "false",
                                  "aria-label": `${item.name} · ${t("settingsTabPresets")}`,
                                  disabled: !controller.canTogglePreset(item),
                                  onClick: () => controller.togglePreset(item.id, !item.enabled),
                              },
                              h(
                                  "span",
                                  { className: "fc-preset-switch-track", "aria-hidden": true },
                                  h("span", { className: "fc-preset-switch-thumb" }),
                              ),
                              h(
                                  "span",
                                  { className: "fc-preset-switch-text" },
                                  busy
                                      ? t("presetsToggleBusy")
                                      : t(item.enabled ? "presetsToggleOn" : "presetsToggleOff"),
                              ),
                          ),
                      );
                  }),
              )
            : null,
    );
}

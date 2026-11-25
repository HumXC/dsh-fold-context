Object.assign(en, {
    promptTab: "Prompts",
    promptDefault: "Built-in default",
    promptCustom: "Custom prompt",
    promptCopy: "Copy as custom",
    promptAdd: "Add prompt",
    promptName: "Prompt name",
    promptBody: "Prompt text",
    promptSelection: "Summary prompt",
    promptDescription:
        "Manage the summary text shared by Agent presets. Choose the prompt for each preset under Runtime policies.",
    promptMissing: "Missing prompt {id}. Summaries use the built-in default.",
    promptUsedBy: "Used by {presets}",
    promptUnused: "No presets use this prompt.",
    promptInUse: "Switch these presets to another prompt before deleting this one.",
    promptDefaultHelp: "Used by presets without a custom selection.",
    promptSaved: "Prompts saved.",
    promptLoadFailed: "Could not load summary prompts",
    promptReadOnly: "The prompt catalog is read-only here.",
    promptUnknownReferences: "Deletion is unavailable because references could not be verified for {presets}.",
});
Object.assign(zh, {
    promptTab: "提示词",
    promptDefault: "内置默认",
    promptCustom: "自定义提示词",
    promptCopy: "复制为自定义",
    promptAdd: "新增提示词",
    promptName: "提示词名称",
    promptBody: "提示词正文",
    promptSelection: "摘要提示词",
    promptDescription: "在此管理 Agent 预设共用的摘要正文。可在运行策略中为每个预设选择提示词。",
    promptMissing: "缺少提示词 {id}，摘要将使用内置默认。",
    promptUsedBy: "使用此提示词的预设：{presets}",
    promptUnused: "没有预设使用此提示词。",
    promptInUse: "请先为这些预设换用其他提示词，再删除此项。",
    promptDefaultHelp: "未选择自定义提示词的预设使用此正文。",
    promptSaved: "提示词已保存。",
    promptLoadFailed: "无法读取摘要提示词",
    promptReadOnly: "在此处只能查看提示词库。",
    promptUnknownReferences: "无法核实以下预设的引用，暂不能删除提示词：{presets}。"
});

function parsePromptCatalog(value) {
    if (
        !object(value) ||
        !text(value.revision) ||
        !Array.isArray(value.prompts) ||
        !value.prompts.every(
            (row) => object(row) && text(row.id) && text(row.name) && text(row.body),
        ) ||
        !Array.isArray(value.references) ||
        !value.references.every(
            (row) => object(row) && text(row.promptId) && text(row.id) && text(row.name),
        ) ||
        (value.unknownPresets !== undefined &&
            (!Array.isArray(value.unknownPresets) || !value.unknownPresets.every(text)))
    )
        throw settingsProblem("summarySettingsResponse");
    return value;
}

function renderPromptPicker(controller, state, t, id) {
    const fieldId = `${id}-summary-prompt`;
    const loaded = state.promptStatus === "ready";
    const missing =
        loaded &&
        state.presetPrompt !== DEFAULT_SUMMARY_PROMPT_ID &&
        !state.promptRows.some(({ id }) => id === state.presetPrompt);
    const hint = missing ? t("promptMissing").replace("{id}", state.presetPrompt) : "";
    return h(
        "div",
        { className: "fc-settings-field" },
        h("label", { htmlFor: fieldId }, t("promptSelection")),
        h(
            "select",
            {
                id: fieldId,
                value: state.presetPrompt,
                disabled: !controller.canEdit() || !loaded,
                "aria-describedby": hint ? `${fieldId}-status` : undefined,
                onChange: (event) => controller.selectPresetPrompt(event.target.value),
            },
            h("option", { value: DEFAULT_SUMMARY_PROMPT_ID }, t("promptDefault")),
            state.presetPrompt !== DEFAULT_SUMMARY_PROMPT_ID &&
                !state.promptRows.some(({ id }) => id === state.presetPrompt)
                ? h("option", { value: state.presetPrompt, disabled: true }, state.presetPrompt)
                : null,
            ...state.promptRows.map(({ id, name }) => h("option", { key: id, value: id }, name)),
        ),
        hint
            ? h(
                  "p",
                  { id: `${fieldId}-status`, role: "status", className: "fc-settings-warning" },
                  hint,
              )
            : null,
    );
}

function renderPromptTab(controller, state, t, id) {
    const editable = controller.canEdit();
    const rows = [
        { id: DEFAULT_SUMMARY_PROMPT_ID, name: t("promptDefault"), body: DEFAULT_SUMMARY_PROMPT },
        ...state.promptRows,
    ];
    const row = rows.find(({ id }) => id === state.activePrompt) ?? rows[0];
    const builtin = row.id === DEFAULT_SUMMARY_PROMPT_ID;
    const references = state.promptReferences.filter(({ promptId }) => promptId === row.id);
    const referenced = references.map(({ id, name }) => (name === id ? id : `${name} (${id})`));
    const prefix = `${id}-prompt`;
    return h(
        "div",
        { className: "fc-prompts" },
        h("p", { className: "fc-settings-note" }, t("promptDescription")),
        h(
            "div",
            { className: "fc-settings-field" },
            h("label", { htmlFor: `${prefix}-choose` }, t("promptSelection")),
            h(
                "select",
                {
                    id: `${prefix}-choose`,
                    value: row.id,
                    onChange: (event) => controller.publish({ activePrompt: event.target.value }),
                },
                ...rows.map(({ id, name }) =>
                    h("option", { key: id, value: id }, name.trim() || t("promptCustom")),
                ),
            ),
        ),
        h(
            "fieldset",
            { className: "fc-settings-row fc-prompts-editor", key: row.id },
            h("legend", null, builtin ? t("promptDefault") : t("promptCustom")),
            builtin
                ? null
                : h(
                      "div",
                      { className: "fc-settings-field" },
                      h("label", { htmlFor: `${prefix}-name` }, t("promptName")),
                      h("input", {
                          id: `${prefix}-name`,
                          value: row.name,
                          readOnly: !editable,
                          required: true,
                          maxLength: MAX_SUMMARY_PROMPT_NAME,
                          onChange: (event) =>
                              controller.editPrompt(row.id, "name", event.target.value),
                      }),
                  ),
            h(
                "div",
                { className: "fc-settings-field" },
                h("label", { htmlFor: `${prefix}-body` }, t("promptBody")),
                h("textarea", {
                    id: `${prefix}-body`,
                    rows: 10,
                    value: row.body,
                    readOnly: builtin || !editable,
                    required: !builtin,
                    maxLength: MAX_SUMMARY_PROMPT_BODY,
                    onChange: (event) => controller.editPrompt(row.id, "body", event.target.value),
                }),
            ),
            h(
                "p",
                { className: "fc-settings-note" },
                builtin
                    ? t("promptDefaultHelp")
                    : referenced.length
                      ? t("promptUsedBy").replace("{presets}", referenced.join(", "))
                      : state.unknownPromptPresets.length ? null : t("promptUnused"),
            ),
            !builtin && referenced.length
                ? h("p", { className: "fc-settings-help" }, t("promptInUse"))
                : null,
            !builtin && state.unknownPromptPresets.length
                ? h("p", { className: "fc-settings-help" }, t("promptUnknownReferences")
                    .replace("{presets}", state.unknownPromptPresets.join(", ")))
                : null,
            h(
                "div",
                { className: "fc-settings-actions" },
                h(
                    "button",
                    {
                        type: "button",
                        disabled: !editable || state.promptRows.length >= MAX_SUMMARY_PROMPTS,
                        onClick: () => controller.addPrompt(t("promptCustom")),
                    },
                    t("promptAdd"),
                ),
                builtin
                    ? h(
                          "button",
                          {
                              type: "button",
                              disabled: !editable || state.promptRows.length >= MAX_SUMMARY_PROMPTS,
                              onClick: () => controller.addPrompt(t("promptDefault"), row.body),
                          },
                          t("promptCopy"),
                      )
                    : h(
                          "button",
                          {
                              type: "button",
                              disabled: !editable || !!referenced.length || !!state.unknownPromptPresets.length,
                              onClick: () => controller.removePrompt(row.id),
                          },
                          t("summarySettingsDelete"),
                      ),
            ),
        ),
    );
}

const promptSettingsCss = `
.fc-prompts,.fc-prompts-editor{display:grid;gap:12px}
.fc-prompts :is(input,textarea){box-sizing:border-box;width:100%;min-width:0;padding:7px 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit}
.fc-prompts textarea{resize:vertical}.fc-prompts textarea:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:3px}
`;

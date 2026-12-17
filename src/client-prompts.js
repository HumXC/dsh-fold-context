// Shared summary prompt library tab; persisted atomically with defaults/models via remote.settings.
Object.assign(en, {
    promptDefault: "Built-in default",
    promptCustom: "Custom prompt",
    promptCopy: "Copy as custom",
    promptAdd: "Add prompt",
    promptName: "Prompt name",
    promptBody: "Prompt text",
    promptSelection: "Summary prompt",
    promptPreview: "Preview prompt text",
    promptDescription:
        "Manage summary prompt templates shared by General and model profiles. Assign prompts under Model profiles.",
    promptMissing: "Missing prompt {id}. Summaries use the built-in default.",
    promptUsedBy: "Used by: {targets}",
    promptUnused: "Not referenced by any model profile.",
    promptInUse: "Switch those profiles to another prompt before deleting this one.",
    promptDefaultHelp: "Used when no custom prompt is selected.",
});
Object.assign(zh, {
    promptDefault: "内置默认",
    promptCustom: "自定义提示词",
    promptCopy: "复制为自定义",
    promptAdd: "新增提示词",
    promptName: "提示词名称",
    promptBody: "提示词正文",
    promptSelection: "摘要提示词",
    promptPreview: "预览提示词正文",
    promptDescription:
        "管理可供「通用」及各自定义模型选用的摘要提示词模板。在「模型配置」中为模型分配提示词。",
    promptMissing: "缺少提示词 {id}，摘要将使用内置默认。",
    promptUsedBy: "当前引用：{targets}",
    promptUnused: "当前没有模型配置引用此提示词。",
    promptInUse: "请先将引用此项的模型配置改用其他提示词，再删除。",
    promptDefaultHelp: "未选择自定义提示词时使用此内置正文。",
});

function renderPromptTab(controller, state, t, id) {
    const editable = controller.canEdit();
    const rows = [
        { id: DEFAULT_SUMMARY_PROMPT_ID, name: t("promptDefault"), body: DEFAULT_SUMMARY_PROMPT },
        ...list(state.promptsDraft),
    ];
    const row = rows.find(({ id: itemId }) => itemId === state.activePrompt) ?? rows[0];
    const builtin = row.id === DEFAULT_SUMMARY_PROMPT_ID;
    const refs = findPromptReferences(state.defaultsDraft, state.modelsDraft)
        .filter((ref) => ref.promptId === row.id)
        .map((ref) => (ref.id === "__defaults__" ? t("settingsGenericName") : ref.label));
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
                ...rows.map(({ id: itemId, name }) =>
                    h("option", { key: itemId, value: itemId }, name.trim() || t("promptCustom")),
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
                    : refs.length
                      ? t("promptUsedBy").replace("{targets}", refs.join(", "))
                      : t("promptUnused"),
            ),
            !builtin && refs.length
                ? h("p", { className: "fc-settings-help" }, t("promptInUse"))
                : null,
            h(
                "div",
                { className: "fc-settings-actions" },
                h(
                    "button",
                    {
                        type: "button",
                        disabled:
                            !editable || list(state.promptsDraft).length >= MAX_SUMMARY_PROMPTS,
                        onClick: () => controller.addPrompt(t("promptCustom")),
                    },
                    t("promptAdd"),
                ),
                builtin
                    ? h(
                          "button",
                          {
                              type: "button",
                              disabled:
                                  !editable ||
                                  list(state.promptsDraft).length >= MAX_SUMMARY_PROMPTS,
                              onClick: () => controller.addPrompt(t("promptDefault"), row.body),
                          },
                          t("promptCopy"),
                      )
                    : h(
                          "button",
                          {
                              type: "button",
                              disabled: !editable || refs.length > 0,
                              onClick: () => controller.removePrompt(row.id),
                          },
                          t("summarySettingsDelete"),
                      ),
            ),
        ),
    );
}

// Injected into the Client factory at build time; only Host theme tokens are shared.
Object.assign(zh, {
    policySettingsTitle: "上下文压缩设置",
    policyTitle: "运行策略",
    policyDescription: "各预设可单独设置策略。未填写的字段使用通用配置或插件默认值。",
    policyApplies: "修改在下一次安全决策边界生效；进行中的摘要继续使用原配置。",
    policyInherit: "使用默认值",
    policyCustom: "使用自定义配置",
    policyReset: "恢复本组继承",
    policyCostPriority: "成本优先",
    policyContextPriority: "上下文优先",
    policyDefaultPreview: "默认预览",
    policyOn: "开启",
    policyOff: "关闭",
    policyModelsInherit: "使用默认模型策略",
    policyModelsExplicit: "使用此模型策略列表（空列表表示不使用任何模型策略）",
    policyModelsCopy: "复制继承的模型策略",
    policyModelsClear: "使用空模型策略列表",
    policyInvalid: "配置有误，请检查：",
    policyFieldInvalid: "请输入符合范围和格式要求的值。",
    policyModelsTitle: "按会话模型覆盖",
    policyModelsHelp:
        "按供应商和模型精确匹配，同一路由不能重复；只填写需要覆盖的值。供应商或模型暂不可用时保留原值。",
    policyModelsEmpty: "尚无模型专属策略。",
    policyModelsAdd: "添加模型策略",
    policyModelRow: "会话模型策略 {index}",
    summarySettingsSavedAll: "已保存。修改在下一次安全决策边界生效。",
});
Object.assign(en, {
    policySettingsTitle: "Context compression settings",
    policyTitle: "Runtime policies",
    policyDescription:
        "Each preset can set its own policy. Omitted fields use the common settings or plugin defaults.",
    policyApplies:
        "Changes apply at the next safe decision boundary; active summaries keep their configuration.",
    policyInherit: "Use default",
    policyCustom: "Use custom settings",
    policyReset: "Reset group inheritance",
    policyCostPriority: "Cost priority",
    policyContextPriority: "Context priority",
    policyDefaultPreview: "Default preview",
    policyOn: "On",
    policyOff: "Off",
    policyModelsInherit: "Use default model policies",
    policyModelsExplicit: "Use this model policy list (an empty list selects no model policies)",
    policyModelsCopy: "Copy inherited model policies",
    policyModelsClear: "Use an empty model policy list",
    policyInvalid: "Check these settings:",
    policyFieldInvalid: "Enter a value within the allowed range and format.",
    policyModelsTitle: "Per-session-model overrides",
    policyModelsHelp:
        "Match provider and model exactly, with no duplicate routes. Fill only values to override. Saved routes remain intact when unavailable.",
    policyModelsEmpty: "No per-model policies yet.",
    policyModelsAdd: "Add model policy",
    policyModelRow: "Session model policy {index}",
    summarySettingsSavedAll: "Saved. Changes apply at the next safe decision boundary.",
});
const policyTextKey = (group, field, suffix = "label") => `policy_${group}_${field}_${suffix}`;
for (const group of POLICY_GROUPS) {
    for (const [language, dictionary] of [
        ["zh", zh],
        ["en", en],
    ]) {
        dictionary[policyTextKey(group.key, "group")] = group.label[language];
        dictionary[policyTextKey(group.key, "group", "help")] = group.help[language];
        for (const field of group.fields) {
            dictionary[policyTextKey(group.key, field.key)] = field.label[language];
            dictionary[policyTextKey(group.key, field.key, "help")] = field.help[language];
            for (const choice of field.choices ?? [])
                dictionary[policyTextKey(group.key, field.key, choice.value)] =
                    choice.label[language];
        }
    }
}
function policyDraftPayload(draft) {
    const result = {};
    const convert = (fields, values) => {
        const converted = { ...values };
        for (const field of fields) {
            const value = converted[field.key];
            if (value === undefined || (typeof value === "string" && value.trim() === ""))
                delete converted[field.key];
            else if (typeof value === "string" && ["number", "integer"].includes(field.type))
                converted[field.key] = Number(value);
        }
        return converted;
    };
    for (const group of POLICY_GROUPS) {
        const entry = draft[group.key] ?? {};
        const values = convert(group.fields, entry);
        if (group.key === "compaction" && entry.modelPolicies !== undefined)
            values.modelPolicies = entry.modelPolicies.map((row) =>
                convert(
                    group.fields.filter((field) => field.perModel),
                    row,
                ),
            );
        result[group.key] = values;
    }
    return normalizePolicyOverrides(result);
}
function policyDraftDirty(draft, baseline) {
    try {
        return JSON.stringify(policyDraftPayload(draft)) !== JSON.stringify(baseline);
    } catch {
        return true;
    }
}
function policyErrorLabel(error, t) {
    const parts = (error?.path ?? "").split(".");
    const group = POLICY_GROUPS.find((group) => group.key === parts[0]);
    if (!group) return t("policyFieldInvalid");
    const prefix = t(policyTextKey(group.key, "group"));
    if (parts[1] === "modelPolicies") {
        const row = t("policyModelRow").replace("{index}", String(Number(parts[2] ?? 0) + 1));
        return `${prefix} · ${row}${parts[3] ? ` · ${t(policyTextKey(group.key, parts[3]))}` : ""}`;
    }
    return `${prefix}${parts[1] ? ` · ${t(policyTextKey(group.key, parts[1]))}` : ""}`;
}
function renderPolicySettings(controller, state, t, id) {
    if (!state.policyDraft) return null;
    const editable = controller.canEdit();
    const error = controller.policyError();
    const renderField = (
        group,
        field,
        value,
        disabled,
        onChange,
        prefix,
        path = `${group.key}.${field.key}`,
    ) => {
        const inputId = `${prefix}-${field.key}`;
        const title = t(policyTextKey(group.key, field.key));
        const invalid = error?.path === path;
        const attributes = {
            id: inputId,
            disabled,
            value:
                field.type === "boolean" && typeof value === "boolean"
                    ? String(value)
                    : (value ?? ""),
            "aria-label": `${t(policyTextKey(group.key, "group"))} · ${prefix.includes("-model-") ? `${t("policyModelRow").replace("{index}", String(Number(prefix.split("-model-").at(-1)) + 1))} · ` : ""}${title}`,
            "aria-describedby": `${inputId}-effective ${inputId}-help${invalid ? ` ${inputId}-error` : ""}`,
            "aria-invalid": invalid || undefined,
            onChange: (event) =>
                onChange(
                    event.target.value === ""
                        ? ""
                        : field.type === "boolean"
                          ? event.target.value === "true"
                          : event.target.value,
                ),
        };
        const rangeInherited = value === undefined || value === "";
        const isRoute = prefix.includes("-model-");
        const effective = effectivePolicyField(state, group.key, field.key, value, isRoute);
        const display =
            effective.value === undefined
                ? t("settingsUnset")
                : field.type === "boolean"
                  ? t(effective.value ? "policyOn" : "policyOff")
                  : field.type === "enum"
                    ? t(policyTextKey(group.key, field.key, effective.value))
                    : String(effective.value);
        const rangeValue = rangeInherited ? effective.value : value;
        const control =
            field.control === "range" && rangeValue !== undefined
                ? h(
                      "div",
                      { className: "fc-policy-range" },
                      h("input", {
                          ...attributes,
                          type: "range",
                          min: field.min,
                          max: field.max,
                          step: 1,
                          value: rangeValue,
                          "aria-valuetext": rangeInherited
                              ? `${t("policyInherit")} · ${t(effective.source)}: ${rangeValue}`
                              : String(rangeValue),
                      }),
                      h(
                          "div",
                          { className: "fc-policy-range-labels" },
                          h("span", null, t("policyCostPriority")),
                          h("span", null, t("policyContextPriority")),
                      ),
                      h(
                          "output",
                          { htmlFor: inputId },
                          rangeInherited
                              ? `${t(effective.source)}: ${rangeValue}`
                              : String(rangeValue),
                      ),
                      h(
                          "button",
                          {
                              type: "button",
                              disabled: disabled || rangeInherited,
                              "aria-label": `${title} · ${t("policyInherit")}`,
                              onClick: () => onChange(""),
                          },
                          t("policyInherit"),
                      ),
                  )
                : field.type === "boolean" || field.type === "enum"
                  ? h(
                        "select",
                        attributes,
                        h("option", { value: "" }, t("policyInherit")),
                        ...(field.type === "boolean"
                            ? [
                                  h("option", { key: "on", value: "true" }, t("policyOn")),
                                  h("option", { key: "off", value: "false" }, t("policyOff")),
                              ]
                            : field.choices.map((choice) =>
                                  h(
                                      "option",
                                      { key: choice.value, value: choice.value },
                                      t(policyTextKey(group.key, field.key, choice.value)),
                                  ),
                              )),
                    )
                  : h("input", {
                        ...attributes,
                        type: field.type === "tokens" ? "text" : "number",
                        value: Array.isArray(value) ? value.join(", ") : (value ?? ""),
                        min: field.min,
                        max: field.max,
                        step: field.type === "integer" ? 1 : "any",
                        placeholder: effective.value === undefined ? t(effective.source) : display,
                    });
        return h(
            "div",
            { className: "fc-settings-field", key: field.key },
            h("label", { htmlFor: inputId }, title),
            control,
            h(
                "p",
                { id: `${inputId}-effective`, className: "fc-settings-help" },
                `${t(effective.source === "policyDefaultPreview" ? "policyDefaultPreview" : "settingsEffective")}: ${display} · ${t(effective.source)}`,
            ),
            h(
                "p",
                { id: `${inputId}-help`, className: "fc-settings-help" },
                t(policyTextKey(group.key, field.key, "help")),
            ),
            invalid
                ? h(
                      "p",
                      { id: `${inputId}-error`, role: "alert", className: "fc-settings-error" },
                      t("policyFieldInvalid"),
                  )
                : null,
        );
    };
    const renderModels = (group, disabled) => {
        const rows = state.policyDraft.compaction.modelPolicies ?? [];
        const localList = state.policyDraft.compaction.modelPolicies !== undefined;
        const { rows: inherited, source: inheritedSource } = inheritedPolicyModels(state);
        return h(
            "div",
            { className: "fc-policy-models" },
            h("h4", null, t("policyModelsTitle")),
            h("p", { className: "fc-settings-note" }, t("policyModelsHelp")),
            h(
                "p",
                { className: "fc-settings-note" },
                t(
                    state.policyDraft.compaction.modelPolicies === undefined
                        ? "policyModelsInherit"
                        : "policyModelsExplicit",
                ),
            ),
            h(
                "button",
                {
                    type: "button",
                    disabled: disabled || state.policyDraft.compaction.modelPolicies === undefined,
                    onClick: () => controller.inheritPolicyModels(),
                },
                t("policyModelsInherit"),
            ),
            !localList && inherited.length
                ? h(
                      "div",
                      { className: "fc-settings-actions" },
                      h(
                          "button",
                          {
                              type: "button",
                              disabled,
                              onClick: () => controller.overridePolicyModels(true),
                          },
                          t("policyModelsCopy"),
                      ),
                      h(
                          "button",
                          {
                              type: "button",
                              disabled,
                              onClick: () => controller.overridePolicyModels(false),
                          },
                          t("policyModelsClear"),
                      ),
                  )
                : null,
            !localList && state.selectedPreset
                ? h(
                      "div",
                      { className: "fc-settings-note" },
                      h(
                          "p",
                          null,
                          `${t("settingsEffective")}: ${inherited.length} · ${t(inheritedSource)}`,
                      ),
                      inherited.length
                          ? h(
                                "ul",
                                null,
                                ...inherited.map((row) =>
                                    h(
                                        "li",
                                        { key: JSON.stringify([row.provider, row.model]) },
                                        `${row.provider} / ${row.model}`,
                                        ...group.fields
                                            .filter(
                                                (field) =>
                                                    field.perModel && row[field.key] !== undefined,
                                            )
                                            .map(
                                                (field) =>
                                                    ` · ${t(policyTextKey(group.key, field.key))}: ${row[field.key]}`,
                                            ),
                                    ),
                                ),
                            )
                          : null,
                  )
                : null,
            !rows.length && (localList || !state.selectedPreset || !inherited.length)
                ? h("p", { className: "fc-settings-note" }, t("policyModelsEmpty"))
                : null,
            ...rows.map((row, index) => {
                const rowId = `${id}-model-${index}`;
                const rowTitle = t("policyModelRow").replace("{index}", String(index + 1));
                const provider = state.groups.find((group) => group.id === row.provider);
                const models = provider?.models ?? [];
                const routeSelect = (key, options, label) =>
                    h(
                        "div",
                        { className: "fc-settings-field", key },
                        h("label", { htmlFor: `${rowId}-${key}` }, t(label)),
                        h(
                            "select",
                            {
                                id: `${rowId}-${key}`,
                                value: row[key],
                                disabled: disabled || state.catalogStatus !== "ready",
                                "aria-label": `${rowTitle} · ${t(label)}`,
                                onChange: (event) =>
                                    controller.changePolicyModel(index, key, event.target.value),
                            },
                            h(
                                "option",
                                { value: "" },
                                t(
                                    key === "provider"
                                        ? "summarySettingsChooseProvider"
                                        : "summarySettingsChooseModel",
                                ),
                            ),
                            row[key] && !options.some((option) => option.id === row[key])
                                ? h(
                                      "option",
                                      { value: row[key] },
                                      `${row[key]} (${t("summarySettingsUnavailable")})`,
                                  )
                                : null,
                            ...options.map((option) =>
                                h("option", { key: option.id, value: option.id }, option.name),
                            ),
                        ),
                    );
                return h(
                    "fieldset",
                    { key: state.policyRowKeys[index], className: "fc-settings-row", disabled },
                    h("legend", null, rowTitle),
                    h(
                        "div",
                        { className: "fc-settings-fields" },
                        routeSelect("provider", state.groups, "summarySettingsProvider"),
                        routeSelect("model", models, "summarySettingsModel"),
                        ...group.fields
                            .filter((field) => field.perModel)
                            .map((field) =>
                                renderField(
                                    group,
                                    field,
                                    row[field.key],
                                    disabled,
                                    (value) =>
                                        controller.changePolicyModel(index, field.key, value),
                                    rowId,
                                    `compaction.modelPolicies.${index}.${field.key}`,
                                ),
                            ),
                    ),
                    h(
                        "div",
                        { className: "fc-settings-actions fc-settings-row-actions" },
                        ...[
                            [
                                "summarySettingsUp",
                                () => controller.movePolicyModel(index, -1),
                                index === 0,
                            ],
                            [
                                "summarySettingsDown",
                                () => controller.movePolicyModel(index, 1),
                                index === rows.length - 1,
                            ],
                            [
                                "summarySettingsDelete",
                                () => controller.removePolicyModel(index),
                                false,
                            ],
                        ].map(([label, onClick, boundary]) =>
                            h(
                                "button",
                                {
                                    key: label,
                                    type: "button",
                                    disabled: disabled || boundary,
                                    "aria-label": `${rowTitle} · ${t(label)}`,
                                    onClick,
                                },
                                t(label),
                            ),
                        ),
                    ),
                );
            }),
            h(
                "button",
                {
                    type: "button",
                    disabled:
                        disabled ||
                        (localList ? rows : inherited).length >= 128 ||
                        state.catalogStatus !== "ready" ||
                        !state.groups.some((group) => group.models.length),
                    onClick: () => controller.addPolicyModel(),
                },
                t("policyModelsAdd"),
            ),
        );
    };
    return h(
        "div",
        { className: "fc-policy-settings" },
        h("h3", null, t("policyTitle")),
        h("p", { className: "fc-settings-note" }, t("policyDescription")),
        h("p", { className: "fc-settings-note" }, t("policyApplies")),
        error
            ? h(
                  "p",
                  { role: "alert", className: "fc-settings-error" },
                  `${t("policyInvalid")} ${policyErrorLabel(error, t)}`,
              )
            : null,
        ...POLICY_GROUPS.map((group) => {
            const entry = state.policyDraft[group.key];
            const title = t(policyTextKey(group.key, "group"));
            const groupId = `${id}-policy-${group.key}`;
            const disabled = !editable;
            return h(
                "details",
                { key: group.key, className: "fc-policy-group" },
                h(
                    "summary",
                    null,
                    h("span", null, title),
                    h(
                        "span",
                        { className: "fc-settings-note" },
                        t(Object.keys(entry).length ? "policyCustom" : "policyInherit"),
                    ),
                ),
                h(
                    "div",
                    { className: "fc-policy-body" },
                    h(
                        "p",
                        { className: "fc-settings-note" },
                        t(policyTextKey(group.key, "group", "help")),
                    ),
                    h(
                        "div",
                        { className: "fc-settings-fields" },
                        ...group.fields.map((field) =>
                            renderField(
                                group,
                                field,
                                entry[field.key],
                                disabled,
                                (value) => controller.changePolicy(group.key, field.key, value),
                                groupId,
                            ),
                        ),
                    ),
                    group.key === "compaction" ? renderModels(group, disabled) : null,
                    h(
                        "button",
                        {
                            type: "button",
                            disabled: !editable,
                            "aria-label": `${title} · ${t("policyReset")}`,
                            onClick: () => controller.resetPolicy(group.key),
                        },
                        t("policyReset"),
                    ),
                ),
            );
        }),
    );
}
const policySettingsCss = `
.fc-policy-settings,.fc-policy-body,.fc-policy-models{display:grid;gap:14px;min-width:0}.fc-policy-settings{padding-top:8px}.fc-settings h4{margin:0;font:inherit;font-weight:500}
.fc-policy-group{min-width:0;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1)}.fc-policy-group>summary{cursor:pointer;padding:12px 16px;font-weight:500}.fc-policy-group>summary>span:last-child{float:right;margin-inline-start:8px;font-size:12px;font-weight:400}.fc-policy-body{padding:0 16px 16px}
.fc-settings input:is([type=number],[type=text]){box-sizing:border-box;min-width:0;max-width:100%;width:100%;padding:7px 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit}.fc-settings input:disabled{opacity:.55;cursor:default}.fc-settings-help{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5}.fc-settings input[aria-invalid=true]{border-color:var(--dsw-alias-state-error-primary)}
.fc-policy-range{display:grid;gap:8px;min-width:0}.fc-policy-range input[type=range]{width:100%;margin:0;accent-color:var(--dsw-alias-label-primary)}.fc-policy-range-labels{display:flex;justify-content:space-between;gap:12px;color:var(--dsw-alias-label-secondary);font-size:12px}.fc-policy-range output{font-variant-numeric:tabular-nums}.fc-policy-range button{justify-self:start}
.fc-settings-scroll{min-block-size:0;overflow:auto;display:grid;gap:16px;padding:4px;scrollbar-gutter:stable}.fc-settings-footer{flex:none;padding:12px 4px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.fc-settings .fc-settings-tabs{display:flex;gap:16px;border-bottom:1px solid var(--dsw-alias-border-l1)}.fc-settings .fc-settings-tabs button{border:0;border-bottom:2px solid transparent;border-radius:0;background:none;padding:6px 2px;color:var(--dsw-alias-label-secondary)}.fc-settings .fc-settings-tabs button[aria-current=true]{border-bottom-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary);font-weight:600;opacity:1}
.fc-settings-scope-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px}.fc-settings-refresh{min-width:36px}.fc-settings-refresh span{display:inline-block;font-size:18px;line-height:1}@media(prefers-reduced-motion:no-preference){.fc-settings-refresh[aria-busy=true] span{animation:fc-settings-spin 1s linear infinite}@keyframes fc-settings-spin{to{transform:rotate(360deg)}}}
@media(max-width:600px){.fc-policy-group>summary>span:last-child{float:none;display:block;margin:4px 0 0}}
`;

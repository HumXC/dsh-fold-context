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
    policyModelsInherit: "恢复通用模型覆盖",
    policyModelsClear: "停用通用模型覆盖",
    policyModelsBlocked: "此预设已停用通用模型覆盖。添加模型策略后，也会恢复继承通用的模型覆盖。",
    policyModelRemove: "移除模型策略",
    policyReleaseBreakEven: "常规压力下，首轮输入成本至少打平时才释放。",
    policyReleaseLimit:
        "常规压力下，每净释放 1 个 token，首轮最多多付约 {cost} 个未命中 token 的成本。",
    policyReleaseFirst: "常规压力下优先释放，首轮额外成本不设上限。",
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
    policyModelsInherit: "Restore common model overrides",
    policyModelsClear: "Skip common model overrides",
    policyModelsBlocked:
        "This preset skips common per-model overrides. Adding a model policy also restores inherited model overrides.",
    policyModelRemove: "Remove model policy",
    policyReleaseBreakEven:
        "At normal pressure, release only if the first request at least breaks even.",
    policyReleaseLimit:
        "At normal pressure, each net token released allows up to about {cost} uncached tokens in extra first-request cost.",
    policyReleaseFirst:
        "At normal pressure, prioritize release without capping its extra first-request cost.",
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
        route,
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
        const isRoute = route !== undefined;
        const effective = effectivePolicyField(state, group.key, field.key, value, isRoute, route);
        const display =
            effective.value === undefined
                ? t("settingsUnset")
                : field.type === "boolean"
                  ? t(effective.value ? "policyOn" : "policyOff")
                  : field.type === "enum"
                    ? t(policyTextKey(group.key, field.key, effective.value))
                    : String(effective.value);
        const invalidMessage = invalid
            ? h(
                  "p",
                  { id: `${inputId}-error`, role: "alert", className: "fc-settings-error" },
                  t("policyFieldInvalid"),
              )
            : null;
        if (field.control === "range") {
            const inherited = value === undefined || value === "";
            const preference = Number(effective.value);
            const valid =
                Number.isInteger(preference) && preference >= field.min && preference <= field.max;
            let guidance;
            if (valid) {
                if (preference === 0) guidance = t("policyReleaseBreakEven");
                else if (preference === 100) guidance = t("policyReleaseFirst");
                else {
                    const cost = Number((preference / (100 - preference)).toFixed(2));
                    guidance = t("policyReleaseLimit").replace("{cost}", String(cost));
                }
            }
            return h(
                "div",
                { className: "fc-policy-range", key: field.key },
                h(
                    "div",
                    { className: "fc-policy-range-control" },
                    h("label", { htmlFor: inputId, className: "fc-policy-range-label" }, title),
                    h("input", {
                        ...attributes,
                        "aria-label": title,
                        "aria-describedby": `${inputId}-effective${guidance ? ` ${inputId}-help` : ""}${invalid ? ` ${inputId}-error` : ""}`,
                        type: "range",
                        min: field.min,
                        max: field.max,
                        step: 1,
                        value: valid ? preference : field.default,
                        "aria-valuetext": valid ? `${display} · ${t(effective.source)}` : undefined,
                    }),
                    h(
                        "div",
                        { className: "fc-policy-range-labels" },
                        h("span", null, `${field.min} ${t("policyCostPriority")}`),
                        h("span", null, `${field.max} ${t("policyContextPriority")}`),
                    ),
                ),
                h(
                    "div",
                    { className: "fc-policy-range-info" },
                    h(
                        "div",
                        { className: "fc-policy-range-status" },
                        h(
                            "p",
                            { id: `${inputId}-effective`, className: "fc-policy-range-value" },
                            h("strong", null, display),
                            h("span", null, t(effective.source)),
                        ),
                        !inherited
                            ? h(
                                  "button",
                                  {
                                      type: "button",
                                      disabled,
                                      "aria-label": `${title} · ${t("policyInherit")}`,
                                      onClick: () => onChange(""),
                                  },
                                  t("policyInherit"),
                              )
                            : null,
                    ),
                    guidance
                        ? h(
                              "p",
                              { id: `${inputId}-help`, className: "fc-policy-range-guide" },
                              guidance,
                          )
                        : null,
                    invalidMessage,
                ),
            );
        }
        const control =
            field.type === "boolean" || field.type === "enum"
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
                `${t("settingsEffective")}: ${display} · ${t(effective.source)}`,
            ),
            h(
                "p",
                { id: `${inputId}-help`, className: "fc-settings-help" },
                t(policyTextKey(group.key, field.key, "help")),
            ),
            invalidMessage,
        );
    };
    const renderModels = (group, fields, disabled) => {
        const local = state.policyDraft.compaction.modelPolicies;
        const rows = local ?? [];
        const { rows: inherited, source } = inheritedPolicyModels(state);
        const blocked = Boolean(state.selectedPreset && local?.length === 0);
        const inheritedOnly = blocked
            ? []
            : inherited.filter(
                  (row) =>
                      !rows.some(
                          (override) =>
                              override.provider === row.provider && override.model === row.model,
                      ),
              );
        const formatInheritedRow = (row) =>
            [
                `${row.provider} / ${row.model}`,
                ...fields
                    .filter(({ key }) => row[key] !== undefined)
                    .map(({ key }) => `${t(policyTextKey(group.key, key))}: ${row[key]}`),
            ].join(" · ");
        return h(
            "div",
            { className: "fc-policy-models" },
            h("h4", null, t("policyModelsTitle")),
            h("p", { className: "fc-settings-note" }, t("policyModelsHelp")),
            blocked ? h("p", { className: "fc-settings-note" }, t("policyModelsBlocked")) : null,
            blocked || (local === undefined && inherited.length)
                ? h(
                      "button",
                      {
                          type: "button",
                          disabled,
                          onClick: () => controller.setEmptyPolicyModels(!blocked),
                      },
                      t(blocked ? "policyModelsInherit" : "policyModelsClear"),
                  )
                : null,
            inheritedOnly.length
                ? h(
                      "div",
                      { className: "fc-settings-note" },
                      h("p", null, t(source)),
                      h(
                          "ul",
                          null,
                          ...inheritedOnly.map((row) =>
                              h(
                                  "li",
                                  { key: JSON.stringify([row.provider, row.model]) },
                                  formatInheritedRow(row),
                              ),
                          ),
                      ),
                  )
                : null,
            !rows.length && !inheritedOnly.length && !blocked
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
                        ...fields.map((field) =>
                            renderField(
                                group,
                                field,
                                row[field.key],
                                disabled,
                                (value) => controller.changePolicyModel(index, field.key, value),
                                rowId,
                                `compaction.modelPolicies.${index}.${field.key}`,
                                row,
                            ),
                        ),
                    ),
                    h(
                        "div",
                        { className: "fc-settings-actions fc-settings-row-actions" },
                        h(
                            "button",
                            {
                                type: "button",
                                disabled,
                                "aria-label": `${rowTitle} · ${t("policyModelRemove")}`,
                                onClick: () => controller.removePolicyModel(index),
                            },
                            t("policyModelRemove"),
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
                        (local?.length ?? 0) >= 128 ||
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
            const fields = group.fields;
            const compact = group.key === "scheduling";
            const custom =
                fields.some(({ key }) => entry[key] !== undefined && entry[key] !== "") ||
                (group.key === "compaction" && entry.modelPolicies !== undefined);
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
                        t(custom ? "policyCustom" : "policyInherit"),
                    ),
                ),
                h(
                    "div",
                    { className: "fc-policy-body" },
                    compact
                        ? null
                        : h(
                              "p",
                              { className: "fc-settings-note" },
                              t(policyTextKey(group.key, "group", "help")),
                          ),
                    h(
                        "div",
                        { className: compact ? "fc-policy-release" : "fc-settings-fields" },
                        ...fields.map((field) =>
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
                    group.key === "compaction"
                        ? renderModels(
                              group,
                              fields.filter((field) => field.perModel),
                              disabled,
                          )
                        : null,
                    compact
                        ? null
                        : h(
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
.fc-policy-release{container-type:inline-size}
.fc-policy-range{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:center;gap:16px;min-width:0}
.fc-policy-range-control,.fc-policy-range-info{display:grid;gap:6px;min-width:0}
.fc-policy-range-label{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.fc-policy-range input[type=range]{width:100%;min-height:24px;margin:0;accent-color:var(--dsw-alias-brand-primary)}
.fc-policy-range-labels,.fc-policy-range-status,.fc-policy-range-value{display:flex;align-items:center;justify-content:space-between;gap:8px}
.fc-policy-range-status,.fc-policy-range-value{flex-wrap:wrap}
.fc-policy-range-labels,.fc-policy-range-value span,.fc-policy-range-guide{color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5}
.fc-policy-range-value strong{font-size:16px;font-variant-numeric:tabular-nums}
.fc-policy-range-info{border-inline-start:1px solid var(--dsw-alias-border-l1);padding-inline-start:16px}
@container(max-width:440px){
    .fc-policy-range{grid-template-columns:minmax(0,1fr);gap:10px}
    .fc-policy-range-info{border-inline-start:0;border-block-start:1px solid var(--dsw-alias-border-l1);padding:8px 0 0}
}
.fc-settings-scroll{min-block-size:0;overflow:auto;display:grid;gap:16px;padding:4px;scrollbar-gutter:stable}.fc-settings-footer{flex:none;padding:12px 4px 0;border-top:1px solid var(--dsw-alias-border-l1)}
.fc-settings .fc-settings-tabs{display:flex;gap:16px;border-bottom:1px solid var(--dsw-alias-border-l1)}.fc-settings .fc-settings-tabs button{border:0;border-bottom:2px solid transparent;border-radius:0;background:none;padding:6px 2px;color:var(--dsw-alias-label-secondary)}.fc-settings .fc-settings-tabs button[aria-current=true]{border-bottom-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary);font-weight:600;opacity:1}
.fc-settings-scope-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px}.fc-settings-refresh{min-width:36px}.fc-settings-refresh span{display:inline-block;font-size:18px;line-height:1}@media(prefers-reduced-motion:no-preference){.fc-settings-refresh[aria-busy=true] span{animation:fc-settings-spin 1s linear infinite}@keyframes fc-settings-spin{to{transform:rotate(360deg)}}}
@media(max-width:600px){.fc-policy-group>summary>span:last-child{float:none;display:block;margin:4px 0 0}}
`;

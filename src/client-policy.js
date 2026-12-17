// Model-centric settings editor & normalization helpers injected into the Client factory.
Object.assign(zh, {
    settingsTabModels: "模型配置",
    settingsTabPrompts: "提示词库",
    settingsTitle: "上下文压缩设置",
    settingsApplies: "修改在下一次安全决策边界生效；进行中的摘要继续使用原配置。",
    settingsDraft: "有未保存的更改，点击保存后生效。",
    settingsSaved: "已保存。修改在下一次安全决策边界生效。",
    settingsProfilesHeading: "模型档案",
    settingsGenericName: "通用",
    settingsGenericTag: "默认",
    settingsGenericHelp: "应用于所有未单独配置的模型，并作为各自定义模型未填写项的默认继承值。",
    settingsModelHelp: "仅填写需要覆盖的参数；留空或选择「继承通用」时自动沿用「通用」配置。",
    settingsModelAdd: "添加模型配置",
    settingsModelDelete: "删除此模型配置",
    settingsModelNew: "未选择模型",
    settingsModelDuplicate: "同一供应商与模型不能重复配置。",
    settingsSectionSchedule: "调度与成本",
    settingsSectionSummary: "摘要执行",
    settingsSectionPrompt: "摘要提示词",
    settingsSectionFallback: "失败回退与独立请求选项",
    settingsInheritGeneric: "继承「通用」",
    settingsUseDefault: "使用默认值",
    settingsResetInherit: "恢复继承",
    settingsEffective: "生效值",
    settingsSourceModel: "本模型覆盖",
    settingsSourceGeneric: "来自「通用」",
    settingsSourceDefault: "插件默认",
    settingsOn: "开启",
    settingsOff: "关闭",
    settingsAutoLabel: "自动摘要",
    settingsAutoHelp:
        "允许按 EOQ 最优水位主动生成摘要；关闭后仍支持手动释放、context_compact 与窗口安全兜底。",
    settingsBalanceLabel: "注意力与成本平衡",
    settingsBalanceHelp: "0 = 纯成本最优；50 = 均衡；100 = 极致精简上下文保注意力。",
    settingsCostPriority: "成本优先",
    settingsContextPriority: "上下文优先",
    settingsBalanceBreakEven: "纯成本最优：严格按多步 Prompt Cache 回本与延后摘要收益决策。",
    settingsBalanceWeight: "注意力权重 λ ≈ {lambda}：综合权衡上下文信噪比与缓存重建成本。",
    settingsBalanceMax: "极致注意力优先：立即释放所有正收益的已消费内容，保持上下文精简。",
    settingsCacheRatioLabel: "缓存读价比",
    settingsCacheRatioHelp: "缓存命中输入价 ÷ 未命中输入价（0–1，如 0.1 表示十分之一）。",
    settingsCacheWriteRatioLabel: "缓存写价比",
    settingsCacheWriteRatioHelp:
        "缓存写入价 ÷ 未命中输入价（0–5，如 Anthropic 5m=1.25、1h=2；隐式缓存模型不产生写入计费）。",
    settingsOutputRatioLabel: "输出价比",
    settingsOutputRatioHelp:
        "输出价 ÷ 未命中输入价（0–50，默认 4；同步用于 EOQ 调度与会话统计折算）。",
    settingsInputPriceLabel: "输入单价（$/1M，可选）",
    settingsInputPriceHelp:
        "每百万未缓存输入 token 价格（如 3）；填写后可按金额展示并支持跨模型摘要汇率折算。",
    settingsInputPriceNone: "未设置（仅按等效 token）",
    settingsInputPriceClear: "清除单价",
    settingsTargetTokensLabel: "目标水位（token，可选）",
    settingsTargetTokensHelp: "留空由 EOQ 公式自动推导；支持 120k / 1.5m 等写法。",
    settingsTargetTokensAuto: "EOQ 自动推导",
    settingsTargetTokensForceAuto: "改为 EOQ 自动",
    settingsMaxTokensLabel: "摘要输出上限",
    settingsMaxTokensHelp: "限制摘要正文与思考 token 的最大输出预算。",
    settingsRemindersLabel: "释放候选提醒",
    settingsRemindersHelp: "仅在存在值得立即释放的大块候选时注入 <system-reminder> 提醒。",
    settingsSummaryModeLabel: "摘要方式",
    settingsSummaryModeSession: "沿用当前会话压缩（默认，复用前缀缓存）",
    settingsSummaryModeOther: "使用其他模型独立压缩",
    settingsSummaryModeHelp:
        "沿用当前会话可复用主模型热缓存并保持高质量；选择其他模型时按列表顺序独立调用。",
    settingsEffortLabel: "摘要思考等级",
    settingsEffortHelp:
        "默认 low 兼顾速度与质量；不支持推理的模型会自动省略，使用自定义档位的模型自动降级至最低档。",
    settingsEffortLow: "low（低 · 推荐默认）",
    settingsEffortMedium: "medium（中）",
    settingsEffortHigh: "high（高）",
    settingsEffortInherit: "跟随当前会话",
    settingsEffortAuto: "模型默认（不强制指定）",
    settingsFallbackLabel: "失败或超窗回退",
    settingsFallbackSelf: "回退到当前模型独立请求（默认）",
    settingsFallbackModels: "回退到指定的其他模型列表",
    settingsFallbackNone: "禁止降级（仅限会话内压缩）",
    settingsExternalModelsLabel: "目标摘要模型列表",
    settingsExternalModelsHelp: "按从上到下的顺序尝试，失败时自动顺延下一项。",
    settingsExternalModelsEmpty: "请至少添加一个目标摘要模型。",
    settingsExternalModelAdd: "添加目标模型",
    settingsInputReasoningLabel: "独立摘要：历史思考",
    settingsInputReasoningOmit: "省略历史思考",
    settingsInputReasoningPreserve: "保留历史思考",
    settingsInputImagesLabel: "独立摘要：图片处理",
    settingsInputImagesAuto: "按目标模型能力自动处理",
    settingsInputImagesReferences: "仅保留图片引用",
    settingsBadgeSession: "会话",
    settingsBadgeOther: "外部模型",
    settingsFieldInvalid: "请输入符合范围和格式要求的值。",
    settingsInvalidSummary: "配置有误，请检查：",
});

Object.assign(en, {
    settingsTabModels: "Model profiles",
    settingsTabPrompts: "Prompts",
    settingsTitle: "Context compression settings",
    settingsApplies:
        "Changes apply at the next safe decision boundary; active summaries keep their snapshot.",
    settingsDraft: "You have unsaved changes.",
    settingsSaved: "Saved. Changes apply at the next safe decision boundary.",
    settingsProfilesHeading: "Model profiles",
    settingsGenericName: "General",
    settingsGenericTag: "Default",
    settingsGenericHelp:
        "Applies to every model without a custom profile and provides inherited defaults for omitted model fields.",
    settingsModelHelp:
        "Only fill values to override; omitted fields automatically inherit from General.",
    settingsModelAdd: "Add model profile",
    settingsModelDelete: "Delete model profile",
    settingsModelNew: "Select a model",
    settingsModelDuplicate: "Duplicate provider and model routes are not allowed.",
    settingsSectionSchedule: "Scheduling and cost",
    settingsSectionSummary: "Summary execution",
    settingsSectionPrompt: "Summary prompt",
    settingsSectionFallback: "Fallback and standalone request options",
    settingsInheritGeneric: "Inherit from General",
    settingsUseDefault: "Use default",
    settingsResetInherit: "Reset to inherited",
    settingsEffective: "Effective",
    settingsSourceModel: "Model override",
    settingsSourceGeneric: "From General",
    settingsSourceDefault: "Plugin default",
    settingsOn: "On",
    settingsOff: "Off",
    settingsAutoLabel: "Automatic summaries",
    settingsAutoHelp:
        "Trigger proactive summaries at the EOQ watermark. Disabling still allows context_release, context_compact, and safety recovery.",
    settingsBalanceLabel: "Attention vs. cost balance",
    settingsBalanceHelp:
        "0 = pure cost optimal; 50 = balanced; 100 = leanest context for attention.",
    settingsCostPriority: "Cost priority",
    settingsContextPriority: "Context priority",
    settingsBalanceBreakEven:
        "Pure cost optimal: decide strictly from multi-step prompt cache break-even and deferred compaction gain.",
    settingsBalanceWeight:
        "Attention weight λ ≈ {lambda}: balances context signal-to-noise against prompt cache rebuild cost.",
    settingsBalanceMax:
        "Maximum attention priority: release all positive-saving consumed items immediately.",
    settingsCacheRatioLabel: "Cache read cost ratio",
    settingsCacheRatioHelp: "Cached input price divided by uncached input price (0–1, e.g. 0.1).",
    settingsCacheWriteRatioLabel: "Cache write cost ratio",
    settingsCacheWriteRatioHelp:
        "Cache write price divided by uncached input price (0–5, e.g. 1.25; only applies when provider reports cache writes).",
    settingsOutputRatioLabel: "Output cost ratio",
    settingsOutputRatioHelp:
        "Output token price divided by uncached input price (0–50, default 4; used by both EOQ scheduling and savings stats).",
    settingsInputPriceLabel: "Input price ($/1M, optional)",
    settingsInputPriceHelp:
        "Uncached input USD per 1M tokens (e.g. 3); enables USD estimates and cross-model summary conversion.",
    settingsInputPriceNone: "Unset (equiv. tokens only)",
    settingsInputPriceClear: "Clear price",
    settingsTargetTokensLabel: "Target watermark (tokens, optional)",
    settingsTargetTokensHelp: "Leave blank for automatic EOQ watermark; supports 120k / 1.5m.",
    settingsTargetTokensAuto: "Auto (EOQ)",
    settingsTargetTokensForceAuto: "Use EOQ auto",
    settingsMaxTokensLabel: "Summary output limit",
    settingsMaxTokensHelp: "Maximum output token budget for summary text and reasoning.",
    settingsRemindersLabel: "Release reminders",
    settingsRemindersHelp:
        "Inject a <system-reminder> only when large consumed items are worth releasing now.",
    settingsSummaryModeLabel: "Summary mode",
    settingsSummaryModeSession: "Reuse current session (default, hits prompt cache)",
    settingsSummaryModeOther: "Use other model(s) standalone",
    settingsSummaryModeHelp:
        "Reusing the current session leverages warm KV cache; standalone mode calls the listed models in order.",
    settingsEffortLabel: "Summary reasoning effort",
    settingsEffortHelp:
        "Defaults to low. Omitted automatically on non-reasoning models; falls back to the lowest declared effort if custom IDs are used.",
    settingsEffortLow: "low (Recommended default)",
    settingsEffortMedium: "medium",
    settingsEffortHigh: "high",
    settingsEffortInherit: "Follow current session",
    settingsEffortAuto: "Model default (unspecified)",
    settingsFallbackLabel: "On failure or window overflow",
    settingsFallbackSelf: "Fall back to standalone call on current model (default)",
    settingsFallbackModels: "Fall back to listed external models",
    settingsFallbackNone: "Disable standalone fallback (session-only)",
    settingsExternalModelsLabel: "Target summary models",
    settingsExternalModelsHelp: "Tried in order from top to bottom on failure.",
    settingsExternalModelsEmpty: "Add at least one target summary model.",
    settingsExternalModelAdd: "Add target model",
    settingsInputReasoningLabel: "Standalone input: reasoning",
    settingsInputReasoningOmit: "Omit historical reasoning",
    settingsInputReasoningPreserve: "Preserve historical reasoning",
    settingsInputImagesLabel: "Standalone input: images",
    settingsInputImagesAuto: "Auto by target model capability",
    settingsInputImagesReferences: "References only",
    settingsBadgeSession: "Session",
    settingsBadgeOther: "External",
    settingsFieldInvalid: "Enter a value within the allowed range and format.",
    settingsInvalidSummary: "Check these settings:",
});

const GENERIC_PROFILE_KEY = "__defaults__";

function cleanDraftNumber(value) {
    if (value === undefined) return undefined;
    if (typeof value === "string") {
        const trimmed = value.trim();
        if (trimmed === "") return undefined;
        return Number(trimmed);
    }
    return value;
}

function cleanDraftProfile(raw, isModel) {
    const out = {};
    if (isModel) {
        out.provider = text(raw.provider).trim();
        out.model = text(raw.model).trim();
    }
    if (raw.auto !== undefined && raw.auto !== "")
        out.auto = raw.auto === true || raw.auto === "true";
    const ab = cleanDraftNumber(raw.attentionBalance);
    if (ab !== undefined) out.attentionBalance = ab;
    const ratio = cleanDraftNumber(raw.cacheReadRatio);
    if (ratio !== undefined) out.cacheReadRatio = ratio;
    const writeRatio = cleanDraftNumber(raw.cacheWriteRatio);
    if (writeRatio !== undefined) out.cacheWriteRatio = writeRatio;
    const outputRatio = cleanDraftNumber(raw.outputPriceRatio);
    if (outputRatio !== undefined) out.outputPriceRatio = outputRatio;
    if (raw.inputPricePer1M === null) {
        out.inputPricePer1M = null;
    } else {
        const inputPrice = cleanDraftNumber(raw.inputPricePer1M);
        if (inputPrice !== undefined) out.inputPricePer1M = inputPrice;
    }
    if (raw.targetTokens === null) {
        out.targetTokens = null;
    } else if (raw.targetTokens !== undefined && String(raw.targetTokens).trim() !== "") {
        out.targetTokens = raw.targetTokens;
    }
    const maxTok = cleanDraftNumber(raw.summaryMaxTokens);
    if (maxTok !== undefined) out.summaryMaxTokens = maxTok;
    if (raw.reminders !== undefined && raw.reminders !== "")
        out.reminders = raw.reminders === true || raw.reminders === "true";
    if (raw.promptId !== undefined && raw.promptId !== "") out.promptId = raw.promptId;
    if (object(raw.summary)) {
        const s = {};
        if (raw.summary.mode !== undefined && raw.summary.mode !== "") s.mode = raw.summary.mode;
        if (raw.summary.reasoningEffort !== undefined && raw.summary.reasoningEffort !== "")
            s.reasoningEffort = raw.summary.reasoningEffort;
        if (raw.summary.fallback !== undefined && raw.summary.fallback !== "")
            s.fallback = raw.summary.fallback;
        if (raw.summary.models !== undefined) {
            s.models = list(raw.summary.models).map((m) => ({
                provider: text(m.provider).trim(),
                model: text(m.model).trim(),
                ...(m.reasoningEffort !== undefined && text(m.reasoningEffort).trim() !== ""
                    ? { reasoningEffort: text(m.reasoningEffort).trim() }
                    : {}),
            }));
        }
        if (raw.summary.inputReasoning !== undefined && raw.summary.inputReasoning !== "")
            s.inputReasoning = raw.summary.inputReasoning;
        if (raw.summary.inputImages !== undefined && raw.summary.inputImages !== "")
            s.inputImages = raw.summary.inputImages;
        if (Object.keys(s).length > 0) out.summary = s;
    }
    return out;
}

function buildSettingsPayload(state) {
    const defaults = normalizeProfileSettings(
        cleanDraftProfile(state.defaultsDraft ?? {}, false),
        "defaults",
    );
    const models = normalizeModelProfiles(
        list(state.modelsDraft).map((row) => cleanDraftProfile(row, true)),
    );
    const prompts = list(state.promptsDraft).map((row) => ({
        id: text(row.id).trim(),
        name: text(row.name).trim(),
        body: text(row.body).trim(),
    }));
    const promptIds = new Set();
    for (let i = 0; i < prompts.length; i += 1) {
        const p = prompts[i];
        if (
            !p.id ||
            p.id === DEFAULT_SUMMARY_PROMPT_ID ||
            !/^[a-z0-9][a-z0-9-]{0,63}$/.test(p.id) ||
            promptIds.has(p.id)
        )
            throw Object.assign(new Error("Invalid prompt ID"), { path: `prompts.${i}.id` });
        if (!p.name || p.name.length > MAX_SUMMARY_PROMPT_NAME)
            throw Object.assign(new Error("Invalid prompt name"), { path: `prompts.${i}.name` });
        if (!p.body || p.body.length > MAX_SUMMARY_PROMPT_BODY)
            throw Object.assign(new Error("Invalid prompt body"), { path: `prompts.${i}.body` });
        promptIds.add(p.id);
    }
    if (prompts.length > MAX_SUMMARY_PROMPTS)
        throw Object.assign(new Error("Too many prompts"), { path: "prompts" });
    return { defaults, models, prompts };
}

function settingsDraftDirty(state) {
    if (!state.baseSettings) return false;
    try {
        return JSON.stringify(buildSettingsPayload(state)) !== JSON.stringify(state.baseSettings);
    } catch {
        return true;
    }
}

function resolveFieldPreview(defaultsDraft, modelDraft, key, isModel) {
    const isPresent = (v) => v !== undefined && !(typeof v === "string" && v.trim() === "");
    const isNullableOverride = key === "targetTokens" || key === "inputPricePer1M";
    if (isModel && modelDraft) {
        if (isNullableOverride) {
            if (modelDraft[key] !== undefined)
                return { value: modelDraft[key], source: "settingsSourceModel" };
        } else if (isPresent(modelDraft[key])) {
            return { value: modelDraft[key], source: "settingsSourceModel" };
        }
    }
    if (defaultsDraft) {
        if (isNullableOverride) {
            if (
                defaultsDraft[key] !== undefined &&
                defaultsDraft[key] !== null &&
                String(defaultsDraft[key]).trim() !== ""
            )
                return { value: defaultsDraft[key], source: "settingsSourceGeneric" };
        } else if (isPresent(defaultsDraft[key])) {
            return { value: defaultsDraft[key], source: "settingsSourceGeneric" };
        }
    }
    return { value: DEFAULT_PROFILE[key], source: "settingsSourceDefault" };
}

function resolveSummaryFieldPreview(defaultsDraft, modelDraft, key, isModel) {
    const isPresent = (v) => v !== undefined && !(typeof v === "string" && v.trim() === "");
    const ms = modelDraft?.summary;
    const ds = defaultsDraft?.summary;
    if (isModel && ms && isPresent(ms[key])) {
        return { value: ms[key], source: "settingsSourceModel" };
    }
    if (ds && isPresent(ds[key])) {
        return { value: ds[key], source: "settingsSourceGeneric" };
    }
    return { value: DEFAULT_PROFILE.summary[key], source: "settingsSourceDefault" };
}

function attentionBalanceDescription(balance, t) {
    const n = Number(balance);
    if (!Number.isFinite(n) || n <= 0) return t("settingsBalanceBreakEven");
    if (n >= 100) return t("settingsBalanceMax");
    const lambda = (ATTENTION_LAMBDA_MAX * Math.pow(n / 100, 1.5)).toFixed(3);
    return t("settingsBalanceWeight").replace("{lambda}", lambda);
}

function catalogModelFor(groups, provider, model) {
    const group = list(groups).find((g) => g.id === provider);
    const item = group?.models.find((m) => m.id === model);
    return { group, item };
}

function profileSubtitle(defaultsDraft, modelDraft, isModel, t) {
    const mode = resolveSummaryFieldPreview(defaultsDraft, modelDraft, "mode", isModel).value;
    const effort = resolveSummaryFieldPreview(
        defaultsDraft,
        modelDraft,
        "reasoningEffort",
        isModel,
    ).value;
    const ratio = resolveFieldPreview(defaultsDraft, modelDraft, "cacheReadRatio", isModel).value;
    const ab = resolveFieldPreview(defaultsDraft, modelDraft, "attentionBalance", isModel).value;
    const modeLabel =
        mode === "other" ? t("settingsBadgeOther") : `${t("settingsBadgeSession")}(${effort})`;
    return `${modeLabel} · ${ratio} · α=${ab}`;
}

function renderExternalModelsList(controller, state, t, id, models, disabled, isInherited) {
    const rows = list(models);
    const providerChoices = list(state.groups).map((g) => ({ id: g.id, name: g.name }));
    return h(
        "div",
        { className: "fc-settings-subpanel" },
        h(
            "div",
            { className: "fc-settings-subhead" },
            h("span", { className: "fc-settings-label" }, t("settingsExternalModelsLabel")),
            isInherited
                ? h("span", { className: "fc-settings-badge" }, t("settingsSourceGeneric"))
                : null,
        ),
        h("p", { className: "fc-settings-help" }, t("settingsExternalModelsHelp")),
        rows.length === 0
            ? h(
                  "p",
                  { className: "fc-settings-warning", role: "status" },
                  t("settingsExternalModelsEmpty"),
              )
            : h(
                  "ul",
                  { className: "fc-settings-list" },
                  ...rows.map((row, index) => {
                      const { group, item } = catalogModelFor(
                          state.groups,
                          row.provider,
                          row.model,
                      );
                      const rowId = `${id}-ext-${index}`;
                      const efforts = item?.efforts ?? [];
                      const effortVal = row.reasoningEffort ?? "low";
                      const extraEffort =
                          effortVal !== "auto" &&
                          effortVal !== "low" &&
                          !efforts.some((e) => e.id === effortVal);
                      return h(
                          "li",
                          {
                              key: `${index}-${row.provider}-${row.model}`,
                              className: "fc-settings-ext-row",
                          },
                          h(
                              "div",
                              { className: "fc-settings-fields" },
                              h(
                                  "div",
                                  { className: "fc-settings-field" },
                                  h(
                                      "label",
                                      { htmlFor: `${rowId}-provider` },
                                      t("summarySettingsProvider"),
                                  ),
                                  h(
                                      "select",
                                      {
                                          id: `${rowId}-provider`,
                                          value: row.provider || "",
                                          disabled,
                                          onChange: (e) =>
                                              controller.changeExternalModel(
                                                  index,
                                                  "provider",
                                                  e.target.value,
                                              ),
                                      },
                                      h(
                                          "option",
                                          { value: "" },
                                          t("summarySettingsChooseProvider"),
                                      ),
                                      row.provider && !group
                                          ? h(
                                                "option",
                                                { value: row.provider },
                                                `${row.provider} (${t("summarySettingsUnavailable")})`,
                                            )
                                          : null,
                                      ...providerChoices.map((g) =>
                                          h("option", { key: g.id, value: g.id }, g.name),
                                      ),
                                  ),
                              ),
                              h(
                                  "div",
                                  { className: "fc-settings-field" },
                                  h(
                                      "label",
                                      { htmlFor: `${rowId}-model` },
                                      t("summarySettingsModel"),
                                  ),
                                  h(
                                      "select",
                                      {
                                          id: `${rowId}-model`,
                                          value: row.model || "",
                                          disabled: disabled || !row.provider,
                                          onChange: (e) =>
                                              controller.changeExternalModel(
                                                  index,
                                                  "model",
                                                  e.target.value,
                                              ),
                                      },
                                      h("option", { value: "" }, t("summarySettingsChooseModel")),
                                      row.model && !item
                                          ? h(
                                                "option",
                                                { value: row.model },
                                                `${row.model} (${t("summarySettingsUnavailable")})`,
                                            )
                                          : null,
                                      ...(group?.models ?? []).map((m) =>
                                          h("option", { key: m.id, value: m.id }, m.name),
                                      ),
                                  ),
                              ),
                              h(
                                  "div",
                                  { className: "fc-settings-field fc-settings-effort" },
                                  h(
                                      "label",
                                      { htmlFor: `${rowId}-effort` },
                                      t("settingsEffortLabel"),
                                  ),
                                  h(
                                      "select",
                                      {
                                          id: `${rowId}-effort`,
                                          value: effortVal,
                                          disabled,
                                          onChange: (e) =>
                                              controller.changeExternalModel(
                                                  index,
                                                  "reasoningEffort",
                                                  e.target.value,
                                              ),
                                      },
                                      h("option", { value: "low" }, t("settingsEffortLow")),
                                      h("option", { value: "auto" }, t("settingsEffortAuto")),
                                      ...efforts
                                          .filter((e) => e.id !== "low")
                                          .map((e) =>
                                              h(
                                                  "option",
                                                  { key: e.id, value: e.id },
                                                  e.name || e.id,
                                              ),
                                          ),
                                      ...(efforts.length === 0
                                          ? [
                                                h(
                                                    "option",
                                                    { value: "medium" },
                                                    t("settingsEffortMedium"),
                                                ),
                                                h(
                                                    "option",
                                                    { value: "high" },
                                                    t("settingsEffortHigh"),
                                                ),
                                            ]
                                          : []),
                                      extraEffort
                                          ? h("option", { value: effortVal }, effortVal)
                                          : null,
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
                                      disabled: disabled || index === 0,
                                      onClick: () => controller.moveExternalModel(index, -1),
                                  },
                                  t("summarySettingsUp"),
                              ),
                              h(
                                  "button",
                                  {
                                      type: "button",
                                      disabled: disabled || index === rows.length - 1,
                                      onClick: () => controller.moveExternalModel(index, 1),
                                  },
                                  t("summarySettingsDown"),
                              ),
                              h(
                                  "button",
                                  {
                                      type: "button",
                                      disabled,
                                      onClick: () => controller.removeExternalModel(index),
                                  },
                                  t("summarySettingsDelete"),
                              ),
                          ),
                      );
                  }),
              ),
        h(
            "div",
            { className: "fc-settings-actions" },
            h(
                "button",
                {
                    type: "button",
                    disabled: disabled || rows.length >= MAX_EXTERNAL_SUMMARY_MODELS,
                    onClick: () => controller.addExternalModel(),
                },
                t("settingsExternalModelAdd"),
            ),
        ),
    );
}

function renderModelProfilesTab(controller, state, t, id) {
    if (!state.defaultsDraft) return null;
    const editable = controller.canEdit();
    const isGeneric = state.selectedKey === GENERIC_PROFILE_KEY;
    const selectedIndex = isGeneric
        ? -1
        : state.modelKeys.findIndex((k) => k === state.selectedKey);
    const activeModel = selectedIndex >= 0 ? state.modelsDraft[selectedIndex] : null;
    const isModel = !isGeneric && activeModel !== null;
    const activeDraft = isModel ? activeModel : state.defaultsDraft;

    const { group: activeGroup, item: activeCatalogModel } = isModel
        ? catalogModelFor(state.groups, activeModel.provider, activeModel.model)
        : { group: undefined, item: undefined };

    const eff = (key) => resolveFieldPreview(state.defaultsDraft, activeModel, key, isModel);
    const effSum = (key) =>
        resolveSummaryFieldPreview(state.defaultsDraft, activeModel, key, isModel);

    const effMode = effSum("mode");
    const effEffort = effSum("reasoningEffort");
    const effFallback = effSum("fallback");
    const effExtModels = effSum("models");
    const effInputReasoning = effSum("inputReasoning");
    const effInputImages = effSum("inputImages");
    const effAuto = eff("auto");
    const effBalance = eff("attentionBalance");
    const effCacheRatio = eff("cacheReadRatio");
    const effCacheWriteRatio = eff("cacheWriteRatio");
    const effOutputRatio = eff("outputPriceRatio");
    const effInputPrice = eff("inputPricePer1M");
    const effTarget = eff("targetTokens");
    const effMaxTokens = eff("summaryMaxTokens");
    const effReminders = eff("reminders");
    const effPrompt = eff("promptId");

    const showExternalModels =
        effMode.value === "other" ||
        (effMode.value === "session" && effFallback.value === "models");
    const showStandaloneInput =
        effMode.value === "other" || (effMode.value === "session" && effFallback.value !== "none");

    const sourceTag = (src) => h("span", { className: "fc-settings-source" }, t(src));
    const resetBtn = (label, onClick) =>
        h(
            "button",
            {
                type: "button",
                className: "fc-settings-reset",
                disabled: !editable,
                "aria-label": `${label} · ${t("settingsResetInherit")}`,
                onClick,
            },
            t("settingsResetInherit"),
        );

    const providerChoices = list(state.groups).map((g) => ({ id: g.id, name: g.name }));

    // Reasoning effort choices for the active profile
    const catalogEfforts = activeCatalogModel?.efforts ?? [];
    const curEffortVal = activeDraft.summary?.reasoningEffort ?? "";
    const effortOptions = [
        ...(isModel
            ? [
                  h(
                      "option",
                      { key: "__inherit", value: "" },
                      `${t("settingsInheritGeneric")} (${effEffort.value})`,
                  ),
              ]
            : []),
        h("option", { key: "low", value: "low" }, t("settingsEffortLow")),
        ...(catalogEfforts.length > 0
            ? catalogEfforts
                  .filter((e) => e.id !== "low")
                  .map((e) => h("option", { key: e.id, value: e.id }, e.name || e.id))
            : [
                  h("option", { key: "medium", value: "medium" }, t("settingsEffortMedium")),
                  h("option", { key: "high", value: "high" }, t("settingsEffortHigh")),
              ]),
        h("option", { key: "inherit", value: "inherit" }, t("settingsEffortInherit")),
        h("option", { key: "auto", value: "auto" }, t("settingsEffortAuto")),
        ...(curEffortVal &&
        !["", "low", "medium", "high", "inherit", "auto"].includes(curEffortVal) &&
        !catalogEfforts.some((e) => e.id === curEffortVal)
            ? [h("option", { key: curEffortVal, value: curEffortVal }, curEffortVal)]
            : []),
    ];

    // Prompt choices
    const promptList = list(state.promptsDraft);
    const activePromptId = effPrompt.value || DEFAULT_SUMMARY_PROMPT_ID;
    const promptMissing =
        activePromptId !== DEFAULT_SUMMARY_PROMPT_ID &&
        !promptList.some((p) => p.id === activePromptId);
    const activePromptBody =
        activePromptId === DEFAULT_SUMMARY_PROMPT_ID
            ? DEFAULT_SUMMARY_PROMPT
            : (promptList.find((p) => p.id === activePromptId)?.body ?? DEFAULT_SUMMARY_PROMPT);

    const balanceNumeric =
        activeDraft.attentionBalance !== undefined &&
        String(activeDraft.attentionBalance).trim() !== ""
            ? Number(activeDraft.attentionBalance)
            : Number(effBalance.value);
    const balanceSliderVal = Number.isFinite(balanceNumeric)
        ? Math.min(100, Math.max(0, Math.round(balanceNumeric)))
        : 50;
    const balanceOverridden =
        activeDraft.attentionBalance !== undefined &&
        String(activeDraft.attentionBalance).trim() !== "";

    return h(
        "div",
        { className: "fc-settings-layout" },
        // Left sidebar: [通用] + custom model profiles
        h(
            "aside",
            { className: "fc-settings-sidebar", "aria-label": t("settingsProfilesHeading") },
            h(
                "ul",
                { className: "fc-settings-profile-list" },
                h(
                    "li",
                    { key: GENERIC_PROFILE_KEY },
                    h(
                        "button",
                        {
                            type: "button",
                            className: `fc-settings-profile-item${isGeneric ? " fc-active" : ""}`,
                            "aria-current": isGeneric ? "true" : undefined,
                            onClick: () => controller.selectProfile(GENERIC_PROFILE_KEY),
                        },
                        h(
                            "span",
                            { className: "fc-settings-profile-title" },
                            t("settingsGenericName"),
                            " ",
                            h("span", { className: "fc-settings-badge" }, t("settingsGenericTag")),
                        ),
                        h(
                            "span",
                            { className: "fc-settings-profile-sub" },
                            profileSubtitle(state.defaultsDraft, null, false, t),
                        ),
                    ),
                ),
                ...state.modelsDraft.map((row, index) => {
                    const key = state.modelKeys[index];
                    const selected = key === state.selectedKey;
                    const title =
                        row.provider && row.model
                            ? `${row.provider} / ${row.model}`
                            : row.provider || t("settingsModelNew");
                    return h(
                        "li",
                        { key },
                        h(
                            "button",
                            {
                                type: "button",
                                className: `fc-settings-profile-item${selected ? " fc-active" : ""}`,
                                "aria-current": selected ? "true" : undefined,
                                onClick: () => controller.selectProfile(key),
                            },
                            h("span", { className: "fc-settings-profile-title" }, title),
                            h(
                                "span",
                                { className: "fc-settings-profile-sub" },
                                profileSubtitle(state.defaultsDraft, row, true, t),
                            ),
                        ),
                    );
                }),
            ),
            h(
                "button",
                {
                    type: "button",
                    className: "fc-settings-add-profile",
                    disabled: !editable || state.modelsDraft.length >= MAX_MODEL_PROFILES,
                    onClick: () => controller.addModelProfile(),
                },
                `+ ${t("settingsModelAdd")}`,
            ),
        ),
        // Right detail pane
        h(
            "div",
            { className: "fc-settings-detail" },
            h(
                "div",
                { className: "fc-settings-detail-head" },
                h(
                    "h4",
                    null,
                    isModel
                        ? activeModel.provider && activeModel.model
                            ? `${activeModel.provider} / ${activeModel.model}`
                            : t("settingsModelNew")
                        : `${t("settingsGenericName")} (${t("settingsGenericTag")})`,
                ),
                isModel
                    ? h(
                          "button",
                          {
                              type: "button",
                              disabled: !editable,
                              onClick: () => controller.removeModelProfile(selectedIndex),
                          },
                          t("settingsModelDelete"),
                      )
                    : null,
            ),
            h(
                "p",
                { className: "fc-settings-help" },
                isModel ? t("settingsModelHelp") : t("settingsGenericHelp"),
            ),
            // Route picker for custom model profiles
            isModel
                ? h(
                      "div",
                      { className: "fc-settings-fields fc-settings-route-box" },
                      h(
                          "div",
                          { className: "fc-settings-field" },
                          h(
                              "label",
                              { htmlFor: `${id}-route-provider` },
                              t("summarySettingsProvider"),
                          ),
                          h(
                              "select",
                              {
                                  id: `${id}-route-provider`,
                                  value: activeModel.provider || "",
                                  disabled: !editable,
                                  onChange: (e) =>
                                      controller.changeModelRoute(
                                          selectedIndex,
                                          "provider",
                                          e.target.value,
                                      ),
                              },
                              h("option", { value: "" }, t("summarySettingsChooseProvider")),
                              activeModel.provider && !activeGroup
                                  ? h(
                                        "option",
                                        { value: activeModel.provider },
                                        `${activeModel.provider} (${t("summarySettingsUnavailable")})`,
                                    )
                                  : null,
                              ...providerChoices.map((g) =>
                                  h("option", { key: g.id, value: g.id }, g.name),
                              ),
                          ),
                      ),
                      h(
                          "div",
                          { className: "fc-settings-field" },
                          h("label", { htmlFor: `${id}-route-model` }, t("summarySettingsModel")),
                          h(
                              "select",
                              {
                                  id: `${id}-route-model`,
                                  value: activeModel.model || "",
                                  disabled: !editable || !activeModel.provider,
                                  onChange: (e) =>
                                      controller.changeModelRoute(
                                          selectedIndex,
                                          "model",
                                          e.target.value,
                                      ),
                              },
                              h("option", { value: "" }, t("summarySettingsChooseModel")),
                              activeModel.model && !activeCatalogModel
                                  ? h(
                                        "option",
                                        { value: activeModel.model },
                                        `${activeModel.model} (${t("summarySettingsUnavailable")})`,
                                    )
                                  : null,
                              ...(activeGroup?.models ?? []).map((m) =>
                                  h("option", { key: m.id, value: m.id }, m.name),
                              ),
                          ),
                      ),
                  )
                : null,
            // Section 1: Scheduling & Cost
            h(
                "fieldset",
                { className: "fc-settings-row" },
                h("legend", null, t("settingsSectionSchedule")),
                h(
                    "div",
                    { className: "fc-settings-fields" },
                    // auto
                    h(
                        "div",
                        { className: "fc-settings-field" },
                        h("label", { htmlFor: `${id}-field-auto` }, t("settingsAutoLabel")),
                        h(
                            "select",
                            {
                                id: `${id}-field-auto`,
                                value:
                                    activeDraft.auto === undefined ? "" : String(activeDraft.auto),
                                disabled: !editable,
                                onChange: (e) =>
                                    controller.changeField(
                                        "auto",
                                        e.target.value === ""
                                            ? undefined
                                            : e.target.value === "true",
                                    ),
                            },
                            h(
                                "option",
                                { value: "" },
                                isModel
                                    ? `${t("settingsInheritGeneric")} (${effAuto.value ? t("settingsOn") : t("settingsOff")})`
                                    : `${t("settingsUseDefault")} (${t("settingsOn")})`,
                            ),
                            h("option", { value: "true" }, t("settingsOn")),
                            h("option", { value: "false" }, t("settingsOff")),
                        ),
                        h("p", { className: "fc-settings-help" }, t("settingsAutoHelp")),
                    ),
                    // reminders
                    h(
                        "div",
                        { className: "fc-settings-field" },
                        h(
                            "label",
                            { htmlFor: `${id}-field-reminders` },
                            t("settingsRemindersLabel"),
                        ),
                        h(
                            "select",
                            {
                                id: `${id}-field-reminders`,
                                value:
                                    activeDraft.reminders === undefined
                                        ? ""
                                        : String(activeDraft.reminders),
                                disabled: !editable,
                                onChange: (e) =>
                                    controller.changeField(
                                        "reminders",
                                        e.target.value === ""
                                            ? undefined
                                            : e.target.value === "true",
                                    ),
                            },
                            h(
                                "option",
                                { value: "" },
                                isModel
                                    ? `${t("settingsInheritGeneric")} (${effReminders.value ? t("settingsOn") : t("settingsOff")})`
                                    : `${t("settingsUseDefault")} (${t("settingsOn")})`,
                            ),
                            h("option", { value: "true" }, t("settingsOn")),
                            h("option", { value: "false" }, t("settingsOff")),
                        ),
                        h("p", { className: "fc-settings-help" }, t("settingsRemindersHelp")),
                    ),
                    // cacheReadRatio
                    h(
                        "div",
                        { className: "fc-settings-field" },
                        h(
                            "label",
                            { htmlFor: `${id}-field-cacheReadRatio` },
                            t("settingsCacheRatioLabel"),
                        ),
                        h("input", {
                            id: `${id}-field-cacheReadRatio`,
                            type: "number",
                            min: 0,
                            max: 1,
                            step: "any",
                            placeholder: String(effCacheRatio.value),
                            value:
                                activeDraft.cacheReadRatio === undefined
                                    ? ""
                                    : String(activeDraft.cacheReadRatio),
                            disabled: !editable,
                            onChange: (e) =>
                                controller.changeField(
                                    "cacheReadRatio",
                                    e.target.value === "" ? undefined : e.target.value,
                                ),
                        }),
                        h(
                            "p",
                            { className: "fc-settings-help" },
                            `${t("settingsEffective")}: ${effCacheRatio.value} · `,
                            sourceTag(effCacheRatio.source),
                        ),
                    ),
                    // cacheWriteRatio
                    h(
                        "div",
                        { className: "fc-settings-field" },
                        h(
                            "label",
                            { htmlFor: `${id}-field-cacheWriteRatio` },
                            t("settingsCacheWriteRatioLabel"),
                        ),
                        h("input", {
                            id: `${id}-field-cacheWriteRatio`,
                            type: "number",
                            min: 0,
                            max: 5,
                            step: "any",
                            placeholder: String(effCacheWriteRatio.value),
                            value:
                                activeDraft.cacheWriteRatio === undefined
                                    ? ""
                                    : String(activeDraft.cacheWriteRatio),
                            disabled: !editable,
                            onChange: (e) =>
                                controller.changeField(
                                    "cacheWriteRatio",
                                    e.target.value === "" ? undefined : e.target.value,
                                ),
                        }),
                        h(
                            "p",
                            { className: "fc-settings-help" },
                            `${t("settingsEffective")}: ${effCacheWriteRatio.value} · `,
                            sourceTag(effCacheWriteRatio.source),
                        ),
                    ),
                    // outputPriceRatio
                    h(
                        "div",
                        { className: "fc-settings-field" },
                        h(
                            "label",
                            { htmlFor: `${id}-field-outputPriceRatio` },
                            t("settingsOutputRatioLabel"),
                        ),
                        h("input", {
                            id: `${id}-field-outputPriceRatio`,
                            type: "number",
                            min: 0,
                            max: 50,
                            step: "any",
                            placeholder: String(effOutputRatio.value),
                            value:
                                activeDraft.outputPriceRatio === undefined
                                    ? ""
                                    : String(activeDraft.outputPriceRatio),
                            disabled: !editable,
                            onChange: (e) =>
                                controller.changeField(
                                    "outputPriceRatio",
                                    e.target.value === "" ? undefined : e.target.value,
                                ),
                        }),
                        h(
                            "p",
                            { className: "fc-settings-help" },
                            `${t("settingsEffective")}: ${effOutputRatio.value} · `,
                            sourceTag(effOutputRatio.source),
                        ),
                    ),
                    // inputPricePer1M
                    h(
                        "div",
                        { className: "fc-settings-field" },
                        h(
                            "label",
                            { htmlFor: `${id}-field-inputPricePer1M` },
                            t("settingsInputPriceLabel"),
                        ),
                        h("input", {
                            id: `${id}-field-inputPricePer1M`,
                            type: "number",
                            min: 0,
                            max: 10000,
                            step: "any",
                            placeholder:
                                effInputPrice.value === null || effInputPrice.value === undefined
                                    ? t("settingsInputPriceNone")
                                    : String(effInputPrice.value),
                            value:
                                activeDraft.inputPricePer1M === undefined ||
                                activeDraft.inputPricePer1M === null
                                    ? ""
                                    : String(activeDraft.inputPricePer1M),
                            disabled: !editable,
                            onChange: (e) =>
                                controller.changeField(
                                    "inputPricePer1M",
                                    e.target.value === "" ? undefined : e.target.value,
                                ),
                        }),
                        h(
                            "div",
                            { className: "fc-settings-help fc-settings-inline-meta" },
                            `${t("settingsEffective")}: ${effInputPrice.value === null || effInputPrice.value === undefined ? t("settingsInputPriceNone") : `$${effInputPrice.value}/1M`} · `,
                            sourceTag(effInputPrice.source),
                            isModel &&
                                activeDraft.inputPricePer1M !== null &&
                                state.defaultsDraft.inputPricePer1M != null
                                ? h(
                                      "button",
                                      {
                                          type: "button",
                                          className: "fc-settings-reset",
                                          disabled: !editable,
                                          onClick: () =>
                                              controller.changeField("inputPricePer1M", null),
                                      },
                                      t("settingsInputPriceClear"),
                                  )
                                : null,
                            isModel && activeDraft.inputPricePer1M === null
                                ? resetBtn(t("settingsInputPriceLabel"), () =>
                                      controller.changeField("inputPricePer1M", undefined),
                                  )
                                : null,
                        ),
                    ),
                    // targetTokens
                    h(
                        "div",
                        { className: "fc-settings-field" },
                        h(
                            "label",
                            { htmlFor: `${id}-field-targetTokens` },
                            t("settingsTargetTokensLabel"),
                        ),
                        h("input", {
                            id: `${id}-field-targetTokens`,
                            type: "text",
                            placeholder:
                                effTarget.value === null || effTarget.value === undefined
                                    ? t("settingsTargetTokensAuto")
                                    : String(effTarget.value),
                            value:
                                activeDraft.targetTokens === undefined ||
                                activeDraft.targetTokens === null
                                    ? ""
                                    : String(activeDraft.targetTokens),
                            disabled: !editable,
                            onChange: (e) =>
                                controller.changeField(
                                    "targetTokens",
                                    e.target.value.trim() === "" ? undefined : e.target.value,
                                ),
                        }),
                        h(
                            "div",
                            { className: "fc-settings-help fc-settings-inline-meta" },
                            `${t("settingsEffective")}: ${effTarget.value === null || effTarget.value === undefined ? t("settingsTargetTokensAuto") : effTarget.value} · `,
                            sourceTag(effTarget.source),
                            isModel &&
                                activeDraft.targetTokens !== null &&
                                state.defaultsDraft.targetTokens != null
                                ? h(
                                      "button",
                                      {
                                          type: "button",
                                          className: "fc-settings-reset",
                                          disabled: !editable,
                                          onClick: () =>
                                              controller.changeField("targetTokens", null),
                                      },
                                      t("settingsTargetTokensForceAuto"),
                                  )
                                : null,
                            isModel && activeDraft.targetTokens === null
                                ? resetBtn(t("settingsTargetTokensLabel"), () =>
                                      controller.changeField("targetTokens", undefined),
                                  )
                                : null,
                        ),
                    ),
                    // summaryMaxTokens
                    h(
                        "div",
                        { className: "fc-settings-field" },
                        h(
                            "label",
                            { htmlFor: `${id}-field-summaryMaxTokens` },
                            t("settingsMaxTokensLabel"),
                        ),
                        h("input", {
                            id: `${id}-field-summaryMaxTokens`,
                            type: "number",
                            min: 1,
                            step: 1,
                            placeholder: String(effMaxTokens.value),
                            value:
                                activeDraft.summaryMaxTokens === undefined
                                    ? ""
                                    : String(activeDraft.summaryMaxTokens),
                            disabled: !editable,
                            onChange: (e) =>
                                controller.changeField(
                                    "summaryMaxTokens",
                                    e.target.value === "" ? undefined : e.target.value,
                                ),
                        }),
                        h(
                            "p",
                            { className: "fc-settings-help" },
                            `${t("settingsEffective")}: ${effMaxTokens.value} · `,
                            sourceTag(effMaxTokens.source),
                        ),
                    ),
                    // attentionBalance slider (full width)
                    h(
                        "div",
                        { className: "fc-settings-field fc-settings-effort" },
                        h(
                            "div",
                            { className: "fc-settings-slider-head" },
                            h(
                                "label",
                                { htmlFor: `${id}-field-attentionBalance` },
                                t("settingsBalanceLabel"),
                            ),
                            h(
                                "span",
                                { className: "fc-settings-slider-val" },
                                `${balanceSliderVal} · `,
                                sourceTag(effBalance.source),
                            ),
                            balanceOverridden
                                ? resetBtn(t("settingsBalanceLabel"), () =>
                                      controller.changeField("attentionBalance", undefined),
                                  )
                                : null,
                        ),
                        h(
                            "div",
                            { className: "fc-settings-range-row" },
                            h(
                                "span",
                                { className: "fc-settings-range-end" },
                                t("settingsCostPriority"),
                            ),
                            h("input", {
                                id: `${id}-field-attentionBalance`,
                                type: "range",
                                min: 0,
                                max: 100,
                                step: 1,
                                value: balanceSliderVal,
                                disabled: !editable,
                                "aria-valuetext": `${balanceSliderVal} · ${t(effBalance.source)}`,
                                onChange: (e) =>
                                    controller.changeField(
                                        "attentionBalance",
                                        Number(e.target.value),
                                    ),
                            }),
                            h(
                                "span",
                                { className: "fc-settings-range-end" },
                                t("settingsContextPriority"),
                            ),
                        ),
                        h(
                            "p",
                            { className: "fc-settings-help" },
                            attentionBalanceDescription(balanceSliderVal, t),
                        ),
                    ),
                ),
            ),
            // Section 2: Summary Execution
            h(
                "fieldset",
                { className: "fc-settings-row" },
                h("legend", null, t("settingsSectionSummary")),
                h(
                    "div",
                    { className: "fc-settings-fields" },
                    // mode
                    h(
                        "div",
                        { className: "fc-settings-field fc-settings-effort" },
                        h(
                            "label",
                            { htmlFor: `${id}-summary-mode` },
                            t("settingsSummaryModeLabel"),
                        ),
                        h(
                            "select",
                            {
                                id: `${id}-summary-mode`,
                                value: activeDraft.summary?.mode ?? (isModel ? "" : "session"),
                                disabled: !editable,
                                onChange: (e) =>
                                    controller.changeSummaryField(
                                        "mode",
                                        e.target.value === "" ? undefined : e.target.value,
                                    ),
                            },
                            isModel
                                ? h(
                                      "option",
                                      { value: "" },
                                      `${t("settingsInheritGeneric")} (${effMode.value === "other" ? t("settingsBadgeOther") : t("settingsBadgeSession")})`,
                                  )
                                : null,
                            h("option", { value: "session" }, t("settingsSummaryModeSession")),
                            h("option", { value: "other" }, t("settingsSummaryModeOther")),
                        ),
                        h("p", { className: "fc-settings-help" }, t("settingsSummaryModeHelp")),
                    ),
                    // reasoningEffort (when mode === "session")
                    effMode.value === "session"
                        ? h(
                              "div",
                              { className: "fc-settings-field fc-settings-effort" },
                              h(
                                  "label",
                                  { htmlFor: `${id}-summary-effort` },
                                  t("settingsEffortLabel"),
                              ),
                              h(
                                  "select",
                                  {
                                      id: `${id}-summary-effort`,
                                      value:
                                          activeDraft.summary?.reasoningEffort ??
                                          (isModel ? "" : "low"),
                                      disabled: !editable,
                                      onChange: (e) =>
                                          controller.changeSummaryField(
                                              "reasoningEffort",
                                              e.target.value === "" ? undefined : e.target.value,
                                          ),
                                  },
                                  ...effortOptions,
                              ),
                              h("p", { className: "fc-settings-help" }, t("settingsEffortHelp")),
                          )
                        : null,
                ),
                // Fallback & standalone input options
                effMode.value === "session"
                    ? h(
                          "details",
                          {
                              className: "fc-settings-advanced",
                              open:
                                  effFallback.value !== "self" ||
                                  activeDraft.summary?.fallback !== undefined ||
                                  activeDraft.summary?.inputReasoning !== undefined ||
                                  activeDraft.summary?.inputImages !== undefined,
                          },
                          h("summary", null, t("settingsSectionFallback")),
                          h(
                              "div",
                              { className: "fc-settings-fields" },
                              h(
                                  "div",
                                  { className: "fc-settings-field fc-settings-effort" },
                                  h(
                                      "label",
                                      { htmlFor: `${id}-summary-fallback` },
                                      t("settingsFallbackLabel"),
                                  ),
                                  h(
                                      "select",
                                      {
                                          id: `${id}-summary-fallback`,
                                          value:
                                              activeDraft.summary?.fallback ??
                                              (isModel ? "" : "self"),
                                          disabled: !editable,
                                          onChange: (e) =>
                                              controller.changeSummaryField(
                                                  "fallback",
                                                  e.target.value === ""
                                                      ? undefined
                                                      : e.target.value,
                                              ),
                                      },
                                      isModel
                                          ? h(
                                                "option",
                                                { value: "" },
                                                `${t("settingsInheritGeneric")} (${effFallback.value})`,
                                            )
                                          : null,
                                      h("option", { value: "self" }, t("settingsFallbackSelf")),
                                      h("option", { value: "models" }, t("settingsFallbackModels")),
                                      h("option", { value: "none" }, t("settingsFallbackNone")),
                                  ),
                              ),
                          ),
                          showExternalModels
                              ? renderExternalModelsList(
                                    controller,
                                    state,
                                    t,
                                    id,
                                    effExtModels.value,
                                    !editable,
                                    isModel && activeDraft.summary?.models === undefined,
                                )
                              : null,
                          showStandaloneInput
                              ? h(
                                    "div",
                                    { className: "fc-settings-fields" },
                                    h(
                                        "div",
                                        { className: "fc-settings-field" },
                                        h(
                                            "label",
                                            { htmlFor: `${id}-summary-inputReasoning` },
                                            t("settingsInputReasoningLabel"),
                                        ),
                                        h(
                                            "select",
                                            {
                                                id: `${id}-summary-inputReasoning`,
                                                value: activeDraft.summary?.inputReasoning ?? "",
                                                disabled: !editable,
                                                onChange: (e) =>
                                                    controller.changeSummaryField(
                                                        "inputReasoning",
                                                        e.target.value === ""
                                                            ? undefined
                                                            : e.target.value,
                                                    ),
                                            },
                                            h(
                                                "option",
                                                { value: "" },
                                                isModel
                                                    ? `${t("settingsInheritGeneric")} (${effInputReasoning.value})`
                                                    : `${t("settingsUseDefault")} (${t("settingsInputReasoningOmit")})`,
                                            ),
                                            h(
                                                "option",
                                                { value: "omit-from-summary" },
                                                t("settingsInputReasoningOmit"),
                                            ),
                                            h(
                                                "option",
                                                { value: "preserve" },
                                                t("settingsInputReasoningPreserve"),
                                            ),
                                        ),
                                    ),
                                    h(
                                        "div",
                                        { className: "fc-settings-field" },
                                        h(
                                            "label",
                                            { htmlFor: `${id}-summary-inputImages` },
                                            t("settingsInputImagesLabel"),
                                        ),
                                        h(
                                            "select",
                                            {
                                                id: `${id}-summary-inputImages`,
                                                value: activeDraft.summary?.inputImages ?? "",
                                                disabled: !editable,
                                                onChange: (e) =>
                                                    controller.changeSummaryField(
                                                        "inputImages",
                                                        e.target.value === ""
                                                            ? undefined
                                                            : e.target.value,
                                                    ),
                                            },
                                            h(
                                                "option",
                                                { value: "" },
                                                isModel
                                                    ? `${t("settingsInheritGeneric")} (${effInputImages.value})`
                                                    : `${t("settingsUseDefault")} (${t("settingsInputImagesAuto")})`,
                                            ),
                                            h(
                                                "option",
                                                { value: "auto" },
                                                t("settingsInputImagesAuto"),
                                            ),
                                            h(
                                                "option",
                                                { value: "references" },
                                                t("settingsInputImagesReferences"),
                                            ),
                                        ),
                                    ),
                                )
                              : null,
                      )
                    : h(
                          React.Fragment,
                          null,
                          renderExternalModelsList(
                              controller,
                              state,
                              t,
                              id,
                              effExtModels.value,
                              !editable,
                              isModel && activeDraft.summary?.models === undefined,
                          ),
                          h(
                              "div",
                              { className: "fc-settings-fields" },
                              h(
                                  "div",
                                  { className: "fc-settings-field" },
                                  h(
                                      "label",
                                      { htmlFor: `${id}-summary-inputReasoning` },
                                      t("settingsInputReasoningLabel"),
                                  ),
                                  h(
                                      "select",
                                      {
                                          id: `${id}-summary-inputReasoning`,
                                          value: activeDraft.summary?.inputReasoning ?? "",
                                          disabled: !editable,
                                          onChange: (e) =>
                                              controller.changeSummaryField(
                                                  "inputReasoning",
                                                  e.target.value === ""
                                                      ? undefined
                                                      : e.target.value,
                                              ),
                                      },
                                      h(
                                          "option",
                                          { value: "" },
                                          isModel
                                              ? `${t("settingsInheritGeneric")} (${effInputReasoning.value})`
                                              : `${t("settingsUseDefault")} (${t("settingsInputReasoningOmit")})`,
                                      ),
                                      h(
                                          "option",
                                          { value: "omit-from-summary" },
                                          t("settingsInputReasoningOmit"),
                                      ),
                                      h(
                                          "option",
                                          { value: "preserve" },
                                          t("settingsInputReasoningPreserve"),
                                      ),
                                  ),
                              ),
                              h(
                                  "div",
                                  { className: "fc-settings-field" },
                                  h(
                                      "label",
                                      { htmlFor: `${id}-summary-inputImages` },
                                      t("settingsInputImagesLabel"),
                                  ),
                                  h(
                                      "select",
                                      {
                                          id: `${id}-summary-inputImages`,
                                          value: activeDraft.summary?.inputImages ?? "",
                                          disabled: !editable,
                                          onChange: (e) =>
                                              controller.changeSummaryField(
                                                  "inputImages",
                                                  e.target.value === ""
                                                      ? undefined
                                                      : e.target.value,
                                              ),
                                      },
                                      h(
                                          "option",
                                          { value: "" },
                                          isModel
                                              ? `${t("settingsInheritGeneric")} (${effInputImages.value})`
                                              : `${t("settingsUseDefault")} (${t("settingsInputImagesAuto")})`,
                                      ),
                                      h("option", { value: "auto" }, t("settingsInputImagesAuto")),
                                      h(
                                          "option",
                                          { value: "references" },
                                          t("settingsInputImagesReferences"),
                                      ),
                                  ),
                              ),
                          ),
                      ),
            ),
            // Section 3: Summary Prompt
            h(
                "fieldset",
                { className: "fc-settings-row" },
                h("legend", null, t("settingsSectionPrompt")),
                h(
                    "div",
                    { className: "fc-settings-field" },
                    h("label", { htmlFor: `${id}-field-promptId` }, t("promptSelection")),
                    h(
                        "select",
                        {
                            id: `${id}-field-promptId`,
                            value:
                                activeDraft.promptId ?? (isModel ? "" : DEFAULT_SUMMARY_PROMPT_ID),
                            disabled: !editable,
                            onChange: (e) =>
                                controller.changeField(
                                    "promptId",
                                    e.target.value === "" ? undefined : e.target.value,
                                ),
                        },
                        isModel
                            ? h(
                                  "option",
                                  { value: "" },
                                  `${t("settingsInheritGeneric")} (${
                                      effPrompt.value === DEFAULT_SUMMARY_PROMPT_ID
                                          ? t("promptDefault")
                                          : (promptList.find((p) => p.id === effPrompt.value)
                                                ?.name ?? effPrompt.value)
                                  })`,
                              )
                            : null,
                        h("option", { value: DEFAULT_SUMMARY_PROMPT_ID }, t("promptDefault")),
                        promptMissing
                            ? h("option", { value: activePromptId, disabled: true }, activePromptId)
                            : null,
                        ...promptList.map((p) =>
                            h("option", { key: p.id, value: p.id }, p.name || p.id),
                        ),
                    ),
                    promptMissing
                        ? h(
                              "p",
                              { role: "status", className: "fc-settings-warning" },
                              t("promptMissing").replace("{id}", activePromptId),
                          )
                        : null,
                    h(
                        "details",
                        { className: "fc-settings-advanced" },
                        h("summary", null, t("promptPreview")),
                        h("pre", { className: "fc-settings-prompt-preview" }, activePromptBody),
                    ),
                ),
            ),
        ),
    );
}

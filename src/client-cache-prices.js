Object.assign(en, {
    cachePricesTab: "Cache prices",
    cachePricesDescription:
        "Divide the cache-hit input price by the cache-miss input price. Blank model fields show the inherited ratio. Release and compression use the saved ratio for the session model.",
    cachePricesEmpty: "The model catalog has no models to show.",
    cachePriceRatio: "Cache-hit / cache-miss price ratio",
    cachePriceReset: "Use fallback ratio",
    cachePriceDefault: "Default price ratio",
    cachePricesUnavailable: "Routes outside the catalog",
    cachePricesBlocked: "This preset skips common per-model overrides. Adding a price also restores inherited model windows and prices.",
});
Object.assign(zh, {
    cachePricesTab: "缓存价格",
    cachePricesDescription:
        "价格比等于缓存命中输入价除以未命中输入价。留空的模型输入框会显示继承的价格比。释放和压缩使用会话模型保存的价格比。",
    cachePricesEmpty: "模型目录中暂无可显示的模型。",
    cachePriceRatio: "缓存命中／未命中价格比",
    cachePriceReset: "使用回退价格比",
    cachePriceDefault: "默认价格比",
    cachePricesUnavailable: "目录之外的模型路由",
    cachePricesBlocked: "此预设已停用通用模型覆盖。添加价格后，也会恢复继承通用的模型窗口和价格。",
});

const validCachePriceRatio = (value) => Number.isFinite(value) && value >= 0 && value <= 1;

function renderCachePrices(controller, state, t, id) {
    if (!state.policyDraft) return null;
    const editable = controller.canEdit();
    const fallback = effectivePolicyField(state, "compaction", "cacheReadRatio", state.policyDraft.compaction.cacheReadRatio);
    const local = state.policyDraft.compaction.modelPolicies;
    const blocked = Boolean(state.selectedPreset && local?.length === 0);
    const routeKey = (row) => JSON.stringify([row.provider, row.model]);
    const inherited = inheritedPolicyModels(state).rows;
    const rows = mergeModelPolicies(inherited, local) ?? [];
    const prices = new Map((blocked ? [] : inherited).map((row) => [routeKey(row), row.cacheReadRatio]));
    const edits = new Map((local ?? []).map((row) => [routeKey(row), row]));
    const groups = state.groups.filter(({ models }) => models.length);
    const listedRoutes = new Set(groups.flatMap(({ id, models }) =>
        models.map((model) => routeKey({ provider: id, model: model.id }))));
    const unlisted = rows.filter((row) => row.cacheReadRatio !== undefined && !listedRoutes.has(routeKey(row)));
    const fallbackOverride = state.policyDraft.compaction.cacheReadRatio;
    return h(
        "div",
        { className: "fc-cache-prices" },
        h("p", { className: "fc-settings-note" }, t("cachePricesDescription")),
        blocked ? h("p", { className: "fc-settings-note" }, t("cachePricesBlocked")) : null,
        h("label", { className: "fc-settings-field" },
            t("cachePriceDefault"),
            h("input", {
                key: JSON.stringify([state.selectedPreset, fallbackOverride, fallback.value]),
                "aria-label": t("cachePriceDefault"),
                type: "number",
                min: 0,
                max: 1,
                step: "any",
                disabled: !editable,
                defaultValue: fallbackOverride ?? "",
                placeholder: String(fallback.value),
                onBlur: ({ currentTarget }) => {
                    if (!currentTarget.value.trim() && !currentTarget.validity?.badInput)
                        controller.changePolicy("compaction", "cacheReadRatio", undefined);
                    else if (validCachePriceRatio(currentTarget.valueAsNumber))
                        controller.changePolicy("compaction", "cacheReadRatio", currentTarget.valueAsNumber);
                    else currentTarget.value = fallbackOverride ?? "";
                },
            }),
            h("span", { className: "fc-settings-help" },
                `${t("settingsEffective")}: ${fallback.value} · ${t(fallback.source)}`),
        ),
        state.catalogStatus === "ready" && !groups.length
            ? h("p", { role: "status" }, t("cachePricesEmpty"))
            : null,
        ...groups.map((group) => renderGroup(group.id, group.name,
            group.models.map((model) => ({ provider: group.id, model: model.id, providerName: group.name, modelName: model.name })))),
        unlisted.length ? renderGroup("unlisted-routes", t("cachePricesUnavailable"), unlisted.map(({ provider, model }) => ({
            provider, model, providerName: provider, modelName: model, label: `${provider} / ${model}`,
        }))) : null,
    );

    function renderGroup(key, title, routes) {
        return h("fieldset", { key, className: "fc-settings-row" },
            h("legend", null, title),
            ...routes.map(({ provider, model, providerName, modelName, label }) => {
                    const key = routeKey({ provider, model });
                    const localRatio = edits.get(key)?.cacheReadRatio;
                    const inheritedRatio = prices.get(key) ?? fallback.value;
                    const fieldId = `${id}-cache-${encodeURIComponent(key)}`;
                    return h(
                        "div",
                        { key, className: "fc-cache-price-row" },
                        h("label", { htmlFor: fieldId }, label ?? modelName),
                        h("input", {
                            key: JSON.stringify([state.selectedPreset, localRatio]),
                            id: fieldId,
                            type: "number",
                            min: 0,
                            max: 1,
                            step: "any",
                            defaultValue: localRatio ?? "",
                            placeholder: String(inheritedRatio),
                            disabled: !editable || (!edits.has(key) && (local?.length ?? 0) >= 128),
                            "aria-label": `${providerName} · ${modelName} · ${t("cachePriceRatio")}`,
                            onBlur: ({ currentTarget }) => {
                                if (!currentTarget.value.trim() && !currentTarget.validity?.badInput) {
                                    controller.setCachePriceRatio(provider, model, undefined);
                                } else if (validCachePriceRatio(currentTarget.valueAsNumber)) {
                                    controller.setCachePriceRatio(provider, model, currentTarget.valueAsNumber);
                                } else {
                                    currentTarget.value = localRatio ?? "";
                                }
                            },
                            onKeyDown: (event) => {
                                if (event.key === "Enter") {
                                    event.preventDefault();
                                    event.currentTarget.blur();
                                }
                            },
                        }),
                        h(
                            "button",
                            {
                                type: "button",
                                disabled: !editable || localRatio === undefined,
                                "aria-label": `${providerName} · ${modelName} · ${t("cachePriceReset")}`,
                                onClick: () => controller.setCachePriceRatio(provider, model, undefined),
                            },
                            t("cachePriceReset"),
                        ),
                    );
            }),
        );
    }
}

const cachePricesCss = `
.fc-cache-prices{display:grid;gap:12px}
.fc-cache-price-row{display:grid;grid-template-columns:minmax(0,1fr) 6rem auto;align-items:center;gap:10px;padding:6px 0}
.fc-cache-price-row label{overflow-wrap:anywhere}
.fc-cache-price-row input{box-sizing:border-box;width:100%;min-width:0;padding:7px 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-variant-numeric:tabular-nums}
@media(max-width:420px){.fc-cache-price-row{grid-template-columns:6rem 1fr}.fc-cache-price-row label{grid-column:1/-1}.fc-cache-price-row button{justify-self:start}}
`;

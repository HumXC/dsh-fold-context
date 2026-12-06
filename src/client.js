window.__ModuleLoader__.load({
    id: "dsh-fold-context",
    factory(require) {
        const React = require("react");
        const h = React.createElement;
        const REPORT = "foldContextRelease";
        const KIND = "fold-context-release";
        const ALLOCATION_SOURCE = "fold-context-allocation";
        const SUMMARY_SOURCE = "fold-context-session-summary";
        const SUMMARY_CLEANUP_SOURCE = "fold-context-summary-cleanup";
        const TOOLS = {
            context_release: ["release", "archive"],
            context_expand: ["expand", "refresh"],
            context_search: ["search", "search"],
            context_compact: ["compact", "archive"],
            context_status: ["status", "list"],
        };
        const zh = {
            release: "标记释放",
            expand: "恢复上下文",
            search: "搜索上下文",
            compact: "请求压缩上下文",
            status: "查看上下文状态",
            completed: "已释放上下文",
            missingMarkReason: "未提供标记原因",
            moreIds: "展开其余 {count} 项",
            collapseIds: "收起编号",
            expandReason: "展开完整原因",
            collapseReason: "收起原因",
            itemDetails: "查看编号详情",
            closeDetails: "关闭详情",
            attachmentOwner: "附件所属消息",
            waitingReason: "等待原因",
            releaseReason: "释放原因",
            tokenReduction: "预计减少 {count} tokens",
            tokenIncrease: "预计增加 {count} tokens",
            preparing: "准备中",
            running: "处理中",
            failed: "执行失败",
            stopped: "已中断",
            queued: "已标记，等待处理",
            settled: "已处理",
            rejected: "请求未接受",
            accepted: "已接受",
            pending: "等待处理",
            pendingAfterBatch: "当次处理后待处理",
            reportSnapshot: "此报告为当次处理后的历史快照，待处理项及等待原因不代表实时状态。",
            snapshotWaitingReason: "当时等待原因",
            released: "已释放",
            available: "可用",
            summarized: "已由摘要覆盖",
            items: "项",
            matches: "条匹配",
            records: "项记录",
            reason: "原因",
            result: "处理结果",
            targets: "目标编号",
            unknown: "编号不存在",
            unsupported: "不支持此操作",
            already_queued: "已在队列中",
            compactQueued: "已排队，等待调度",
            compactScope: "处理范围",
            balancedScope: "历史前缀；保留最近的完整对话尾部",
            found: "已读取原文",
            unbound: "编号尚未绑定内容",
            offset_out_of_range: "读取范围超出内容",
            attachment_store_unavailable: "附件存储不可用",
            capability_unsupported: "当前模型不支持读取图片",
            path_unavailable: "文件已验证，暂时无法提供本地路径",
            source: "来源",
            content: "原文",
            page: "读取范围",
            more: "还有后续内容",
            nextOffset: "下一页偏移",
            hasMore: "还有更多匹配",
            none: "无",
            noMatches: "没有找到匹配内容",
            noRecords: "没有符合条件的记录",
            query: "搜索内容",
            filters: "筛选",
            tool: "工具",
            role: "角色",
            attachment: "附件",
            file: "文件",
            image: "图片",
            user: "用户",
            assistant: "助手",
            bytes: "字节",
            openFile: "打开文件",
            imageLoading: "正在加载图片",
            imageFailed: "图片预览不可用",
            retained: "原文保留在会话日志中；读取原文不会撤销释放状态。",
            inspect: "检查调用",
            fallback: "无法识别此记录的结构，以下为记录原文。",
            waiting: "调度等待",
            execute: "可以执行",
            disabled: "未启用",
            decision: "调度结果",
            invalid_capacity: "模型上下文窗口无效",
            missing_capacity: "模型未声明上下文窗口",
            metadata_unavailable: "无法读取模型配置",
            no_route: "尚未配置会话模型",
            no_matching_summary_model: "会话模型不匹配摘要配置",
            session_summary_unavailable: "无法沿用会话且没有可用的独立摘要模型",
            state_changed: "规划期间会话发生变化",
            active_compaction: "已有摘要事务正在执行",
            no_business_evidence: "历史前缀没有新的业务证据",
            ineffective_compaction: "上次摘要未降低实际压力",
            unitCosts: "当前 / 最佳单位成本",
            startWindow: "建议 / 最迟启动 tokens",
            targetWindow: "目标 / 安全 tokens",
            confidence: "增长估计依据",
            cold_start: "冷启动估计",
            observed_growth: "已有增长观测",
            upfrontCost: "摘要与重建成本",
            protectedInput: "固定提示与受保护输入",
            cacheBasis: "缓存估算来源",
            assumed_cached: "未知命中情况，保守假定已缓存",
            primary_usage: "最近主请求的用量报告",
            costUnits: "归一化 tokens（估算）",
            nextAction: "下一步",
            checkModelAction: "检查会话路由与模型 contextWindow 配置。",
            checkFailureAction: "检查最近摘要错误并修正原因，原请求会保留。",
            checkPolicyAction: "检查自动摘要设置；排队申请和安全恢复仍然可用。",
            verifyUsageAction: "摘要后查看下一次主请求用量，确认压力是否下降。",
            boundaryAction: "等待下一个可执行的步骤边界。",
            waitSummaryAction: "等待当前摘要事务完成。",
            continueAction: "继续当前任务；排队请求会在后续边界重新评估。",
            fixed_overhead: "固定提示与工具定义已达到压力阈值，仅压缩历史无法达标。",
            protected_input: "固定提示与当前任务尾部已达到压力阈值，需缩短固定输入或拆分当前任务。",
            cost_optimum: "达到预计成本较优的位置",
            cost_deferred: "等待成本更低的摘要时机",
            window_pressure: "达到成本调整后的窗口边界",
            no_request: "没有待处理意图且尚未到目标窗口",
            no_savings: "预计净节省不足",
            insufficient_savings: "预计节省不足",
            no_selection: "没有同时满足保留预算与任务保护的完整历史前缀",
            no_marks: "没有待处理标记",
            eligible: "满足调度条件",
            safety_pressure: "上下文压力触发",
            safety_overflow: "上下文溢出触发",
            failed_cooldown: "上次摘要失败，等待重试间隔",
            cache_cost: "缓存重建成本较高，暂缓释放",
            no_net_saving: "预计无净节省，暂缓释放",
            awaiting_evaluation: "等待调度评估",
            scheduled_at_boundary: "已获准，待安全边界提交",
            awaiting_step_boundary: "当时等待调度评估（旧记录）",
            protocol_protection: "受协议保护",
            awaiting_covering_summary: "等待摘要覆盖",
            summary_in_progress: "摘要生成中",
            outside_selection: "未纳入最近一次处理范围",
            summary_failed: "摘要处理失败",
            lastSummary: "最近摘要",
            omitted: "未展示",
            estimate: "预计净节省",
            tokens: "tokens（估算）",
            recovered: "已恢复的内容",
            releaseStatus: "释放状态",
            name: "名称",
            size: "大小",
            copyId: "复制编号",
            copied: "已复制",
            noPreview: "未记录内容预览",
            summarySettingsTitle: "摘要模型",
            summarySettingsDescription:
                "按列表顺序尝试摘要模型，失败时尝试下一项。匹配当前会话且开启优先的项会提前。",
            summarySettingsEmpty:
                "列表为空时，使用当前会话的供应商和模型；思考强度使用供应商默认值。",
            summarySettingsRow: "摘要模型 {index}",
            summarySettingsProvider: "供应商",
            summarySettingsModel: "模型",
            summarySettingsEffort: "思考强度",
            summarySettingsChooseProvider: "选择供应商",
            summarySettingsChooseModel: "选择模型",
            summarySettingsAuto: "自动（供应商默认值）",
            summarySettingsPrefer: "匹配会话时优先",
            summarySettingsPreferHelp:
                "当前会话使用相同供应商和模型时优先尝试此项，否则按列表顺序尝试。",
            summarySettingsSessionAgent: "沿用会话生成摘要",
            summarySettingsSessionAgentHelp:
                "默认关闭。开启后，匹配当前会话的首选模型可沿用会话并调用工具准备摘要；其他情况使用独立摘要请求。",
            summarySettingsOnly: "仅为同模型会话生成摘要",
            summarySettingsOnlyHelp:
                "默认关闭。开启后，仅当供应商和模型均与当前会话一致时参与摘要，并沿用会话 Agent；不匹配时跳过此项。此选项与“匹配会话时优先”和“沿用会话生成摘要”互斥：开启会清除并禁用这两个选项，关闭后不会恢复。",
            summarySettingsModeConflict:
                "仅为同模型会话生成摘要不能与匹配会话时优先或沿用会话生成摘要同时开启。",
            summarySettingsAdd: "添加模型",
            summarySettingsUp: "上移",
            summarySettingsDown: "下移",
            summarySettingsDelete: "删除",
            summarySettingsUnavailable: "当前不可用",
            summarySettingsUnavailableHelp:
                "此供应商或模型未出现在当前目录中；已保存的配置仍会保留。",
            summarySettingsInvalidEffort: "此模型不支持已选思考强度，请明确选择其他强度或自动。",
            summarySettingsIncomplete: "请选择供应商和模型。",
            summarySettingsLoading: "正在读取摘要配置…",
            summarySettingsLoadFailed: "无法读取摘要配置",
            summarySettingsMissing:
                "尚未找到 fold 的可编辑摘要配置，请确认根条目已提供 summaryModels。",
            summarySettingsAmbiguous: "发现多个 fold 配置条目，无法安全确定保存目标。",
            summarySettingsInvalid: "摘要配置格式无效，未覆盖现有配置。",
            summarySettingsCatalogLoading: "正在读取模型目录…",
            summarySettingsCatalogFailed: "无法读取模型目录；已有配置仍会保留。",
            summarySettingsCatalogPartial: "部分供应商目录读取失败；已有配置仍会保留。",
            summarySettingsRefreshCatalog: "刷新模型目录",
            summarySettingsRetry: "重试读取配置",
            summarySettingsReload: "重新加载并放弃未保存修改",
            summarySettingsReadOnly: "当前配置只读。",
            summarySettingsSave: "保存",
            summarySettingsSaving: "正在保存…",
            summarySettingsSaveFailed: "保存失败",
            summarySettingsConflict: "配置已被其他页面修改。草稿已保留，请重新加载后再编辑。",
            summarySettingsTransport: "配置连接暂不可用。",
            summarySettingsResponse: "服务器返回了无法识别的配置响应。",
        };
        const en = {
            release: "Mark context for release",
            expand: "Recover context",
            search: "Search context",
            compact: "Request context compaction",
            status: "Inspect context status",
            completed: "Context released",
            missingMarkReason: "No marking reason provided",
            moreIds: "Show {count} remaining IDs",
            collapseIds: "Collapse IDs",
            expandReason: "Show full reason",
            collapseReason: "Collapse reason",
            itemDetails: "View details for ID",
            closeDetails: "Close details",
            attachmentOwner: "Attachment owner",
            waitingReason: "Waiting reason",
            releaseReason: "Release reason",
            tokenReduction: "Estimated reduction: {count} tokens",
            tokenIncrease: "Estimated increase: {count} tokens",
            preparing: "Preparing",
            running: "Processing",
            failed: "Failed",
            stopped: "Interrupted",
            queued: "Marked; awaiting processing",
            settled: "Already processed",
            rejected: "Request rejected",
            accepted: "Accepted",
            pending: "Pending",
            pendingAfterBatch: "Pending after this batch",
            reportSnapshot:
                "This report is a historical snapshot after this batch; pending items and waiting reasons are not live status.",
            snapshotWaitingReason: "Waiting reason at that time",
            released: "Released",
            available: "Available",
            summarized: "Covered by a summary",
            items: "items",
            matches: "matches",
            records: "records",
            reason: "Reason",
            result: "Result",
            targets: "Target IDs",
            unknown: "Unknown ID",
            unsupported: "Operation unsupported",
            already_queued: "Already queued",
            compactQueued: "Queued; awaiting scheduling",
            compactScope: "Scope",
            balancedScope: "Historical prefix; retains the latest balanced conversation tail",
            found: "Original retrieved",
            unbound: "ID not yet bound",
            offset_out_of_range: "Offset outside content",
            attachment_store_unavailable: "Attachment store unavailable",
            capability_unsupported: "This model cannot read images",
            path_unavailable: "File verified; local path unavailable",
            source: "Source",
            content: "Original",
            page: "Read range",
            more: "More content available",
            nextOffset: "Next offset",
            hasMore: "More matches available",
            none: "None",
            noMatches: "No matching content",
            noRecords: "No matching records",
            query: "Search",
            filters: "Filters",
            tool: "Tool",
            role: "Role",
            attachment: "Attachment",
            file: "File",
            image: "Image",
            user: "User",
            assistant: "Assistant",
            bytes: "bytes",
            openFile: "Open file",
            imageLoading: "Loading image",
            imageFailed: "Image preview unavailable",
            retained: "Originals remain in the session log; retrieval does not undo release.",
            inspect: "Inspect call",
            fallback: "Unrecognized record format. Recorded text follows.",
            waiting: "Scheduling deferred",
            execute: "Ready",
            disabled: "Disabled",
            decision: "Scheduling",
            invalid_capacity: "Invalid model context window",
            missing_capacity: "Model context window is missing",
            metadata_unavailable: "Model metadata unavailable",
            no_route: "No conversation route",
            no_matching_summary_model: "No configured summary model matches this session",
            session_summary_unavailable: "Session summary unavailable; no independent fallback",
            state_changed: "Session changed during planning",
            active_compaction: "A summary is already running",
            no_business_evidence: "No new business evidence in the prefix",
            ineffective_compaction: "Last summary did not reduce observed pressure",
            unitCosts: "Current / best unit cost",
            startWindow: "Recommended / latest start tokens",
            targetWindow: "Target / safety tokens",
            confidence: "Growth estimate basis",
            cold_start: "Cold-start estimate",
            observed_growth: "Observed growth",
            upfrontCost: "Summary and rebuild cost",
            protectedInput: "Fixed and protected input",
            cacheBasis: "Cache estimate source",
            assumed_cached: "Unknown; conservatively assumed cached",
            primary_usage: "Latest primary request usage",
            costUnits: "normalized tokens (estimated)",
            nextAction: "Next action",
            checkModelAction: "Check the conversation route and model contextWindow.",
            checkFailureAction:
                "Inspect the summary error and fix its cause; queued intent is preserved.",
            checkPolicyAction:
                "Check automatic summaries; queued requests and safety recovery remain available.",
            verifyUsageAction:
                "Use the next primary request's usage to verify pressure after the summary.",
            boundaryAction: "Wait for the next eligible step boundary.",
            waitSummaryAction: "Wait for the running summary transaction.",
            continueAction: "Continue the task; queued intent is reconsidered at later boundaries.",
            fixed_overhead:
                "The fixed prompt and tool definitions reach the pressure threshold; history summaries alone cannot reach the target.",
            protected_input:
                "Fixed input and the active task tail reach the pressure threshold; reduce fixed input or split the task.",
            cost_optimum: "Forecast cost favors a checkpoint now",
            cost_deferred: "Waiting for a lower-cost checkpoint",
            window_pressure: "Cost-adjusted window boundary reached",
            no_request: "No pending intent below the target window",
            no_savings: "No positive estimated saving",
            insufficient_savings: "Insufficient estimated savings",
            no_selection: "No balanced prefix meets retention and task protection",
            no_marks: "No pending marks",
            eligible: "Scheduling gates met",
            safety_pressure: "Context pressure",
            safety_overflow: "Context overflow",
            failed_cooldown: "Waiting after a failed summary",
            cache_cost: "Release deferred due to cache rebuild cost",
            no_net_saving: "Release deferred: no estimated net saving",
            awaiting_evaluation: "Awaiting scheduling evaluation",
            scheduled_at_boundary: "Approved, awaiting a safe commit boundary",
            awaiting_step_boundary: "Awaiting scheduling evaluation at that time (legacy record)",
            protocol_protection: "Protected by protocol",
            awaiting_covering_summary: "Awaiting a covering summary",
            summary_in_progress: "Summary in progress",
            outside_selection: "Outside the last selection",
            summary_failed: "Summary failed",
            lastSummary: "Latest summary",
            omitted: "Not shown",
            estimate: "Estimated net saving",
            tokens: "tokens (estimated)",
            recovered: "Recovered content",
            releaseStatus: "Release status",
            name: "Name",
            size: "Size",
            copyId: "Copy ID",
            copied: "Copied",
            noPreview: "No recorded preview",
            summarySettingsTitle: "Summary models",
            summarySettingsDescription:
                "Try models in list order and fall back on failure. Matching session models with priority enabled move first.",
            summarySettingsEmpty:
                "An empty list uses the current session provider and model with provider-default reasoning effort.",
            summarySettingsRow: "Summary model {index}",
            summarySettingsProvider: "Provider",
            summarySettingsModel: "Model",
            summarySettingsEffort: "Reasoning effort",
            summarySettingsChooseProvider: "Choose a provider",
            summarySettingsChooseModel: "Choose a model",
            summarySettingsAuto: "Automatic (provider default)",
            summarySettingsPrefer: "Prioritize when matching the session",
            summarySettingsPreferHelp:
                "Try this entry first when the current session uses the same provider and model; otherwise follow list order.",
            summarySettingsSessionAgent: "Use the session Agent for summaries",
            summarySettingsSessionAgentHelp:
                "Off by default. When this entry is selected first and matches the session provider and model, the Agent can use its conversation and tools to prepare the summary. Other cases use an independent summary request.",
            summarySettingsOnly: "Generate summaries only for matching-model sessions",
            summarySettingsOnlyHelp:
                "Off by default. This entry participates only when both provider and model match the current session, and uses the session Agent; otherwise it is skipped. This option is mutually exclusive with priority and session-Agent options: enabling it clears and disables both; disabling it does not restore them.",
            summarySettingsModeConflict:
                "Matching-model-only summaries cannot be combined with priority or session-Agent options.",
            summarySettingsAdd: "Add model",
            summarySettingsUp: "Move up",
            summarySettingsDown: "Move down",
            summarySettingsDelete: "Delete",
            summarySettingsUnavailable: "Currently unavailable",
            summarySettingsUnavailableHelp:
                "This provider or model is absent from the current catalog; its saved configuration is retained.",
            summarySettingsInvalidEffort:
                "This model does not support the selected effort. Explicitly choose another effort or Automatic.",
            summarySettingsIncomplete: "Choose a provider and model.",
            summarySettingsLoading: "Loading summary settings…",
            summarySettingsLoadFailed: "Could not load summary settings",
            summarySettingsMissing:
                "Editable fold summary settings are unavailable. The root entry must expose summaryModels.",
            summarySettingsAmbiguous:
                "Multiple fold settings entries were found; the save target is ambiguous.",
            summarySettingsInvalid:
                "Invalid summary settings; existing configuration has not been overwritten.",
            summarySettingsCatalogLoading: "Loading model catalog…",
            summarySettingsCatalogFailed:
                "Could not load the model catalog; existing configuration is retained.",
            summarySettingsCatalogPartial:
                "Some provider catalogs failed to load; existing configuration is retained.",
            summarySettingsRefreshCatalog: "Refresh model catalog",
            summarySettingsRetry: "Retry loading settings",
            summarySettingsReload: "Reload and discard unsaved changes",
            summarySettingsReadOnly: "These settings are read-only.",
            summarySettingsSave: "Save",
            summarySettingsSaving: "Saving…",
            summarySettingsSaveFailed: "Could not save settings",
            summarySettingsConflict:
                "Another page changed these settings. Your draft is retained; reload before editing again.",
            summarySettingsTransport: "The settings connection is unavailable.",
            summarySettingsResponse: "The server returned an unrecognized settings response.",
        };
        const object = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
        /*__FOLD_POLICY_SETTINGS__*/
        const text = (v) => (typeof v === "string" ? v : "");
        const list = (v) => (Array.isArray(v) ? v : []);
        /*__FOLD_RELEASE_VIEWS__*/
        const settingsProblem = (key, message = "", code = "") =>
            Object.assign(new Error(message), { key, code });
        const settingsValue = (response) => {
            if (response?.ok === true) return response.value;
            if (response?.ok === false)
                throw settingsProblem(
                    "",
                    text(response.error?.message),
                    text(response.error?.code),
                );
            throw settingsProblem("summarySettingsResponse");
        };
        function summarySettingsNamespace(description) {
            const candidates = list(description?.namespaces).filter(
                (entry) =>
                    (entry.ns === "fold-context-backend" ||
                        text(entry.ns).endsWith(":fold-context-backend")) &&
                    object(entry.value) &&
                    Object.hasOwn(entry.value, "summaryModels"),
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
        function summarySettingsPolicies(value) {
            if (!object(value) || !Object.hasOwn(value, "policy") || !object(value.policy))
                throw settingsProblem("summarySettingsResponse");
            const policy = normalizePolicyOverrides(value.policy);
            // An empty list only has meaning in a preset, where it blocks inheritance.
            if (policy.compaction.modelPolicies?.length === 0)
                delete policy.compaction.modelPolicies;
            return policy;
        }
        function summarySettingsRows(value) {
            if (!Array.isArray(value) || value.length > 32)
                throw settingsProblem("summarySettingsInvalid");
            return value.map((row) => {
                if (
                    !object(row) ||
                    !text(row.provider) ||
                    !text(row.model) ||
                    (row.reasoningEffort !== undefined && !text(row.reasoningEffort)) ||
                    (row.preferWhenSessionMatches !== undefined &&
                        typeof row.preferWhenSessionMatches !== "boolean") ||
                    (row.useSessionAgent !== undefined &&
                        typeof row.useSessionAgent !== "boolean") ||
                    (row.onlyWhenSessionMatches !== undefined &&
                        typeof row.onlyWhenSessionMatches !== "boolean")
                )
                    throw settingsProblem("summarySettingsInvalid");
                if (
                    row.onlyWhenSessionMatches === true &&
                    (row.preferWhenSessionMatches === true || row.useSessionAgent === true)
                )
                    throw settingsProblem("summarySettingsModeConflict");
                return {
                    provider: row.provider,
                    model: row.model,
                    ...(row.reasoningEffort === undefined
                        ? {}
                        : { reasoningEffort: row.reasoningEffort }),
                    preferWhenSessionMatches:
                        row.preferWhenSessionMatches ?? !row.onlyWhenSessionMatches,
                    useSessionAgent: row.useSessionAgent ?? false,
                    onlyWhenSessionMatches: row.onlyWhenSessionMatches ?? false,
                };
            });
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
                            (model.reasoning !== undefined &&
                                !Array.isArray(model.reasoning?.efforts))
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
        function summarySettingsRowState(row, groups, catalogStatus) {
            const provider = groups.find((group) => group.id === row.provider);
            const model = provider?.models.find((candidate) => candidate.id === row.model);
            const incomplete = !row.provider || !row.model;
            return {
                provider,
                model,
                incomplete,
                unavailable: !incomplete && catalogStatus === "ready" && !model,
                invalidEffort:
                    !!model &&
                    row.reasoningEffort !== undefined &&
                    !model.efforts.some((effort) => effort.id === row.reasoningEffort),
            };
        }
        // A page-owned staged editor. It never writes until the user presses Save.
        class SummarySettingsController {
            constructor(remote) {
                this.remote = remote;
                this.listeners = new Set();
                this.active = false;
                this.settingsGeneration = 0;
                this.catalogGeneration = 0;
                this.rosterGeneration = 0;
                this.presetPolicyGeneration = 0;
                this.promptGeneration = 0;
                this.saveGeneration = 0;
                this.settingsRefreshPending = false;
                this.promptRefreshPending = false;
                this.keySequence = 0;
                this.state = {
                    page: "home",
                    presetPrompt: DEFAULT_SUMMARY_PROMPT_ID,
                    basePresetPrompt: DEFAULT_SUMMARY_PROMPT_ID,
                    promptStatus: "idle",
                    promptError: null,
                    promptRevision: null,
                    promptWritable: false,
                    promptRows: [],
                    basePromptRows: [],
                    promptReferences: [],
                    unknownPromptPresets: [],
                    activePrompt: DEFAULT_SUMMARY_PROMPT_ID,
                    selectedPreset: "",
                    presets: [],
                    presetStatus: "loading",
                    presetError: null,
                    presetRevision: null,
                    presetYamlReadOnly: false,
                    baseStatus: "idle",
                    settingsStatus: "loading",
                    catalogStatus: "loading",
                    namespace: null,
                    revision: null,
                    writable: false,
                    rows: [],
                    rowKeys: [],
                    baseRows: [],
                    policyDraft: null,
                    basePolicy: null,
                    policyRowKeys: [],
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
            navigate(page) {
                if (
                    !["home", "models", "prompts", "cache-prices"].includes(page) ||
                    this.state.saving ||
                    this.state.dirty
                )
                    return false;
                const leavingPrompts = this.state.page === "prompts" && page !== "prompts";
                this.publish({ page, saved: false, saveError: null });
                if (page === "prompts") void this.loadPromptCatalog();
                else if (leavingPrompts) void this.loadSettings();
                return true;
            }
            setCachePriceRatio(provider, model, ratio) {
                if (this.state.page !== "cache-prices" || !this.canEdit()) return;
                if (ratio !== undefined && !validCachePriceRatio(ratio)) return;
                const local = this.state.policyDraft.compaction.modelPolicies;
                const rows = [...(local ?? [])];
                const keys = [...this.state.policyRowKeys];
                const index = rows.findIndex(
                    (row) => row.provider === provider && row.model === model,
                );
                if (index < 0) {
                    if (ratio === undefined || rows.length >= 128) return;
                    rows.push({ provider, model, cacheReadRatio: ratio });
                    keys.push(++this.keySequence);
                } else if (rows[index].cacheReadRatio === ratio) {
                    return;
                } else if (ratio !== undefined) {
                    rows[index] = { ...rows[index], cacheReadRatio: ratio };
                } else {
                    const { cacheReadRatio: _ratio, ...remaining } = rows[index];
                    if (Object.keys(remaining).length === 2) {
                        rows.splice(index, 1);
                        keys.splice(index, 1);
                    } else rows[index] = remaining;
                }
                if (!rows.length) this.inheritPolicyModels();
                else this.editPolicyModels(rows, keys);
            }
            publish(patch) {
                if (!this.active) return;
                this.state = { ...this.state, ...patch };
                for (const listener of this.listeners) listener();
            }
            async start() {
                this.active = true;
                await Promise.all([this.loadSettings(), this.loadCatalog(), this.loadPresets()]);
            }
            stop() {
                this.active = false;
                this.promptGeneration++;
                this.rosterGeneration++;
                this.presetPolicyGeneration++;
                this.settingsGeneration += 1;
                this.catalogGeneration += 1;
                this.saveGeneration += 1;
            }
            async reconnect() {
                if (!this.active) return;
                this.settingsGeneration += 1;
                this.catalogGeneration += 1;
                this.saveGeneration += 1;
                this.promptGeneration++;
                // A new connection may point at another Host with an unrelated revision sequence.
                this.publish({
                    saving: false,
                    saved: false,
                    conflicted: this.state.dirty,
                    groups: [],
                    failures: [],
                    saveError: null,
                });
                await Promise.all([this.loadSettings(), this.loadCatalog(), this.loadPresets()]);
                if (this.state.page === "prompts") await this.loadPromptCatalog();
            }
            async loadSettings(discard = false) {
                if (!this.active) return;
                if (this.state.saving) {
                    this.settingsRefreshPending = true;
                    return;
                }
                this.settingsRefreshPending = false;
                const generation = ++this.settingsGeneration;
                this.publish({ settingsStatus: "loading", settingsError: null });
                try {
                    if (!this.remote?.settings?.describe)
                        throw settingsProblem("summarySettingsTransport");
                    const description = settingsValue(await this.remote.settings.describe());
                    if (!this.active || generation !== this.settingsGeneration) return;
                    const entry = summarySettingsNamespace(description);
                    const rows = summarySettingsRows(entry.value.summaryModels);
                    const genericPolicy = summarySettingsPolicies(entry.value);
                    const { state } = this;
                    if (
                        !discard &&
                        (state.page === "prompts" ||
                            (state.page !== "models" && state.selectedPreset && state.dirty))
                    ) {
                        this.publish({
                            settingsStatus: "ready",
                            namespace: entry.ns,
                            revision: entry.revision,
                            writable: description.writable === true,
                            genericPolicy,
                            rows,
                            baseRows: rows,
                            rowKeys: rows.map(() => ++this.keySequence),
                        });
                        return;
                    }
                    const policyDraft = state.selectedPreset ? state.basePolicy : genericPolicy;
                    if (
                        !discard &&
                        state.dirty &&
                        (state.page === "models"
                            ? JSON.stringify(rows) !== JSON.stringify(state.rows)
                            : policyDraftDirty(state.policyDraft, policyDraft))
                    ) {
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
                    this.publish({
                        settingsStatus: "ready",
                        namespace: entry.ns,
                        revision: entry.revision,
                        writable: description.writable === true,
                        rows,
                        baseRows: rows,
                        genericPolicy,
                        policyDraft,
                        basePolicy: policyDraft,
                        policyRowKeys: (policyDraft?.compaction.modelPolicies ?? []).map(
                            () => ++this.keySequence,
                        ),
                        rowKeys: rows.map(() => ++this.keySequence),
                        dirty: false,
                        conflicted: false,
                        saveError: null,
                        saved: !discard && state.saved,
                    });
                } catch (error) {
                    if (generation === this.settingsGeneration)
                        this.publish({ settingsStatus: "error", settingsError: error });
                }
            }
            async loadPresets() {
                if (!this.active) return;
                const generation = ++this.rosterGeneration;
                this.presetPolicyGeneration++;
                this.publish({
                    presetStatus: "loading",
                    presetError: null,
                    baseStatus: "idle",
                });
                try {
                    const response = settingsValue(await this.remote.agentPresets.list());
                    if (!Array.isArray(response?.presets))
                        throw settingsProblem("summarySettingsResponse");
                    const ids = new Set();
                    const presets = response.presets.map((p) => {
                        if (!text(p?.id) || ids.has(p.id))
                            throw settingsProblem("summarySettingsResponse");
                        ids.add(p.id);
                        return { id: p.id, name: text(p.name) || p.id };
                    });
                    if (!this.active || this.rosterGeneration !== generation) return;
                    this.publish({ presets, presetStatus: "ready" });
                } catch (error) {
                    if (generation === this.rosterGeneration)
                        this.publish({ presets: [], presetStatus: "error", presetError: error });
                    return;
                }
                const { selectedPreset, presets } = this.state;
                if (selectedPreset && presets.some(({ id }) => id === selectedPreset))
                    await Promise.all([
                        this.loadPresetPolicy(selectedPreset),
                        this.loadPromptCatalog(),
                    ]);
            }
            async loadPresetPolicy(id) {
                const generation = ++this.presetPolicyGeneration;
                this.publish({ baseStatus: "loading" });
                try {
                    const result = settingsValue(
                        await this.remote.foldContextSettings.presetPolicy(id),
                    );
                    if (
                        generation !== this.presetPolicyGeneration ||
                        id !== this.state.selectedPreset
                    )
                        return;
                    if (!result || !object(result.policy) || !text(result.revision)) {
                        this.publish({ presetRevision: null, baseStatus: "unavailable" });
                        return;
                    }
                    const presetYamlReadOnly = result.yamlReadOnly === true;
                    if (
                        this.state.page !== "models" &&
                        this.state.page !== "prompts" &&
                        this.state.dirty
                    ) {
                        this.publish({
                            baseStatus: "ready",
                            presetYamlReadOnly,
                            conflicted:
                                this.state.conflicted ||
                                this.state.presetRevision !== result.revision,
                        });
                        return;
                    }
                    const policy = normalizePolicyOverrides(result.policy);
                    this.publish({
                        presetRevision: result.revision,
                        presetPrompt: text(result.promptId) || DEFAULT_SUMMARY_PROMPT_ID,
                        basePresetPrompt: text(result.promptId) || DEFAULT_SUMMARY_PROMPT_ID,
                        baseStatus: "ready",
                        presetYamlReadOnly,
                        policyDraft: policy,
                        basePolicy: policy,
                        policyRowKeys: (policy.compaction.modelPolicies ?? []).map(
                            () => ++this.keySequence,
                        ),
                    });
                } catch {
                    if (generation === this.presetPolicyGeneration)
                        this.publish({ presetRevision: null, baseStatus: "unavailable" });
                }
            }
            presetReadable() {
                return this.state.baseStatus === "ready" && !!this.state.presetRevision;
            }
            async reload() {
                if (this.state.page === "prompts") return this.loadPromptCatalog(true);
                await this.loadSettings(true);
                if (this.state.selectedPreset)
                    await Promise.all([
                        this.loadPresetPolicy(this.state.selectedPreset),
                        this.loadPromptCatalog(),
                    ]);
            }
            async loadCatalog() {
                if (!this.active) return;
                const generation = ++this.catalogGeneration;
                this.publish({ catalogStatus: "loading", catalogError: null });
                try {
                    if (!this.remote?.session?.modelCatalog)
                        throw settingsProblem("summarySettingsTransport");
                    const value = settingsValue(await this.remote.session.modelCatalog());
                    if (!this.active || generation !== this.catalogGeneration) return;
                    this.publish({ ...summarySettingsCatalog(value), catalogStatus: "ready" });
                } catch (error) {
                    if (generation === this.catalogGeneration)
                        this.publish({ catalogStatus: "error", catalogError: error });
                }
            }
            async loadPromptCatalog(discard = false) {
                if (!this.active || !this.remote?.foldContextSettings?.summaryPrompts) return;
                if (this.state.saving) {
                    this.promptRefreshPending = true;
                    return;
                }
                this.promptRefreshPending = false;
                const generation = ++this.promptGeneration;
                this.publish({ promptStatus: "loading", promptError: null });
                try {
                    const result = parsePromptCatalog(
                        settingsValue(await this.remote.foldContextSettings.summaryPrompts()),
                    );
                    if (!this.active || generation !== this.promptGeneration) return;
                    const editingPrompts = this.state.page === "prompts";
                    const keepDraft = !discard && editingPrompts && this.state.dirty;
                    const patch = {
                        promptStatus: "ready",
                        promptReferences: result.references,
                        unknownPromptPresets: result.unknownPresets ?? [],
                        promptWritable: result.writable === true,
                    };
                    if (keepDraft) {
                        patch.conflicted =
                            this.state.conflicted || this.state.promptRevision !== result.revision;
                    } else {
                        Object.assign(patch, {
                            promptRows: result.prompts,
                            basePromptRows: result.prompts,
                            promptRevision: result.revision,
                        });
                        if (editingPrompts)
                            Object.assign(patch, { dirty: false, conflicted: false });
                        if (discard) Object.assign(patch, { saved: false, saveError: null });
                    }
                    this.publish(patch);
                } catch (error) {
                    if (this.active && generation === this.promptGeneration)
                        this.publish({ promptStatus: "error", promptError: error });
                }
            }
            selectPresetPrompt(id) {
                const state = this.state;
                if (
                    !this.canEdit() ||
                    state.page !== "home" ||
                    !state.selectedPreset ||
                    state.promptStatus !== "ready"
                )
                    return;
                if (
                    id !== DEFAULT_SUMMARY_PROMPT_ID &&
                    !state.promptRows.some((row) => row.id === id)
                )
                    return;
                const dirty =
                    id !== state.basePresetPrompt ||
                    policyDraftDirty(state.policyDraft, state.basePolicy);
                this.publish({ presetPrompt: id, dirty, saved: false, saveError: null });
            }
            setPromptRows(rows, activePrompt = this.state.activePrompt) {
                if (this.state.page !== "prompts" || !this.canEdit()) return;
                const dirty = JSON.stringify(rows) !== JSON.stringify(this.state.basePromptRows);
                this.publish({
                    promptRows: rows,
                    activePrompt,
                    dirty,
                    saved: false,
                    saveError: null,
                });
            }
            addPrompt(name, body = "") {
                if (!this.canEdit() || this.state.promptRows.length >= MAX_SUMMARY_PROMPTS) return;
                const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
                const id = `prompt-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
                this.setPromptRows([...this.state.promptRows, { id, name, body }], id);
            }
            editPrompt(id, field, value) {
                this.setPromptRows(
                    this.state.promptRows.map((row) =>
                        row.id === id ? { ...row, [field]: value } : row,
                    ),
                );
            }
            removePrompt(id) {
                if (
                    this.state.unknownPromptPresets.length ||
                    this.state.promptReferences.some(({ promptId }) => promptId === id)
                )
                    return;
                this.setPromptRows(
                    this.state.promptRows.filter((row) => row.id !== id),
                    DEFAULT_SUMMARY_PROMPT_ID,
                );
            }
            canEdit() {
                if (this.state.page === "prompts")
                    return (
                        this.active &&
                        this.state.promptStatus === "ready" &&
                        this.state.promptWritable &&
                        !this.state.saving &&
                        !this.state.conflicted
                    );
                return (
                    this.active &&
                    this.state.settingsStatus === "ready" &&
                    this.state.writable &&
                    (this.state.page === "models" ||
                        !this.state.selectedPreset ||
                        (this.presetReadable() && !this.state.presetYamlReadOnly)) &&
                    !this.state.saving &&
                    !this.state.conflicted
                );
            }
            preset() {
                return this.state.presets.find((preset) => preset.id === this.state.selectedPreset);
            }
            selectPreset(id) {
                const { state } = this;
                if (
                    !["home", "cache-prices"].includes(state.page) ||
                    state.dirty ||
                    state.saving ||
                    !state.genericPolicy ||
                    (id && !state.presets.some((preset) => preset.id === id))
                )
                    return false;
                const policy = id ? null : state.genericPolicy;
                this.presetPolicyGeneration++;
                this.publish({
                    selectedPreset: id,
                    presetPrompt: DEFAULT_SUMMARY_PROMPT_ID,
                    basePresetPrompt: DEFAULT_SUMMARY_PROMPT_ID,
                    policyDraft: policy,
                    basePolicy: policy,
                    presetRevision: null,
                    presetYamlReadOnly: false,
                    baseStatus: "idle",
                    policyRowKeys: (policy?.compaction.modelPolicies ?? []).map(
                        () => ++this.keySequence,
                    ),
                    saved: false,
                    saveError: null,
                });
                if (id && state.presetStatus === "ready") {
                    void this.loadPresetPolicy(id);
                    void this.loadPromptCatalog();
                }
                return true;
            }
            edit(rows, rowKeys = this.state.rowKeys) {
                if (!this.canEdit() || this.state.page !== "models") return;
                this.publish({
                    rows,
                    rowKeys,
                    dirty: JSON.stringify(rows) !== JSON.stringify(this.state.baseRows),
                    saved: false,
                    saveError: null,
                });
            }
            add() {
                if (
                    !this.canEdit() ||
                    this.state.catalogStatus !== "ready" ||
                    this.state.rows.length >= 32 ||
                    !this.state.groups.some((g) => g.models.length)
                )
                    return;
                this.edit(
                    [
                        ...this.state.rows,
                        {
                            provider: "",
                            model: "",
                            preferWhenSessionMatches: true,
                            useSessionAgent: false,
                            onlyWhenSessionMatches: false,
                        },
                    ],
                    [...this.state.rowKeys, ++this.keySequence],
                );
            }
            remove(index) {
                this.edit(
                    this.state.rows.filter((_row, i) => i !== index),
                    this.state.rowKeys.filter((_key, i) => i !== index),
                );
            }
            move(index, offset) {
                const target = index + offset;
                if (
                    ![-1, 1].includes(offset) ||
                    index < 0 ||
                    index >= this.state.rows.length ||
                    target < 0 ||
                    target >= this.state.rows.length
                )
                    return;
                const rows = [...this.state.rows],
                    keys = [...this.state.rowKeys];
                [rows[index], rows[target]] = [rows[target], rows[index]];
                [keys[index], keys[target]] = [keys[target], keys[index]];
                this.edit(rows, keys);
            }
            change(index, field, value) {
                if (
                    !this.state.rows[index] ||
                    ![
                        "provider",
                        "model",
                        "reasoningEffort",
                        "preferWhenSessionMatches",
                        "useSessionAgent",
                        "onlyWhenSessionMatches",
                    ].includes(field)
                )
                    return;
                const row = { ...this.state.rows[index] };
                if (field === "onlyWhenSessionMatches") {
                    row.onlyWhenSessionMatches = value === true;
                    if (row.onlyWhenSessionMatches) {
                        row.preferWhenSessionMatches = false;
                        row.useSessionAgent = false;
                    }
                } else if (field === "preferWhenSessionMatches" || field === "useSessionAgent") {
                    if (row.onlyWhenSessionMatches) return;
                    row[field] = value === true;
                } else if (field === "reasoningEffort" && value === "") delete row.reasoningEffort;
                else if (typeof value === "string") {
                    if (field === "provider" && value !== row.provider) row.model = "";
                    row[field] = value;
                } else return;
                // Preserve explicit efforts across route changes until the user changes them.
                this.edit(this.state.rows.map((old, i) => (i === index ? row : old)));
            }
            editPolicies(policyDraft, policyRowKeys = this.state.policyRowKeys) {
                if (!this.canEdit() || !["home", "cache-prices"].includes(this.state.page)) return;
                this.publish({
                    policyDraft,
                    policyRowKeys,
                    dirty:
                        this.state.presetPrompt !== this.state.basePresetPrompt ||
                        policyDraftDirty(policyDraft, this.state.basePolicy),
                    saved: false,
                    saveError: null,
                });
            }
            changePolicy(group, key, value) {
                const entry = this.state.policyDraft?.[group];
                if (
                    !entry ||
                    !POLICY_GROUPS.find((item) => item.key === group)?.fields.some(
                        (field) => field.key === key,
                    )
                )
                    return;
                this.editPolicies({
                    ...this.state.policyDraft,
                    [group]: { ...entry, [key]: value },
                });
            }
            resetPolicy(group) {
                if (this.state.page !== "home" || !this.canEdit()) return;
                const entry = this.state.policyDraft?.[group];
                if (!entry) return;
                if (group !== "compaction") {
                    this.editPolicies({ ...this.state.policyDraft, [group]: {} });
                    return;
                }
                const policy = {};
                if (entry.cacheReadRatio !== undefined)
                    policy.cacheReadRatio = entry.cacheReadRatio;
                const rows = [];
                const keys = [];
                for (const [index, row] of (entry.modelPolicies ?? []).entries()) {
                    if (row.cacheReadRatio === undefined) continue;
                    rows.push({
                        provider: row.provider,
                        model: row.model,
                        cacheReadRatio: row.cacheReadRatio,
                    });
                    keys.push(this.state.policyRowKeys[index]);
                }
                if (rows.length || (this.state.selectedPreset && entry.modelPolicies?.length === 0))
                    policy.modelPolicies = rows;
                this.editPolicies({ ...this.state.policyDraft, compaction: policy }, keys);
            }
            policyError() {
                if (!this.state.policyDraft) return null;
                try {
                    policyDraftPayload(this.state.policyDraft);
                    return null;
                } catch (error) {
                    return error;
                }
            }
            editPolicyModels(rows, keys = this.state.policyRowKeys) {
                const entry = this.state.policyDraft?.compaction;
                if (!entry) return;
                this.editPolicies(
                    {
                        ...this.state.policyDraft,
                        compaction: { ...entry, modelPolicies: rows },
                    },
                    keys,
                );
            }
            inheritPolicyModels() {
                const entry = this.state.policyDraft?.compaction;
                if (!entry) return;
                const { modelPolicies: _models, ...inherited } = entry;
                this.editPolicies({ ...this.state.policyDraft, compaction: inherited }, []);
            }
            setEmptyPolicyModels(empty) {
                if (!this.canEdit() || this.state.page !== "home") return;
                const rows = this.state.policyDraft.compaction.modelPolicies;
                if (empty && rows === undefined && inheritedPolicyModels(this.state).rows.length)
                    this.editPolicyModels([], []);
                else if (!empty && rows?.length === 0) this.inheritPolicyModels();
            }
            addPolicyModel() {
                if (this.state.page !== "home" || !this.canEdit()) return;
                const rows = this.state.policyDraft.compaction.modelPolicies ?? [];
                if (
                    rows.length >= 128 ||
                    this.state.catalogStatus !== "ready" ||
                    !this.state.groups.some((group) => group.models.length)
                )
                    return;
                this.editPolicyModels(
                    [...rows, { provider: "", model: "" }],
                    [...this.state.policyRowKeys, ++this.keySequence],
                );
            }
            addWindowToPriceRoute(index) {
                if (this.state.page !== "home" || !this.canEdit()) return;
                const rows = this.state.policyDraft.compaction.modelPolicies;
                const row = rows?.[index];
                if (row?.cacheReadRatio === undefined || Object.hasOwn(row, "targetTokens")) return;
                this.editPolicyModels(
                    rows.map((old, i) => (i === index ? { ...old, targetTokens: "" } : old)),
                );
            }
            removePolicyModel(index) {
                if (this.state.page !== "home" || !this.canEdit()) return;
                const rows = this.state.policyDraft?.compaction.modelPolicies;
                const row = rows?.[index];
                if (!row) return;
                if (row.cacheReadRatio !== undefined) {
                    const { targetTokens: _target, ...price } = row;
                    this.editPolicyModels(rows.map((old, i) => (i === index ? price : old)));
                    return;
                }
                const remaining = rows.filter((_row, i) => i !== index);
                if (!remaining.length) this.inheritPolicyModels();
                else
                    this.editPolicyModels(
                        remaining,
                        this.state.policyRowKeys.filter((_key, i) => i !== index),
                    );
            }
            changePolicyModel(index, key, value) {
                if (this.state.page !== "home" || !this.canEdit()) return;
                const rows = this.state.policyDraft?.compaction.modelPolicies;
                const previous = rows?.[index];
                if (!previous || !["provider", "model", "targetTokens"].includes(key)) return;
                if (key !== "targetTokens" && previous.cacheReadRatio !== undefined) return;
                const row = { ...previous, [key]: value };
                if (key === "provider" && row.provider !== previous.provider) row.model = "";
                if (key === "model" && row.provider && row.model) {
                    const priceIndex = rows.findIndex(
                        (other, i) =>
                            i !== index &&
                            other.provider === row.provider &&
                            other.model === row.model &&
                            other.cacheReadRatio !== undefined &&
                            !Object.hasOwn(other, "targetTokens"),
                    );
                    if (priceIndex >= 0) {
                        const updated = [...rows];
                        updated[priceIndex] = {
                            ...rows[priceIndex],
                            targetTokens: row.targetTokens ?? "",
                        };
                        updated.splice(index, 1);
                        this.editPolicyModels(
                            updated,
                            this.state.policyRowKeys.filter((_key, i) => i !== index),
                        );
                        return;
                    }
                }
                this.editPolicyModels(rows.map((old, i) => (i === index ? row : old)));
            }
            canSave() {
                if (!this.canEdit() || !this.state.dirty) return false;
                if (["home", "cache-prices"].includes(this.state.page))
                    return this.policyError() === null;
                if (this.state.page === "prompts")
                    return this.state.promptRows.every(
                        ({ name, body }) =>
                            name.trim() &&
                            body.trim() &&
                            name.length <= MAX_SUMMARY_PROMPT_NAME &&
                            body.length <= MAX_SUMMARY_PROMPT_BODY,
                    );
                try {
                    summarySettingsRows(this.state.rows);
                } catch {
                    return false;
                }
                return (
                    this.state.rows.length <= 32 &&
                    this.state.rows.every((row) => {
                        const detail = summarySettingsRowState(
                            row,
                            this.state.groups,
                            this.state.catalogStatus,
                        );
                        return !detail.incomplete && !detail.invalidEffort;
                    })
                );
            }
            async save() {
                if (!this.canSave()) return false;
                const generation = ++this.saveGeneration;
                ++this.settingsGeneration;
                const {
                    namespace,
                    revision,
                    rows,
                    page,
                    selectedPreset,
                    presetRevision,
                    policyDraft,
                    presetPrompt,
                    basePresetPrompt,
                    promptRows,
                    promptRevision,
                } = this.state;
                const policy = ["home", "cache-prices"].includes(page)
                    ? policyDraftPayload(policyDraft)
                    : null;
                const operations = [
                    page === "models"
                        ? { op: "set", path: ["summaryModels"], value: rows }
                        : {
                              op: "set",
                              path: ["policy"],
                              value: policy,
                          },
                ];
                this.publish({ saving: true, saved: false, saveError: null });
                try {
                    if (page === "prompts") {
                        ++this.promptGeneration;
                        const response = await this.remote.foldContextSettings.saveSummaryPrompts(
                            promptRows,
                            promptRevision,
                        );
                        if (!this.active || generation !== this.saveGeneration) return false;
                        const result = parsePromptCatalog(settingsValue(response));
                        this.publish({
                            promptStatus: "ready",
                            promptRows: result.prompts,
                            basePromptRows: result.prompts,
                            promptRevision: result.revision,
                            promptReferences: result.references,
                            unknownPromptPresets: result.unknownPresets ?? [],
                            promptWritable: result.writable === true,
                            dirty: false,
                            conflicted: false,
                            saving: false,
                            saved: true,
                        });
                        return true;
                    }
                    if (policy !== null && selectedPreset) {
                        settingsValue(
                            await this.remote.foldContextSettings.savePresetPolicy(
                                selectedPreset,
                                policy,
                                presetRevision,
                                ...(presetPrompt === basePresetPrompt ? [] : [presetPrompt]),
                            ),
                        );
                        if (!this.active || generation !== this.saveGeneration) return false;
                        this.publish({ dirty: false, conflicted: false });
                        await this.loadPresetPolicy(selectedPreset);
                        if (!this.active || generation !== this.saveGeneration) return false;
                        this.publish({ saving: false, saved: true });
                        return true;
                    }
                    if (!this.remote?.settings?.mutate)
                        throw settingsProblem("summarySettingsTransport");
                    const entry = settingsValue(
                        await this.remote.settings.mutate(namespace, operations, revision),
                    );
                    if (!this.active || generation !== this.saveGeneration) return false;
                    if (
                        entry?.ns !== namespace ||
                        !Number.isSafeInteger(entry.revision) ||
                        entry.revision < revision
                    )
                        throw settingsProblem("summarySettingsResponse");
                    const accepted = summarySettingsRows(entry.value?.summaryModels);
                    const genericPolicy = summarySettingsPolicies(entry.value);
                    const acceptedPolicies = selectedPreset ? this.state.basePolicy : genericPolicy;
                    this.publish({
                        rows: accepted,
                        baseRows: accepted,
                        genericPolicy,
                        policyDraft: acceptedPolicies,
                        basePolicy: acceptedPolicies,
                        policyRowKeys: (acceptedPolicies?.compaction.modelPolicies ?? []).map(
                            (_row, index) => this.state.policyRowKeys[index] ?? ++this.keySequence,
                        ),
                        revision: entry.revision,
                        rowKeys: accepted.map(
                            (_row, index) => this.state.rowKeys[index] ?? ++this.keySequence,
                        ),
                        dirty: false,
                        conflicted: false,
                        saving: false,
                        saved: true,
                    });
                    return true;
                } catch (error) {
                    if (generation === this.saveGeneration)
                        this.publish({
                            saving: false,
                            saveError: error,
                            conflicted: error?.code === "settings/conflict",
                        });
                    return false;
                } finally {
                    if (this.active && generation === this.saveGeneration) {
                        await Promise.all([
                            this.settingsRefreshPending ? this.loadSettings() : undefined,
                            this.promptRefreshPending ? this.loadPromptCatalog() : undefined,
                        ]);
                    }
                }
            }
        }
        const summarySettingsCss = `
.fc-settings{display:flex;flex-direction:column;max-block-size:min(72dvh,56rem);min-width:0;color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:1.55}
.fc-settings h3,.fc-settings p{margin:0}.fc-settings h3{font-size:15px;font-weight:500}.fc-settings-note{color:var(--dsw-alias-label-secondary)}
.fc-settings-list{display:grid;gap:12px;list-style:none;padding:0;margin:0}.fc-settings-list>li{min-width:0}.fc-settings-row{min-width:0;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;padding:12px 16px;margin:0;background:var(--dsw-alias-bg-layer-1)}
.fc-settings-row legend{font-weight:500;padding:0 5px}.fc-settings-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.fc-settings-field{display:grid;gap:5px;min-width:0}.fc-settings-effort{grid-column:1/-1}.fc-settings select{box-sizing:border-box;min-width:0;max-width:100%;width:100%;padding:7px 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit}
.fc-settings button{padding:6px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;cursor:pointer}.fc-settings button:disabled,.fc-settings select:disabled{opacity:.55;cursor:default}.fc-settings :is(button,select,input):focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:3px}.fc-settings-primary{font-weight:500;margin-inline-start:auto}
.fc-settings-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.fc-settings-row-actions{justify-content:flex-end;margin-top:12px}.fc-settings-priority{display:flex;gap:8px;align-items:center;margin-top:12px}.fc-settings-priority input{margin:0;accent-color:var(--dsw-alias-brand-primary)}.fc-settings-help{font-size:12px;color:var(--dsw-alias-label-secondary);margin-top:5px!important}.fc-settings-error{color:var(--dsw-alias-state-error-primary)}.fc-settings-warning{color:var(--dsw-alias-state-warn-primary)}@media(max-width:560px){.fc-settings-fields{grid-template-columns:minmax(0,1fr)}}`;
        function renderSummarySettings(controller, state, t, id) {
            const editable = controller.canEdit();
            const cachePrices = state.page === "cache-prices";
            const showSettingsStatus = state.page !== "prompts";
            const showPromptStatus =
                state.page === "prompts" || (state.page === "home" && !!state.selectedPreset);
            const retrySettings = showSettingsStatus && state.settingsStatus === "error";
            const retryPrompts = showPromptStatus && state.promptStatus === "error";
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
            return h(
                "section",
                {
                    className: "fc-settings",
                    "aria-label": t("policySettingsTitle"),
                    "aria-busy":
                        state.saving ||
                        state.settingsStatus === "loading" ||
                        (cachePrices && state.catalogStatus === "loading"),
                },
                h(
                    "style",
                    null,
                    `${summarySettingsCss}\n${policySettingsCss}\n${promptSettingsCss}\n${cachePricesCss}`,
                ),
                h(
                    "div",
                    { className: "fc-settings-scroll" },
                    renderSettingsNavigation(controller, state, t, id),
                    state.page === "models"
                        ? h("p", { className: "fc-settings-note" }, t("summarySettingsDescription"))
                        : null,
                    state.page === "models"
                        ? h("p", { className: "fc-settings-note" }, t("summarySettingsEmpty"))
                        : null,
                    showSettingsStatus && state.settingsStatus === "loading"
                        ? message("summarySettingsLoading")
                        : null,
                    showSettingsStatus && state.settingsError
                        ? message(
                              "summarySettingsLoadFailed",
                              "alert",
                              errorText(state.settingsError),
                          )
                        : null,
                    showSettingsStatus && state.settingsStatus === "ready" && !state.writable
                        ? message("summarySettingsReadOnly")
                        : null,
                    state.page !== "prompts" && state.catalogStatus === "loading"
                        ? message("summarySettingsCatalogLoading")
                        : null,
                    state.page !== "prompts" && state.catalogError
                        ? message(
                              "summarySettingsCatalogFailed",
                              "alert",
                              errorText(state.catalogError),
                          )
                        : null,
                    state.page !== "prompts" &&
                        state.catalogStatus === "ready" &&
                        state.failures.length
                        ? h(
                              "div",
                              { role: "status", className: "fc-settings-warning" },
                              h("p", null, t("summarySettingsCatalogPartial")),
                              h(
                                  "ul",
                                  null,
                                  ...state.failures.map((failure, index) =>
                                      h(
                                          "li",
                                          { key: `${failure.id}:${index}` },
                                          `${failure.name || failure.id}: ${failure.message}`,
                                      ),
                                  ),
                              ),
                          )
                        : null,
                    state.page === "models"
                        ? h(
                              "ol",
                              { className: "fc-settings-list" },
                              ...state.rows.map((row, index) => {
                                  const detail = summarySettingsRowState(
                                      row,
                                      state.groups,
                                      state.catalogStatus,
                                  );
                                  const rowTitle = t("summarySettingsRow").replace(
                                      "{index}",
                                      String(index + 1),
                                  );
                                  const rowId = `${id}-row-${state.rowKeys[index]}`;
                                  const options = (values) =>
                                      values.map((value) =>
                                          h(
                                              "option",
                                              {
                                                  key: value.id,
                                                  value: value.id,
                                                  title: value.description || undefined,
                                              },
                                              value.name,
                                          ),
                                      );
                                  const field = (
                                      fieldName,
                                      label,
                                      selected,
                                      children,
                                      disabled = false,
                                  ) =>
                                      h(
                                          "label",
                                          {
                                              className: `fc-settings-field${fieldName === "reasoningEffort" ? " fc-settings-effort" : ""}`,
                                              htmlFor: `${rowId}-${fieldName}`,
                                          },
                                          h("span", null, t(label)),
                                          h(
                                              "select",
                                              {
                                                  id: `${rowId}-${fieldName}`,
                                                  value: selected,
                                                  disabled: !editable || disabled,
                                                  "aria-label": `${rowTitle} · ${t(label)}`,
                                                  "aria-invalid":
                                                      fieldName === "reasoningEffort" &&
                                                      detail.invalidEffort
                                                          ? true
                                                          : undefined,
                                                  "aria-describedby":
                                                      fieldName === "reasoningEffort" &&
                                                      detail.invalidEffort
                                                          ? `${rowId}-effort-error`
                                                          : undefined,
                                                  onChange: (event) =>
                                                      controller.change(
                                                          index,
                                                          fieldName,
                                                          event.target.value,
                                                      ),
                                              },
                                              ...children,
                                          ),
                                      );
                                  const providers = [
                                      h(
                                          "option",
                                          { key: "", value: "" },
                                          t("summarySettingsChooseProvider"),
                                      ),
                                  ];
                                  if (row.provider && !detail.provider)
                                      providers.push(
                                          h(
                                              "option",
                                              { key: row.provider, value: row.provider },
                                              `${row.provider} (${t("summarySettingsUnavailable")})`,
                                          ),
                                      );
                                  providers.push(...options(state.groups));
                                  const models = [
                                      h(
                                          "option",
                                          { key: "", value: "" },
                                          t("summarySettingsChooseModel"),
                                      ),
                                  ];
                                  if (row.model && !detail.model)
                                      models.push(
                                          h(
                                              "option",
                                              { key: row.model, value: row.model },
                                              `${row.model} (${t("summarySettingsUnavailable")})`,
                                          ),
                                      );
                                  models.push(...options(detail.provider?.models ?? []));
                                  const efforts = [
                                      h("option", { key: "", value: "" }, t("summarySettingsAuto")),
                                  ];
                                  if (
                                      row.reasoningEffort !== undefined &&
                                      !detail.model?.efforts.some(
                                          (effort) => effort.id === row.reasoningEffort,
                                      )
                                  )
                                      efforts.push(
                                          h(
                                              "option",
                                              {
                                                  key: row.reasoningEffort,
                                                  value: row.reasoningEffort,
                                              },
                                              `${row.reasoningEffort} (${t("summarySettingsUnavailable")})`,
                                          ),
                                      );
                                  efforts.push(...options(detail.model?.efforts ?? []));
                                  return h(
                                      "li",
                                      { key: state.rowKeys[index] },
                                      h(
                                          "fieldset",
                                          { className: "fc-settings-row" },
                                          h("legend", null, rowTitle),
                                          h(
                                              "div",
                                              { className: "fc-settings-fields" },
                                              field(
                                                  "provider",
                                                  "summarySettingsProvider",
                                                  row.provider,
                                                  providers,
                                                  state.catalogStatus !== "ready",
                                              ),
                                              field(
                                                  "model",
                                                  "summarySettingsModel",
                                                  row.model,
                                                  models,
                                                  !detail.provider ||
                                                      state.catalogStatus !== "ready",
                                              ),
                                              field(
                                                  "reasoningEffort",
                                                  "summarySettingsEffort",
                                                  row.reasoningEffort ?? "",
                                                  efforts,
                                              ),
                                          ),
                                          detail.unavailable
                                              ? h(
                                                    "p",
                                                    {
                                                        className:
                                                            "fc-settings-help fc-settings-warning",
                                                    },
                                                    t("summarySettingsUnavailableHelp"),
                                                )
                                              : null,
                                          detail.invalidEffort
                                              ? h(
                                                    "p",
                                                    {
                                                        id: `${rowId}-effort-error`,
                                                        className:
                                                            "fc-settings-help fc-settings-error",
                                                        role: "alert",
                                                    },
                                                    t("summarySettingsInvalidEffort"),
                                                )
                                              : null,
                                          detail.incomplete
                                              ? h(
                                                    "p",
                                                    { className: "fc-settings-help" },
                                                    t("summarySettingsIncomplete"),
                                                )
                                              : null,
                                          h(
                                              "details",
                                              { className: "fc-settings-model-options" },
                                              h("summary", null, t("settingsRouteOptions")),
                                              h(
                                                  "label",
                                                  {
                                                      className: "fc-settings-priority",
                                                      htmlFor: `${rowId}-priority`,
                                                  },
                                                  h("input", {
                                                      type: "checkbox",
                                                      role: "switch",
                                                      id: `${rowId}-priority`,
                                                      checked: row.preferWhenSessionMatches,
                                                      "aria-checked": row.preferWhenSessionMatches,
                                                      "aria-label": `${rowTitle} · ${t("summarySettingsPrefer")}`,
                                                      "aria-describedby": `${rowId}-priority-help`,
                                                      disabled:
                                                          !editable || row.onlyWhenSessionMatches,
                                                      onChange: (event) =>
                                                          controller.change(
                                                              index,
                                                              "preferWhenSessionMatches",
                                                              event.target.checked,
                                                          ),
                                                  }),
                                                  h("span", null, t("summarySettingsPrefer")),
                                              ),
                                              h(
                                                  "p",
                                                  {
                                                      id: `${rowId}-priority-help`,
                                                      className: "fc-settings-help",
                                                  },
                                                  t("summarySettingsPreferHelp"),
                                              ),
                                              h(
                                                  "label",
                                                  {
                                                      className: "fc-settings-priority",
                                                      htmlFor: `${rowId}-session-agent`,
                                                  },
                                                  h("input", {
                                                      type: "checkbox",
                                                      role: "switch",
                                                      id: `${rowId}-session-agent`,
                                                      checked: row.useSessionAgent,
                                                      "aria-checked": row.useSessionAgent,
                                                      "aria-label": `${rowTitle} · ${t("summarySettingsSessionAgent")}`,
                                                      "aria-describedby": `${rowId}-session-agent-help`,
                                                      disabled:
                                                          !editable || row.onlyWhenSessionMatches,
                                                      onChange: (event) =>
                                                          controller.change(
                                                              index,
                                                              "useSessionAgent",
                                                              event.target.checked,
                                                          ),
                                                  }),
                                                  h("span", null, t("summarySettingsSessionAgent")),
                                              ),
                                              h(
                                                  "p",
                                                  {
                                                      id: `${rowId}-session-agent-help`,
                                                      className: "fc-settings-help",
                                                  },
                                                  t("summarySettingsSessionAgentHelp"),
                                              ),
                                              h(
                                                  "label",
                                                  {
                                                      className: "fc-settings-priority",
                                                      htmlFor: `${rowId}-only-matching`,
                                                  },
                                                  h("input", {
                                                      type: "checkbox",
                                                      role: "switch",
                                                      id: `${rowId}-only-matching`,
                                                      checked: row.onlyWhenSessionMatches,
                                                      "aria-checked": row.onlyWhenSessionMatches,
                                                      "aria-label": `${rowTitle} · ${t("summarySettingsOnly")}`,
                                                      "aria-describedby": `${rowId}-only-matching-help`,
                                                      disabled: !editable,
                                                      onChange: (event) =>
                                                          controller.change(
                                                              index,
                                                              "onlyWhenSessionMatches",
                                                              event.target.checked,
                                                          ),
                                                  }),
                                                  h("span", null, t("summarySettingsOnly")),
                                              ),
                                              h(
                                                  "p",
                                                  {
                                                      id: `${rowId}-only-matching-help`,
                                                      className: "fc-settings-help",
                                                  },
                                                  t("summarySettingsOnlyHelp"),
                                              ),
                                          ),
                                          h(
                                              "div",
                                              {
                                                  className:
                                                      "fc-settings-actions fc-settings-row-actions",
                                              },
                                              ...[
                                                  [
                                                      "summarySettingsUp",
                                                      () => controller.move(index, -1),
                                                      index === 0,
                                                  ],
                                                  [
                                                      "summarySettingsDown",
                                                      () => controller.move(index, 1),
                                                      index === state.rows.length - 1,
                                                  ],
                                                  [
                                                      "summarySettingsDelete",
                                                      () => controller.remove(index),
                                                      false,
                                                  ],
                                              ].map(([key, action, disabled]) =>
                                                  h(
                                                      "button",
                                                      {
                                                          key,
                                                          type: "button",
                                                          "aria-label": `${rowTitle} · ${t(key)}`,
                                                          disabled: !editable || disabled,
                                                          onClick: action,
                                                      },
                                                      t(key),
                                                  ),
                                              ),
                                          ),
                                      ),
                                  );
                              }),
                          )
                        : null,
                    state.page === "prompts" ? renderPromptTab(controller, state, t, id) : null,
                    cachePrices ? renderCachePrices(controller, state, t, id) : null,
                    state.page === "prompts" && state.promptStatus === "loading"
                        ? message("summarySettingsLoading")
                        : null,
                    state.page === "prompts" &&
                        state.promptStatus === "ready" &&
                        !state.promptWritable
                        ? message("promptReadOnly")
                        : null,
                    showPromptStatus && state.promptError
                        ? message("promptLoadFailed", "alert", errorText(state.promptError))
                        : null,
                    state.page === "home" && state.selectedPreset && controller.presetReadable()
                        ? renderPromptPicker(controller, state, t, id)
                        : null,
                    state.page === "home" && (!state.selectedPreset || controller.presetReadable())
                        ? renderPolicySettings(controller, state, t, id)
                        : null,
                ),
                h(
                    "div",
                    { className: "fc-settings-actions fc-settings-footer" },
                    state.conflicted ? message("summarySettingsConflict", "alert") : null,
                    state.saveError && !state.conflicted
                        ? message("summarySettingsSaveFailed", "alert", errorText(state.saveError))
                        : null,
                    state.dirty && !state.conflicted && !state.saveError
                        ? message("settingsDraft")
                        : null,
                    state.saved
                        ? message(
                              state.selectedPreset && (state.page === "home" || cachePrices)
                                  ? "settingsPresetSaved"
                                  : state.page === "prompts"
                                    ? "promptSaved"
                                    : "summarySettingsSavedAll",
                          )
                        : null,
                    state.page === "models"
                        ? h(
                              "button",
                              {
                                  type: "button",
                                  disabled:
                                      !editable ||
                                      state.catalogStatus !== "ready" ||
                                      state.rows.length >= 32 ||
                                      !state.groups.some((group) => group.models.length),
                                  onClick: () => controller.add(),
                              },
                              t("summarySettingsAdd"),
                          )
                        : null,
                    state.page !== "prompts" &&
                        (state.page === "models" || cachePrices || state.catalogStatus === "error")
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
                    retrySettings || retryPrompts
                        ? h(
                              "button",
                              {
                                  type: "button",
                                  disabled: state.saving,
                                  onClick: () =>
                                      retrySettings
                                          ? controller.loadSettings()
                                          : controller.loadPromptCatalog(),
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
                        (state.page === "home" || cachePrices) &&
                            !state.saving &&
                            state.selectedPreset
                            ? t("settingsSaveTo").replace(
                                  "{preset}",
                                  controller.preset()?.name || state.selectedPreset,
                              )
                            : t(state.saving ? "summarySettingsSaving" : "summarySettingsSave"),
                    ),
                ),
            );
        }
        const inputId = (v) => Number.isSafeInteger(v) && v > 0;
        const storedId = (v) => typeof v === "string" && /^[1-9]\d*$/.test(v) && inputId(Number(v));
        const ids = (v) => Array.isArray(v) && v.every(storedId);
        const short = (v, n = 120) => Array.from(text(v).replace(/\s+/g, " ")).slice(0, n).join("");
        const displayId = (value) => (storedId(value) || inputId(value) ? String(value) : "");
        const displayTokens = (value) => `${(value / 1000).toFixed(1)}k`;
        const idsSummary = (ids) =>
            list(ids).filter(inputId).slice(0, 3).map(displayId).join("、") +
            (list(ids).length > 3 ? ` … +${ids.length - 3}` : "");
        function json(raw) {
            if (typeof raw !== "string" || raw.length > 4 * 1024 * 1024) return null;
            try {
                const value = JSON.parse(raw);
                return object(value) ? value : null;
            } catch {
                return null;
            }
        }
        function validResult(title, value) {
            if (!object(value)) return false;
            return title === "release"
                ? typeof value.accepted === "boolean" &&
                      ["queued", "settled", "unknown", "unsupported"].every((key) =>
                          ids(value[key]),
                      )
                : title === "compact"
                  ? ["queued", "already_queued"].includes(value.status)
                  : title === "search"
                    ? Array.isArray(value.hits) &&
                      value.hits.every(
                          (hit) =>
                              object(hit) && storedId(hit.id) && typeof hit.snippet === "string",
                      )
                    : title === "status"
                      ? Array.isArray(value.entries) &&
                        value.entries.every((entry) => object(entry) && storedId(entry.id))
                      : storedId(value.id) &&
                        [
                            "found",
                            "unknown",
                            "unbound",
                            "unsupported",
                            "offset_out_of_range",
                            "attachment_store_unavailable",
                            "capability_unsupported",
                            "path_unavailable",
                        ].includes(value.status);
        }
        function toolModel(props) {
            const [title, icon] = TOOLS[props.toolName] ?? ["status", "list"];
            const base = {
                title,
                icon,
                state: props.phase,
                args: {},
                value: null,
                raw: "",
                images: [],
            };
            // A preparing block never owns complete dispatched arguments.
            if (props.phase === "preparing") return { ...base, summary: "", label: "preparing" };
            const block = props.block;
            const args = json(props.phase === "result" ? block.call?.argsRaw : block.argsRaw) ?? {};
            const summary =
                title === "release" || title === "status"
                    ? idsSummary(args.ids)
                    : title === "expand"
                      ? inputId(args.id)
                          ? displayId(args.id)
                          : ""
                      : title === "search"
                        ? short(args.query, 80)
                        : short(args.reason, 80);
            if (props.phase !== "result") return { ...base, args, summary, label: "running" };
            const raw = list(block.content)
                .filter((b) => b.type === "text")
                .map((b) => b.text)
                .join("\n");
            const value = validResult(title, block.meta) ? block.meta : json(raw);
            const images = list(block.content).filter(
                (b) => b.type === "image" && object(b.attachment),
            );
            const interrupted = ["TOOL_NOT_STARTED", "TOOL_OUTCOME_UNKNOWN"].includes(
                block.error?.code,
            );
            if (block.isError || interrupted)
                return {
                    ...base,
                    args,
                    summary,
                    raw,
                    images,
                    state: "error",
                    label: interrupted ? "stopped" : "failed",
                    error:
                        text(block.error?.reason) ||
                        text(block.error?.code) ||
                        text(block.error?.name) ||
                        raw,
                };
            const valid = validResult(title, value);
            if (!valid)
                return {
                    ...base,
                    args,
                    summary,
                    raw,
                    images,
                    state: "fallback",
                    label: "fallback",
                };
            return {
                ...base,
                args,
                summary,
                raw,
                value,
                images,
                state: "result",
                label:
                    title === "release"
                        ? value.accepted
                            ? value.queued.length
                                ? "queued"
                                : "settled"
                            : "rejected"
                        : title === "compact"
                          ? value.status === "queued"
                              ? "compactQueued"
                              : "already_queued"
                          : title === "expand"
                            ? value.status
                            : "",
            };
        }

        // Exact monochrome DSH product artwork, copied from ui-primitives (MIT),
        // DSH 0.2.0-rc.2 icons/index; no private Client runtime import.
        const artwork = {
            archive: [
                "M13.5 2.5H2.5C1.94772 2.5 1.5 2.94772 1.5 3.5V4.5C1.5 5.05228 1.94772 5.5 2.5 5.5H13.5C14.0523 5.5 14.5 5.05228 14.5 4.5V3.5C14.5 2.94772 14.0523 2.5 13.5 2.5Z",
                "M2.5 5.5V13.5C2.5 13.7652 2.60536 14.0196 2.79289 14.2071C2.98043 14.3946 3.23478 14.5 3.5 14.5H12.5C12.7652 14.5 13.0196 14.3946 13.2071 14.2071C13.3946 14.0196 13.5 13.7652 13.5 13.5V5.5",
                "M6.5 9.5H9.5",
            ],
            refresh: [
                "M14.5001 8C14.5 9.28552 14.1188 10.5422 13.4045 11.611C12.6903 12.6799 11.6752 13.5129 10.4875 14.0049C9.29982 14.4968 7.99295 14.6255 6.73212 14.3747C5.4713 14.124 4.31314 13.505 3.4041 12.596C2.49514 11.687 1.87614 10.5288 1.62537 9.26798C1.37459 8.00716 1.50331 6.70028 1.99525 5.51261C2.48719 4.32494 3.32025 3.30981 4.3891 2.59557C5.45795 1.88134 6.71458 1.50008 8.0001 1.5C9.9001 1.5 11.7001 2.3 13.0001 3.6L14.5001 5.1",
                "M14.4999 1.5V5.1H10.8999",
            ],
            search: [
                "M6.58727 11.8586C9.55061 11.8586 11.9529 9.45637 11.9529 6.49304C11.9529 3.5297 9.55061 1.12744 6.58727 1.12744C3.62394 1.12744 1.22168 3.5297 1.22168 6.49304C1.22168 9.45637 3.62394 11.8586 6.58727 11.8586Z",
                "M10.2991 10.3933L14.7783 14.8725",
            ],
            list: ["M6 3.5h7.5M6 8h7.5M6 12.5h7.5", "M2.6 3.5h.01M2.6 8h.01M2.6 12.5h.01"],
            chevron: ["M4 6L7.29289 9.29289C7.68342 9.68342 8.31658 9.68342 8.70711 9.29289L12 6"],
            archiveCheck: [
                "M2.95 5.7v4.8a2.9 2.9 0 0 0 2.9 2.9h4.3a2.9 2.9 0 0 0 2.9-2.9V5.7",
                "m6 9.35 1.4 1.4 2.6-2.6",
            ],
        };
        function Icon({ name }) {
            return h(
                "svg",
                {
                    width: 14,
                    height: 14,
                    viewBox: "0 0 16 16",
                    fill: "none",
                    stroke: "currentColor",
                    strokeWidth: 1,
                    "aria-hidden": true,
                    className: "fc-icon",
                    ...(name === "list" || name === "archiveCheck"
                        ? { strokeLinecap: "round" }
                        : {}),
                    ...(name === "archiveCheck" ? { strokeLinejoin: "round" } : {}),
                },
                name === "archiveCheck"
                    ? h("rect", { x: 1.9, y: 2.1, width: 12.2, height: 3.4, rx: 1.1 })
                    : null,
                ...artwork[name].map((d, key) => h("path", { d, key })),
            );
        }
        const css =
            `
.fc-card{font-size:var(--dsh-content-font-size-secondary,13px);line-height:1.55;min-width:0;color:var(--dsw-alias-label-tertiary)}
.fc-row{display:flex;align-items:center;width:100%;height:calc(24px + var(--dsh-content-font-delta,0px));min-width:0;padding:0;border:0;background:none;color:inherit;text-align:left;font:inherit;line-height:calc(24px + var(--dsh-content-font-delta,0px));cursor:pointer;transition:color .1s}
.fc-row:disabled{cursor:default}.fc-row:is(:hover,:focus-visible):not(:disabled){color:var(--dsw-alias-label-secondary)}
.fc-row:focus-visible,.fc-action:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:3px;border-radius:4px}
.fc-leading{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:none;width:calc(16px + var(--dsh-content-font-delta,0px));height:calc(16px + var(--dsh-content-font-delta,0px));margin-right:6px}
.fc-icon{display:block;flex:none;width:calc(14px + var(--dsh-content-font-delta,0px));height:calc(14px + var(--dsh-content-font-delta,0px))}.fc-icon-idle{display:inline-flex;transition:opacity .1s}.fc-chevron{display:inline-flex}.fc-chevron[data-open=true]{transform:rotate(180deg)}.fc-chevron-hover{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;opacity:0;transition:opacity .1s}
.fc-row:is(:hover,:focus-visible):not(:disabled) .fc-icon-idle{opacity:0}.fc-row:is(:hover,:focus-visible):not(:disabled) .fc-chevron-hover{opacity:1}
.fc-title{flex:none;font-weight:400}.fc-summary{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}.fc-dash{opacity:.6;margin:0 8px}.fc-tail{flex:none;white-space:nowrap}.fc-summary+.fc-tail{margin-left:8px}
.fc-body{margin:9px 0 10px 24px;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);overflow-wrap:anywhere;min-width:0}
.fc-body dl{display:grid;grid-template-columns:minmax(70px,max-content) minmax(0,1fr);gap:7px 16px;margin:0 0 12px}.fc-body dt{color:var(--dsw-alias-label-secondary)}.fc-body dd{margin:0;min-width:0}
.fc-section{margin:12px 0 6px;font-size:12px;font-weight:500;color:var(--dsw-alias-label-secondary)}.fc-items{display:grid;gap:0}.fc-item{padding:8px 0;border-top:1px solid var(--dsw-alias-border-l1)}.fc-item:first-child{border-top:0}.fc-item-head{display:flex;gap:10px;align-items:baseline;flex-wrap:wrap}.fc-id{font-family:ui-monospace,monospace;white-space:nowrap}.fc-muted{color:var(--dsw-alias-label-secondary);font-size:12px}.fc-preview{margin:4px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}.fc-original{white-space:pre-wrap;overflow:auto;max-height:440px;margin:6px 0;font:12px/1.65 ui-monospace,monospace;tab-size:4}.fc-note{margin:10px 0 0;font-size:12px;color:var(--dsw-alias-label-secondary)}
.fc-error{color:var(--dsw-alias-state-error-primary)}.fc-warn{color:var(--dsw-alias-state-warn-primary)}.fc-action{border:1px solid var(--dsw-alias-border-l1);border-radius:5px;color:inherit;background:var(--dsw-alias-bg-layer-2);padding:3px 8px;cursor:pointer;font:inherit;font-size:12px}.fc-actions{display:flex;gap:8px;margin-top:12px}.fc-image{display:block;max-width:100%;max-height:360px;object-fit:contain;margin-top:8px;border-radius:5px}.fc-live .fc-title{animation:fc-pulse 1.6s ease-in-out infinite}@keyframes fc-pulse{50%{opacity:.45}}@media(prefers-reduced-motion:reduce){.fc-live .fc-title{animation:none}.fc-row,.fc-icon-idle,.fc-chevron-hover{transition:none}}
` + releaseCss;
        function reportOf(event) {
            if (event.type !== "compaction/prune") return null;
            const r = event.data?.[REPORT];
            if (
                !object(r) ||
                r.version !== 8 ||
                typeof r.batchId !== "string" ||
                !Array.isArray(r.released) ||
                !Array.isArray(r.pending)
            )
                return null;
            if (
                !Number.isSafeInteger(r.completionSeq) ||
                r.completionSeq !== event.seq + 1 ||
                !Number.isSafeInteger(r.targetSeq)
            )
                return null;
            if (
                !r.released.length ||
                [...r.released, ...r.pending].some((item) => !object(item) || !storedId(item.id))
            )
                return null;
            return r;
        }
        function isContinuationNotice(message) {
            const control = message?.source?.control;
            if (message?.source?.kind !== SUMMARY_SOURCE || control?.phase !== "committed")
                return false;
            // The phase can also carry a reason. Hide only the producer's single-purpose
            // continuation notice so future committed messages with evidence remain readable.
            return (
                typeof control.checkpointId === "string" &&
                control.checkpointId.length > 0 &&
                control.reason === undefined &&
                Array.isArray(message.content) &&
                message.content.length === 1 &&
                message.content[0]?.type === "text" &&
                message.content[0].text === "Continue the user's pending task."
            );
        }
        function claimMaintenanceRow(event) {
            return { id: String(event.seq), role: "start", exclusive: true };
        }
        const maintenanceDefinition = {
            kind: "fold-context-chat-maintenance",
            target: "chat",
            match: {
                "user/message": (event) => {
                    if (event.surfaceOp !== "append") return null;
                    const message = event.data;
                    return message?.source?.kind === ALLOCATION_SOURCE ||
                        isContinuationNotice(message)
                        ? claimMaintenanceRow(event)
                        : null;
                },
                "developer/message": (event) => {
                    const message = event.data?.message;
                    return event.surfaceOp?.op === "replace" &&
                        message?.source?.kind === SUMMARY_CLEANUP_SOURCE &&
                        Array.isArray(message.content) &&
                        message.content.length === 0
                        ? claimMaintenanceRow(event)
                        : null;
                },
            },
            start: () => null,
            update: () => null,
            buildViewNode: () => null,
        };
        const releaseDefinition = {
            kind: KIND,
            target: "chat",
            match(event) {
                if (event.type === "compaction/prune") {
                    const report = reportOf(event);
                    return report ? { id: String(report.completionSeq), role: "start" } : null;
                }
                return (event.type === "tool/result" || event.type === "user/message") &&
                    object(event.surfaceOp) &&
                    event.surfaceOp.op === "replace"
                    ? { id: String(event.seq), role: "update" }
                    : null;
            },
            start(_context, match) {
                return { report: reportOf(match.event), complete: false, location: match.location };
            },
            update(context, match) {
                const report = context.state?.report;
                const event = match.event;
                if (
                    !report ||
                    event.seq !== report.completionSeq ||
                    !list(event.sourceEventSeqs).includes(report.targetSeq)
                )
                    return context.state;
                return { ...context.state, report, complete: true, seq: event.seq };
            },
            buildViewNode(context) {
                if (!context.state?.complete) return null;
                return {
                    key: context.key,
                    id: context.id,
                    kind: KIND,
                    target: "chat",
                    anchorSeq: context.state.seq,
                    location: context.state.location,
                    visibility: "visible",
                    data: context.state.report,
                };
            },
        };
        return {
            inject: ["slots", "locale", "uiConversation"],
            // Pure models are exported for verification; they own no runtime resources.
            toolModel,
            releaseDefinition,
            reportOf,
            groupReleaseItems,
            releaseRowLimit,
            artwork,
            summarySettingsNamespace,
            summarySettingsRows,
            summarySettingsCatalog,
            summarySettingsRowState,
            POLICY_GROUPS,
            normalizePolicyOverrides,
            policyDraftPayload,
            SummarySettingsController,
            renderSummarySettings,
            apply(ctx) {
                let documentCssInstalled = false;
                if (typeof document !== "undefined" && document.head) {
                    ctx.effect(() => {
                        const style = document.createElement("style");
                        style.setAttribute("data-fold-context", "cards");
                        style.textContent = css;
                        document.head.appendChild(style);
                        documentCssInstalled = true;
                        return () => {
                            documentCssInstalled = false;
                            style.remove();
                        };
                    });
                }
                ctx.effect(() => ctx.locale.register("fold-context", { zh, en }));
                const translate = ctx.locale.bind("fold-context");
                function useText() {
                    React.useSyncExternalStore(
                        (fn) => ctx.locale.subscribe(fn),
                        () => ctx.locale.getSnapshot(),
                    );
                    return translate;
                }
                function Fields({ values, t }) {
                    const rows = values.filter(
                        ([, value]) =>
                            (typeof value === "string" && value !== "") ||
                            (typeof value === "number" && Number.isFinite(value)),
                    );
                    return rows.length
                        ? h(
                              "dl",
                              null,
                              ...rows.flatMap(([key, value], i) => [
                                  h("dt", { key: `k${i}` }, t(key)),
                                  h("dd", { key: `v${i}` }, value),
                              ]),
                          )
                        : null;
                }
                function Items({ items, title, t }) {
                    if (!items.length) return null;
                    return h(
                        React.Fragment,
                        null,
                        h("div", { className: "fc-section" }, t(title), ` · ${items.length}`),
                        h(
                            "div",
                            { className: "fc-items" },
                            ...items.slice(0, 128).map((item, i) => {
                                return h(
                                    "div",
                                    { className: "fc-item", key: `${item.id}:${i}` },
                                    h(
                                        "div",
                                        { className: "fc-item-head" },
                                        h("span", { className: "fc-id" }, displayId(item.id)),
                                        h(
                                            "span",
                                            { className: "fc-muted" },
                                            text(item.tool) ||
                                                t(text(item.role) || text(item.kind) || "tool"),
                                        ),
                                        item.status
                                            ? h("span", { className: "fc-muted" }, t(item.status))
                                            : null,
                                    ),
                                    item.snippet || item.preview
                                        ? h(
                                              "p",
                                              { className: "fc-preview" },
                                              short(item.snippet || item.preview, 500),
                                          )
                                        : null,
                                    typeof item.pendingReason === "string" && item.pendingReason
                                        ? h("div", { className: "fc-muted" }, t(item.pendingReason))
                                        : null,
                                    item.reason
                                        ? h(
                                              "div",
                                              { className: "fc-muted" },
                                              `${t("reason")} · ${short(item.reason, 1000)}`,
                                          )
                                        : null,
                                    list(item.attachments).filter(object).length
                                        ? h(
                                              "div",
                                              { className: "fc-muted" },
                                              `${t("attachment")} · `,
                                              item.attachments
                                                  .filter(object)
                                                  .map(
                                                      (a) =>
                                                          displayId(a.id) +
                                                          (a.name ? ` ${short(a.name)}` : ""),
                                                  )
                                                  .join("、"),
                                          )
                                        : null,
                                );
                            }),
                        ),
                        items.length > 128
                            ? h(
                                  "p",
                                  { className: "fc-note" },
                                  `${t("omitted")} · ${items.length - 128}`,
                              )
                            : null,
                    );
                }
                function ImagePreview({ attachment, loadImage, t }) {
                    const [state, setState] = React.useState({ url: null, failed: false });
                    React.useEffect(() => {
                        let active = true;
                        setState({ url: null, failed: false });
                        Promise.resolve()
                            .then(() => loadImage(attachment))
                            .then(
                                (url) => {
                                    if (active) setState({ url, failed: false });
                                },
                                () => {
                                    if (active) setState({ url: null, failed: true });
                                },
                            );
                        // The session owns shared image URLs, including their revocation.
                        return () => {
                            active = false;
                        };
                    }, [attachment, loadImage]);
                    return state.url
                        ? h("img", {
                              className: "fc-image",
                              src: state.url,
                              alt: text(attachment.name) || t("image"),
                              onError: () => setState({ url: null, failed: true }),
                          })
                        : h(
                              "p",
                              { className: "fc-note" },
                              t(state.failed ? "imageFailed" : "imageLoading"),
                          );
                }
                function Details({ model, props, t }) {
                    const v = model.value;
                    if (model.state === "error")
                        return h(
                            "p",
                            { className: "fc-error fc-preview" },
                            model.error || t(model.label),
                        );
                    if (!v)
                        return h(
                            React.Fragment,
                            null,
                            model.state === "fallback"
                                ? h("p", { className: "fc-note" }, t("fallback"))
                                : null,
                            h(Fields, {
                                t,
                                values: [
                                    ["targets", model.summary],
                                    ["reason", model.args.reason],
                                ],
                            }),
                            model.raw ? h("pre", { className: "fc-original" }, model.raw) : null,
                        );
                    if (model.title === "release") return h(ReleaseRequestDetails, { model, t });
                    if (model.title === "compact")
                        return h(Fields, {
                            t,
                            values: [
                                ["result", t(model.label)],
                                ["reason", model.args.reason],
                                ["compactScope", t("balancedScope")],
                            ],
                        });
                    if (model.title === "expand")
                        return h(
                            React.Fragment,
                            null,
                            h(Fields, {
                                t,
                                values: [
                                    ["targets", displayId(v.id)],
                                    ["result", t(v.status)],
                                    ["source", v.tool || (v.role ? t(v.role) : null)],
                                    ["releaseStatus", v.releaseStatus ? t(v.releaseStatus) : null],
                                    [
                                        "page",
                                        Number.isInteger(v.offset)
                                            ? `${v.offset} – ${v.offset + Array.from(text(v.text)).length}${Number.isInteger(v.totalCharacters) ? ` / ${v.totalCharacters}` : ""}`
                                            : null,
                                    ],
                                    ["name", v.attachment?.name],
                                    [
                                        "size",
                                        Number.isFinite(v.verifiedBytes)
                                            ? `${v.verifiedBytes} ${t("bytes")}`
                                            : null,
                                    ],
                                ],
                            }),
                            typeof v.releaseReason === "string" && v.releaseReason.trim()
                                ? h(
                                      "div",
                                      { className: "fc-recovery-release-reason" },
                                      h("div", { className: "fc-section" }, t("releaseReason")),
                                      h(ReleaseReason, { reason: v.releaseReason, t }),
                                  )
                                : null,
                            typeof v.text === "string" && v.text
                                ? h("pre", { className: "fc-original" }, v.text)
                                : null,
                            ...model.images.map((image, i) =>
                                h(ImagePreview, {
                                    key: i,
                                    attachment: image.attachment,
                                    loadImage: props.loadImage,
                                    t,
                                }),
                            ),
                            v.representation === "file-handle" && typeof v.path === "string"
                                ? h(
                                      "button",
                                      {
                                          className: "fc-action",
                                          onClick: () => props.openFile(v.path),
                                      },
                                      t("openFile"),
                                  )
                                : null,
                            v.nextOffset !== undefined && v.nextOffset !== null
                                ? h(
                                      "p",
                                      { className: "fc-note" },
                                      `${t("more")} · ${t("nextOffset")} ${v.nextOffset}`,
                                  )
                                : null,
                            v.reason ? h("p", { className: "fc-note" }, v.reason) : null,
                            h("p", { className: "fc-note" }, t("retained")),
                        );
                    if (model.title === "search")
                        return h(
                            React.Fragment,
                            null,
                            h(Fields, {
                                t,
                                values: [
                                    ["query", v.query || model.args.query],
                                    ["tool", model.args.tool],
                                    [
                                        "role",
                                        list(model.args.roles)
                                            .map((r) => t(r))
                                            .join("、"),
                                    ],
                                ],
                            }),
                            v.hits.length
                                ? h(Items, { t, title: "result", items: v.hits })
                                : h("p", null, t("noMatches")),
                            v.hasMore ? h("p", { className: "fc-note" }, t("hasMore")) : null,
                        );
                    const scheduling = object(v.scheduling) ? v.scheduling : {};
                    const plan = object(scheduling.plan) ? scheduling.plan : {};
                    const diagnostic = object(scheduling.diagnostic) ? scheduling.diagnostic : {};
                    const economics = object(diagnostic.economics) ? diagnostic.economics : null;
                    const limits = object(scheduling.limits) ? scheduling.limits : null;
                    const actionKey = [
                        "no_route",
                        "missing_capacity",
                        "invalid_capacity",
                        "metadata_unavailable",
                    ].includes(scheduling.reason)
                        ? "checkModelAction"
                        : scheduling.reason === "failed_cooldown"
                          ? "checkFailureAction"
                          : scheduling.reason === "disabled"
                            ? "checkPolicyAction"
                            : text(scheduling.reason).startsWith("safety_")
                              ? "verifyUsageAction"
                              : scheduling.reason === "eligible"
                                ? "boundaryAction"
                                : scheduling.reason === "active_compaction"
                                  ? "waitSummaryAction"
                                  : "continueAction";
                    return h(
                        React.Fragment,
                        null,
                        h(Fields, {
                            t,
                            values: [
                                [
                                    "decision",
                                    scheduling.decision
                                        ? t(
                                              scheduling.decision === "wait"
                                                  ? "waiting"
                                                  : scheduling.decision,
                                          )
                                        : null,
                                ],
                                ["reason", scheduling.reason ? t(scheduling.reason) : null],
                                [
                                    "unitCosts",
                                    economics &&
                                    Number.isFinite(economics.currentUnitCost) &&
                                    Number.isFinite(economics.bestUnitCost)
                                        ? Number(economics.currentUnitCost.toFixed(3)) +
                                          " / " +
                                          Number(economics.bestUnitCost.toFixed(3))
                                        : null,
                                ],
                                [
                                    "startWindow",
                                    economics &&
                                    Number.isFinite(economics.recommendedAtTokens) &&
                                    Number.isFinite(economics.latestStartTokens)
                                        ? displayTokens(economics.recommendedAtTokens) +
                                          " / " +
                                          displayTokens(economics.latestStartTokens)
                                        : null,
                                ],
                                [
                                    "targetWindow",
                                    limits &&
                                    Number.isFinite(limits.thresholdTokens) &&
                                    Number.isFinite(limits.safetyTokens)
                                        ? displayTokens(limits.thresholdTokens) +
                                          " / " +
                                          displayTokens(limits.safetyTokens)
                                        : null,
                                ],
                                [
                                    "confidence",
                                    economics?.confidence ? t(economics.confidence) : null,
                                ],
                                [
                                    "upfrontCost",
                                    economics && Number.isFinite(economics.upfrontCost)
                                        ? `${displayTokens(economics.upfrontCost)} ${t("costUnits")}`
                                        : null,
                                ],
                                ["cacheBasis", economics ? t(economics.cacheBasis) : null],
                                [
                                    "protectedInput",
                                    limits && Number.isFinite(limits.minimumPromptTokens)
                                        ? `${displayTokens(limits.minimumPromptTokens)} ${t("tokens")}`
                                        : null,
                                ],
                                ["nextAction", diagnostic.nextAction ? t(actionKey) : null],
                                [
                                    "estimate",
                                    Number.isFinite(plan.netSavingTokens)
                                        ? `${displayTokens(plan.netSavingTokens)} ${t("tokens")}`
                                        : null,
                                ],
                                [
                                    "lastSummary",
                                    v.lastSummary
                                        ? `${list(v.lastSummary.ids).length} ${t("items")}`
                                        : null,
                                ],
                            ],
                        }),
                        ...list(diagnostic.constraints).map((constraint, index) =>
                            h(
                                "p",
                                { className: "fc-note", key: `constraint-${index}` },
                                t(constraint.code),
                            ),
                        ),
                        v.entries.length
                            ? h(Items, { t, title: "result", items: v.entries })
                            : h("p", null, t("noRecords")),
                        list(v.attachments).length
                            ? h(Items, {
                                  t,
                                  title: "attachment",
                                  items: v.attachments.map((a) => ({
                                      ...a,
                                      preview: a.attachment?.name,
                                      status: a.releaseStatus || a.status,
                                  })),
                              })
                            : null,
                        v.omitted
                            ? h("p", { className: "fc-note" }, `${t("omitted")} · ${v.omitted}`)
                            : null,
                    );
                }
                function Row({
                    title,
                    summary,
                    label,
                    icon,
                    expanded,
                    toggle,
                    disabled,
                    state,
                    releaseStyle = false,
                    children,
                    id,
                    t,
                }) {
                    return h(
                        "div",
                        {
                            className: `fc-card${state === "start" ? " fc-live" : ""}${releaseStyle ? " fc-release-card" : ""}`,
                            "data-fold-context": title,
                        },
                        documentCssInstalled ? null : h("style", null, css),
                        h(
                            "button",
                            {
                                type: "button",
                                className: "fc-row",
                                onClick: toggle,
                                disabled,
                                "aria-expanded": disabled ? undefined : expanded,
                                "aria-controls": disabled ? undefined : id,
                            },
                            h(
                                "span",
                                { className: "fc-leading", "aria-hidden": true },
                                expanded && !disabled
                                    ? h(
                                          "span",
                                          { className: "fc-chevron", "data-open": true },
                                          h(Icon, { name: "chevron" }),
                                      )
                                    : h(
                                          React.Fragment,
                                          null,
                                          h(
                                              "span",
                                              { className: "fc-icon-idle" },
                                              h(Icon, { name: icon }),
                                          ),
                                          disabled
                                              ? null
                                              : h(
                                                    "span",
                                                    { className: "fc-chevron-hover" },
                                                    h(Icon, { name: "chevron" }),
                                                ),
                                      ),
                            ),
                            h("span", { className: "fc-title" }, t(title)),
                            summary || label ? h("span", { className: "fc-dash" }, "-") : null,
                            summary
                                ? h("span", { className: "fc-summary", title: summary }, summary)
                                : null,
                            label
                                ? h(
                                      "span",
                                      {
                                          className: `fc-tail${state === "error" || label === "rejected" ? " fc-error" : ""}`,
                                          role: "status",
                                      },
                                      summary ? "· " : null,
                                      t(label),
                                  )
                                : null,
                        ),
                        expanded && !disabled
                            ? h("div", { className: "fc-body", id }, children)
                            : null,
                    );
                }
                function ToolView(props) {
                    const t = useText();
                    const disclosure = props.useDisclosure();
                    const model = toolModel(props);
                    const id = React.useId();
                    let summary = model.summary;
                    if (model.value && model.title === "search")
                        summary += ` · ${model.value.hits.length} ${t("matches")}`;
                    if (model.value && model.title === "status" && !summary)
                        summary = `${model.value.entries.length} ${t("records")}`;
                    return h(
                        Row,
                        {
                            ...model,
                            releaseStyle: model.title === "release" && !!model.value,
                            summary,
                            t,
                            id,
                            expanded: disclosure.expanded,
                            toggle: disclosure.toggle,
                            disabled: props.phase === "preparing",
                        },
                        h(Details, { model, props, t }),
                        props.inspect
                            ? h(
                                  "div",
                                  { className: "fc-actions" },
                                  h(
                                      "button",
                                      {
                                          type: "button",
                                          className: "fc-action",
                                          onClick: props.inspect,
                                      },
                                      t("inspect"),
                                  ),
                              )
                            : null,
                    );
                }
                function ReleaseView(props) {
                    const t = useText();
                    const disclosure = props.useDisclosure();
                    const id = React.useId();
                    const r = props.node.data;
                    const estimate = r.tokenEstimate;
                    const validEstimate =
                        Number.isSafeInteger(estimate?.beforeTokens) &&
                        estimate.beforeTokens >= 0 &&
                        Number.isSafeInteger(estimate?.afterTokens) &&
                        estimate.afterTokens >= 0;
                    const saved = validEstimate
                        ? estimate.beforeTokens - estimate.afterTokens
                        : null;
                    const savings =
                        saved === null
                            ? ""
                            : t(saved >= 0 ? "tokenReduction" : "tokenIncrease").replace(
                                  "{count}",
                                  displayTokens(Math.abs(saved)),
                              );
                    return h(
                        Row,
                        {
                            title: "completed",
                            releaseStyle: true,
                            icon: "archiveCheck",
                            t,
                            id,
                            expanded: disclosure.expanded,
                            toggle: disclosure.toggle,
                            summary: [
                                savings,
                                `${r.released.length} ${t("items")}`,
                                r.pending.length
                                    ? `${r.pending.length} ${t("pendingAfterBatch")}`
                                    : "",
                            ]
                                .filter(Boolean)
                                .join(" · "),
                        },
                        h(ReleaseReportDetails, { report: r, t }),
                    );
                }
                // Only the settings surface waits for its Remote services; tool views remain independent.
                ctx.inject(
                    [
                        "remote",
                        "remote.settings",
                        "remote.session",
                        "remote.agentPresets",
                        "connection",
                    ],
                    (settingsCtx) => {
                        const controllers = new Set();
                        settingsCtx.effect(() => () => {
                            for (const controller of controllers) controller.stop();
                            controllers.clear();
                        });
                        function SummarySettings() {
                            const t = useText();
                            const id = React.useId();
                            const [controller] = React.useState(
                                () =>
                                    new SummarySettingsController({
                                        settings: settingsCtx.remote.settings,
                                        session: settingsCtx.remote.session,
                                        get agentPresets() {
                                            return settingsCtx.remote.agentPresets;
                                        },
                                        foldContextSettings: {
                                            presetPolicy: (id) =>
                                                settingsCtx.connection.rpc.call(
                                                    "/api",
                                                    "foldContextSettings/presetPolicy",
                                                    { args: { id } },
                                                ),
                                            summaryPrompts: () =>
                                                settingsCtx.connection.rpc.call(
                                                    "/api",
                                                    "foldContextSettings/summaryPrompts",
                                                    { args: {} },
                                                ),
                                            saveSummaryPrompts: (prompts, revision) =>
                                                settingsCtx.connection.rpc.call(
                                                    "/api",
                                                    "foldContextSettings/saveSummaryPrompts",
                                                    { args: { prompts, revision } },
                                                ),
                                            savePresetPolicy: (id, policy, revision, promptId) =>
                                                settingsCtx.connection.rpc.call(
                                                    "/api",
                                                    "foldContextSettings/savePresetPolicy",
                                                    {
                                                        args: {
                                                            id,
                                                            policy,
                                                            revision,
                                                            ...(promptId === undefined
                                                                ? {}
                                                                : { promptId }),
                                                        },
                                                    },
                                                ),
                                        },
                                    }),
                            );
                            const state = React.useSyncExternalStore(
                                (listener) => controller.subscribe(listener),
                                () => controller.getSnapshot(),
                            );
                            React.useEffect(() => {
                                controllers.add(controller);
                                controller.start();
                                const dispose = [];
                                dispose.push(
                                    settingsCtx.remote.$on("settings/document-updated", (ns) => {
                                        if (
                                            ns === "fold-context-backend" ||
                                            text(ns).endsWith(":fold-context-backend")
                                        ) {
                                            controller.loadSettings();
                                            if (
                                                controller.state.page === "prompts" ||
                                                controller.state.selectedPreset
                                            )
                                                controller.loadPromptCatalog();
                                        } else controller.loadCatalog();
                                    }),
                                );
                                dispose.push(
                                    settingsCtx.remote.$on("llm/adapters-updated", () =>
                                        controller.loadCatalog(),
                                    ),
                                );
                                dispose.push(
                                    settingsCtx.on("connection/reset", () =>
                                        controller.reconnect(),
                                    ),
                                );
                                return () => {
                                    controller.stop();
                                    controllers.delete(controller);
                                    for (const cleanup of dispose) cleanup();
                                };
                            }, [controller]);
                            return renderSummarySettings(controller, state, t, id);
                        }
                        settingsCtx.slots.inject("plugins.bundle.config", () =>
                            settingsCtx.slots.register(
                                { name: "plugins.bundle.config", key: "dsh-fold-context" },
                                SummarySettings,
                            ),
                        );
                    },
                );
                ctx.uiConversation.events.register(maintenanceDefinition);
                ctx.uiConversation.events.register(releaseDefinition);
                for (const key of Object.keys(TOOLS)) {
                    ctx.slots.inject("tool.call.toolview", () =>
                        ctx.slots.register({ name: "tool.call.toolview", key }, ToolView),
                    );
                }
                ctx.slots.inject("conversation.chat.node", () =>
                    ctx.slots.register({ name: "conversation.chat.node", key: KIND }, ReleaseView),
                );
            },
        };
    },
});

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
        const RELEASE_CLEANUP_SOURCE = "fold-context-release-cleanup";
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
            recommendedStart: "建议压缩水位",
            optimalCapacity: "最优周期容量",
            horizonSteps: "预计距下次压缩步数",
            targetWindow: "目标 / 安全 tokens",
            confidence: "增长估计依据",
            cold_start: "冷启动估计",
            observed: "已有增长观测",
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
            eoq_optimum: "达到注意力与成本均衡的最优摘要水位",
            model_request: "模型主动发起语义断点摘要且满足最小缩减门槛",
            below_optimum: "尚未达到最优摘要水位",
            no_request: "没有待处理意图且尚未到目标窗口",
            no_savings: "预计净节省不足",
            no_selection: "没有同时满足保留预算与任务保护的完整历史前缀",
            economical_release: "多步缓存节省与延后摘要收益超过重建成本",
            attention_release: "按注意力与成本平衡配置批准释放",
            safety_pressure: "上下文压力触发",
            safety_overflow: "上下文溢出触发",
            failed_cooldown: "上次摘要失败，等待重试间隔",
            cache_cost: "缓存重建成本较高，暂缓释放",
            no_net_saving: "预计无净节省，暂缓释放",
            awaiting_evaluation: "等待调度评估",
            scheduled_at_boundary: "已获准，待安全边界提交",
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
            copied: "已复制",
            summarySettingsProvider: "供应商",
            summarySettingsModel: "模型",
            summarySettingsChooseProvider: "选择供应商",
            summarySettingsChooseModel: "选择模型",
            summarySettingsUp: "上移",
            summarySettingsDown: "下移",
            summarySettingsDelete: "删除",
            summarySettingsUnavailable: "当前不可用",
            summarySettingsIncomplete: "请选择供应商和模型。",
            summarySettingsLoading: "正在读取压缩配置…",
            summarySettingsLoadFailed: "无法读取压缩配置",
            summarySettingsMissing: "尚未找到 fold 的可编辑配置条目（fold-context-backend）。",
            summarySettingsAmbiguous: "发现多个 fold 配置条目，无法安全确定保存目标。",
            summarySettingsInvalid: "压缩配置格式无效，未覆盖现有配置。",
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
            recommendedStart: "Recommended compaction watermark",
            optimalCapacity: "Optimal cycle capacity",
            horizonSteps: "Estimated steps to compaction",
            targetWindow: "Target / safety tokens",
            confidence: "Growth estimate basis",
            cold_start: "Cold-start estimate",
            observed: "Observed growth",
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
            eoq_optimum: "Reached optimal compaction watermark for attention-vs-cost balance",
            model_request: "Model requested a semantic-boundary checkpoint meeting minimum gain",
            below_optimum: "Below optimal compaction watermark",
            no_request: "No pending intent below the target window",
            no_savings: "No positive estimated saving",
            no_selection: "No balanced prefix meets retention and task protection",
            economical_release:
                "Multi-step cache savings and deferred compaction exceed rebuild cost",
            attention_release: "Approved under configured attention-vs-cost balance",
            safety_pressure: "Context pressure",
            safety_overflow: "Context overflow",
            failed_cooldown: "Waiting after a failed summary",
            cache_cost: "Release deferred due to cache rebuild cost",
            no_net_saving: "Release deferred: no estimated net saving",
            awaiting_evaluation: "Awaiting scheduling evaluation",
            scheduled_at_boundary: "Approved, awaiting a safe commit boundary",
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
            copied: "Copied",
            summarySettingsProvider: "Provider",
            summarySettingsModel: "Model",
            summarySettingsChooseProvider: "Choose a provider",
            summarySettingsChooseModel: "Choose a model",
            summarySettingsUp: "Move up",
            summarySettingsDown: "Move down",
            summarySettingsDelete: "Delete",
            summarySettingsUnavailable: "Currently unavailable",
            summarySettingsIncomplete: "Choose a provider and model.",
            summarySettingsLoading: "Loading compression settings…",
            summarySettingsLoadFailed: "Could not load compression settings",
            summarySettingsMissing:
                "Editable fold settings are unavailable (fold-context-backend not found).",
            summarySettingsAmbiguous:
                "Multiple fold settings entries were found; the save target is ambiguous.",
            summarySettingsInvalid:
                "Invalid fold settings; existing configuration has not been overwritten.",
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
        const text = (v) => (typeof v === "string" ? v : "");
        const list = (v) => (Array.isArray(v) ? v : []);
        /*__FOLD_RELEASE_VIEWS__*/
        /*__FOLD_SAVINGS_VIEW__*/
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
        /*__FOLD_POLICY_SETTINGS__*/
        const storedId = (v) => typeof v === "string" && /^[tuam][1-9]\d*$/.test(v);
        const inputId = storedId;
        const ids = (v) => Array.isArray(v) && v.every(storedId);
        const short = (v, n = 120) => Array.from(text(v).replace(/\s+/g, " ")).slice(0, n).join("");
        const displayId = (value) => (storedId(value) || inputId(value) ? String(value) : "");
        const displayTokens = (value) => `${(value / 1000).toFixed(1)}k`;
        const idsSummary = (ids) => {
            const valid = list(ids).filter(inputId);
            return (
                valid.slice(0, 3).map(displayId).join("、") +
                (valid.length > 3 ? ` … +${valid.length - 3}` : "")
            );
        };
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
            const metaValid = validResult(title, block.meta);
            const value = metaValid ? block.meta : json(raw);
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
            const valid = metaValid || validResult(title, value);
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
.fc-error{color:var(--dsw-alias-state-error-primary)}.fc-action{border:1px solid var(--dsw-alias-border-l1);border-radius:5px;color:inherit;background:var(--dsw-alias-bg-layer-2);padding:3px 8px;cursor:pointer;font:inherit;font-size:12px}.fc-actions{display:flex;gap:8px;margin-top:12px}.fc-image{display:block;max-width:100%;max-height:360px;object-fit:contain;margin-top:8px;border-radius:5px}.fc-live .fc-title{animation:fc-pulse 1.6s ease-in-out infinite}@keyframes fc-pulse{50%{opacity:.45}}@media(prefers-reduced-motion:reduce){.fc-live .fc-title{animation:none}.fc-row,.fc-icon-idle,.fc-chevron-hover{transition:none}}
` +
            releaseCss +
            SAVINGS_CSS;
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
                        (message?.source?.kind === SUMMARY_CLEANUP_SOURCE ||
                            message?.source?.kind === RELEASE_CLEANUP_SOURCE) &&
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
            parseBackendSettingsValue,
            parsePresetSwitches,
            summarySettingsCatalog,
            DEFAULT_PROFILE,
            normalizeProfileSettings,
            normalizeModelProfiles,
            buildSettingsPayload,
            findPromptReferences,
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
                              : ["eoq_optimum", "model_request"].includes(scheduling.reason)
                                ? "boundaryAction"
                                : scheduling.reason === "active_compaction"
                                  ? "waitSummaryAction"
                                  : "continueAction";
                    const finitePair = (a, b, format) =>
                        Number.isFinite(a) && Number.isFinite(b)
                            ? `${format(a)} / ${format(b)}`
                            : null;
                    const finiteUnit = (value, unitKey) =>
                        Number.isFinite(value) ? `${displayTokens(value)} ${t(unitKey)}` : null;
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
                                    "recommendedStart",
                                    finiteUnit(economics?.recommendedAtTokens, "tokens"),
                                ],
                                [
                                    "optimalCapacity",
                                    finiteUnit(economics?.optimalCapacity, "tokens"),
                                ],
                                [
                                    "horizonSteps",
                                    Number.isFinite(economics?.horizonSteps)
                                        ? String(economics.horizonSteps)
                                        : null,
                                ],
                                [
                                    "targetWindow",
                                    finitePair(
                                        limits?.thresholdTokens,
                                        limits?.safetyTokens,
                                        displayTokens,
                                    ),
                                ],
                                [
                                    "confidence",
                                    economics?.confidence ? t(economics.confidence) : null,
                                ],
                                ["cacheBasis", economics ? t(economics.cacheBasis) : null],
                                [
                                    "protectedInput",
                                    finiteUnit(limits?.minimumPromptTokens, "tokens"),
                                ],
                                ["nextAction", diagnostic.nextAction ? t(actionKey) : null],
                                ["estimate", finiteUnit(plan.netSavingTokens, "tokens")],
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
                    ["remote", "remote.settings", "remote.models", "connection"],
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
                                        models: settingsCtx.remote.models,
                                        foldContextSettings: {
                                            presetSwitches: () =>
                                                settingsCtx.connection.rpc.call(
                                                    "/api",
                                                    "foldContextSettings/presetSwitches",
                                                    { args: {} },
                                                ),
                                            setPresetEnabled: (presetId, enabled, revision) =>
                                                settingsCtx.connection.rpc.call(
                                                    "/api",
                                                    "foldContextSettings/setPresetEnabled",
                                                    { args: { presetId, enabled, revision } },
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
                                        } else {
                                            controller.loadCatalog();
                                            if (
                                                controller.state.page === "presets" ||
                                                controller.state.presetsStatus !== "idle"
                                            )
                                                controller.loadPresetSwitches();
                                        }
                                    }),
                                );
                                dispose.push(
                                    settingsCtx.remote.$on("llm/adapters-updated", () =>
                                        controller.loadCatalog(),
                                    ),
                                );
                                dispose.push(
                                    settingsCtx.remote.$on("llm/models-updated", () =>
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
                ctx.inject(["connection"], (savingsCtx) => {
                    const SessionSavingsAction = createSessionSavingsAction(savingsCtx, useText);
                    savingsCtx.slots.inject("conversation.session.header.utilities", () =>
                        savingsCtx.slots.register(
                            {
                                name: "conversation.session.header.utilities",
                                id: "dsh-fold-context-savings",
                                order: -5,
                            },
                            SessionSavingsAction,
                        ),
                    );
                });
            },
        };
    },
});

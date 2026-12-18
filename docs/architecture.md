# 架构与状态协议

## 职责边界

模型判断证据是否仍有用，并通过 `context_release` 按类型化 ID 标记工具结果正文或单个附件。Host 保存意图，在安全步骤边界基于统一注意力-成本经济模型决定何时合批释放；释放后重新测量压力，必要时调用 DSH 官方摘要事务。Client 展示原生工具行、已提交释放回执、插件配置页及会话省流统计。

实现分为三层：

- `src/domain`：类型化 ID 与协议（`protocol.ts`）、表面操作共用辅助（`surface.ts`）、编号与附件索引（`numbering.ts`、`attachment-numbering.ts`）、归档索引（`archive.ts`）、释放账本与控制投影（`ledger.ts`、`release-controls.ts`、`release-report.ts`、`release-metadata.ts`）、统一经济模型与调度（`economics.ts`、`scheduler.ts`、`scheduling-diagnostics.ts`、`pressure.ts`、`pressure-budget.ts`）、同源提醒（`reminder.ts`、`allocation-notice.ts`）、摘要选区与策略（`summary-range.ts`、`summary-policy.ts`、`summary-projection.ts`、`summary-models.ts`、`summary-prompts.ts`、`session-summary.ts`、`session-summary-controls.ts`）、配置目录（`settings-catalog.ts`）与会话省流分析（`session-savings.ts`）。
- `src/integration`：压缩引擎（`engine.ts`）、工具注册与参数归一化（`tools.ts`、`tool-arguments.ts`、`ptc-intent.ts`）、主循环投影期 `<ctx-ref>` 行内标注（`llm-tagging.ts`）、按需 `<system-reminder>` 提醒注入（`allocation.ts`）、原位释放与新鲜度跟踪（`inline-release.ts`、`release-freshness.ts`、`release-control.ts`）、沿用会话摘要与清理（`session-summary.ts`、`session-summary-cleanup.ts`、`summarizer.ts`）、原文与附件恢复（`recovery.ts`、`attachment-recovery.ts`）、会话切面观察（`session-cut.ts`）及后端配置与统计服务（`settings.ts`）。
- Client 前端：[client.js](../src/client.js)（工具卡片、释放完成行、单一文档级样式表与插件入口）、[client-release.js](../src/client-release.js)（原因分组、双行测量与按需详情）、[client-policy.js](../src/client-policy.js) / [client-prompts.js](../src/client-prompts.js) / [client-settings.js](../src/client-settings.js)（以模型为中心的双标签设置页与控制器）、[client-savings.js](../src/client-savings.js)（挂载于 `conversation.session.header.utilities` 列表 slot 的上下文与缓存统计浮窗，使用 `useDocumentPortal()` 避开顶栏 `container-type` 包含块）。

压缩事务由官方 `compaction` 服务提交，运行环境对齐 DSH `0.3.0-rc.2`（`SessionStore` / `SessionDataService`、`ToolsService` root registry、新 `PtcRuntime` 输出结构）。插件保留工具调用与结果配对、当前任务和安全尾部，通过 `sessionQuery` 恢复原始事件。

## 会话 ID 与投影期行内标注

每会话为不同角色维护独立单调递增序号，统一采用类型化字符串 ID（`ID_PATTERN = /^[tuam][1-9]\d*$/`，数值处于安全整数范围）：

- `t1, t2, ...`：工具结果正文
- `a1, a2, ...`：图片或文件附件出现（通过 `ownerId` 与 `blockIndex` 绑定所属消息与块位置；同一附件重复出现各有独立 ID）
- `u1, u2, ...`：用户消息
- `m1, m2, ...`：助手消息

释放与摘要覆盖只改变状态，ID 永不改变或复用。用户、助手和工具的持久化原始正文保持原样，助手的 reasoning、签名与 `replayState` 完整保留。

`registerLlmTagging`（`src/integration/llm-tagging.ts`）拦截 `llm/stream` 上带有 `isAgentLoopRequest` 标记的主循环请求，在不修改持久化事件或冻结输入对象的前提下，仅在发往模型的请求副本中为活跃工具结果、用户消息及其附件附加 `<ctx-ref id="..."/>` 文本块：

- 已释放的条目与内部控制工具结果不附加 `<ctx-ref>`；
- 当调用上下文未绑定 `this.stream`（如合成观测流）时自动透传 `next()`；
- 常规步骤**不追加任何合成 `user` 编号消息**，彻底消除旧版每步 `prev:`/`next:` 噪声。

## 按需提醒消息（`<system-reminder>`）

`registerAllocation`（`src/integration/allocation.ts`）仅在 `engine.releaseReminder()` 判定 `shouldEmit === true` 时，于 `agent/pre-step` 末尾追加一条 `source.kind = 'fold-context-allocation'` 的 `user` 消息，并剥离上游可能残留的过期同类通知：

```text
<system-reminder>
try_release: t12(read 8.4k) a3(attachment 4.2k)
Call context_release on consumed try_release items once their key findings are retained.
</system-reminder>
```

- 锚点中的 token 大小直接来自 `planReleaseReminder` 计算并校准后的真实净节省；
- `source.releaseReminderState` 持久化提醒冷却与忽略计数，只在消息真正被步骤采纳时推进；
- 消费端（Web 聊天视图、独立摘要投影）均按 `source.kind` 识别并隐藏/过滤这类内部消息，不用正文正则误伤业务文本。

## 工具参数契约

可选参数通过宿主 DSL 的 `oneOf` 显式接受原类型或 `null`，缺省与 `null` 使用相同默认行为。查询入口归一化兼容占位：`context_search` 的空 `tool`、空 `cursor` 和空 `roles` 数组分别对应无工具筛选、新搜索与全部角色；`context_status` 的空 `ids` 数组对应默认有界目录。归一化后的角色与工具筛选参与游标指纹，翻页绑定同一会话、查询、筛选及归档快照。

必填参数保持严格校验：`context_release` 的 `ids` 必须包含 1–128 个匹配 `ID_PATTERN` 的类型化 ID 字符串；`context_expand` 的 `id` 必须为合法类型化 ID 字符串；释放与摘要请求的原因去除首尾空白后须为 1–1000 个字符；显式 `limit` 必须满足整数及范围约束，`0` 不作为缺省值。

常规工具为 `context_release`、`context_compact`、`context_status`、`context_search` 和 `context_expand`。`context_submit_summary` 是沿用会话准备摘要的条件提交工具，当前全局注册；只有本会话存在对应的待处理 checkpoint 时才接受其 `checkpointId` 与摘要正文，且不直接替换 surface。

## 释放账本与投影版本

`context_release` 仅接受工具结果正文（`t*`）和单个附件（`a*`）；用户消息（`u*`）与助手消息（`m*`）可搜索和恢复但不可释放，混合请求整体拒绝。

- 普通 `tool/result` 的排队意图以 `data.meta.dshContextCompression`（v8）为唯一凭据；正文仅用于展示。
- PTC 控制调用使用 v9 回执：在 SDK 的 `tools/result` 最终成功通知中，插件验证结构化 `value` 与实际 `arguments.reason`，追加 `source.kind = 'fold-context-ptc-intent'` 的原生空 `developer/message` 记录（不派生模型消息）。PTC 派发日志可被官方 spill 策略裁剪，其正文不能重复建立意图；失败或被后置策略拦截的结果不写入意图记录。
- 历史 v8 `tool/ptc-dispatch` 仍按旧只读兼容路径解析；v9 派发正文不走该路径。

各会话投影当前版本：

| 投影 Key                        | 模块                                     | `stateVersion` | 职责                                                     |
| :------------------------------ | :--------------------------------------- | :------------- | :------------------------------------------------------- |
| `contextCompression`            | `src/domain/ledger.ts`                   | `22`           | 类型化编号槽位、附件映射、释放账本、摘要请求与提醒状态   |
| `contextSessionSummary`         | `src/domain/session-summary.ts`          | `7`            | 沿用会话两阶段摘要状态机与 `committedCheckpoints`        |
| `contextSessionSummaryControls` | `src/domain/session-summary-controls.ts` | `3`            | 活跃 surface 上的摘要准备通知与纯管理调用组索引          |
| `contextCompressionPressure`    | `src/domain/pressure.ts`                 | `2`            | 表面节点 token、密度比例校准、原生回放估价与压缩效果验证 |
| `contextReleaseControls`        | `src/domain/release-controls.ts`         | `2`            | 可成对清理的纯原生 `context_release` 调用组索引          |

状态独立于 ID：

| 状态         | 含义                                           |
| :----------- | :--------------------------------------------- |
| `available`  | 未标记，且未被摘要覆盖。                       |
| `queued`     | 已接收意图，等待合批条件或安全的覆盖摘要。     |
| `released`   | 目标正文或附件已实际替换为 `[released <id>]`。 |
| `summarized` | 目标正文或释放占位已被覆盖摘要吸收。           |

受原生回放保护的助手附件等待覆盖摘要，避免单独修改签名消息。

## 统一注意力-成本调度（EOQ + 后缀最优性）

释放合批、主动摘要与释放提醒共享同一无量纲经济模型（详见 [`docs/redesign-v2.md`](./redesign-v2.md)），核心参数为缓存读价比 $r$（`cacheReadRatio`，默认 `0.1`）、输出价比 $\kappa$（`outputPriceRatio`，默认 `4`）与用户单滑块 `attentionBalance`（`0–100`，默认 `50`），均支持按 `provider/model` 覆盖。

### 1. 摘要周期与水位（定理 2）

- 令 $\alpha = \text{attentionBalance}/100$、$\lambda(\alpha) = 0.5\alpha^{1.5}$、$\eta = 0.2$，则上下文增长持有单价 $r_{\text{ctx}} = r + \eta\lambda$，已消费垃圾持有单价 $r_{\text{rel}} = r + \lambda$。
- 最优周期容量 $K^*(\alpha) = \sqrt{2 g F_c / r_{\text{ctx}}}$，其中固定开销 $F_c = \gamma L_0 + P_{\text{prep}} + \kappa O + (1-r)L_{\text{rebuild}}$（沿用会话 $\gamma = r$，独立摘要 $\gamma = 1$）。
- 自动触发水位 $L_{\text{cap}}^_(\alpha) = \min(W\_{\text{safe}}, L_0 + K^_(\alpha))$；若用户显式设置 `targetTokens`，则作为 `targetTokensOverride` 限制在 $[L_0 + 1, W_{\text{safe}}]$ 内。
- 引擎在边界评估自动摘要时直接以 EOQ 计算的 `plan.recommendedAtTokens` 决定是否触发，不再用旧版 2/3 窗口静态阈值提前拦截。

### 2. 后缀最优释放合批（定理 3 & 4）

- 安全边界从同一个公开 `SessionCut` 计算候选与许可，单次构建缓存后缀查表，逐项计价净节省 $\Delta_i$（含路由级视觉图片 token 与文件句柄投影）及失效缓存后缀 $S_i$。
- 进程内 `ReleaseFreshness` 记录公开 `session/event` 实时观察到的 append 工具结果序号（使用 Session 实例身份与弱引用隔离冷恢复），在 `llm/stream` 主请求转发前清空。显式上报 `cacheWriteTokens` / `cacheCreationTokens` 的供应商按 `cacheRead + cacheWrite` 估计热前缀；隐式缓存供应商（DeepSeek / OpenAI / Gemini）将已发送的 `cacheRead + inputTokens` 均计入热前缀。独立改写失效点之后的条目与未提交新工具结果重建成本记零。
- 稳态工作量对齐净效用公式（对 $L < L_{\text{cap}}$ 与 $L \ge L_{\text{cap}}$ 均连续且零误差，且通过 $\Phi_{\text{eff}} = \max(-\gamma, \Phi_{\text{ctx}}(K))$ 保护极端 `targetTokensOverride` 下的单调性）保证了全局最优批次必为某个连续后缀。
- `selectOptimalReleaseSuffix` 在 $O(m)$ 内从后往前扫描后缀，返回最大化净效用的连续后缀；当 `attentionBalance === 100` 或存在 `pressure` / `overflow` 安全机会时启用 `selectAllPositive` 释放全部 $\Delta_i > 0$ 条目。
- 规划为每个选中项写入 `pendingReasons[seq] = "scheduled_at_boundary"`，为未选定项分别标记 `no_net_saving`、`active_compaction` 或 `cache_cost`。

### 3. 处理顺序与 `context_compact` 准入

处理顺序始终为：

```text
pressure -> release -> remeasure -> summary if still needed
```

- 模型主动调用 `context_compact` 时，`shouldAllowModelCompact` 在已达水位（$L \ge L_{\text{cap}}$）或净增长满足 $\max(0.25 K^*(\alpha), \min(8\text{k}, 0.5 K))$ 时立即放行。
- 选区为空（`selection === null`）时直接返回 `no_selection`，避免落入经济公式产生误判。
- 安全压力（`totalTokens >= safety` 或 `totalTokens + growth >= safety`）与实际 `context-overflow` 绕过常规成本等待与普通失败冷却；一旦释放解除安全压力，回归常规调度检查。
- 摘要提交后等待后续主请求 `inputTokens` 验证实际降幅（跳过失败的 `assistant/attempt`）；若仍超目标则收紧保留预算，确认回落至目标以下后恢复正常保留。

## 摘要执行与维护清理

### 摘要路由与执行计划

由当前会话模型解析后的 `ResolvedModelProfile` 经 `resolveExecutionPlan` 决定：

- `summary.mode === "session"`（默认）：优先沿用当前会话 Agent 准备摘要，思考等级采用 `summary.reasoningEffort`（默认 `"low"`，经 `resolveModelReasoningEffort` 在非推理模型上自动省略，或在自定义档位模型上降级至最低档）。当准备不可用或失败时按 `summary.fallback` 处理：`"self"`（默认）回退当前模型独立请求、`"models"` 依次尝试 `summary.models`、`"none"` 禁止降级并报告 `session_summary_unavailable`。
- `summary.mode === "other"`：不尝试会话内准备，直接按 `summary.models` 有序列表执行独立摘要（每项可指定独立 `reasoningEffort`，默认 `"low"`）。

### 独立摘要请求

构造历史数据投影（剔除 `fold-context-allocation`、清理通知与可安全排除的已标记条目），携带官方 system 与工具定义，标记 `purpose: compaction` 且不携带 `sessionId`。`summary.reasoning` 与 `summary.images` 仅控制该路径。正文首块写入 `fold-context-projection:3` 标记（`execution: independent`）。

### 沿用会话生成摘要

在官方 compaction 事务之外冻结连续合法选区、节点指纹与编号映射，通过 `source.kind = 'fold-context-session-summary'` 的准备指令（其中 `messageIds` 经 `compactIdRanges` 折叠为如 `t1-t3` 的区间）驱动主 Agent 在正常循环内调用 `context_submit_summary`。下一安全边界复验选区未变后，才由官方 `compactRegion` 仅替换冻结范围，准备回合新增尾部保留原样。摘要首块写入 `execution: session` 与 `checkpointId`。

维护期间临时切换的 `reasoningEffort` 与 `maxTokens` 在恢复业务前自动归还，尊重用户中途的显式选择。当 `agent/pre-step` 异常抛错或计划取消导致摘要请求被退回 `agent.inbox` 时，`SessionSummaryCoordinator` 在 `agent/status === "idle"` 钩子中通过 `pruneCancelledInboxRequests` 立即清除已取消/已退役的摘要准备消息，防止阻断后续用户输入。

### 维护消息与纯管理调用清理

- **摘要维护清理**（`session-summary-cleanup.ts`）：当没有活跃事务且无进行中准备（`requested` / `submitted`）时，在下一 `agent/request` 前通过持久化 `compaction/prune` + 空 `developer/message`（`source.kind = 'fold-context-summary-cleanup'`）替换清理：
    - 所有已进入终态（`committed`、`cancelled`、`failed`）的摘要准备/提醒/取消通知；
    - 对应 `committed` checkpoint 的纯 `context_submit_summary` 调用组，以及账本已标记 `applied` 的纯 `context_compact` 调用组。
- **直接释放调用清理**（`release-control.ts`）：目标全部结算后，纯原生 `context_release` 调用组在下一 `agent/request` 前成对清理；若因故延迟至已被大段热缓存覆盖的前缀中且清理净效用为负，则延后至后续摘要或失效边界。所有 PTC 程序及含业务文字/混合工具的调用组保持完整。
- 两种空 developer 替换均不产生模型可见消息，不提供独立重建信用，且 Chat / Trajectory 仍从原始日志展示完整历史。

- **PTC 释放支持**：PTC `run_code` 程序内可自由调用 `context_release`（包括与业务工具混用）；每个子调用在 SDK `tools/result` 终态时由 `ptc-intent.ts` 独立记录 v9 意图，结算在下一安全边界执行。

## 会话省流与插件开销分析（`session-savings`）

`src/domain/session-savings.ts` 提供只读的实测汇总与反事实节费分析，由 `FoldContextSettings`（继承 `TypertRemoteService`）通过 `@Remote("sessionSavings")` 暴露为 `foldContextSettings/sessionSavings` 供 Web 会话头工具栏（`src/client-savings.js`）调用：

- **按步路由费率与跨模型汇率折算**：顺序扫描 `request/header` 跟踪每一步的 `(provider, model)`，通过 `resolveRoutePricing` 解析各自生效的 `cacheReadRatio`、`cacheWriteRatio`、`outputPriceRatio` 与 `inputPricePer1M`。当全部参与步骤与独立摘要路由均配置了 `inputPricePer1M` 时，以最新步骤模型单价为基准做跨模型汇率折算并输出 `currency`（美元估算）。
- **压缩与释放反事实核算**：
    - 沿用会话摘要（`execution === "session"`）直接取对应准备步的真实 `equivCost`（不重复累加至 `actualEquivTokens`）；
    - 独立摘要优先读取 `compaction/summary` 落盘的真实 `usage` 与 `(provider, model)`（旧日志缺失 `usage` 时退回字符估算），按摘要模型自身费率与单价折算；
    - 压缩冷重建与原位释放缓存惩罚统一扣除正常步新增基线 `baselineUncachedDelta`（非事件后继缓存命中步的中位 `uncached`），兼容 `cacheWriteTokens` / `cacheCreationTokens`；当事件与下一步的时间差超过 `idleTtlMs`（默认 5 分钟）时归类为空闲缓存自然过期（记录于 `idleTtlExpiries`），不计入插件重建惩罚；
    - 识别纯 `context_release` 步（含原生直接调用与纯释放 `run_code` 程序），将其整步成本计入 `release.pureStepCostEquiv`。
- **插件自身上下文开销（Pass 2，零重复计费）**：
    - 追踪 `system/message` 中的 `fold-context:policy` 提示与 `request/header.tools` 中挂载的 `context_*` 工具定义（`promptAndToolsEquiv`）；
    - 追踪投影期活跃消息与附件的行内 `<ctx-ref>` 标记数（`inlineTagsEquiv`）、`fold-context-allocation` / `fold-context-ptc-intent` 提醒记录（`remindersEquiv`）以及混合步中的控制与 `context_search` / `context_expand` 恢复调用（`controlAndRecoveryEquiv`）；
    - 随 `compaction/summary` 与 `compaction/prune` 的 `shadowedRange` / `shadowedSeqs` 自动清除已覆盖条目的后续步开销，并跳过已整步计费的 `pureReleaseStep` 与 `sessionSummaryStep`，避免重复扣费；
    - 最终 `netEquivTokens = compNetEquiv + relNetEquiv - overhead.totalEquivTokens`，并在无压缩/释放活动（`idle`）时也保留负的插件开销供核查。
- **子代理统计范围**：`includeSubagents` 首次默认关闭。同一页面的会话通过 `useSyncExternalStore` 共享选择，首个请求前从 `localStorage` 读取，点击时保存，其他标签页通过 `storage` 事件同步。当前请求结束后才安排下一次轮询，关闭浮窗时取消轮询。浏览器限制存储时，状态仅在本页保留。开启后沿父会话 `subagentCatalog` 投影遍历本地子会话，校验父 ID 和子会话自有的身份记录，按会话 ID 去重。继承的事件用于还原上下文和遮蔽状态，仅分叉后的请求产生新增费用。独立摘要已有用量时立即计费，缺少相邻步骤时收益待结算。各项费用按原模型价格累计，缺价部分保留原等价量，合并时按主会话参考输入价换算并统一舍入。整体命中率按 token 加权，最近一步仍取主会话。读取失败或身份无法核实的分支以 `unavailableSubagents` 提示。
- **Web 挂载与展示契约**：`SessionSavingsAction` 通过 `id: "dsh-fold-context-savings"`（`order: -5`）注册到 `conversation.session.header.utilities` 列表 slot，使用 `useDocumentPortal()` 将浮窗挂载至文档顶层，监听 `useSession((s) => s?.running)` 下降沿自动刷新，浮窗分区呈现「实测」三栏指标与「反事实估算」及三类明细（摘要压缩 / 内联释放 / 插件自身开销）。

## 归档与恢复

`context_search` 对会话原始正文做字面子串搜索，支持角色与工具名过滤、分页与游标校验。`context_expand` 按类型化 ID 分页恢复文字或校验并恢复图片/文件句柄，不撤销原有释放或摘要状态。已确认 `released` 的条目附带账本记录的 `releaseReason`（附件优先自身原因，其次所属消息原因）。

## 配置所有权、预设开关与旧版配置迁移

profile 根条目 `fold-context-backend` 是唯一参数配置源，持有三个 `.volatile()` 顶级字段：`defaults`（`[通用]` 基线）、`models`（按 `provider + model` 精确覆盖全套参数的数组）与 `prompts`（共享摘要提示词库），全部通过 DSH 原生 `remote.settings.describe` / `remote.settings.mutate` 原子读写并受修订号保护。各 Agent 预设内的 `dsh-fold-context` 引擎条目仅负责挂载压缩服务，**不接受任何配置字段**。

### 预设启用开关（`preset-switches.ts`）

`FoldContextSettings` 额外暴露 `@Remote("presetSwitches")` 与 `@Remote("setPresetEnabled")` 两个远程方法，支撑 Web 设置页的 **预设启用** 标签页（`src/client-presets.js`）：

- 读取 `agentPresets.list()` 与 `configEditor.entries()`，通过 `inspectPresetPlugins` 检查每个预设的压缩引擎状态（`fold` / `basic` / `none` / `other` / `unreadable`），并允许无关兄弟插件保留 `!!js` 条件表达式。
- 启用时原位替换继承的 Basic 引擎；若 Basic 有自定义覆盖，则在零配置 Fold 旁保留停用的 Basic，关闭时原样恢复。无压缩组时追加标准组。插入 Fold 时用引擎 ID 区分原本无引擎、无压缩组和无 `plugins` 字段的情况，关闭时保留用户原有覆盖，只有仍与自动生成结构完全一致的新增组才整体移除。
- `presetYamlGuard` 按 `ConfigEditor` 的实际写入层检查 profile 或 home 补丁中的跨节点 YAML 引用。保存时再次检查引用与 SHA-256 `revision`，拒绝覆盖第三方引擎、动态挂载条件、ID 冲突或引擎所属组不明确的结构。

引擎在安全决策边界按当前会话 `(provider, model)` 逐字段执行 **模型覆盖 → `[通用]`（`defaults`）→ 插件内置默认值** 解析（`resolveProfileForRoute`）；其中 `targetTokens` 与 `inputPricePer1M` 支持在单模型档案上显式设置为 `null` 以覆盖 `[通用]` 恢复缺省。进行中的摘要事务保留原有快照不受并发刷新影响。

### 旧版配置迁移

1. **从 `policy` + `summaryModels` + `summaryPrompts` 升级至模型档案结构**：
    - 将旧 `fold-context-backend.config.policy` 中的通用项移入 `defaults`（扁平化为 `auto`、`attentionBalance`、`cacheReadRatio`、`cacheWriteRatio`、`outputPriceRatio`、`inputPricePer1M`、`targetTokens`、`summaryMaxTokens`、`reminders`、`promptId`、`summary`）。
    - 将旧 `policy.compaction.modelPolicies` 与各模型专属的摘要方式/提示词合并写入 `models` 数组；默认沿用当前会话 + `low` 思考等级 + `fallback: self`，无需为每个模型重复声明。
    - 将旧 `summaryPrompts` 重命名为 `prompts`。
    - 移除各 Agent 预设内 `dsh-fold-context` 条目下的 `config`（如旧 `policy`、`summaryPromptId`）。
    - 依赖宿主需对齐 DSH `0.3.0-rc.2`。

## Client 回执与样式隔离

- 最终释放 prune 在 `data.foldContextRelease` 写入 v8 回执；Client 校验版本、类型化 ID 及后续替换事件配对后才展示完成行。
- 工具卡片、释放完成行、设置页与会话统计浮窗共享单一文档级 `<style data-fold-context="cards">` 样式表，图标统一使用内联矢量 SVG，颜色全部使用 DSH `--dsw-alias-*` 主题 token，支持中英切换。

## 验证边界

`npm test`（`scripts/verify-isolated.mjs`）在隔离临时副本中完整构建并执行全套隔离测试，覆盖：EOQ 与定理 1–5 数学性质、后缀最优释放、投影期 `<ctx-ref>` 标注、`<system-reminder>` 提醒锚点、按模型配置继承与思考等级安全降级、沿用会话摘要生命周期与终态清理、PTC 静态/动态纯净性与 spill 兼容、原文与附件冷恢复及多进程 JSONL 重启/fork、会话省流反事实分析、以及 Web Client 挂载与交互契约。

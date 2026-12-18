# dsh-fold-context

[![CI and Release](https://github.com/HumXC/dsh-fold-context/actions/workflows/ci.yml/badge.svg)](https://github.com/HumXC/dsh-fold-context/actions/workflows/ci.yml)

让 DSH 的长任务上下文更容易管理：每会话为消息、工具结果和附件分配稳定的类型化 ID（`t1`、`a1`、`u1`、`m1`），模型可以按 ID 标记已用完的工具结果和单个附件，插件基于统一的注意力-成本经济模型（EOQ + 后缀最优性）自动合批释放与调度摘要。原始证据完整保存在会话归档中，随时支持搜索与恢复。

适合持续阅读文件、调用工具、反复调查和跨多轮推进的任务。模型负责语义判断证据是否仍有用；插件负责排队、缓存感知调度、压力检查、提交与清理。

> 当前版本为 `0.6.0`，支持 DSH `0.3.0-rc.2`。提供类型化 ID、零合成消息的投影期 `<ctx-ref>` 行内标注、统一 EOQ 注意力-成本调度、按需 `<system-reminder>` 提醒、沿用会话摘要、按模型费率/单价配置与扣除插件自身开销的上下文统计；普通控制意图使用 v8 回执，PTC 使用 v9 原生意图记录。真实模型摘要质量、供应商缓存命中与节费效果需要实际评估。长期记忆由独立插件负责，本插件不自动创建记忆。

## 能做什么

- **稳定的类型化 ID**：每会话按角色维护独立递增编号——`t1..`（工具结果）、`a1..`（图片/文件附件出现）、`u1..`（用户消息）、`m1..`（助手消息）。原始正文与助手签名、`replayState` 完整保留。
- **投影期行内标注（零常规合成消息）**：仅在发往主模型的请求投影中自动附着 `<ctx-ref id="..."/>` 标签，不再在每步追加 `prev:`/`next:` 控制消息，会话日志与 Web 聊天界面保持干净。
- **统一的注意力-成本调度**：用单一滑块 `attentionBalance`（0–100，默认 50，支持按模型覆盖）统一驱动 EOQ 摘要周期与后缀最优释放批次；近期或低缓存重建成本的条目立即释放，昂贵老条目等待合批或覆盖摘要，安全边界与实际溢出自动兜底。
- **同源经济提醒**：基于同一释放净效用公式筛选大块候选，仅在真正值得释放时以 `<system-reminder>` 附带校准后的 token 大小锚点（如 `t12(read 8.4k)`）提醒检查，并有冷却退避防止刷屏。
- **优先沿用会话摘要**：支持让主会话 Agent 复用热前缀缓存生成高质量摘要，并优先放行模型在语义断点主动发起的 `context_compact`；准备结束后自动清理已终结的维护指令。
- **可恢复的原始证据**：按 ID 展开原文，或先字面搜索历史再恢复。图片校验后按模型能力原生传入，文件校验后提供可读句柄。
- **原生 Web 展示与上下文统计**：五个常规工具与独立释放完成行采用 DSH 原生样式（支持中英切换），会话顶栏提供上下文与缓存统计浮窗，分区展示实测缓存命中率、等效/估算金额消耗、压缩与释放明细以及扣除插件自身开销后的反事实净收益。

## 安装与启用

需要 Node.js **24.11.0 或更高版本**，以及 DSH **0.3.0-rc.2**。安装会在 profile 根层挂载 Fold 后端并提供 Web 设置页、工具卡片与会话省流统计。压缩引擎需要接入会话所用的 Agent 预设。

### 1. 安装到目标 profile

```bash
dsh plugin --profile web add github:HumXC/dsh-fold-context
```

使用其他 profile 时，将 `web` 换成对应名称。GitHub 安装会通过 `prepare` 从源码构建。如果 pnpm 阻止了该依赖的构建，按提示批准本仓库对应的依赖键后重新安装。也可以从 [GitHub Releases](https://github.com/HumXC/dsh-fold-context/releases) 下载构建好的安装包，将命令中的包名换成安装包路径。旧版配置可按[迁移说明](docs/architecture.md#旧版配置迁移)迁移。

### 2. 在 Agent 预设中启用压缩引擎

在会话所用预设的 `config.plugins` 中找到 `id: compaction` 组，将 `@deepseek-ai/dsh-compaction-basic` 替换为 `dsh-fold-context`。启用该组并保留 `compaction: true`、`toolResultPruner: true` 的隔离设置及原有的其他插件。每个 compaction scope 只挂载一个压缩引擎。使用 `/compact` 时保留 `command-compact`。完整结构见[预设片段](examples/compaction-group.fragment.yml)。

使用内置预设时，可用 `dsh --profile web --dump-config` 导出当前组成。找到实际使用的预设条目（例如 `preset-standard`），将完整条目复制到 profile 补丁，再调整目标组。默认补丁路径为 `~/.dsh/profiles/web/cordis.patch.yml`（设置 `DSH_HOME` 时使用其下的 `profiles/web/cordis.patch.yml`）。已有同 ID 的覆盖时直接编辑现有条目，保留原有字段、其他插件和 `!!js` 表达式。

### 3. 验证生效

收到 `restart-required` 时，重启 DSH 后刷新页面。选择已配置的预设创建新会话，然后调用 `context_status` 验证引擎接入。已有会话继续使用绑定的预设版本。

## 日常使用

启用后，模型会收到使用规则，并在每条工具结果、用户消息及附件后看到投影期注入的 `<ctx-ref id="..."/>` 标识。通常无需人工管理 ID；你可以让模型在阶段结束后标记已用完的证据，查看排队状态，或恢复之前的结果。

| 工具              | 用途                                                               |
| ----------------- | ------------------------------------------------------------------ |
| `context_release` | 批量释放已用完的工具结果正文或单个附件；返回排队或已结算状态。     |
| `context_compact` | 在语义断点请求生成摘要；满足最小净收益门槛时立即放行。             |
| `context_status`  | 查看编号、等待原因、EOQ 调度计划及 `summaryPreparation` 准备状态。 |
| `context_search`  | 按原文片段、角色或工具名查找当前会话历史。                         |
| `context_expand`  | 根据类型化 ID 分页恢复原文，或恢复已校验的图片、文件句柄。         |

日常使用上述五个工具。开启 **沿用会话生成摘要** 后，模型还会使用条件提交工具 `context_submit_summary`，提交准备指令中的 `checkpointId` 和完整摘要。该工具当前全局注册，但只有本会话存在对应待处理 checkpoint 时才接受提交；返回的验证排队回执不代表替换已经完成。

查询工具的可选参数可以省略或传 `null`，均使用默认行为。`context_search` 还将 `roles: []` 视为搜索全部角色，将 `tool: ""` 和 `cursor: ""` 分别视为不筛选工具和开始新搜索；`context_status` 的 `ids: []` 表示查看默认有界目录。各工具的 `limit` 必须在显式指定时满足范围，`0` 不表示缺省；`context_expand` 的 `offset` 缺省为 `0`。

`context_release` 的 `ids` 必须包含 1–128 个合法类型化 ID 字符串（如 `"t1"`、`"a2"`），空数组或 `null` 均报错。`context_release` 与 `context_compact` 的 `reason` 必填，去除首尾空白后须为 1–1000 个字符。

例如，模型可以调用：

```json
{ "ids": ["t19", "t20"], "reason": "调查已完成，结论已经保留" }
```

这是 `context_release` 的参数。`reason` 保留在内部日志中，工具返回当前排队或结算状态。目标实际结算后，成功的直接 release 调用及其结果会在下一次模型请求前成对清理（若清理会打穿大段热缓存则延迟清理）。包含业务文字、其他工具或未完成目标的调用继续保留。

PTC 程序内可以调用一次或多次 `context_release`（也可与业务工具混用）。使用原生工具模式时可以直接调用 `context_release`。释放标记仅记录排队意图，实际替换在下一安全边界执行。

编号必须来自当前会话，不能照搬示例编号。要找回证据，可以先用 `context_search` 搜索关键片段，再调用：

```json
{ "id": "t19" }
```

这是 `context_expand` 的参数。恢复结果进入新的上下文，不撤销之前的压缩。文本结果较长时，根据返回的 `nextOffset` 继续读取。

已释放条目的账本保存有原因时，恢复结果包含 `releaseReason`，Web 展开区在原文或附件上方显示“释放原因”。正文与附件均支持；附件优先使用自身原因，其次使用所属消息的原因。记录未保存原因时省略该字段。

如果你希望立即整理历史，可以使用官方 `/compact`。模型调用 `context_compact` 则由调度器按语义断点门槛放行。

### ID、行内标注与状态

每会话按内容类型分配稳定 ID，工具参数、内部记录与响应统一使用类型化字符串：

- `t1, t2, ...`：工具结果正文（可释放、可搜索、可恢复）
- `a1, a2, ...`：单个图片或文件附件出现（同一文件重复出现各有独立 ID；可释放、可恢复）
- `u1, u2, ...`：用户消息（可搜索、可恢复，不可释放）
- `m1, m2, ...`：助手消息（可搜索、可恢复，不可释放）

释放或摘要后 ID 保持不变，状态单独记录：

- `available`：尚未标记，且未被摘要覆盖。
- `queued`：意图已接收，等待合批条件或覆盖摘要；受原生回放保护的助手附件等待覆盖摘要。
- `released`：正文或附件已实际替换为 `[released <id>]`，ID 保持不变。
- `summarized`：正文或释放占位已被摘要覆盖；覆盖范围内的逐条占位随之移除。

常规步骤不会插入合成 `user` 控制消息，而是在发往主模型的请求投影中为活跃消息与附件附加 `<ctx-ref id="..."/>`。仅当存在值得释放的大块候选时，才在步骤前追加一条 `<system-reminder>` 提醒消息（`source.kind = 'fold-context-allocation'`），例如：

```text
<system-reminder>
try_release: t12(read 8.4k) a3(attachment 4.2k)
Call context_release on consumed try_release items once their key findings are retained.
</system-reminder>
```

Web 消息流隐藏这类提醒消息，并在轨迹视图中保留原文。实际释放完成后，Web 呈现独立的“已释放上下文”回执行：按标记原因分组，同组内区分已释放与等待原因；编号横向排列默认最多两行，可展开全部并点击查看单条元数据。

## 什么时候提醒释放

候选需要仍在活跃上下文中、体积达到最低阈值（单条 $\ge 1024$ tokens，常规总候选 $\ge 4096$ tokens，高压力下总候选 $\ge 1024$ tokens），且至少经历 1 个已完成业务步骤。提醒直接复用经济模型的释放净效用公式，只推荐标记后立即能获批释放的条目，按净效用排序，每次最多列 5 个带校准大小的锚点（不附预览）。

提醒采用按压力档位与忽略次数的有界冷却：发生有效释放或摘要进展、候选显著增长（$+4096$ tokens）或进入更高压力档位时立即重新就绪。纯管理调用不推动业务年龄。官方摘要事务或两阶段会话摘要准备期间暂停发送提醒。

## 什么时候释放与生成摘要

处理顺序是：**测量 → 释放获准的批次 → 重测 → 决定摘要**。

1. **后缀最优释放（定理 3 & 4）**：对已排队且解除保护的正收益候选按时间序扫描后缀，在 $O(m)$ 内找出全局最大化净效用的连续后缀批次。近期低后缀成本条目在下一安全边界立即释放；高缓存重建成本的旧条目继续排队，不会拖住近期条目。尚未发往主模型的新工具结果（`ReleaseFreshness`）及独立改写失效点之后的条目重建成本记零。当 `attentionBalance = 100` 或触发窗口安全压力/溢出时，释放全部正净收益条目。
2. **EOQ 最优摘要水位（定理 2）**：综合固定前缀、保留尾部、预测摘要成本（结合模型 `outputPriceRatio` 输出价比）、缓存读价比 $r$、步均增长 $g$ 及 `attentionBalance` 自动推导最优摘要触发水位 $L_{\text{cap}}^*(\alpha)$（上限不超过安全窗口 $W_{\text{safe}}$）。
3. **语义断点优先（`context_compact`）**：模型主动发起 `context_compact` 时，只要已达水位或净增长满足最小有效缩减门槛（$\max(0.25 K^*, \min(8\text{k}, 0.5 K))$），即在下一安全边界执行，不受常规自动水位拦截。
4. **压力验证与安全兜底**：摘要提交后等待后续主请求 `inputTokens` 验证实际降幅。实际未改善时逐步收紧保留预算；一旦后续主请求确认压力回落到目标以下，自动恢复正常保留。关闭 `policy.compaction.auto` 仅停用无申请的主动自动摘要，不影响独立释放、显式 `context_compact` 或安全恢复。

详细公式推导与仿真验证见[数学模型与 v2 重设计文档](./docs/redesign-v2.md)。

## 上下文与缓存统计（节省估算路径）

进入任意已打开的会话后，会话顶栏右上角工具区（“更多操作”按钮左侧）会显示统计图标；发生压缩或释放后自动展示净等效 token 徽标，点击可打开**上下文与缓存统计**浮窗（每回合结束自动刷新，打开时每 15 秒轮询或手动点击刷新）。

浮窗将**客观实测数据**与**反事实估算**明确分离：

1. **顶部「实测」概览**：直接汇总模型返回的真实 `usage`，展示**最近一步缓存命中率**、**会话平均缓存命中率**、**总步数**及**会话等效消耗**（配置了输入单价时同时显示估算美元金额），并标注当前模型与是否发生多模型切换。
2. **反事实净效益估算路径**（单位默认为当前模型的“等效未缓存输入 token”）：
    - **按步路由费率与跨模型折算**：按时间序跟踪每次 `request/header` 的 `(provider, model)`，套用各自模型档案的 `cacheReadRatio`（$r$）、`cacheWriteRatio`（$w$，仅当供应商上报 `cacheWriteTokens > 0` 时生效）与 `outputPriceRatio`（$\kappa$）。若所有参与步骤与独立摘要模型均填写了 `inputPricePer1M`，则按最新主模型单价自动换算跨模型成本汇率，并给出美元估算。
    - **摘要压缩净效益**：
      $$\text{压缩净效益} = \sum_{\text{后续受益步}} (\Delta_{\text{drop}} \cdot r_j) - \text{摘要执行成本} - \text{冷重建成本}$$
        - 沿用当前会话压缩（`session`）：摘要执行成本直接取准备步的真实 `usage` 等效消耗（该步已在会话总消耗中，不重复计入）；
        - 独立压缩（`other` / `fallback`）：优先读取 `compaction/summary` 事件落盘的真实 `usage` 与 `(provider, model)`（旧日志缺失 `usage` 时退回字符估算），并按摘要模型自己的费率与单价折算；
        - 冷重建成本：压缩后下一步扣除正常步骤新增基线 `baselineUncachedDelta`（普通缓存命中步的中位 `uncached`）后的额外未缓存与缓存写开销；若压缩与下一步之间间隔超过 **5 分钟**，视为空闲缓存自然过期，不计作插件重建惩罚，并在浮窗提示已排除的过期次数。
    - **内联释放 (`context_release`) 净效益**：
      $$\text{释放净效益} = \sum_{\text{至下次压缩前}} (\Delta_{\text{released}} \cdot r_j) - \text{缓存重建惩罚} - \text{纯释放额外步成本}$$
        - $\Delta_{\text{released}}$ 为 `shadowedTokenCount` 扣除 `[released <id>]` 占位符后的净缩减量；
        - 缓存重建惩罚同样扣除 `baselineUncachedDelta` 并排除超过 5 分钟的空闲 TTL 过期；
        - 若模型专门多跑了一步仅调 `context_release`（不含业务回复或其他工具），该步的整步开销全额计入 `纯释放额外步` 成本。
    - **扣除插件自身开销（4 类）**：
        - **常驻提示与工具定义**：`fold-context:policy` 系统提示及 `request/header.tools` 中挂载的 `context_*` 工具定义（按各步缓存命中/写入费率折算）；
        - **行内 `<ctx-ref>` 标记**：投影期追加给活跃用户消息、工具结果及附件的标签（首次按冷写/未缓存计，后续存活步按 $r$ 计，被摘要或释放覆盖后停止计费）；
        - **释放提醒消息**：注入的 `<system-reminder>` 与 PTC 意图记录在其存活步内的输入开销；
        - **混合控制与原文恢复**：非纯释放步里的 `context_*` 控制调用，以及压缩/释放后回头调用 `context_search` / `context_expand` 的输出与结果输入开销（纯释放步与沿用会话摘要步已整步扣费，不重复计算）。
    - **总净收益口径**：
      $$\text{净收益} = \text{压缩净效益} + \text{释放净效益} - \text{插件自身开销}$$
        - 尚未触发压缩或释放时，浮窗仍会如实显示当前累计的插件自身常驻与标记开销；
        - 当配置 `attentionBalance > 50` 且仅有小幅净投入（账单增幅 $\le 15\%$）时，浮窗以中性样式提示“注意力优先策略投入”，体现用少量缓存重建换取更精简上下文的设计意图。

> **参考边界**：反事实估算假设“若不压缩/不释放，后续步骤可按当前缓存读价比继续运行”，更适合作为**缓存健康度诊断、观察纯释放步数与调优 `attentionBalance` 的趋势参考**，而非供应商精确账单。

## 会话省流统计

点击会话标题栏的省流统计按钮，首次只看当前会话。浏览器会记住 **包含子代理** 的开关状态，切换会话或刷新页面后会沿用上次选择，同一浏览器中已打开的其他标签页也会同步。点亮浮窗标题旁的 **包含子代理**，会把当前会话下的本地子代理（含已结束和嵌套的子代理）一起统计；再次点击可切回。分叉时继承的历史不会重复计费。最近一步的缓存命中率仍指当前会话，整体命中率按合并后的 token 数计算。若有子代理无法读取，浮窗会提示缺失数量。

## 配置

打开 **插件 → dsh-fold-context → 配置**，采用 **模型配置**、**提示词库** 与 **预设启用** 三个标签页统一管理（模型与提示词保存在 profile 根层的 `fold-context-backend`，预设启用通过 DSH `ConfigEditor` 切换各 Agent 预设是否挂载 `dsh-fold-context`）：

- **模型配置（默认首页）**：左侧为固定置顶的 **`[通用]`（默认）** + 自定义模型档案列表（按 `provider / model` 精确匹配）；右侧一站式配置该模型的全部压缩参数，未填写字段自动继承 **`[通用]`**，并展示当前生效值与来源，可随时一键恢复继承。
- **提示词库**：查看或复制内置默认提示词，新增、编辑或删除自定义模板；删除前自动检测 `[通用]` 与各自定义模型的引用状态，防止误删。
- **预设启用**：切换各 Agent 预设的压缩引擎，对新建会话生效。切换时保留同组插件及其自定义参数，关闭时恢复原有 Basic 配置。遇到第三方引擎、目标不明确、ID 冲突、影响引擎的动态条件或跨节点 YAML 引用时，开关保持只读。

### 配置方法与字段说明

1. 先在 **`[通用]`** 中设定你最常使用的基础策略（例如默认 `attentionBalance: 50`、沿用会话摘要 `low`）。
2. 对定价结构明显不同或需要单独策略的模型（例如缓存读价比不是 `0.1`、使用 Anthropic 显式缓存写计费、或者希望挂便宜外部模型做独立摘要），点击 **添加模型配置**，选择精确的 `provider / model` 并只覆盖差异项。
3. 想要统计浮窗给出**估算美元花费**以及**跨模型独立摘要汇率折算**，只需为常用主模型和目标摘要模型填上各自的 `inputPricePer1M`（每百万未缓存输入价格）及实际倍率；如果只看等效 token，留空即可。

每个模型档案（含 `[通用]`）包含三个分区：

| 配置分区   | 可调整内容                                                                                                                                                                                                                                                                                                                                                                                                                                                | `[通用]` 默认值                                                                                                                                                                                         |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 调度与成本 | `auto`（自动摘要）、`attentionBalance`（注意力与成本平衡 0–100）、`cacheReadRatio`（缓存读价比 0–1）、`cacheWriteRatio`（缓存写价比 0–5，仅显式缓存写模型生效）、`outputPriceRatio`（输出价比 0–50，同步用于 EOQ 调度与统计）、`inputPricePer1M`（可选未缓存输入单价 $/1M，支持单模型填 `null` 清除）、`targetTokens`（可选目标水位，留空采用 EOQ 自动推导；单模型支持 `null` 恢复自动）、`summaryMaxTokens`（摘要输出上限）、`reminders`（释放候选提醒） | `auto: true`、`attentionBalance: 50`、`cacheReadRatio: 0.1`、`cacheWriteRatio: 1.25`、`outputPriceRatio: 4`、`inputPricePer1M: null`、`targetTokens: null`、`summaryMaxTokens: 8192`、`reminders: true` |
| 摘要执行   | `summary.mode`（`session` 沿用当前会话 / `other` 使用其他模型独立压缩）、`summary.reasoningEffort`（思考等级）、`summary.fallback`（失败回退：`self` 当前模型独立 / `models` 指定回退模型链 / `none` 禁止降级）、`summary.models`（外部目标模型有序列表）、`summary.inputReasoning` / `summary.inputImages`（独立请求输入处理）                                                                                                                           | `mode: session`、`reasoningEffort: low`、`fallback: self`、`inputReasoning: omit-from-summary`、`inputImages: auto`                                                                                     |
| 摘要提示词 | `promptId`：选择 `default`（内置默认）或提示词库中的自定义模板，支持展开预览正文                                                                                                                                                                                                                                                                                                                                                                          | `default`                                                                                                                                                                                               |

> **思考等级安全降级**：`reasoningEffort` 默认为 `low`（也支持 `inherit` 跟随会话、`auto` 模型默认或具体档位）。当模型不支持推理时自动省略 `low`；当推理模型使用自定义档位不含字面 `"low"` 时，自动降级至该模型最低档位，避免摘要因思考等级不匹配失败。

YAML 结构示例（位于 profile 补丁的 `fold-context-backend` 条目）：

```yaml
- id: fold-context-backend
  name: dsh-fold-context/backend
  config:
      defaults:
          auto: true
          attentionBalance: 50
          cacheReadRatio: 0.1
          cacheWriteRatio: 1.25
          outputPriceRatio: 4
          # inputPricePer1M: 3    # 可选，$/1M 未缓存输入；填写后启用金额估算与跨模型汇率折算
          # targetTokens: 170000  # 可选绝对覆盖；留空采用 EOQ 自动推导水位
          summaryMaxTokens: 8192
          reminders: true
          promptId: default
          summary:
              mode: session
              reasoningEffort: low
              fallback: self
              inputReasoning: omit-from-summary
              inputImages: auto
      models:
          - provider: anthropic
            model: claude-sonnet-4-5
            cacheReadRatio: 0.1
            cacheWriteRatio: 1.25
            outputPriceRatio: 5
            inputPricePer1M: 3
            attentionBalance: 55
          - provider: openai
            model: gpt-5.2
            cacheReadRatio: 0.1
            cacheWriteRatio: 1
            outputPriceRatio: 8
            inputPricePer1M: 1.75
            attentionBalance: 65
            promptId: xml-handoff
            summary:
                mode: other
                models:
                    - provider: deepseek
                      model: deepseek-chat
                      reasoningEffort: low
          - provider: deepseek
            model: deepseek-chat
            cacheReadRatio: 0.1
            cacheWriteRatio: 1
            outputPriceRatio: 1.5
            inputPricePer1M: 0.28
      prompts:
          - id: xml-handoff
            name: XML 结构化交接
            body: "..."
```

**不兼容旧配置的字段直接拒绝，不做静默迁移**：旧版 `policy`、`summaryModels`、`summaryPrompts`、`releasePreference` 以及预设级 `dsh-fold-context` 配置字段均会报错，请按[旧版配置迁移](docs/architecture.md#旧版配置迁移)改写为 `defaults` / `models` / `prompts`。

### 让你的 LLM 帮你推荐模型配置（提示词模板）

不同供应商的 Prompt Cache 计费倍率、输出倍率、上下文衰减拐点以及推理档位经常变动。你可以把下面这段提示词直接发给支持联网搜索的 LLM，替换尖括号里的内容，让它为你生成针对该模型的推荐参数与可直接使用的 YAML：

```text
我正在使用 DSH 的上下文管理插件 `dsh-fold-context`（v0.6.0），请帮我评估以下模型最合适的插件配置：

- 主模型：<填写 provider/model，例如 anthropic/claude-sonnet-4-5 或 openai/gpt-5.2>
- 可选备选外部摘要模型：<留空或填写，例如 google/gemini-2.5-flash / deepseek/deepseek-chat>
- 我的主要任务类型：<例如：长程代码库排错与重构 / 文档分析 / 多轮 Agent 工具调用>
- 我的偏好：<偏省钱 / 均衡 / 偏重长上下文推理质量>

插件配置字段与作用如下（只使用这些合法字段）：
1. `cacheReadRatio`（0–1，默认 0.1）：缓存命中输入价 ÷ 未缓存输入价；驱动 EOQ 摘要周期、后缀释放缓存重建成本和省流统计。
2. `cacheWriteRatio`（0–5，默认 1.25）：缓存写入价 ÷ 未缓存输入价；仅当供应商显式区分缓存写入计费时生效（隐式缓存模型填 1 即可，Anthropic 5m=1.25 / 1h=2.0）。
3. `outputPriceRatio`（0–50，默认 4）：输出单价 ÷ 未缓存输入单价；同时影响 EOQ 摘要成本公式与统计折算。
4. `inputPricePer1M`（可选正数或 null）：未缓存输入美元单价（$/1M tokens）；填写后可计算会话估算金额，并在使用便宜外部模型摘要时按真实单价折算。
5. `attentionBalance`（0–100 整数，默认 50）：0 = 纯成本最优（尽量保热缓存、拉长摘要周期），50 = 均衡，100 = 极致精简上下文保注意力。
6. `targetTokens`（可选正整数或 null，默认 null）：留空由 EOQ 公式按模型窗口自动推导；若该模型在远低于标称窗口时就明显出现注意力退化（context rot），可建议一个合理软上限。
7. `summaryMaxTokens`（正整数，默认 8192）：摘要正文 + 思考 token 输出预算。
8. `reminders`（boolean，默认 true）：是否在大块可释放候选出现时注入 `<system-reminder>`。
9. `summary.mode`（`session` | `other`，默认 `session`）：`session` 复用主会话热缓存由当前模型总结；`other` 用外部模型独立总结。
10. `summary.reasoningEffort`（`low` | `medium` | `high` | `inherit` | `auto` 或模型自定义档位，默认 `low`）。
11. `summary.fallback`（`self` | `models` | `none`，默认 `self`）。

请你：
1. 先核实该模型（及备选外部模型）最新的官方 API 定价（未缓存输入、缓存读、缓存写、输出）、缓存机制（隐式 vs 显式 TTL）及有效上下文退化区间；如果不确定请明确标出假设。
2. 逐项给出推荐配置值，并简要说明原因（尤其是 `cacheReadRatio`、`cacheWriteRatio`、`outputPriceRatio`、`inputPricePer1M`、`attentionBalance`、`targetTokens` 以及应该用 `session` 还是 `other` 摘要）。
3. 分别输出：
   - 可直接在 DSH Web 设置页（插件 → dsh-fold-context → 配置 → 模型配置）逐项填写的精简清单；
   - 一段符合 `fold-context-backend.config.models` 格式的合法 YAML 片段。
```

### 摘要如何执行

- **沿用当前会话压缩（默认）**：先在官方压缩事务外冻结原始连续合法选区及消息/附件身份，向主 Agent 下发内部准备指令（连续同前缀 ID 自动折叠为如 `t1-t3` 的区间），临时切换为配置的 `reasoningEffort`（默认 `low`）并复用主会话热缓存。主 Agent 调用 `context_submit_summary` 提交摘要，下一安全边界复验原选区后由官方 `compactRegion` 仅替换冻结范围，准备回合新增的尾部保留原样。窗口不足或失败时按 `fallback` 策略处理（默认回退当前模型独立请求）。
- **使用其他模型独立压缩**：按 `summary.models` 顺序发起独立请求，携带投影后的历史、官方 system 与工具定义，标记 `purpose: compaction` 且不带主会话 `sessionId`。按来源剔除提醒与清理记录，并应用 `inputReasoning` / `inputImages` 过滤。
- **维护消息清理**：无论准备计划进入 `committed`、`cancelled` 还是 `failed` 终态，后续模型请求前都会通过持久化 `compaction/prune` + 空 `developer/message` 替换清理残留的准备/提醒/取消通知，同时对已提交的纯 `context_submit_summary` 与已应用的纯 `context_compact` 调用组成对清理；Agent 回到 `idle` 时也会自动清理遗留在 inbox 中的已取消准备指令。Chat 与 Trajectory 始终保留原始日志。

## 图片、文件与恢复边界

- 图片恢复校验原始存储内容；当前对话模型明确支持图片时才返回原生图片。
- 文件恢复读取并校验完整字节，然后返回可读取的文件句柄。
- 独立摘要的目标模型不支持图片或能力未知时，保留图片引用和相邻文字，不自动生成 OCR；沿用会话的摘要回合保留原生图片。
- 缺少服务、存储丢失或损坏、模型能力不足、路径无法映射时返回明确状态或错误。
- 历史搜索是字面子串搜索，不提供语义图像检索或附件二进制全文检索。

## 开发与验证

在本仓库内执行：

```bash
pnpm typecheck
pnpm test
pnpm format:check
```

`pnpm test` 将代码构建到独立临时目录并在那里运行全套测试，不覆盖已安装包共享的 `lib`。单独运行某文件可用 `pnpm test -- attachment-loop.test.mjs`。

更多工程细节见[架构与状态协议](./docs/architecture.md)，数学模型与推导见[v2 数学模型与设计](./docs/redesign-v2.md)。

## GitHub CI 与发布

GitHub Actions 使用 Node.js 24，并读取 `packageManager` 中锁定的 pnpm 版本：

- 推送 `main`、向 `main` 提交 PR 或手动运行工作流时，检查格式和类型，构建 Host 与 Client，运行全套测试并打包。
- 每次成功构建保留 14 天的 Actions artifact，包含 `dsh-fold-context.tgz` 和 `SHA256SUMS`。
- 推送 `v*` 标签时，先校验标签与 `package.json` 的版本一致，通过检查后自动创建 GitHub Release 并上传安装包与校验文件；带 `-` 的版本标记为 prerelease。

```bash
version=$(node -p 'require("./package.json").version')
git tag "v$version"
git push origin "v$version"
```

## 许可证

[MIT](./LICENSE)。

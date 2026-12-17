# dsh-fold-context v2 数学模型与架构设计

## 1. 设计目标与第一性原理

长上下文 Agent 任务的核心矛盾是**注意力质量（信噪比）**与**推理成本（Prompt Cache 命中率 + 摘要开销）**之间的权衡：

- **上下文保留越多**：旧工具输出（大文件、长日志、搜索结果）稀释模型注意力，且每一步推理都要继续为这些冗余内容支付缓存读费，更快撞上窗口上限触发有损摘要。
- **上下文清理越勤**：改写历史会打穿改写点之后的 KV Cache（Prompt Cache），产生一次性的未命中重建成本；过度频繁的摘要则会反复丢弃工作记忆并消耗生成费用。

`dsh-fold-context` 通过**两层协作机制**解决这一矛盾：

1. **细粒度主动释放（Context Release）**：模型凭借语义判断，按类型化 ID（`t*` / `a*`）标记已消化完的工具结果与附件（随时可按 ID 通过 `context_expand` 恢复）；插件基于统一经济模型决定立即释放、合批释放，还是交由下一次摘要一并吸收。
2. **粗粒度阶段摘要（Compaction）**：优先**沿用当前会话**复用前缀缓存由主模型完成高质量摘要，并优先尊重模型在语义断点主动发起的 `context_compact`；插件仅在模型未主动整理且上下文逼近最优水位或安全上限时自动兜底。

最终暴露给用户的核心权衡配置收束为**单一滑块** `attentionBalance`（UI 展示为 `0–100`，默认 `50`，对应 $\alpha = \text{attentionBalance}/100 \in [0, 1]$）：

- $\alpha = 0$：**纯成本最优**（严格只执行降低长期总费用的释放与摘要，适合抗噪能力强的大模型）。
- $\alpha \in (0, 1)$：**均衡与注意力加权**（按平滑凸函数 $\lambda(\alpha)$ 支付有界的缓存重建溢价，换取更干净、低噪声的上下文）。
- $\alpha = 1$（`attentionBalance = 100`）：**最大注意力优先**（强制优先释放所有净节省 $\Delta > 0$ 的已标记条目，不受缓存重建成本阻挡）。

---

## 2. 形式化模型与符号体系

为消除币种与模型绝对单价差异，全模型以**1 个未命中输入 token（uncached input token）的价格为基准单位 $1$** 进行无量纲标准化（实现见 [`src/domain/economics.ts`](../src/domain/economics.ts)）：

| 符号 | 含义 | 取值范围 / 实现常量 |
| :--- | :--- | :--- |
| $r$ | 缓存读价比（`cacheReadRatio`），1 个缓存命中输入 token 的相对价格 | $r \in [0, 1]$（默认 `0.1`；无缓存时 $r = 1$） |
| $\kappa$ | 输出 token 相对未命中输入的单价倍数 | `DEFAULT_OUTPUT_PRICE_RATIO = 4` |
| $W_{\text{safe}}$ | 模型安全可用上下文上限（扣除输出预留与安全余量） | 由模型 `contextWindow` 计算 |
| $L_{\text{base}}$ | 固定不可压缩前缀（system prompt + tools 定义） | 由当前测量与请求头开销估计 |
| $L_{\text{retain}}, L_{\text{sum}}$ | 摘要后保留的近期上下文尾部长度、摘要正文长度 | 策略与预测输出 |
| $L_{\text{rebuild}}$ | 摘要后需冷启动重建的后缀长度：$L_{\text{rebuild}} = L_{\text{retain}} + L_{\text{sum}}$ | $\ge 0$ |
| $L_0$ | 每次摘要完成后的稳态起点：$L_0 = L_{\text{base}} + L_{\text{retain}} + L_{\text{sum}}$ | $L_0 < W_{\text{safe}}$ |
| $L_{\text{cap}}$ | 常规自动摘要触发水位（默认取 $L_{\text{cap}}^*(\alpha)$，可由 `targetTokens` 覆盖） | $L_0 < L_{\text{cap}} \le W_{\text{safe}}$ |
| $K$ | 单个摘要周期的有效净增长容量：$K = L_{\text{cap}} - L_0$ | $0 < K \le W_{\text{safe}} - L_0$ |
| $L$ | 当前步的上下文总长度 | 实时校准测量 |
| $g$ | 每步（每次主请求）平均净新增上下文长度 | 历史观测滑动窗口（冷启动默认 `2000`） |
| $H$ | 当前距离下次常规摘要的预计剩余步数：$H = \max(0, (L_{\text{cap}} - L)/g)$ | 动态计算 |
| $\gamma$ | 摘要生成时的输入相对单价（沿用会话时 $\gamma = r$；独立同模型时 $\gamma = 1$） | $\gamma \in [0, 1]$ |
| $P_{\text{prep}}, O$ | 摘要准备指令开销、预期摘要输出长度 | 默认 `600`、`2000` |
| $F_c$ | 单次摘要中与周期容量 $K$ 无关的固定开销（见定理 2） | $F_c > 0$ |
| $\alpha$ | 用户注意力-成本偏好滑块 | $\alpha = \text{attentionBalance}/100 \in [0, 1]$ |
| $\lambda(\alpha)$ | 冗余内容注意力退化等效边际成本：$\lambda(\alpha) = \lambda_{\max} \cdot \alpha^{1.5}$ | `ATTENTION_LAMBDA_MAX = 0.5`，$\lambda(0) = 0$ |
| $\eta$ | 摘要/释放注意力解耦系数 | `CONTEXT_ATTENTION_DECOUPLING = 0.2` |
| $r_{\text{ctx}}(\alpha)$ | 常规上下文增长的广义持有单价：$r_{\text{ctx}}(\alpha) = r + \eta\lambda(\alpha)$ | 驱动摘要周期 $K^*(\alpha)$ |
| $r_{\text{rel}}(\alpha)$ | 已确认消费垃圾的广义持有单价：$r_{\text{rel}}(\alpha) = r + \lambda(\alpha)$ | 驱动释放净效用 |

---

## 3. 核心数学证明

### 定理 1（沿用会话摘要的成本优势定理）

设触发摘要时当前上下文总长为 $L$，其中命中前缀缓存的部分为 $L_{\text{hit}} \approx L$，摘要准备指令长度为 $P_{\text{prep}}$，输出长度为 $O$（含思考 token）。

- **独立同模型摘要**（历史经投影去除了控制消息，前缀缓存失效，输入长 $L_{\text{proj}} \le L$）：
  $$C_{\text{standalone}} = L_{\text{proj}} + \kappa O_{\text{std}}$$
- **沿用会话同模型摘要**（复用主会话前缀缓存，将思考强度临时压至低档）：
  $$C_{\text{session}} = r L_{\text{hit}} + (L - L_{\text{hit}}) + P_{\text{prep}} + \kappa O_{\text{ses}}$$

**证明**：当同模型输出相近（$O_{\text{ses}} \approx O_{\text{std}}$）且 $L_{\text{hit}} \approx L_{\text{proj}} \approx L$ 时，沿用会话严格省钱当且仅当：

$$C_{\text{standalone}} - C_{\text{session}} \approx (1 - r) L - P_{\text{prep}} > 0 \iff P_{\text{prep}} < (1 - r) L$$

- **推论 1.1（同模型几乎必然省钱）**：以 $r = 0.1, L = 160\text{k}, P_{\text{prep}} \le 1\text{k}$ 为例，$(1-r)L = 144\text{k} \gg 1\text{k}$，输入侧节省约 **89%**。
- **推论 1.2（跨模型反超条件）**：若独立摘要改用单价为主模型 $\rho \in (0, 1)$ 倍的小模型，仅在输入侧小模型更便宜的条件为 $\rho L_{\text{proj}} < r L + P_{\text{prep}}$，近似要求 $\rho < r$（例如 $r = 0.1$ 时，小模型必须便宜 **10 倍以上** 才可能在输入侧反超，且以牺牲摘要质量为代价）。
- **工程约束**：准备指令必须精简（对 `messageIds` 做区间化折叠，如 `t1-t3`），临时压低摘要回合的 `reasoningEffort`，并在进入 `committed` / `cancelled` / `failed` 终态后清理历史准备指令。

---

### 定理 2（稳态最优摘要周期定理 — 解耦 EOQ 结构）

考虑一个长任务以每步 $g$ tokens 的速率推进，上下文从 $L_0$ 增长至 $L_{\text{cap}} = L_0 + K$（共 $N = K/g$ 步），随后执行一次摘要回到 $L_0$。为避免“积极无损释放”与“频繁有损摘要”耦合打架，引入**释放/摘要解耦系数** $\eta = 0.2$：正常推进的历史按温和注意力权重 $r_{\text{ctx}}(\alpha) = r + \eta\lambda(\alpha)$ 计价，而**已确认消费的冗余垃圾**按完整权重 $r_{\text{rel}}(\alpha) = r + \lambda(\alpha)$ 计价。

一个完整周期内（产出有效工作量 $K$ tokens）的**总广义成本**由三部分构成：

1. **周期内 $N$ 步推理成本**（第 $k$ 步，$k = 0, \dots, N-1$，上下文长为 $L_0 + kg$，其中新增 $g$ 按未命中计价，已有前缀按 $r_{\text{ctx}}$ 计价）：
   $$C_{\text{steps}}(K) = \sum_{k=0}^{N-1} \Big( r_{\text{ctx}}(L_0 + k g) + (1 - r) g \Big) = r_{\text{ctx}} N L_0 + \frac{r_{\text{ctx}}}{2} K(N - 1) + (1 - r) K$$
2. **周期末摘要生成成本**：
   $$C_{\text{gen}}(L_0 + K) = \gamma (L_0 + K) + C_{\text{fixed}}, \qquad C_{\text{fixed}} = P_{\text{prep}} + \kappa O$$
3. **摘要后的缓存冷启动重建成本**（固定前缀 $L_{\text{base}}$ 仍在缓存中，仅变化部分 $L_{\text{rebuild}} = L_{\text{retain}} + L_{\text{sum}}$ 需重建）：
   $$C_{\text{cold}} = (1 - r) L_{\text{rebuild}}$$

记单次摘要中与 $K$ 无关的固定开销为：

$$F_c = \gamma L_0 + C_{\text{fixed}} + (1 - r) L_{\text{rebuild}} > 0$$

将总成本除以周期产出工作量 $K$，得到**单位工作量平均广义成本**：

$$J(K; \alpha) = \frac{C_{\text{cycle}}(K)}{K} = \underbrace{\left( \frac{r_{\text{ctx}} L_0}{g} + 1 - r - \frac{r_{\text{ctx}}}{2} + \gamma \right)}_{\text{与 } K \text{ 无关的常数项 } A} + \underbrace{\frac{r_{\text{ctx}}}{2g} K}_{\text{上下文变胖的线性惩罚}} + \underbrace{\frac{F_c}{K}}_{\text{频繁摘要的摊销惩罚}}$$

**证明（唯一全局最小值）**：当 $r_{\text{ctx}} > 0$ 时，对 $K > 0$ 求一阶与二阶导数：

$$\frac{\partial J}{\partial K} = \frac{r_{\text{ctx}}}{2g} - \frac{F_c}{K^2} = 0 \implies K^*(\alpha) = \sqrt{\frac{2 g F_c}{r_{\text{ctx}}(\alpha)}} = \sqrt{\frac{2 g F_c}{r + \eta\lambda(\alpha)}}$$

$$\frac{\partial^2 J}{\partial K^2} = \frac{2 F_c}{K^3} > 0 \quad (\forall K > 0)$$

因此 $J(K; \alpha)$ 在 $(0, +\infty)$ 上**严格凸**，$K^*(\alpha)$ 是**唯一全局极小值点**（当 $r = 0$ 且 $\alpha = 0$ 即 $r_{\text{ctx}} = 0$ 时，$J(K)$ 严格递减，直接取安全容量上限 $W_{\text{safe}} - L_0$）。综合安全窗口上限 $W_{\text{safe}}$，最优常规自动摘要触发水位为：

$$L_{\text{cap}}^*(\alpha) = \min\!\left( W_{\text{safe}},\; L_0 + K^*(\alpha) \right)$$

---

### 定理 3（主动释放净效用精确闭式定理）

设当前上下文长度为 $L$，有效摘要水位为 $L_{\text{cap}} = L_0 + K$。考虑执行一批释放集合 $B$，它将净减少已确认冗余内容 $\Delta > 0$ tokens，并使改写点之后的已缓存后缀 $S \ge 0$ tokens 失效。记**窗口拥挤红利项**为：

$$\Phi_{\text{ctx}}(K) = \frac{F_c}{K} - \frac{r_{\text{ctx}}(\alpha) K}{2g}$$

为防止用户显式设置极端 `targetTokens`（$K \gg K^*(\alpha)$）导致 $\Phi_{\text{ctx}}(K) < -\gamma$ 破坏边际正收益与定理 4 的单调性，定义下界保护后的有效红利：

$$\Phi_{\text{eff}}(K) = \max\!\big(-\gamma,\; \Phi_{\text{ctx}}(K)\big)$$

（对所有默认 EOQ 周期 $K \le K^*(\alpha)$，恒有 $\Phi_{\text{ctx}}(K) \ge 0$，故 $\Phi_{\text{eff}}(K) \equiv \Phi_{\text{ctx}}(K)$。）

#### 情形 A：低于摘要水位（$L < L_{\text{cap}}$，剩余步数 $H = (L_{\text{cap}} - L)/g > 0$）

**证明（稳态工作量对齐法，消除短视偏差与重复计算）**：

比较两条在**完成下一次摘要、回到相同起点 $L_0$** 时对齐的轨迹：

- **轨迹 0（不释放 $B$）**：推进 $H$ 步（产出工作量 $Hg = L_{\text{cap}} - L$），触达 $L_{\text{cap}}$ 后执行摘要。前 $H$ 步中，未释放的 $\Delta$ 属于已确认冗余垃圾（按 $r_{\text{rel}}$ 计价），其余正常上下文 $(L - \Delta + kg)$ 按 $r_{\text{ctx}}$ 计价：
  $$C_0 = \sum_{k=0}^{H-1} \Big( r_{\text{ctx}}(L - \Delta + kg) + r_{\text{rel}} \Delta + (1 - r) g \Big) + C_{\text{compact}}(L_{\text{cap}})$$
- **轨迹 1（立刻释放 $B$）**：先支付缓存重建成本 $(1 - r) S$ 使水位降至 $L - \Delta$，随后可多跑 $\Delta H = \Delta / g$ 步才触达 $L_{\text{cap}}$（共推进 $H + \Delta H$ 步，多产出 $\Delta$ tokens 的正常有效工作，均按 $r_{\text{ctx}}$ 计价），再执行摘要：
  $$C_1 = (1 - r) S + \sum_{k=0}^{H-1} \Big( r_{\text{ctx}}(L - \Delta + kg) + (1 - r) g \Big) + \sum_{k=0}^{\Delta H - 1} \Big( r_{\text{ctx}}(L_{\text{cap}} - \Delta + kg) + (1 - r) g \Big) + C_{\text{compact}}(L_{\text{cap}})$$

轨迹 1 比轨迹 0 **多产出了 $\Delta$ tokens 的有效工作**。在当前摘要周期 $K$ 的稳态下，产出这 $\Delta$ tokens 本需花费 $\Delta \cdot J(K; \alpha)$。按相同总工作量对齐后的净效用为 $\text{NetUtility}(B; \alpha) = (C_0 + \Delta \cdot J(K; \alpha)) - C_1$：

1. 两条轨迹的 $C_{\text{compact}}(L_{\text{cap}})$ 与前 $H$ 步公共项精确抵消，前 $H$ 步之差精确为 $H \cdot r_{\text{rel}}(\alpha) \cdot \Delta$。
2. 轨迹 1 多跑的 $\Delta H = \Delta / g$ 步精确求和为：
   $$C_{\text{extra}} = \Delta H \cdot r_{\text{ctx}} (L_{\text{cap}} - \Delta) + \frac{r_{\text{ctx}}}{2} \Delta (\Delta H - 1) + (1 - r) \Delta = \Delta \left( \frac{r_{\text{ctx}} L_{\text{cap}}}{g} - \frac{r_{\text{ctx}} \Delta}{2g} - \frac{r_{\text{ctx}}}{2} + 1 - r \right)$$
3. 将 $L_{\text{cap}} = L_0 + K$ 代入 $\Delta \cdot J(K; \alpha) - C_{\text{extra}}$，所有与 $L_0$、$(1-r)$、$-\frac{r_{\text{ctx}}}{2}$ 相关的常数项**全部精确抵消**：
   $$\Delta \cdot J(K; \alpha) - C_{\text{extra}} = \Delta \left( \gamma + \frac{F_c}{K} - \frac{r_{\text{ctx}} K}{2g} + \frac{r_{\text{ctx}} \Delta}{2g} \right)$$

合并第 1 项与第 3 项，得到**零近似误差的精确闭式解**：

$$\text{NetUtility}(B; \alpha) = \Delta \left[ \gamma + \Phi_{\text{eff}}(K) + r_{\text{rel}}(\alpha) H + r_{\text{ctx}}(\alpha) \frac{\Delta}{2g} \right] - (1 - r) S$$

#### 情形 B：已达或超过摘要水位（$L \ge L_{\text{cap}}$，记超限量 $O_{\text{over}} = L - L_{\text{cap}} \ge 0$）

此时 $H = 0$。轨迹 0 立刻在 $L$ 处摘要，花费 $C_{\text{compact}}(L)$；轨迹 1 先支付 $(1-r)S$ 释放 $\Delta$ 至 $L - \Delta$：

- 若 $\Delta \le O_{\text{over}}$，释放后仍在水位之上（$L - \Delta \ge L_{\text{cap}}$），无额外推进步数，仅减少本次摘要的输入成本 $\gamma \Delta$：
  $$\text{NetUtility} = \gamma \Delta - (1 - r) S$$
- 若 $\Delta > O_{\text{over}}$，记净压回水位之下的有效空间为 $\Delta_{\text{eff}} = \Delta - O_{\text{over}} > 0$。轨迹 1 可多跑 $\Delta_{\text{eff}} / g$ 步才回到 $L_{\text{cap}}$ 摘要，多产出 $\Delta_{\text{eff}}$ 有效工作量，且摘要输入差额为 $\gamma(L - L_{\text{cap}}) = \gamma O_{\text{over}}$。与稳态 $\Delta_{\text{eff}} \cdot J(K;\alpha)$ 对齐化简得：
  $$(C_{\text{compact}}(L) + \Delta_{\text{eff}} J(K;\alpha)) - \Big((1-r)S + C_{\text{extra}}(\Delta_{\text{eff}}) + C_{\text{compact}}(L_{\text{cap}})\Big) = \gamma(O_{\text{over}} + \Delta_{\text{eff}}) + \Delta_{\text{eff}}\!\left(\Phi_{\text{ctx}}(K) + \frac{r_{\text{ctx}}\Delta_{\text{eff}}}{2g}\right) - (1-r)S$$

令 $\Delta_{\text{eff}} = \max(0, \Delta - O_{\text{over}})$，两段合并为在 $\Delta = O_{\text{over}}$ 处**连续可接、零误差的统一闭式解**：

$$\text{NetUtility}(B; \alpha) = \gamma \Delta + \Delta_{\text{eff}} \left[ \Phi_{\text{eff}}(K) + r_{\text{ctx}}(\alpha) \frac{\Delta_{\text{eff}}}{2g} \right] - (1 - r) S$$

**关键推论**：

1. **大窗口未受限（$K = K^*(\alpha)$）**：由定理 2，$\Phi_{\text{ctx}}(K^*) \equiv 0$，情形 A 坍缩为 $\Delta[\gamma + r_{\text{rel}} H + r_{\text{ctx}}\frac{\Delta}{2g}] - (1-r)S$。
2. **小窗口受限（$K = W_{\text{safe}} - L_0 < K^*(\alpha)$）**：必然有 $\Phi_{\text{ctx}}(K) > 0$，**小窗口自动获得正向拥挤红利**，更积极地释放垃圾以延后被迫摘要。
3. **尾部新工具结果（$S = 0$）或无缓存（$r = 1$）**：$(1-r)S = 0$，只要 $\Delta > 0$ 永远立即释放。
4. **临近摘要前夕（$H \to 0$）**：长后缀 $S$ 项的净效用自然转负，自动停止拆缓存，交由即将到来的摘要一并吸收。
5. **纯财务基准线（`financialNetSaving`）**：取 $\alpha = 0$（即 $r_{\text{ctx}} = r_{\text{rel}} = r$、$\Phi_{\text{fin}} = \frac{F_c}{K} - \frac{r K}{2g}$）代入同一闭式函数，即可独立评估释放批次的纯财务净节省。

---

### 定理 4（最优批次后缀定理与 $O(m)$ 全局精确算法）

设当前释放队列中有 $m$ 个已解除保护、净节省 $\Delta_i > 0$ 的待释放项 $e_1, e_2, \dots, e_m$，按在会话中出现的位置递增排列（$e_1$ 最早，$e_m$ 最晚），对应已缓存后缀长度单调不增：$S_1 \ge S_2 \ge \dots \ge S_m \ge 0$。

**定理**：在所有 $2^m$ 个可能子集 $B \subseteq \{e_1, \dots, e_m\}$ 中，最大化 $\text{NetUtility}(B; \alpha)$ 的全局最优批次 $B^*$ **必定是某个连续后缀** $B_k = \{e_k, e_{k+1}, \dots, e_m\}$（$1 \le k \le m$）或空集 $\emptyset$。

**证明**：任取非空子集 $B$，设其最早元素索引为 $k = \min\{i : e_i \in B\}$。则改写 $B$ 与改写 $B_k$ 的缓存失效起点相同，故 $S(B) = S_k = S(B_k)$；又因 $\forall i \ge k, \Delta_i > 0$，有 $\Delta(B_k) \ge \Delta(B)$。由于下界保护 $\Phi_{\text{eff}}(K) \ge -\gamma$ 保证了：

- 当 $L < L_{\text{cap}}$：$\frac{\partial \text{NetUtility}}{\partial \Delta} = \big(\gamma + \Phi_{\text{eff}}(K)\big) + r_{\text{rel}} H + r_{\text{ctx}}\frac{\Delta}{g} \ge 0$（对任意 $K > 0$ 恒成立，且 $r_{\text{rel}} H + r_{\text{ctx}}\frac{\Delta}{g} > 0$ 时严格大于 $0$）；
- 当 $L \ge L_{\text{cap}}$：$\Delta \le O_{\text{over}}$ 时斜率为 $\gamma \ge 0$，$\Delta > O_{\text{over}}$ 时斜率为 $\big(\gamma + \Phi_{\text{eff}}(K)\big) + r_{\text{ctx}}\frac{\Delta_{\text{eff}}}{g} \ge 0$；

故必有 $\text{NetUtility}(B_k; \alpha) \ge \text{NetUtility}(B; \alpha)$。证毕。

**$O(m)$ 精确算法**：

- 从后往前扫描 $k = m, \dots, 1$，累加 $\Delta_k^{\text{suf}} = \sum_{i=k}^m \Delta_i$ 与 $S_k^{\text{suf}} = \max_{i \ge k} S_i$；
- 常规模式下取 $k^* = \arg\max_k \text{NetUtility}(B_k; \alpha)$，若最大值获批（`approved === true`）则立即释放 $B_{k^*}$，更早条目留待合批或覆盖摘要，绝不拖死近期条目；
- 当 `attentionBalance === 100` 或存在安全机会（`pressure` / `overflow`）时，启用 `selectAllPositive`，在所有获批后缀中选取最大 $\Delta_k^{\text{suf}}$，即一次性释放全部 $\Delta_i > 0$ 条目。

---

### 定理 5（单滑块单调性、稳态下降性与注意力成本上界）

将用户滑块 $\alpha = \text{attentionBalance}/100 \in [0, 1]$ 映射为平滑凸函数 $\lambda(\alpha) = \lambda_{\max} \cdot \alpha^{1.5}$（$\lambda_{\max} = 0.5$，$\eta = 0.2$），并在 $\alpha = 1$ 时强制优先释放所有 $\Delta > 0$ 项：

1. **摘要周期严格单调收缩**：对任意 $\alpha \in (0, 1)$（未撞安全上限 $W_{\text{safe}}$ 时），
   $$\frac{\partial K^*}{\partial \alpha} = -\frac{\eta}{2}\sqrt{\frac{2gF_c}{\big(r+\eta\lambda(\alpha)\big)^3}}\,\lambda'(\alpha) < 0$$
2. **未受限周期内的释放积极度严格单调增强**：在未受限 EOQ 周期的任意相对位置 $\theta = H / (K^*/g) \in (0, 1)$ 处，有 $r_{\text{rel}} H = \theta \sqrt{\frac{2 F_c}{g}} \cdot \frac{r + \lambda}{\sqrt{r + \eta\lambda}}$，其对 $\alpha$ 的导数为：
   $$\frac{\partial (r_{\text{rel}} H)}{\partial \alpha} = \theta \sqrt{\frac{2 F_c}{g}} \cdot \frac{(2 - \eta) r + \eta \lambda}{2 (r + \eta\lambda)^{3/2}}\,\lambda'(\alpha) > 0 \qquad (\forall \eta \in [0, 1],\; \alpha > 0)$$
   同时 $r_{\text{ctx}}\frac{\Delta}{2g}$ 亦关于 $\alpha$ 严格递增。因此**同一标量 $\lambda(\alpha)$ 驱动摘要收缩与释放放宽严格同向、互不冲突**。
   > 注：若 $K$ 被窗口上限 $W_{\text{safe}}$ 或 `targetTokens` 固定，则 $\frac{\partial \text{NetUtility}}{\partial \lambda} = \Delta\!\left(H - \frac{\eta(K - \Delta)}{2g}\right)$，仅在周期极末期（$H < \frac{\eta(K-\Delta)}{2g}$）因 $\Phi_{\text{ctx}}(K)$ 轻微下降而自然抑制拆缓存，与“临近摘要交由摘要吸收”一致。
3. **$\alpha = 0$ 时严格财务下降（无震荡）**：$\text{NetUtility}(B; 0)$ 精确等于稳态对齐后的真实财务净节省（`financialNetSaving`），每次获批释放严格降低长期期望单位成本。
4. **$\alpha \in (0, 1)$ 时的解析成本上界（Price of Attention）**：在未受限 EOQ 周期（$\Phi_{\text{ctx}}(K^*) = 0$）内，单次获批释放相对纯财务盈亏线的最大额外支出严格受限于：
   $$\text{PriceOfAttention}(B; \alpha) \le \lambda(\alpha)\,\Delta\!\left(H + \eta \frac{\Delta}{2g}\right)$$
   当 $\alpha = 1$（`attentionBalance = 100`）时为显式强制清理模式，直接释放全部 $\Delta > 0$ 条目而不受此成本上界限制。

---

## 4. 数值仿真与真实场景验证

经对 [`lib/domain/economics.js`](../lib/domain/economics.js) 执行离散步进轨迹仿真校验，定理 3 闭式解与精确离散轨迹成本差的误差如下：

- $L < L_{\text{cap}}$（周期内常规释放）：误差 `3.27e-11`（仅浮点舍入）。
- $L \ge L_{\text{cap}}, \Delta > L - L_{\text{cap}}$（超水位且拉回水位之下）：误差 `1.46e-11`。
- $L \ge L_{\text{cap}}, \Delta \le L - L_{\text{cap}}$（超水位但未拉回）：误差 `0.00`。

下表由当前实现（$r = 0.1, \kappa = 4, P_{\text{prep}} = 600, O = 2000, \lambda_{\max} = 0.5, \eta = 0.2$）直接计算，给出不同滑块 $\alpha$ 下的最优触发水位 $L_{\text{cap}}$，以及释放 $\Delta = 10\text{k}$ 时在周期早/中/末期（$85\% / 50\% / 10\%$ 剩余容量）最大允许打穿的缓存后缀倍数 $S_{\max}/\Delta$：

### 场景 A：252k 窗口沿用会话（$L_0 = 85\text{k}, L_{\text{rebuild}} = 45\text{k}, g = 2\text{k}, r = 0.1, \gamma = 0.1$）

| 滑块 $\alpha$ | $\lambda(\alpha)$ | 最优 $K^*$ | 触发水位 $L_{\text{cap}}$ | 早期 $S_{\max}/\Delta$ | 中期 $S_{\max}/\Delta$ | 末期 $S_{\max}/\Delta$ |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `0.00`（纯省钱） | `0.000` | `48.0k` | `133.0k` | `2.66x` | `1.72x` | `0.66x` |
| `0.25` | `0.063` | `45.3k` | `130.3k` | `3.90x` | `2.47x` | `0.83x` |
| `0.50`（默认均衡） | `0.177` | `41.3k` | `126.3k` | `5.88x` | `3.66x` | `1.12x` |
| `0.75` | `0.325` | `37.4k` | `122.4k` | `8.07x` | `4.98x` | `1.45x` |
| `0.95`（强注意力） | `0.463` | `34.6k` | `119.6k` | `9.84x` | `6.05x` | `1.73x` |

### 场景 B–D：小窗口 / 超大窗口 / 独立摘要横向对照（$r = 0.1$）

| 场景 | $\alpha$ | 最优 $K^*$ | 触发水位 $L_{\text{cap}}$ | 早期 $S_{\max}/\Delta$ | 中期 $S_{\max}/\Delta$ | 末期 $S_{\max}/\Delta$ |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **小窗口 64k**（$L_0=22\text{k}, L_{\text{rebuild}}=15\text{k}, g=1.5\text{k}, \gamma=0.1$） | `0.00` | `27.0k` | `49.0k` | `2.18x` | `1.48x` | `0.68x` |
| **小窗口 64k** | `0.50` | `23.2k` | `45.2k` | `4.66x` | `2.99x` | `1.09x` |
| **超大窗口 1M**（$L_0=100\text{k}, L_{\text{rebuild}}=60\text{k}, g=3\text{k}, \gamma=0.1$） | `0.00` | `66.0k` | `166.0k` | `2.37x` | `1.52x` | `0.54x` |
| **超大窗口 1M** | `0.50` | `56.7k` | `156.7k` | `5.30x` | `3.27x` | `0.94x` |
| **独立同模型 252k**（$L_0=85\text{k}, L_{\text{rebuild}}=45\text{k}, g=2\text{k}, \gamma=1.0$） | `0.00` | `73.2k` | `158.2k` | `4.85x` | `3.42x` | `1.80x` |
| **独立同模型 252k** | `0.50` | `63.0k` | `148.0k` | `9.71x` | `6.33x` | `2.46x` |

---

## 5. 工程实现与模块对照

### 5.1 以模型为中心的极简配置（`defaults` + `models` + `prompts`）
- 彻底移除 Agent 预设级策略范围，全部配置统一归口至 `fold-context-backend` 的 **`[通用]`（`defaults`）+ 按模型档案（`models`）+ 提示词库（`prompts`）**，按 `(provider, model)` 逐字段继承覆盖全套参数：
  - `attentionBalance`（`0–100`，默认 `50`）：唯一核心权衡滑块（$\alpha = \text{attentionBalance}/100$）。
  - `cacheReadRatio`（默认 `0.1`）：按模型配置缓存读价比。
  - `targetTokens`（可选覆盖）：留空默认采用 $L_{\text{cap}}^*(\alpha)$；单模型可显式设 `null` 恢复 EOQ 自动推导，定理 3 的 $\Phi_{\text{eff}}(K)$ 自动保持精确。
  - `summary`：默认 `mode: "session"`（沿用当前会话压缩，命中定理 1 最优路径）、`reasoningEffort: "low"`（非推理模型自动省略、自定义档位自动降级至最低档）、`fallback: "self"`（默认回退当前模型独立请求，可选 `"models"` 或 `"none"`）；支持切换 `mode: "other"` 指定其他模型有序列表压缩。
  - `promptId`：按模型独立绑定提示词库中的模板（默认 `"default"`）。

### 5.2 LLM 主动调用 `context_compact`（语义断点优先）
- 在 `shouldAllowModelCompact` 中：
  - 若已达到或超过有效水位（$L \ge L_{\text{cap}}$ 且净增长 $L - L_0 > 0$），直接放行；
  - 低于有效水位时，只要净增长满足最小有效缩减门槛 $L - L_0 \ge \max\!\big(0.25 K^*(\alpha),\; \min(8\text{k}, 0.5 K)\big)$，立即放行并在安全边界启动摘要；小窗口按 $0.5 K$ 缩放，避免被 8k 绝对门槛卡死。
- 自动水位 $L_{\text{cap}}^*(\alpha)$ 与安全上限 $W_{\text{safe}}$ 作为兜底自动触发。

### 5.3 类型化 ID 与零合成消息行内标注
- 会话内使用带角色前缀的递增 ID：`t1..`（工具结果）、`a1..`（图片/文件附件出现）、`u1..`（用户消息）、`m1..`（助手消息）。
- `src/integration/llm-tagging.ts` 在 `llm/stream` 拦截主循环请求，仅在发往模型的临时副本中按需附着 `<ctx-ref id="..."/>`；不向持久化会话日志写入常规 `prev:`/`next:` 合成用户消息，聊天视图与助手签名保持完全干净。

### 5.4 与经济模型同源的提醒机制（Reminder）
- `src/domain/reminder.ts` 直接调用定理 3 的 `evaluateReleaseNetUtility` 筛选未标记候选，只推荐标记后立即能获批释放的大块条目（$\ge 1024$ tokens 且经历 $\ge 1$ 个已完成业务步骤）。
- 仅在真正触发提醒时通过 `<system-reminder>` 注入带校准 token 大小的锚点（如 `t12(read 8.4k)`），采用常规与高压力两档清晰文案，删除旧版劝退式措辞。

### 5.5 沿用会话摘要闭环与会话省流统计
- **区间化 ID 展示**：`compactIdRanges` 将准备指令中连续同前缀 ID 折叠为区间（如 `t1-t3`），降低 $P_{\text{prep}}$。
- **彻底清理废弃维护消息**：`session-summary-cleanup.ts` 在无活跃准备且事务空闲时，通过 `compaction/prune` + 空 `developer/message` 替换清理所有已终结（`committed`、`cancelled`、`failed`）checkpoint 的准备与取消通知；`SessionSummaryCoordinator` 在 `agent/status === "idle"` 时同步清理残留于 `agent.inbox` 的已取消摘要请求。
- **会话省流反事实分析**：`src/domain/session-savings.ts` 与前端 `src/client-savings.js` 基于会话真实 `usage` 事件，区分沿用会话与独立摘要成本，统计压缩与释放的净等效 token 节省及缓存命中率，挂载于会话头工具栏。
- **后续可选优化**：当前 `sessionSummaryPlanSchema` 仍完整存储 `FrozenSummaryRange` 以支持冷恢复与 `validateSummaryRange` 精确核验，未来如需进一步压缩事件日志体积，可改为独立引用或按需重算。

### 5.6 实际模块布局
- `src/domain/economics.ts`：定理 2、3、4、5 的纯函数实现（`planCompactionCycle`、`planCycleFromWindow`、`evaluateReleaseNetUtility`、`selectOptimalReleaseSuffix`、`shouldAllowModelCompact`）。
- `src/domain/scheduler.ts` & `src/domain/scheduling-diagnostics.ts`：统一摘要与释放合批调度、EOQ 水位与剩余步数诊断（已移除旧 `src/domain/session-input-cost.ts`）。
- `src/domain/surface.ts`：统一的 `applySurfaceOp` 工具函数，消除各投影中的重复表面折叠逻辑。
- `src/domain/session-savings.ts`：反事实会话省流统计引擎。
- `src/domain/reminder.ts` & `src/domain/allocation-notice.ts`：基于定理 3 的候选筛选、校准 token 锚点与 `<system-reminder>` 文案。
- `src/domain/settings-catalog.ts` & `src/settings-config.ts`：以模型为中心的 `defaults` / `models` / `prompts` 配置模型、逐字段继承解析、执行计划生成与提示词引用校验。
- `src/integration/llm-tagging.ts`：主循环 `llm/stream` 投影期 `<ctx-ref>` 行内标注。
- `src/integration/session-summary.ts` & `src/integration/session-summary-cleanup.ts`：沿用会话摘要准备、区间化 ID、终态通知清理与 `idle` inbox 清理。
- `src/client.js`、`src/client-policy.js`、`src/client-prompts.js`、`src/client-settings.js`、`src/client-release.js`、`src/client-savings.js`：原生工具卡片、释放回执、以模型为中心的双标签设置页与会话省流角标（共享单一文档级样式表）。

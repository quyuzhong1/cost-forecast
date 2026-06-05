# 跨境电商「费用估算管理系统」UI/UX 体验评审与改版方案

> 评审对象：本仓库 React/Vite 费用估算管理系统（选品利润 / 广告费用 / 测评费用 / 清货费用 四大预算模块）
> 评审角色：B 端产品体验 + 跨境电商 ERP 顾问 + UI/UX 评审 + 前端架构评审
> 评审日期：2026-06-05
> 评审性质：仅输出评审结果与改版建议，不改动代码。所有结论均基于当前代码实际实现。

---

## 0. 当前实现快照（事实基线，便于全员对齐）

- 技术栈：`React 18.3` + `TypeScript 5.5` + `Vite 5.3`；图表 `recharts 2.12`（仅用到 `BarChart`、`PieChart`）；图标 `lucide-react`；后端 `Express 4.19` + `ExcelJS 4.4`（`tsx` 运行）。**未使用任何 UI 组件库**（无 Ant Design / Element / Tailwind / Shadcn），样式全部为手写 CSS。
- 代码结构：
  - `src/App.tsx`（**2488 行**）：几乎所有页面、表格、看板、弹窗、导航、顶栏组件都集中在此单文件。
  - `src/lib/calculations.ts`（1147 行）：四模块全部计算口径、风险判定、建议文案、默认值与样例数据。
  - `src/types.ts`（328 行）：数据结构定义。
  - `src/styles.css`（1682 行）：全部视觉与响应式，`:root` 已建立设计 token（颜色/圆角/阴影）。
  - `server/index.ts`：方案 CRUD + Excel 导出（无 PDF）。
- 页面骨架：左侧 `SidebarNav`（首页看板 + 四模块）→ 顶部 `topbar`（方案名/保存状态/重置/导出/保存）→ `scenario-strip`（方案切换/全局汇率/搜索）→ 各模块内容。
- 每个业务模块统一是三段式：`ModuleDashboardShell`（指标网格 + 2 个图表）→ `EditableTable`（宽录入表）→ `ResultTable`（宽结果表，末列为「建议」文本 + 首列 `StatusPill` 风险标签）。
- **重要事实**：系统其实已经具备相当完整的「经营判断逻辑」，但都埋在结果表里：
  - 风险分级 `riskLevel: good/watch/bad`（`StatusPill` → 健康/关注/高风险）。
  - 结论文案 `buildProductSuggestion` / `buildAdSuggestion` / `buildReviewSuggestion` / `buildSuggestion`（清货），含「建议开发/谨慎开发/暂不建议开发」「ACOS 已超保本线」「⚠ 合规风险：涉嫌操纵评论」等。
  - 高阶指标已算出但未被突出：保本售价 `breakEvenPrice`、建议售价 `suggestedPrice`、最高采购价 `maxPurchaseCost`、保本销量 `breakEvenUnits`、保本 ACOS `breakEvenAcos`、保本追投空间 `breakEvenSpendHeadroom`、测评回本周期 `paybackWeeks`、清货垫资 `advanceAmount` 等。

一句话定性：**计算内核（决策力）已经很强，但界面把它表达成了「一张张超宽数据表」，决策结论被淹没。本次改版的核心不是补算法，而是把已有结论「翻译」成业务人员一眼能懂、能拍板的决策界面。**

---

## 1. 总体评价

1. **整体水平**：功能完整、口径严谨、计算扎实，属于「合格的内部测算工具」，但视觉与信息架构停留在传统后台管理系统（数据表堆叠）。距离「跨境电商经营预算与决策系统」还有明显距离。

2. **最大的体验问题**：**信息层级扁平 + 结果表过载**。四个模块的结果表分别有 **20 / 22 / 20 / 16 列**（`src/App.tsx` 中 `ProductModule:832`、`AdsModule:884`、`ReviewsModule:942`、`ClearanceModule:1351`），所有指标同等权重平铺，关键结论（净利率、ROI、ACOS、建议）和次要指标（CPM、年化资金回报、保本追投空间）混在一起，必须横向滚动才能看全，用户「找不到重点、记不住在看哪一行」。

3. **最大的业务表达问题**：**已有结论没有被「翻译」成决策**。`buildProductSuggestion` 等已经能输出「建议开发 / 谨慎 / 暂不建议」，但它只是结果表第 20 列的一段灰字，没有结论卡片、没有颜色强调、没有「为什么」的关键原因、没有「接下来该做什么」的动作建议。管理层无法在 3 秒内得到「这个产品能不能做」的答案。

4. **最应优先优化的方向**（按性价比排序）：
   - ① 抽出**决策结论卡（DecisionSuggestionCard）**，把已有 `suggestion` + `riskLevel` + 2~3 条关键原因放到每个模块最显眼处；
   - ② **结果表降噪**：默认只显示核心列，其余进「展开明细 / 抽屉」；
   - ③ **录入表字段分组**（基础信息 / 售价销量 / 成本 / 平台费率 / 目标），并把高阶字段折叠进「高级参数」；
   - ④ **指标分主次**：每个看板突出 3~4 个核心 KPI。

5. **距离「经营决策工具」还差什么**：
   - 缺**决策层视图**：首页 `WorkspaceDashboard` 只有 8 个指标块 + 2 张图，没有「建议上架清单 / 风险清单 / 下钻跳转」。
   - 缺**结论与原因的显性表达**：有 `riskLevel` 但没有「红黄绿结论卡 + 关键原因 + 建议动作」。
   - 缺**方案对比**：仅有「按测评类型汇总」(`summarizeReviewsByType`) 和「清货按渠道筛选」，没有选品 A/B、不同售价/采购价的横向对比。
   - 缺**降低录入成本的能力**：无模板（站点/类目/平台费率）、无默认带入、无复制方案、无历史导入。
   - 缺**对外交付**：仅 Excel 导出，无 PDF、无「一键经营结论 / 汇报摘要」。
   - 缺**字段可理解性**：大量财务化字段（退货损耗率、单位边际贡献、保本追投空间、年化资金回报）仅靠原生 `title` 提示，非财务业务人员看不懂。

---

## 2. 主要问题清单（按严重程度分类）

> 说明：问题位置均为当前代码真实位置；改造难度＝前端工作量评估；优先级 P0 立即做、P1 二期、P2 三期。

### 2.1 高优先级问题（P0）

| 严重程度 | 问题位置 | 问题描述 | 影响对象 | 影响结果 | 优化建议 | 改造难度 | 优先级 |
|---|---|---|---|---|---|---|---|
| 高 | 结果表末列「建议」+ 首列 `StatusPill`（`App.tsx` `ProductModule:832`、`AdsModule:884`、`ReviewsModule:942`、`ClearanceModule:1351`） | 已算出的经营结论被埋在 20+ 列宽表的最后一列，无颜色、无原因、无动作 | 管理层、选品、运营 | 无法快速拍板「能不能做 / 投不投」，决策力被浪费 | 抽 `DecisionSuggestionCard`：红黄绿结论 + 1 句核心原因 + 2~3 条建议动作，置于每模块看板下方 | 中 | P0 |
| 高 | `ResultTable`（`App.tsx:1725`）四处调用，列数 20/22/20/16 | 列过多、同权重、必须横向滚动，二级指标（CPM、年化资金回报、保本追投空间）与核心指标混排 | 选品、运营、财务 | 阅读成本高、易看错行、抓不到重点 | 默认仅留核心列，其余进「展开行明细 / 右侧抽屉」；支持按净利润/ROI/风险排序与风险快捷筛选 | 中 | P0 |
| 高 | `productColumns:360`（21 列）/ `adColumns:384`(16) / `reviewColumns:403`(15) / `clearanceColumns:421`(18) | 录入表所有字段平铺一行，无分组、无必填标识、无高级折叠 | 选品、运营、财务 | 录入易漏易错、不知道先填什么、新手无从下手 | 字段分组（基础/售价销量/成本/平台费率/目标）+「高级参数」折叠 + 必填高亮 | 中 | P0 |
| 高 | `ModuleDashboardShell:724` 的 `metric-grid`（每页 7~8 个 `MetricTile` 同权重） | 指标无主次，核心 KPI 与辅助指标视觉权重一致 | 全部角色 | 首屏抓不到关键判断，需逐个扫读 | 每模块突出 3~4 个核心 KPI（大卡 + 颜色 + 趋势），次要指标缩小或进「更多指标」 | 低 | P0 |
| 高 | 字段命名（如 `returnUnsellableRate`「退货损耗率」、`unitContribution`「单位边际贡献」、`breakEvenSpendHeadroom`「保本追投空间」、`annualizedReturnOnCapital`「年化资金回报」） | 财务/技术化术语过重，仅靠原生 `title` 解释 | 非财务的选品/运营/供应链 | 看不懂含义与口径，不敢用、用错 | 关键字段加业务化别名 + `FormulaTooltip`（口径 + 公式 + 示例）；详见第 7 节 | 低 | P0 |

### 2.2 中优先级问题（P1）

| 严重程度 | 问题位置 | 问题描述 | 影响对象 | 影响结果 | 优化建议 | 改造难度 | 优先级 |
|---|---|---|---|---|---|---|---|
| 中 | `MetricTile:226`、表头 `th:307`、`th-hint` 的 `?` 仅 `title` | 提示只在 PC 端 hover 出现，移动端不可用，且无公式 | 全部角色 | 字段口径传达弱，跨端体验差 | 统一 `FormulaTooltip` 组件（点击/hover、含公式、可访问） | 中 | P1 |
| 中 | `App.tsx` 方案管理用原生弹窗：`window.confirm:2259`、`window.prompt:2278/2295`、`window.confirm:2313` | 新建/重命名/删除/放弃修改全用浏览器原生弹窗 | 全部角色 | 风格割裂、危险操作易误触、无影响范围说明 | 自定义 `ConfirmDialog` / `PromptDialog`，删除走危险确认（含方案名与影响） | 低 | P1 |
| 中 | 反馈只有顶栏一段文本 `dirty-dot`（`App.tsx:2409`，复用 `message`） | 保存成功/失败、已重置、已新建只挤在一处文本 | 全部角色 | 操作结果不显著，易忽略失败 | 引入 `Toast`（成功/警告/危险），保留顶栏未保存状态胶囊 | 低 | P1 |
| 中 | 缺模板/默认带入/复制方案（全仓库无相关实现） | 每个 SKU 的平台佣金、支付费率、退货率等都要手填 | 选品、运营 | 录入成本高、跨 SKU 不一致 | 站点/类目/平台费率模板 + 行复制 + 「复制为新方案」 | 中 | P1 |
| 中 | `WorkspaceDashboard:442` 首页看板 | 仅 8 个指标块 + 2 张图，无结论、无清单、无下钻 | 管理层 | 无法作为经营决策入口 | 升级为经营决策仪表盘（建议上架清单/风险清单/可点击下钻），详见 9.3 | 高 | P1 |
| 中 | 货币 $/¥ 混用（录入 `$`、结果 `¥`，靠 `currency-note:2476` 文字说明） | 输入美元、输出人民币，单元格无即时标注 | 全部角色 | 易把美元当人民币录入，口径混淆 | 输入框内联 `$`/`%` 角标、结果区统一 `¥` 标注、悬浮显示双币种 | 低 | P1 |

### 2.3 低优先级问题（P2）

| 严重程度 | 问题位置 | 问题描述 | 影响对象 | 影响结果 | 优化建议 | 改造难度 | 优先级 |
|---|---|---|---|---|---|---|---|
| 低 | `ClearanceChannels`（`App.tsx:1783`，定义后从未被渲染） | 死代码，与 `ClearanceProductDetail` 功能重叠 | 前端 | 维护噪音、误导后续开发 | 删除，或复用为通用「逐项损益明细」组件 | 低 | P2 |
| 低 | 图表仅 `BarChart`/`PieChart`（`ModuleDashboardShell:744` 等） | 表达手段单一，无保本图/瀑布/趋势/对比 | 全部角色 | 利润结构、盈亏平衡、趋势难以直观表达 | 增加保本点图、利润瀑布、费用占比、对比柱（见第 5/7 节） | 中 | P2 |
| 低 | `App.tsx` 单文件 2488 行 | 所有组件耦合在一个文件 | 前端 | 协作冲突多、难定位、难复用 | 拆 `components/` 与 `hooks/`（见第 8 节） | 高 | P2 |
| 低 | 风险/建议逻辑前后端重复：`evaluateClearanceSuggestion`（`App.tsx:1078`）与 `buildSuggestion`（`calculations.ts:217`），注释自承「口径与服务端一致」 | 同一判定逻辑两处维护 | 前端、后端 | 口径漂移、潜在不一致 bug | 统一到 `calculations.ts` 单一来源，前端复用 | 中 | P2 |
| 低 | 仅 Excel 导出（`server/index.ts:55/72`），无 PDF/摘要 | 无法一键产出对外汇报件 | 管理层 | 需手工二次整理汇报 | 增加 PDF / 一键经营结论 / 汇报摘要 | 中 | P2 |

---

## 3. 页面级优化建议

### 3.1 选品利润预算（`ProductModule:805` / `ProductDashboard:591` / `productColumns:360`）

- **字段布局**：当前 21 个字段一行平铺。建议分 5 组：① 基础信息（SKU/ASIN/商品/类目/站点）② 售价与销量假设（售价、预估销量、折扣率）③ 成本（采购、头程、配送、仓储、开发费）④ 平台与费率（平台佣金、支付费率、退货率、退货损耗率、广告费率、税费率）⑤ 目标与周期（目标净利率、周转天数）。其中开发费/周转天数/目标净利率/退货损耗率/税费率收进「高级参数」默认折叠。
- **填写顺序**：按真实测算逻辑「先定售价销量 → 再填成本费率 → 最后看结果」，当前列序基本合理，分组后用分组标题强化。
- **自动计算逻辑**：保持 `calculateProductBudget`（口径严谨）。建议在录入区即时回显「单件净利 / 净利率」微指标（绿/红），让用户边填边看。
- **关键指标展示**：核心 KPI 建议固定为 **净利率、ROI、净利润、前期资金占用**（`ProductDashboard:613` 已有这些，需做主次）。`breakEvenPrice`/`suggestedPrice`/`maxPurchaseCost` 是「该页王牌指标」，应做成显眼的「安全边界卡」：当前售价 vs 保本售价 vs 建议售价并排。
- **结果表达**：结果表 20 列降到核心列（状态/SKU/商品/净利率/ROI/净利润/建议），其余进展开明细。
- **风险提示**：`buildProductSuggestion` 已能识别「单位边际贡献为负 / 预估销量低于保本销量 / 毛利率<20%」，把这些升级为红黄绿提示条而非灰字。
- **适合的图表/卡片**：① 售价—利润保本点图（横轴售价，标注保本售价/建议售价/当前售价）② 单件成本结构瀑布（售价→各项扣减→单件净利）③ 「最高采购价」安全边界卡。
- **代码/组件**：抽 `ProfitResultCards`（核心 KPI）+ `BreakEvenCard`（保本/建议售价/最高采购价）+ `DecisionSuggestionCard`。
- **能否回答「新品是否值得开发」**：当前**间接能**（结论在末列），改造后应**一眼能**——结论卡直接给「建议开发/谨慎/暂不建议 + 原因（如毛利率偏低）+ 动作（如把采购价压到 $X 以下）」，其中 $X 即已有的 `maxPurchaseCost`。

### 3.2 广告费用预算（`AdsModule:860` / `AdsDashboard:630` / `adColumns:384`）

- **字段完整性**：字段较完整（计划/实际、广告/自然/目标销售额、目标 ACOS、CPC、曝光/点击/订单、毛利率、其他费用率），无明显缺口。
- **核心指标突出**：`AdsDashboard:649` 已算 ACOS/TACOS/广告依赖度/广告后利润，但与「广告 SKU 数」等同权重。建议核心 KPI 固定为 **ACOS（对比保本 ACOS）、TACOS、预算消耗、广告后利润**。
- **广告对利润的影响**：`breakEvenAcos`、`adAfterProfit`、`breakEvenSpendHeadroom`（保本追投空间）是关键但被埋没。建议用「ACOS 仪表/温度条」可视化：当前 ACOS 与保本 ACOS、目标 ACOS 三线对照，红黄绿即时判断「是否在亏损投放」。
- **是否值得继续投**：`buildAdSuggestion:563` 已能输出「ACOS 已超保本线/超预算/CTR 偏低/广告依赖度过高」，升级为结论卡（健康放量 / 维持观察 / 优化或暂停）。
- **建议新增**：① 预算消耗模拟（按当前节奏预测月底花费 vs 计划预算）② 广告盈亏平衡线（保本 ACOS / 保本 ROAS / 最大可接受 CPA `maxCpa`）③ 广告效率风险标签（依赖度>80%、CTR<0.3% 等，逻辑已存在，仅需标签化）。
- **代码/组件**：`AcosGauge`（仪表/温度条）+ 复用 `DecisionSuggestionCard`、`ProfitResultCards`。
- **能否回答「广告预算是否合理」**：改造后可直达——结论卡 + ACOS 三线对照 + 保本追投空间，让运营立刻知道「还能加投多少 / 该不该停」。

### 3.3 测评费用预算（`ReviewsModule:914` / `ReviewsDashboard:667` / `reviewColumns:403`）

- **成本表达**：样品/物流/服务/平台费已拆分清楚（`calculateReviewBudget:866`），`totalBudget`、`costPerFeedback`、`costPerOrder` 已算出。建议把「单条反馈成本 / 单笔订单成本」做成核心卡。
- **投入与转化关系**：`feedbackRate`（留评率）、`reviewConversionRate`（反馈转化）、`ordersPerSample`（单样转化）已算，但散在表中。建议用「测评漏斗」：样品数 → 反馈数 → 转化订单，直观看转化效率。
- **冷启动回收周期**：`paybackWeeks`（回本周期）、`breakEvenOrders`（回本订单数）、`annualizedRoi` 已算，建议显性展示「投入 X 元，预计 N 周 / M 单回本」。
- **测评风险提示**：`buildReviewSuggestion:584` 已内置**合规红线**（关键词 `刷/操纵/虚假/返现/返款/fake` → 「⚠ 合规风险：涉嫌操纵评论，违反平台政策易封号」）。这是非常有价值的功能，**当前却只是末列灰字**，必须升级为醒目的红色合规警示条（涉及封号风险，优先级最高）。
- **测评 ROI 估算**：`roi`、`netImpact` 已算，结论卡给「值得投入 / 小规模试投 / 不建议」。
- **代码/组件**：`ReviewFunnel`（漏斗）+ `ComplianceAlert`（合规红线，独立强提醒）+ 复用 `DecisionSuggestionCard`；保留已有「按测评类型汇总对比」(`summarizeReviewsByType:1001`)，升级为对比卡。
- **能否回答「测评投入是否值得」**：改造后可直达——ROI 卡 + 回本周期 + 合规红线，避免「为冲评违规导致封号」的致命风险。

### 3.4 清货费用预算（`ClearanceModule:1190` / `ClearanceDashboard:703` / `clearanceColumns:421`）

- **该模块是全系统体验最好的部分**：已有 3 个 Tab（基础设置/SKU 录入/自动预算明细）、渠道筛选 `ChannelFilter:1133`、点击金额看计算来源的 `MetricDetailModal:1886`、单品三渠道明细 `ClearanceProductDetail:1439`。**这套「结论→公式→步骤」的下钻范式建议反向推广到其它三个模块。**
- **核心指标**：滞销库存（总库存）、清货周期、库存占用、净利润、垫资（资金占用）已有（`ClearanceDashboard:708`）。建议补「清货损失（相对原值的亏损额）」「资金回收金额（回款）」「库存释放价值」为显性核心卡——目前 `netProfit`/`advanceAmount` 有，但「损失/回款」口径未单列。
- **供应链/管理层判断**：当前能看损益，但缺「不同清货方案对比」。建议增加方案对比：如「全部走清货商 vs 三渠道均衡 vs 主站内」三套分配比例的净利润/周期/回款并排。
- **红黄绿标签**：`buildSuggestion:217` 已分级（建议执行/可执行/小亏止损/重亏风险），`StatusPill` 已上色，做得较好；建议在看板顶部加「亏损 SKU 数 / 高风险 SKU 数」红色徽标（`summary.lossSkuCount`、`highRiskSkuCount` 已算，`DashboardSummary` 中存在但首页未用）。
- **Tab → 步骤条**：把 3 个 Tab 升级为「1 设置规则 → 2 录入 SKU → 3 查看预测」步骤条；基础设置中三渠道分配占比加「合计 100%」进度条联动（`calculateScenario:402` 已有归一化与 `allocationWarning`，前端再强化）。
- **代码/组件**：`ScenarioCompareTable`（清货方案对比）+ 复用 `DecisionSuggestionCard`；清理死代码 `ClearanceChannels:1783`。
- **能否回答「清货损失是否可控」**：当前**基本能**（明细很强）。补「清货损失 / 回款金额」显性卡 + 方案对比后，供应链与管理层可直接据此拍清货策略。

---

## 4. 界面结构重构建议

### 4.1 现状 vs 目标

当前每个模块是「看板 → 宽录入表 → 宽结果表」的**横向数据表范式**，SKU 是表里的一行，没有「单个预算对象」的聚焦视图（除清货模块的 `ClearanceProductDetail` 外）。

建议引入**「批量录入 + 单对象决策」双视图**：批量表用于快速录入/总览，点击任一行进入「预算对象决策视图」（输入区 / 自动计算区 / 结果分析区 / 系统建议区四分区）。这正是清货模块 `MetricDetailModal` + `ClearanceProductDetail` 已验证的范式，向全模块推广。

### 4.2 推荐页面结构（单预算对象决策视图）

```mermaid
flowchart TB
    Header["顶部：预算对象信息<br/>产品名 / SKU / 站点 / 平台 / 类目 / 币种 / 版本 / 创建人 / 状态"]
    subgraph body [主体三栏]
      direction LR
      Input["左：输入区<br/>基础/售价/销量/成本<br/>广告/测评/清货参数<br/>(高级参数折叠)"]
      Calc["中：自动计算区<br/>平台费/物流/广告费<br/>测评费/清货成本<br/>总成本/利润测算"]
      Result["右：结果分析区<br/>毛利率/净利率/ROI<br/>盈亏金额/盈亏平衡点<br/>资金回收/风险等级"]
    end
    Decision["底部高亮：系统建议区<br/>建议上架/谨慎/不建议 + 关键原因 + 风险说明 + 优化动作"]
    Header --> body --> Decision
```

### 4.3 当前代码对该结构的支持度

- **数据层已支持**：`ProductBudgetResult` / `AdBudgetResult` / `ReviewBudgetResult` / `SkuResult`（`types.ts`）已包含输入、各项费用、结果指标、`suggestion`、`riskLevel`，**四分区所需数据基本齐全，无需改后端**。
- **顶部对象信息需补字段**：当前 `ProductBudgetInput` 有 SKU/ASIN/商品/类目/站点，但**缺平台、币种、预算版本、创建人、状态**（`types.ts:128`）。这是少量字段扩展，属于二期可选。
- **结构需新增组件**：当前无「四分区单对象视图」容器，需要新增页面级组件（见第 8 节 `BudgetObjectView`）。
- **路由/状态**：当前用 `activePage` 单状态切换（`App.tsx:2226`）+ 模块内 `useState`，没有 SKU 级路由。引入单对象视图时建议加 `activeRecordId` 局部状态即可，无需引入路由库。

结论：**当前架构可支持该结构，主要是「前端组装」工作（新增容器组件 + 复用已有数据/计算），不需要重写计算口径或数据库。**

---

## 5. 视觉设计优化建议

> 好消息：`src/styles.css` 的 `:root` 已经建立了规范的设计 token（`--color-primary:#17324d`、`--color-accent:#0f766e`、`--color-warning:#b45309`、`--color-danger:#b91c1c`、`--radius-card:12px` 等）。改版应**基于现有 token 体系扩展**，而非另起炉灶。

1. **整体风格**：从「白底卡片 + 浅边框堆叠」转向「分层留白 + 轻阴影」。用背景色与间距区分层级，减少「每块都有同强度边框」的噪音。
2. **颜色体系**：沿用现有主色（深蓝灰 `--color-primary`）+ 强调青绿（`--color-accent`）；补充语义色 token：`--color-success`（盈利/安全）、`--color-warning`（关注）、`--color-danger`（亏损/高风险）、`--color-info`（中性/系统计算）。
3. **卡片设计**：建立三档卡片层级——决策卡（强，带左侧色条 + 阴影）、KPI 卡（中）、明细卡（弱，仅背景区分）。
4. **表格设计**：数字列右对齐、文本列左对齐（部分已通过 `num-col` 实现）；关键列固定（`sticky-result-col` 已有）；斑马纹 + hover 高亮行；表头分组色带。
5. **表单设计**：分组卡片 + 字段标签上对齐；必填用色点；输入框内联 `$`/`%` 角标；focus/错误/警告三态。
6. **按钮设计**：主操作（保存）唯一最高优先级；危险操作（删除/重置）用 `--color-danger` 描边而非填充；次操作弱化。当前「重置样例」与「保存/导出」同排同权重（`App.tsx:2410`），应降权。
7. **图标使用**：已用 `lucide-react`，统一尺寸（16/18）与描边；为纯图标按钮补 `aria-label`（部分已补）。
8. **字体层级**：建立 4 级层级（页面标题 / 区块标题 / KPI 数值 / 正文说明）；KPI 数值用更大字号 + 等宽数字（`font-variant-numeric: tabular-nums`）。
9. **页面间距**：核心区块间距加大（如 20→24），卡片内边距统一；桌面端更舒展，避免卡片紧贴。
10. **状态标签**：`StatusPill`（健康/关注/高风险）已具雏形，补图标（✓ / ! / ✕）增强可读性。
11. **风险标签**：把 `buildXxxSuggestion` 里的离散风险（毛利率偏低、ACOS 超保本、合规风险、库存占用过高）做成统一 `RiskTag` 小标签集合，挂在结论卡上。
12. **指标卡片**：`MetricTile` 升级为支持「主值 + 副值 + 趋势/对比 + 语义色 + 说明」。

**颜色—语义映射（全系统统一）**：

| 颜色 | 语义 | 适用指标举例 |
|---|---|---|
| 绿色 `--color-success` | 盈利 / 安全 / 优秀 | 净利润>0、毛利率安全、ROI 高、ACOS<保本、测评 ROI>0 |
| 黄色 `--color-warning` | 偏低 / 谨慎 / 需关注 | 净利率偏低、预算消耗>100%、留评率<10%、清货小亏 |
| 红色 `--color-danger` | 亏损 / 高风险 / 不建议 | 净利润<0、ACOS 超保本、合规风险、清货重亏、无法回本 |
| 蓝色 `--color-info` | 中性 / 系统计算 / 辅助 | 汇率、保本售价/建议售价、CPM、系统口径说明 |

---

## 6. 交互体验优化建议

| # | 能力 | 放置位置（页面/字段/组件） | 现状与建议 |
|---|---|---|---|
| 1 | 默认值 | 录入表新行（`createEmptyProduct/Ad/Review/Sku`） | 已有合理默认（佣金 15%、支付 3%、退货 8% 等）。建议「站点/类目模板」一键带入整套费率 |
| 2 | 自动计算 | 录入区即时回显 | `calculateWorkspace` 已在 `mutate` 时实时重算（`App.tsx:2246`）。建议录入行内联回显单件净利/净利率 |
| 3 | 字段联动 | 清货基础设置三渠道占比（`App.tsx:1277`） | 已有归一化，建议加「合计 100%」进度条联动与提示 |
| 4 | 必填校验 | `EditableTable` 输入框（`App.tsx:333`） | 当前无必填标识。建议 SKU/售价/采购价等必填高亮 + 空值提示 |
| 5 | 异常值提示 | 录入行 | 建议对越界值（售价≤成本、退货率>50%、ACOS>100%）行内黄/红描边提醒 |
| 6 | 公式说明 | `MetricDetailModal`（清货已有） | 清货的「点击金额看公式」体验很好，推广到选品/广告/测评结果单元格 |
| 7 | 字段 Tooltip | `MetricTile:226`、表头 `th:307` | 当前仅原生 `title`。统一 `FormulaTooltip`（口径+公式+示例，跨端可用） |
| 8 | 风险提醒 | 结论卡 / `RiskTag` | 把 `buildXxxSuggestion` 的离散风险标签化、上色、置顶 |
| 9 | 保存模板 | 顶栏 / 录入区 | 新增：保存当前费率为「站点/类目模板」 |
| 10 | 复制预算方案 | 方案管理（`scenario-strip:2425`） | 现有新建是空白；建议加「复制当前方案为副本」 |
| 11 | 多版本对比 | 新增「方案对比」入口 | 现有多方案仅能切换（`handleSwitchPlan:2261`），不能并排对比。建议 `ScenarioCompareTable` |
| 12 | 导入历史数据 | 录入区（已支持粘贴） | `EditableTable` 已支持 Excel 粘贴（`handlePaste:274`）。建议补「按 SKU 导入历史费率」 |
| 13 | 导出 Excel | 顶栏（`App.tsx:2414`）、清货（`:1246`） | 已有，保留 |
| 14 | 导出 PDF | 顶栏 | 新增：导出决策摘要 PDF（含结论卡 + 核心 KPI + 图） |
| 15 | 一键生成经营结论 | 首页 / 每模块结论卡 | 新增：聚合 `suggestion`+`riskLevel`+关键原因，生成「建议上架/谨慎/不建议」结论 |
| 16 | 一键生成汇报摘要 | 首页决策仪表盘 | 新增：生成管理层视图（净利润、风险清单、上架建议清单、Top 风险原因） |

---

## 7. 指标与结果呈现建议

> 「展示方式」与「是否突出」用于指导 UI；「公式说明」标记需挂 `FormulaTooltip`。所有指标当前均已在 `calculations.ts` 计算，无需补算法。

| 指标 | 所属模块 | 业务含义 | 展示方式 | 颜色规则 | 重点突出 | 需公式说明 |
|---|---|---|---|---|---|---|
| 预期售价 sellingPrice | 选品 | 单件定价（美元） | 录入 + 与保本/建议售价并排卡 | 蓝（中性） | 是 | 否 |
| 采购成本 purchaseUnitCost | 选品 | 单件采购（美元） | 录入 + 成本瀑布 | 中性 | 否 | 否 |
| 头程费用 firstLegUnitCost | 选品/清货 | 单件头程物流 | 成本结构图 | 中性 | 否 | 否 |
| 平台佣金 platformFee | 选品/清货 | 平台抽佣 | 费用占比图 | 中性 | 否 | 是 |
| FBA/配送费 fulfillmentFee | 选品/清货 | 履约费 | 费用占比图 | 中性 | 否 | 否 |
| 毛利率 grossMarginRate | 选品 | 运营费前商品利润率 | 核心 KPI 卡 | ≥20%绿/10~20%黄/<10%红 | 是 | 是 |
| 净利率 profitRate | 选品/广告/清货 | 最终利润率 | 核心 KPI 卡 | >0绿/临界黄/<0红 | 是 | 是 |
| 盈亏平衡点 breakEvenPrice/breakEvenUnits | 选品 | 保本售价/保本销量 | 安全边界卡 + 保本图 | 蓝（中性基准） | 是 | 是 |
| 最高采购价 maxPurchaseCost | 选品 | 采购成本安全上限 | 安全边界卡 | 蓝 | 是 | 是 |
| 建议售价 suggestedPrice | 选品 | 达目标净利率的定价 | 安全边界卡 | 蓝 | 是 | 是 |
| ROI roi | 选品 | 投入回报率 | 核心 KPI 卡 | ≥30%绿/0~30%黄/<0红 | 是 | 是 |
| 资金回收/回报 returnOnCapital | 选品/清货 | 单批资金回报 | KPI 卡 | >0绿/<0红 | 否 | 是 |
| 广告预算 plannedBudget/actualSpend | 广告 | 计划/实际花费 | 预算消耗条 | 消耗>100%红 | 是 | 否 |
| ACOS acos | 广告 | 广告销售成本比 | ACOS 仪表（对比保本/目标） | <保本绿/超目标黄/超保本红 | 是 | 是 |
| TACOS tacos | 广告 | 广告对整体拖累 | KPI 卡 | 越低越好（中性/黄） | 是 | 是 |
| CPC realCpc/cpc | 广告 | 单次点击成本 | 表格列 | 中性 | 否 | 否 |
| CVR conversionRate | 广告 | 点击转化率 | 表格列 + 漏斗 | 偏低黄 | 否 | 是 |
| 广告订单占比 adSalesRatio | 广告 | 广告依赖度 | KPI 卡 | >80%黄（依赖过高） | 是 | 是 |
| 自然订单占比 naturalSalesRatio | 广告 | 自然流量占比 | KPI 卡 | 越高越好 | 否 | 否 |
| 测评总成本 totalBudget | 测评 | 总投入 | 核心 KPI 卡 | 黄（投入） | 是 | 否 |
| 测评 ROI roi/netImpact | 测评 | 投入产出 | 核心 KPI 卡 | >0绿/<0红 | 是 | 是 |
| 清货折扣（隐含价差） | 清货 | 清货价 vs 原价折让 | 明细 | 中性 | 否 | 是 |
| 清货损失 | 清货 | 相对原值亏损额 | 核心 KPI 卡（建议新增显性口径） | <0红 | 是 | 是 |
| 资金回收金额 | 清货 | 清货回款 | 核心 KPI 卡（建议显性） | 蓝/绿 | 是 | 是 |
| 库存占用成本 advanceAmount/垫资 | 清货 | 资金占用/垫资 | KPI 卡 | 黄（占用） | 是 | 是 |
| 综合风险等级 riskLevel | 全部 | 健康/关注/高风险 | `StatusPill` + 结论卡色条 | 绿/黄/红 | 是 | 否 |
| 系统建议结论 suggestion | 全部 | 建议上架/谨慎/不建议 等 | `DecisionSuggestionCard` | 随 riskLevel | 是 | 否 |

---

## 8. 前端代码与组件结构优化建议

### 8.1 现状诊断（对照常见问题）

| 问题 | 是否存在 | 证据 |
|---|---|---|
| 页面文件过大、逻辑集中 | 是（严重） | `src/App.tsx` 2488 行，含全部页面/表格/弹窗/看板/导航 |
| 表单字段未组件化 | 部分 | 有通用 `EditableTable:259`，但字段配置（`productColumns` 等）平铺、无分组抽象 |
| 指标卡无公共组件 | 否（已有） | `MetricTile:214` 已复用，但能力偏弱（无副值/趋势/对比） |
| 公式逻辑散落页面 | 否（良好） | 计算集中在 `calculations.ts`，页面只展示——这是优点，应保持 |
| 风险判断逻辑无统一封装 | 是 | `buildSuggestion`/`buildProductSuggestion` 等在 `calculations.ts`，但前端又重复了一份 `evaluateClearanceSuggestion:1078` |
| 常量/枚举/费率未统一维护 | 是 | `chartColors:115`、`channelTone:1039`、`riskLabel:127`、各 `createEmptyXxx` 默认值分散 |
| 图表组件缺复用 | 部分 | `ModuleDashboardShell:724` 复用了双图，但图表类型单一、未抽独立图表组件 |
| 表单校验规则不统一 | 是 | 几乎无显式校验，仅 `min={0}` |
| 页面状态管理不清晰 | 中 | `App` 顶层 `useState` + `mutate` 全量重算（`:2246`），模块内零散 `useState`，可接受但缺分层 |
| 命名/目录/可维护性 | 是 | 无 `components/`、`hooks/`、`constants/` 目录，全在 `App.tsx` |
| 死代码 | 是 | `ClearanceChannels:1783` 未被使用 |

### 8.2 推荐组件/目录拆分（结合现有命名，渐进式迁移）

```text
src/
  components/
    metrics/  MetricTile.tsx(增强)  ProfitResultCards.tsx  KpiHeroCard.tsx
    decision/ DecisionSuggestionCard.tsx  RiskTag.tsx  ComplianceAlert.tsx
    tables/   EditableTable.tsx  ResultTable.tsx  ScenarioCompareTable.tsx
    form/     BudgetInputForm.tsx  CostSection.tsx  FieldGroup.tsx  NumberField.tsx
    charts/   ProfitWaterfall.tsx  BreakEvenChart.tsx  AcosGauge.tsx  ReviewFunnel.tsx
    feedback/ Toast.tsx  ConfirmDialog.tsx  PromptDialog.tsx  FormulaTooltip.tsx
    layout/   AppHeader.tsx  SidebarNav.tsx  ScenarioStrip.tsx  BudgetObjectView.tsx
  hooks/
    useBudgetCalculator.ts   // 封装 calculateWorkspace + mutate
    useRiskEvaluator.ts      // 统一风险/建议（复用 calculations.ts，消除前端重复）
    useToast.ts  usePlans.ts
  constants/
    budgetConstants.ts       // 默认费率、站点/类目/平台模板、阈值
    chartTheme.ts            // chartColors / channelTone / 语义色
  lib/
    calculations.ts          // 保持单一计算来源
    budgetFormulaUtils.ts    // 公式文案与口径（供 FormulaTooltip 复用）
```

迁移原则：**先平移后优化**——先把 `App.tsx` 中现有组件按上表迁出（行为不变），再逐个增强，避免「计算 + 交互 + 视觉」同时改动导致回归难排查。每步用 `npm run build`（`tsc --noEmit && vite build`）守护。

### 8.3 关键收敛点

- **风险/建议单一来源**：把 `evaluateClearanceSuggestion`（前端）与 `buildSuggestion`（后端）合并到 `calculations.ts` 导出，前端 `useRiskEvaluator` 复用，杜绝口径漂移。
- **常量集中**：默认费率、站点/类目/平台费率模板、风险阈值统一进 `constants/budgetConstants.ts`，为「模板带入」打基础。
- **删除死代码** `ClearanceChannels:1783` 或重构为通用 `LineItemStatement` 复用到四模块明细。

---

## 9. 最终改版方向（三阶段路线）

### 9.1 第一阶段：快速优化（不大改结构，1~2 周可见效）

目标：快速提升可读性与决策力，**0 改算法、0 改后端**。

- **优先改字段名称/提示**：为「退货损耗率、单位边际贡献、保本追投空间、年化资金回报、保本 ACOS、资金回报率」加业务别名 + `FormulaTooltip`（先用现有 `th-hint` 升级）。
- **优先调布局**：每模块 `metric-grid` 分主次，突出 3~4 个核心 KPI；结果表默认隐藏二级列。
- **优先突出指标**：选品（净利率/ROI/净利润/保本售价）、广告（ACOS vs 保本/预算消耗/广告后利润）、测评（总预算/单条反馈成本/ROI）、清货（净利润/周期/垫资/亏损 SKU 数）。
- **优先增加提示**：抽 `DecisionSuggestionCard`，把已有 `suggestion`+`riskLevel` 提到看板下方并上色；测评合规红线升级为强警示。
- **涉及文件**：主要 `src/App.tsx`（看板与结果表渲染）、`src/styles.css`（KPI/结论卡样式）。
- **价值**：把「藏在末列的结论」变成「一眼可见的决策」，立竿见影。

### 9.2 第二阶段：体验升级（普通表单 → 预算测算工具）

目标：把录入与结果做成结构化、可对比的测算工具。

- **字段分组方案**：录入表按 基础/售价销量/成本/平台费率/目标 五组，高阶字段进「高级参数」折叠（`FieldGroup` 组件）。
- **卡片式布局方案**：引入「单预算对象决策视图」`BudgetObjectView`（第 4 节四分区），点击行进入。
- **自动计算优化**：录入行内联回显单件净利/净利率；异常值行内提醒；清货三渠道占比进度条联动。
- **指标展示优化**：新增 `BreakEvenChart`（保本图）、`ProfitWaterfall`（利润瀑布）、`AcosGauge`（广告仪表）、`ReviewFunnel`（测评漏斗）。
- **风险标签方案**：统一 `RiskTag` 标签集（毛利率偏低/ACOS 超保本/合规风险/库存占用过高/无法回本…），挂在结论卡。
- **多方案对比方案**：`ScenarioCompareTable` 支持多方案并排（净利润/ROI/风险）+ 复制方案（弥补现有仅能切换不能对比、仅能新建空白）。
- **交互一致性**：原生 `window.confirm/prompt`（`App.tsx:2259/2278/2295/2313`）替换为 `ConfirmDialog/PromptDialog` + `Toast`。

### 9.3 第三阶段：经营决策化升级（→ 经营预算与决策系统）

目标：从测算工具升级为「能拍板、能汇报」的经营决策系统。

- **经营决策仪表盘**（升级 `WorkspaceDashboard:442`）：合计净利润、总资金投入、风险清单（可点击下钻到具体 SKU）、建议上架清单、Top 风险原因。
- **预算汇总页**：跨四模块的资金投入与产出全景（现有 `summary` 已聚合，扩展为页面）。
- **利润模拟页**：售价/采购价/广告费率敏感性模拟（基于已有 `calculateProductBudget` 重复试算），输出「售价每 +$1 → 净利率 +x%」。
- **费用结构分析页**：全局费用占比与异常费用项识别（瀑布 + 占比）。
- **结论型输出**：产品上架建议、广告预算建议、测评投入建议、清货策略建议（聚合已有 `suggestion`），并提供**一键经营结论 + 汇报摘要 + PDF 导出**。
- **管理层汇报视图**：一页式「能不能做 / 在什么价能盈利 / 风险在哪 / 建议动作」，支持导出。

---

## 10. 落地优先级总览（供排期）

```mermaid
flowchart LR
    subgraph P0 [P0 第一阶段 快速优化]
      A1["决策结论卡 DecisionSuggestionCard"]
      A2["结果表降噪 + 核心列"]
      A3["KPI 分主次"]
      A4["字段别名 + FormulaTooltip"]
      A5["测评合规红线强提醒"]
    end
    subgraph P1 [P1 第二阶段 体验升级]
      B1["字段分组 + 高级折叠"]
      B2["单对象决策视图 BudgetObjectView"]
      B3["保本/瀑布/ACOS/漏斗 图表"]
      B4["方案对比 + 复制 + 模板"]
      B5["Toast/ConfirmDialog 替换原生弹窗"]
    end
    subgraph P2 [P2 第三阶段 决策化]
      C1["经营决策仪表盘"]
      C2["利润模拟 / 费用结构分析"]
      C3["一键经营结论 + 汇报摘要 + PDF"]
      C4["组件化拆分 + 风险逻辑收敛"]
    end
    P0 --> P1 --> P2
```

**一句话总纲**：本系统的算法与口径已是「决策级」，差距全在表达层。第一阶段用最小改动把已有结论显性化（结论卡 + 降噪 + 分主次 + 字段可懂），即可把它从「数据录入表」拉升为「预算决策工具」；二、三阶段再补对比、模拟、汇报与组件化，最终成为「跨境电商经营预算与决策系统」。

---

### 附：本次评审引用的关键代码位置

- 入口与状态：`src/App.tsx` `App:2224`、`mutate:2246`、`topbar:2397`、`scenario-strip:2425`
- 通用组件：`MetricTile:214`、`StatusPill:236`、`EditableTable:259`、`ResultTable:1725`、`ModuleDashboardShell:724`、`NumberField:1687`
- 模块页：`ProductModule:805`、`AdsModule:860`、`ReviewsModule:914`、`ClearanceModule:1190`、`WorkspaceDashboard:442`
- 清货下钻范式：`ClearanceProductDetail:1439`、`MetricDetailModal:1886`、`ChannelFilter:1133`、`buildClearanceView:1092`
- 计算与结论：`src/lib/calculations.ts` `calculateProductBudget:665`、`calculateAdBudget:789`、`calculateReviewBudget:866`、`calculateSku:252`、`buildProductSuggestion:545`、`buildAdSuggestion:563`、`buildReviewSuggestion:584`、`buildSuggestion:217`
- 字段配置：`productColumns:360`、`adColumns:384`、`reviewColumns:403`、`clearanceColumns:421`
- 待清理：死代码 `ClearanceChannels:1783`；原生弹窗 `App.tsx:2259/2278/2295/2313`
- 设计 token：`src/styles.css` `:root:1`

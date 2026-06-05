import {
  AlertTriangle,
  Archive,
  BarChart3,
  ChevronDown,
  Download,
  FilePlus2,
  FileSpreadsheet,
  Filter,
  Lightbulb,
  Megaphone,
  PackageSearch,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Star,
  Trash2,
  X
} from "lucide-react";
import { Fragment, useEffect, useRef, useState } from "react";
import type { ClipboardEvent, ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import {
  calculateWorkspace,
  createEmptyAd,
  createEmptyProduct,
  createEmptyReview,
  createEmptySku
} from "./lib/calculations";
import type {
  AdBudgetInput,
  AdBudgetResult,
  BudgetWorkspace,
  ChannelResult,
  ClearanceAssumptions,
  ClearanceChannelKey,
  ClearanceSkuInput,
  PlanMeta,
  ProductBudgetInput,
  ProductBudgetResult,
  ReviewBudgetInput,
  ReviewBudgetResult,
  RiskLevel,
  SkuResult,
  WorkspaceCalculation,
  WorkspaceResponse
} from "./types";

type ModuleKey = "products" | "ads" | "reviews" | "clearance";
type PageKey = "overview" | ModuleKey;
type FieldKind = "text" | "number" | "percent" | "checkbox";

interface Column<T> {
  key: keyof T;
  label: string;
  kind: FieldKind;
  width?: string;
  step?: number;
  hint?: string;
}

const moduleMeta: Record<ModuleKey, { label: string; short: string; icon: typeof PackageSearch; description: string }> = {
  products: {
    label: "选品利润预算",
    short: "选品预算",
    icon: PackageSearch,
    description: "上架前测算售价、成本、平台费、广告成本和 ROI"
  },
  ads: {
    label: "广告费用预算",
    short: "广告跟踪",
    icon: Megaphone,
    description: "跟踪预算消耗、ACOS、TACOS、广告后利润"
  },
  reviews: {
    label: "测评费用预算",
    short: "测评预算",
    icon: Star,
    description: "测算样品、物流、服务费、反馈成本和转化回收"
  },
  clearance: {
    label: "清货费用预算",
    short: "清货预算",
    icon: Archive,
    description: "按站内广告、站外推广、清货商拆分预测清仓损益"
  }
};

const navigationMeta: Record<PageKey, { label: string; short: string; icon: typeof PackageSearch; description: string }> = {
  overview: {
    label: "首页看板",
    short: "总览",
    icon: BarChart3,
    description: "四个费用预算模块统一汇总"
  },
  ...moduleMeta
};

const currency = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", maximumFractionDigits: 0 });
const decimalCurrency = new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", minimumFractionDigits: 2, maximumFractionDigits: 2 });
const integer = new Intl.NumberFormat("zh-CN", { maximumFractionDigits: 0 });
const chartColors = ["#0f766e", "#f59e0b", "#2563eb", "#dc2626", "#7c3aed"];

const percent = (value: number) => `${(value * 100).toFixed(1)}%`;

const truncateLabel = (value: string, max = 8) => (value && value.length > max ? `${value.slice(0, max)}…` : value);

const hasChartData = (data: Array<{ value: number }>) => data.some((item) => Math.abs(item.value) > 0);

function ChartEmpty({ text = "暂无数据，请先在下方表格录入" }: { text?: string }) {
  return <div className="chart-empty">{text}</div>;
}

const riskLabel: Record<RiskLevel, string> = {
  good: "健康",
  watch: "关注",
  bad: "高风险"
};

const api = {
  async getWorkspace() {
    const response = await fetch("/api/workspace");
    if (!response.ok) throw new Error("读取预算方案失败");
    return (await response.json()) as WorkspaceResponse;
  },
  async switchPlan(id: string) {
    const response = await fetch(`/api/workspace/${id}`);
    if (!response.ok) throw new Error("切换方案失败");
    return (await response.json()) as WorkspaceResponse;
  },
  async saveWorkspace(workspace: BudgetWorkspace) {
    const response = await fetch("/api/workspace", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(workspace)
    });
    if (!response.ok) throw new Error("保存失败");
    return (await response.json()) as WorkspaceResponse;
  },
  async createPlan(name: string) {
    const response = await fetch("/api/plans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name })
    });
    if (!response.ok) throw new Error("新增方案失败");
    return (await response.json()) as WorkspaceResponse;
  },
  async renamePlan(id: string, name: string) {
    const response = await fetch(`/api/plans/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name })
    });
    if (!response.ok) throw new Error("重命名失败");
    return (await response.json()) as WorkspaceResponse;
  },
  async deletePlan(id: string) {
    const response = await fetch(`/api/plans/${id}`, { method: "DELETE" });
    if (!response.ok) throw new Error("删除方案失败");
    return (await response.json()) as WorkspaceResponse;
  },
  async resetWorkspace() {
    const response = await fetch("/api/workspace/reset", { method: "POST" });
    if (!response.ok) throw new Error("重置失败");
    return (await response.json()) as WorkspaceResponse;
  }
};

const valueForInput = (value: unknown, kind: FieldKind) => {
  if (kind === "percent") return Math.round(Number(value || 0) * 10000) / 100;
  return value ?? "";
};

const parseInput = (value: string, kind: FieldKind) => {
  if (kind === "text") return value;
  if (kind === "percent") return Number(value) / 100;
  return Number(value);
};

const cleanNumeric = (value: string) => {
  const num = Number(value.replace(/[¥$,\s%]/g, ""));
  return Number.isFinite(num) ? num : 0;
};

const coercePasted = (value: string, kind: FieldKind): string | number | boolean => {
  const trimmed = value.trim();
  if (kind === "text") return trimmed;
  if (kind === "checkbox") return /^(1|true|y|yes|t|是|✓|√)$/i.test(trimmed);
  if (kind === "percent") return cleanNumeric(trimmed) / 100;
  return cleanNumeric(trimmed);
};

const parseClipboardGrid = (text: string): string[][] => {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return lines.map((line) => line.split("\t"));
};

// 字段口径提示：hover / 键盘聚焦均可展开公式说明气泡（替代仅 PC 端可用的原生 title）。
function FormulaTooltip({ text }: { text: string }) {
  return (
    <span className="formula-hint" tabIndex={0} role="note" aria-label={text}>
      ?<span className="formula-tip" role="tooltip">{text}</span>
    </span>
  );
}

function MetricTile({
  label,
  value,
  tone = "neutral",
  hint,
  hero = false,
  sub
}: {
  label: string;
  value: string;
  tone?: "neutral" | RiskLevel | "watch";
  hint?: string;
  hero?: boolean;
  sub?: string;
}) {
  return (
    <div className={`metric-tile metric-${tone}${hero ? " hero" : ""}`}>
      <span>
        {label}
        {hint ? <FormulaTooltip text={hint} /> : null}
      </span>
      <strong>{value}</strong>
      {sub ? <span className="metric-sub">{sub}</span> : null}
    </div>
  );
}

function StatusPill({ riskLevel }: { riskLevel: RiskLevel }) {
  return <span className={`status-pill status-${riskLevel}`}>{riskLabel[riskLevel]}</span>;
}

interface DecisionItem {
  name: string;
  riskLevel: RiskLevel;
  suggestion: string;
}

// 决策结论卡：把各行已有的 suggestion + riskLevel 聚合成「一眼可见」的经营建议，
// 顶部给整体结论与红黄绿计数，下方优先列出需要关注/高风险的条目及其建议动作。
function DecisionSuggestionCard({
  title,
  items,
  goodLabel = "健康",
  watchLabel = "关注",
  badLabel = "高风险"
}: {
  title: string;
  items: DecisionItem[];
  goodLabel?: string;
  watchLabel?: string;
  badLabel?: string;
}) {
  if (items.length === 0) {
    return (
      <div className="decision-card">
        <div className="decision-top">
          <span className="decision-title">
            <Lightbulb size={16} />
            {title}
          </span>
        </div>
        <p className="decision-empty">暂无可分析的数据，请先在下方表格录入。</p>
      </div>
    );
  }

  const good = items.filter((item) => item.riskLevel === "good").length;
  const watch = items.filter((item) => item.riskLevel === "watch").length;
  const bad = items.filter((item) => item.riskLevel === "bad").length;
  const tone: RiskLevel = bad > 0 ? "bad" : watch > 0 ? "watch" : "good";
  const verdict =
    bad > 0
      ? `需重点关注 ${bad} 项`
      : watch > 0
        ? `整体可行，${watch} 项需谨慎`
        : "整体健康，可推进";
  const focus = [
    ...items.filter((item) => item.riskLevel === "bad"),
    ...items.filter((item) => item.riskLevel === "watch")
  ];
  const shown = focus.slice(0, 6);

  return (
    <div className={`decision-card tone-${tone}`}>
      <div className="decision-top">
        <span className="decision-title">
          <Lightbulb size={16} />
          {title}
        </span>
        <span className="decision-verdict">{verdict}</span>
      </div>
      <div className="decision-counts">
        <span className="decision-chip good">{goodLabel} {good}</span>
        <span className="decision-chip watch">{watchLabel} {watch}</span>
        <span className="decision-chip bad">{badLabel} {bad}</span>
      </div>
      {shown.length > 0 ? (
        <div className="decision-list">
          {shown.map((item, index) => (
            <div key={index} className="decision-item">
              <StatusPill riskLevel={item.riskLevel} />
              <span className="di-name" title={item.name}>{item.name || "未命名"}</span>
              <span className="di-reason">{item.suggestion}</span>
            </div>
          ))}
          {focus.length > shown.length ? (
            <p className="decision-more">还有 {focus.length - shown.length} 项需关注，可在下方明细查看</p>
          ) : null}
        </div>
      ) : (
        <p className="decision-empty">全部条目均为健康状态，可按计划推进。</p>
      )}
    </div>
  );
}

// 合规红线强提醒：测评建议中若命中操纵评论等违规关键词（buildReviewSuggestion 已识别），置顶强警示。
function ComplianceAlert({ items }: { items: Array<{ name: string; suggestion: string }> }) {
  if (items.length === 0) return null;
  return (
    <div className="compliance-alert">
      <ShieldAlert className="ca-icon" size={18} />
      <div>
        <strong>合规风险提醒：{items.length} 个测评项目可能违反平台政策，存在封号风险</strong>
        <ul className="ca-list">
          {items.map((item, index) => (
            <li key={index}>{item.name || "未命名"}：{item.suggestion}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const inputColumnClass = (kind: FieldKind, index: number) => {
  const classes: string[] = [];
  if (index < 3) classes.push(`sticky-input-col sticky-input-col-${index + 1}`);
  if (kind === "number" || kind === "percent") classes.push("num-col");
  if (kind === "checkbox") classes.push("check-col");
  return classes.join(" ");
};

const resultColumnClass = (header: string, stickyProduct = true) => {
  const classes: string[] = [];
  if (header === "状态") classes.push("sticky-result-col sticky-result-status");
  if (header === "SKU")
    classes.push(stickyProduct ? "sticky-result-col sticky-result-sku" : "sticky-result-col sticky-result-sku sticky-result-edge");
  if (header === "商品") classes.push(stickyProduct ? "sticky-result-col sticky-result-product" : "result-product-col");
  if (header === "建议") classes.push("result-suggest-col");
  if (!["状态", "SKU", "ASIN", "商品", "类型", "周期", "建议", "渠道", "计算过程", "步骤", "项目", "单价 / 费率"].includes(header)) {
    classes.push("num-col");
  }
  return classes.join(" ");
};

function EditableTable<T extends { id: string }>({
  rows,
  columns,
  onUpdate,
  onRemove,
  createRow,
  onRowsChange
}: {
  rows: T[];
  columns: Array<Column<T>>;
  onUpdate: (id: string, key: keyof T, value: string | number | boolean) => void;
  onRemove: (id: string) => void;
  createRow?: () => T;
  onRowsChange?: (rows: T[]) => void;
}) {
  const handlePaste = (event: ClipboardEvent<HTMLInputElement>, rowIndex: number, colIndex: number) => {
    if (!createRow || !onRowsChange) return;
    const text = event.clipboardData.getData("text");
    if (!text) return;
    const grid = parseClipboardGrid(text);
    if (grid.length === 1 && grid[0].length === 1) return; // 单格普通粘贴，走默认行为

    event.preventDefault();
    const next = rows.map((row) => ({ ...row }));
    grid.forEach((cells, r) => {
      const targetRow = rowIndex + r;
      while (targetRow >= next.length) next.push(createRow());
      cells.forEach((cell, c) => {
        const targetCol = colIndex + c;
        if (targetCol >= columns.length) return;
        const column = columns[targetCol];
        next[targetRow] = { ...next[targetRow], [column.key]: coercePasted(cell, column.kind) };
      });
    });
    onRowsChange(next);
  };

  return (
    <div className="table-scroll">
      <table className="input-table">
        <thead>
          <tr>
            {columns.map((column, colIndex) => (
              <th
                key={String(column.key)}
                className={inputColumnClass(column.kind, colIndex)}
                style={{ minWidth: column.width || "110px" }}
                title={column.hint}
              >
                {column.label}
                {column.hint ? <span className="th-hint">?</span> : null}
              </th>
            ))}
            <th className="action-col sticky-action-col">操作</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={row.id}>
              {columns.map((column, colIndex) => {
                const raw = row[column.key];
                if (column.kind === "checkbox") {
                  return (
                    <td key={String(column.key)} className={inputColumnClass(column.kind, colIndex)}>
                      <input
                        type="checkbox"
                        aria-label={column.label}
                        checked={Boolean(raw)}
                        onChange={(event) => onUpdate(row.id, column.key, event.target.checked)}
                      />
                    </td>
                  );
                }

                return (
                  <td key={String(column.key)} className={inputColumnClass(column.kind, colIndex)}>
                    <input
                      type={column.kind === "text" ? "text" : "number"}
                      aria-label={column.label}
                      value={valueForInput(raw, column.kind) as string | number}
                      min={column.kind === "number" || column.kind === "percent" ? 0 : undefined}
                      step={column.kind === "percent" ? 0.1 : column.step ?? 0.01}
                      onChange={(event) => onUpdate(row.id, column.key, parseInput(event.target.value, column.kind))}
                      onPaste={(event) => handlePaste(event, rowIndex, colIndex)}
                    />
                  </td>
                );
              })}
              <td className="action-col sticky-action-col">
                <button className="icon-button danger" type="button" title="删除" aria-label="删除当前行" onClick={() => onRemove(row.id)}>
                  <Trash2 size={15} />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const productColumns: Array<Column<ProductBudgetInput>> = [
  { key: "sku", label: "SKU", kind: "text", width: "120px", hint: "库存量单位/卖家自编货号" },
  { key: "asin", label: "ASIN", kind: "text", width: "130px", hint: "亚马逊商品编码" },
  { key: "productName", label: "商品名称", kind: "text", width: "170px" },
  { key: "category", label: "类目", kind: "text", width: "110px" },
  { key: "targetMarket", label: "站点", kind: "text", width: "80px", hint: "目标销售市场，如 US/UK/DE" },
  { key: "expectedUnits", label: "预估销量", kind: "number", width: "92px", step: 1, hint: "本批次预计销售件数" },
  { key: "sellingPrice", label: "售价 $", kind: "number", width: "92px", hint: "单件含税前售价（美元）" },
  { key: "purchaseUnitCost", label: "采购成本 $", kind: "number", width: "100px", hint: "单件采购/制造成本（美元）" },
  { key: "firstLegUnitCost", label: "头程运费 $", kind: "number", width: "100px", hint: "单件头程物流成本（美元）" },
  { key: "fulfillmentFee", label: "配送费 $", kind: "number", width: "96px", hint: "单件 FBA/配送费（美元）" },
  { key: "storageFee", label: "仓储费 $", kind: "number", width: "96px", hint: "单件仓储费（美元）" },
  { key: "platformCommissionRate", label: "平台佣金 %", kind: "percent", width: "104px", hint: "平台销售佣金，按净收入计提" },
  { key: "paymentFeeRate", label: "支付费率 %", kind: "percent", width: "100px", hint: "收款/支付手续费率" },
  { key: "refundRate", label: "退货率 %", kind: "percent", width: "96px", hint: "预计退货/退款比例" },
  { key: "returnUnsellableRate", label: "退货损耗率 %", kind: "percent", width: "112px", hint: "退回商品中无法二次销售（报废）的比例，用于计提退货货值损失" },
  { key: "discountRate", label: "折扣率 %", kind: "percent", width: "94px", hint: "促销/优惠券平均折扣率" },
  { key: "adCostRate", label: "广告费率 %", kind: "percent", width: "104px", hint: "广告费占净收入比例" },
  { key: "taxRate", label: "税费率 %", kind: "percent", width: "92px", hint: "增值税/关税等综合税率" },
  { key: "developmentCost", label: "开发费 $", kind: "number", width: "98px", hint: "一次性开模/打样等开发投入（美元）" },
  { key: "turnoverDays", label: "周转天数", kind: "number", width: "92px", step: 1, hint: "本批库存预计动销/周转天数，用于把资金回报年化" },
  { key: "targetNetMarginRate", label: "目标净利率 %", kind: "percent", width: "112px", hint: "期望达成的净利率，用于倒推建议售价" }
];

const adColumns: Array<Column<AdBudgetInput>> = [
  { key: "sku", label: "SKU", kind: "text", width: "120px" },
  { key: "asin", label: "ASIN", kind: "text", width: "130px" },
  { key: "productName", label: "商品名称", kind: "text", width: "170px" },
  { key: "period", label: "周期", kind: "text", width: "90px", hint: "统计周期，如 2026-06" },
  { key: "plannedBudget", label: "计划预算 $", kind: "number", width: "104px", hint: "本周期计划广告预算（美元）" },
  { key: "actualSpend", label: "实际花费 $", kind: "number", width: "104px", hint: "本周期实际广告花费（美元）" },
  { key: "targetSales", label: "目标销售额 $", kind: "number", width: "112px", hint: "本周期目标总销售额（美元）" },
  { key: "adSales", label: "广告销售额 $", kind: "number", width: "112px", hint: "由广告带来的销售额（美元）" },
  { key: "naturalSales", label: "自然销售额 $", kind: "number", width: "112px", hint: "非广告自然流量销售额（美元）" },
  { key: "targetAcos", label: "目标 ACOS %", kind: "percent", width: "108px", hint: "期望达成的广告销售成本比" },
  { key: "cpc", label: "计划 CPC $", kind: "number", width: "92px", hint: "计划/历史平均单次点击成本（美元），与实际 CPC 对比" },
  { key: "impressions", label: "曝光量", kind: "number", width: "92px", step: 1, hint: "广告展示次数，用于计算点击率 CTR 与千次曝光成本 CPM" },
  { key: "clicks", label: "点击数", kind: "number", width: "82px", step: 1 },
  { key: "orders", label: "订单数", kind: "number", width: "82px", step: 1 },
  { key: "grossMarginRate", label: "毛利率 %", kind: "percent", width: "94px", hint: "广告前商品毛利率" },
  { key: "otherFeesRate", label: "其他费用率 %", kind: "percent", width: "108px", hint: "退款/仓储等其他费用占销售额比例" }
];

const reviewColumns: Array<Column<ReviewBudgetInput>> = [
  { key: "sku", label: "SKU", kind: "text", width: "120px" },
  { key: "asin", label: "ASIN", kind: "text", width: "130px" },
  { key: "productName", label: "商品名称", kind: "text", width: "170px" },
  { key: "reviewType", label: "测评类型", kind: "text", width: "120px", hint: "如样品测试 / 达人测款 / Vine" },
  { key: "sampleQuantity", label: "样品数", kind: "number", width: "78px", step: 1 },
  { key: "sampleUnitCost", label: "样品单价 $", kind: "number", width: "104px", hint: "单件样品成本（美元）" },
  { key: "shippingUnitCost", label: "物流单价 $", kind: "number", width: "104px", hint: "单件样品寄送物流费（美元）" },
  { key: "serviceFee", label: "服务费 $", kind: "number", width: "96px", hint: "测评/红人服务费（美元）" },
  { key: "platformFee", label: "平台费 $", kind: "number", width: "100px", hint: "官方测评平台费用（美元）" },
  { key: "expectedFeedbacks", label: "预计反馈", kind: "number", width: "92px", step: 1, hint: "预计获得的评价/反馈数" },
  { key: "expectedOrders", label: "预计转化订单", kind: "number", width: "108px", step: 1, hint: "测评带动的预计成交订单" },
  { key: "sellingPrice", label: "售价 $", kind: "number", width: "86px", hint: "单件售价（美元）" },
  { key: "grossMarginRate", label: "毛利率 %", kind: "percent", width: "94px", hint: "转化订单的商品毛利率" },
  { key: "cycleWeeks", label: "周期(周)", kind: "number", width: "90px", step: 1, hint: "测评执行周期，单位周" },
  { key: "targetFeedbacks", label: "目标评价数", kind: "number", width: "100px", step: 1, hint: "本轮希望累计获得的评价数，用于倒推所需样品与预算" }
];

const clearanceColumns: Array<Column<ClearanceSkuInput>> = [
  { key: "sku", label: "SKU", kind: "text", width: "120px" },
  { key: "asin", label: "ASIN", kind: "text", width: "130px" },
  { key: "productName", label: "商品名称", kind: "text", width: "170px" },
  { key: "currentStock", label: "当前库存", kind: "number", width: "92px", step: 1, hint: "待清货总库存件数" },
  { key: "purchaseUnitCost", label: "采购成本 $", kind: "number", width: "100px", hint: "单件采购成本（美元）" },
  { key: "firstLegUnitCost", label: "头程运费 $", kind: "number", width: "100px", hint: "单件头程物流成本（美元）" },
  { key: "fulfillmentFee", label: "配送费 $", kind: "number", width: "96px", hint: "单件配送费（美元）" },
  { key: "platformCommissionRate", label: "平台佣金 %", kind: "percent", width: "104px", hint: "平台销售佣金率" },
  { key: "refundRate", label: "退货率 %", kind: "percent", width: "96px", hint: "预计退货比例" },
  { key: "adFeeRate", label: "站内广告费率 %", kind: "percent", width: "120px", hint: "站内清货时广告费占售价比例" },
  { key: "onsitePrice", label: "站内售价 $", kind: "number", width: "100px", hint: "站内清货单价（美元）" },
  { key: "offsitePrice", label: "站外售价 $", kind: "number", width: "100px", hint: "站外推广清货单价（美元）" },
  { key: "clearanceProviderPrice", label: "清货商收购价 $", kind: "number", width: "122px", hint: "清货商整批收购单价（美元）" },
  { key: "onsiteWeeklySales", label: "站内周销", kind: "number", width: "96px", step: 1, hint: "站内每周可消化件数" },
  { key: "offsiteWeeklySales", label: "站外周销", kind: "number", width: "96px", step: 1, hint: "站外每周可消化件数" },
  { key: "clearanceProviderWeeklySales", label: "清货商周销", kind: "number", width: "110px", step: 1, hint: "清货商每周可消化件数" },
  { key: "offsitePromotionFeePerTime", label: "站外推广费/次 ¥", kind: "number", width: "128px", hint: "单次站外推广费用（人民币，不再按汇率换算）" },
  { key: "clearanceProviderCommissionRate", label: "清货商佣金 %", kind: "percent", width: "108px", hint: "支付给清货商的佣金率；退款订单不产生佣金" }
];

function WorkspaceDashboard({ calculation }: { calculation: WorkspaceCalculation }) {
  const moduleRows = [
    { name: "选品预算", value: calculation.summary.products.netProfit },
    { name: "广告跟踪", value: calculation.summary.ads.netProfit },
    { name: "测评预算", value: calculation.summary.reviews.netProfit },
    { name: "清货预算", value: calculation.summary.clearance.netProfit }
  ];
  const budgetRows = [
    { name: "选品投入", value: calculation.summary.products.totalCost + calculation.summary.products.totalFee },
    { name: "广告预算", value: calculation.summary.ads.totalBudget },
    { name: "测评预算", value: calculation.summary.reviews.totalBudget },
    { name: "清货垫资", value: calculation.summary.clearance.totalBudget }
  ];
  const profitTone = calculation.summary.totalNetProfit >= 0 ? "good" : calculation.summary.totalNetProfit > -calculation.summary.totalBudget * 0.1 ? "watch" : "bad";

  return (
    <section className="section">
      <div className="section-heading">
        <div>
          <h2>首页看板</h2>
          <p>四个费用预算模块统一汇总</p>
        </div>
        <BarChart3 size={20} />
      </div>
      <div className="metric-hero-grid">
        <MetricTile
          label="合计净利润"
          value={currency.format(calculation.summary.totalNetProfit)}
          tone={profitTone}
          hero
          hint="四模块净利润/净收益之和（折算人民币）"
        />
        <MetricTile
          label="资金投入(估算)"
          value={currency.format(calculation.summary.totalBudget)}
          tone="watch"
          hero
          hint="四模块投入估算合计：选品成本+费用、广告计划预算、测评预算、清货垫资（口径不同，仅作量级参考）"
        />
        <MetricTile
          label="高风险项"
          value={`${calculation.summary.totalRiskCount}`}
          tone={calculation.summary.totalRiskCount > 0 ? "bad" : "good"}
          hero
          hint="各模块中被判定为高风险的条目数量"
        />
        <MetricTile label="汇率" value={`${calculation.workspace.exchangeRate.toFixed(4)} ¥/$`} hero hint="美元兑人民币汇率，全局金额按此折算" />
      </div>
      <div className="metric-secondary-grid">
        <MetricTile label="选品 SKU" value={`${calculation.products.length}`} hint="选品预算模块的商品数量" />
        <MetricTile label="广告 SKU" value={`${calculation.ads.length}`} hint="广告跟踪模块的商品数量" />
        <MetricTile label="测评项目" value={`${calculation.reviews.length}`} hint="测评预算模块的项目数量" />
        <MetricTile label="清货 SKU" value={`${calculation.clearance.results.length}`} hint="清货预算模块的商品数量" />
      </div>
      <div className="chart-grid">
        <div className="chart-panel">
          <h3>模块净利润</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={moduleRows} margin={{ top: 8, right: 8, bottom: 4, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} width={48} />
              <Tooltip formatter={(value) => currency.format(Number(value))} />
              <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                {moduleRows.map((item, index) => (
                  <Cell key={item.name} fill={item.value >= 0 ? chartColors[index % chartColors.length] : "#dc2626"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="chart-panel">
          <h3>资金投入结构</h3>
          {hasChartData(budgetRows) ? (
            <>
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={budgetRows} dataKey="value" nameKey="name" outerRadius={82} innerRadius={42} paddingAngle={3}>
                    {budgetRows.map((item, index) => (
                      <Cell key={item.name} fill={chartColors[index % chartColors.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value) => currency.format(Number(value))} />
                </PieChart>
              </ResponsiveContainer>
              <div className="legend-list">
                {budgetRows.map((item, index) => (
                  <span key={item.name}>
                    <i style={{ background: chartColors[index % chartColors.length] }} />
                    {item.name}
                  </span>
                ))}
              </div>
            </>
          ) : (
            <ChartEmpty />
          )}
        </div>
      </div>
    </section>
  );
}

function SidebarNav({ active, onChange }: { active: PageKey; onChange: (key: PageKey) => void }) {
  return (
    <aside className="sidebar-nav">
      <div className="sidebar-title">功能菜单</div>
      {(Object.keys(navigationMeta) as PageKey[]).map((key) => {
        const meta = navigationMeta[key];
        const Icon = meta.icon;
        return (
          <button key={key} type="button" className={active === key ? "sidebar-item active" : "sidebar-item"} onClick={() => onChange(key)}>
            <Icon size={18} />
            <span>{meta.label}</span>
          </button>
        );
      })}
    </aside>
  );
}

function ModuleHeader({
  moduleKey,
  onAdd,
  addLabel = "新增",
  actions
}: {
  moduleKey: ModuleKey;
  onAdd?: () => void;
  addLabel?: string;
  actions?: ReactNode;
}) {
  const meta = moduleMeta[moduleKey];
  const Icon = meta.icon;
  return (
    <div className="section-heading">
      <div>
        <h2>{meta.label}</h2>
        <p>{meta.description}</p>
      </div>
      <div className="section-heading-actions">
        {actions}
        {onAdd ? (
          <button className="button secondary" type="button" onClick={onAdd}>
            <Plus size={16} />
            {addLabel}
          </button>
        ) : null}
      </div>
      <Icon className="section-ghost-icon" size={22} />
    </div>
  );
}

function ProductDashboard({ rows }: { rows: ProductBudgetResult[] }) {
  const totalRevenue = rows.reduce((sum, row) => sum + row.netRevenue, 0);
  const totalCost = rows.reduce((sum, row) => sum + row.totalCost, 0);
  const totalFee = rows.reduce((sum, row) => sum + row.totalFee, 0);
  const totalProfit = rows.reduce((sum, row) => sum + row.netProfit, 0);
  const totalGrossProfit = rows.reduce((sum, row) => sum + row.grossProfit, 0);
  const totalCapital = rows.reduce((sum, row) => sum + row.capitalOccupied, 0);
  const avgRoi = rows.length ? rows.reduce((sum, row) => sum + row.roi, 0) / rows.length : 0;
  const profitRows = [...rows]
    .sort((a, b) => b.netProfit - a.netProfit)
    .slice(0, 8)
    .map((row) => ({ name: row.input.sku || row.input.productName, value: row.netProfit }));
  const costRows = [
    { name: "采购", value: rows.reduce((sum, row) => sum + row.purchaseCost, 0) },
    { name: "头程", value: rows.reduce((sum, row) => sum + row.firstLegCost, 0) },
    { name: "配送仓储", value: rows.reduce((sum, row) => sum + row.fulfillmentCost + row.storageCost, 0) },
    { name: "平台支付", value: rows.reduce((sum, row) => sum + row.platformFee + row.paymentFee, 0) },
    { name: "广告退款", value: rows.reduce((sum, row) => sum + row.adCost + row.refundAmount + row.taxAmount, 0) }
  ];

  return (
    <ModuleDashboardShell
      metrics={[
        ["净利润", currency.format(totalProfit), totalProfit >= 0 ? "good" : "bad", "净收入 - 成本合计 - 费用合计", true],
        ["平均 ROI", percent(avgRoi), avgRoi >= 0 ? "good" : "bad", "投资回报率 = 净利润 ÷ 总投入资金，越高越好", true],
        ["总毛利", currency.format(totalGrossProfit), totalGrossProfit >= 0 ? "good" : "bad", "净收入 − 落地成本（采购+头程+配送+仓储），运营费用前的商品利润", true],
        ["前期资金占用", currency.format(totalCapital), "watch", "上架前需垫付现金合计：采购+头程+一次性开发费", true],
        ["SKU 数量", `${rows.length}`, "neutral", "纳入测算的选品数量"],
        ["预计净收入", currency.format(totalRevenue), "neutral", "扣除折扣后的预计销售收入（折算人民币）"],
        ["费用合计", currency.format(totalFee), "neutral", "平台佣金+支付+退货+广告+税费等"]
      ]}
      leftTitle="SKU 净利润排行"
      leftData={profitRows}
      rightTitle="成本费用结构"
      rightData={costRows}
    />
  );
}

function AdsDashboard({ rows, exchangeRate }: { rows: AdBudgetResult[]; exchangeRate: number }) {
  const spend = rows.reduce((sum, row) => sum + row.input.actualSpend * exchangeRate, 0);
  const planned = rows.reduce((sum, row) => sum + row.input.plannedBudget * exchangeRate, 0);
  const adSales = rows.reduce((sum, row) => sum + row.input.adSales * exchangeRate, 0);
  const totalSales = rows.reduce((sum, row) => sum + row.totalSales, 0);
  const profit = rows.reduce((sum, row) => sum + row.adAfterProfit, 0);
  const impressions = rows.reduce((sum, row) => sum + row.input.impressions, 0);
  const clicks = rows.reduce((sum, row) => sum + row.input.clicks, 0);
  const profitRows = [...rows]
    .sort((a, b) => b.adAfterProfit - a.adAfterProfit)
    .slice(0, 8)
    .map((row) => ({ name: row.input.sku || row.input.productName, value: row.adAfterProfit }));
  const spendRows = rows.map((row) => ({
    name: row.input.sku || row.input.productName,
    value: row.input.actualSpend * exchangeRate
  }));

  return (
    <ModuleDashboardShell
      metrics={[
        ["广告后利润", currency.format(profit), profit >= 0 ? "good" : "bad", "扣除广告与其他费用后的利润（折算人民币）", true],
        ["整体 ACOS", percent(adSales ? spend / adSales : 0), "neutral", "广告销售成本比 = 广告花费 ÷ 广告销售额，越低越好", true],
        ["整体 TACOS", percent(totalSales ? spend / totalSales : 0), "neutral", "总广告销售成本比 = 广告花费 ÷ 总销售额，衡量广告对整体的拖累", true],
        ["预算消耗", percent(planned ? spend / planned : 0), spend <= planned ? "good" : "bad", "实际花费 ÷ 计划预算，>100% 表示超支", true],
        ["广告 SKU", `${rows.length}`, "neutral", "纳入统计的广告商品数量"],
        ["实际花费", currency.format(spend), "neutral", "全部广告实际花费（折算人民币）"],
        ["广告依赖度", percent(totalSales ? adSales / totalSales : 0), adSales / (totalSales || 1) > 0.8 ? "watch" : "neutral", "广告销售额占总销售额比例，过高说明自然单薄弱"],
        ["整体 CTR", percent(impressions ? clicks / impressions : 0), "neutral", "点击率 = 点击数 ÷ 曝光量，反映广告素材与精准度"]
      ]}
      leftTitle="广告后利润排行"
      leftData={profitRows}
      rightTitle="广告花费分布"
      rightData={spendRows}
    />
  );
}

function ReviewsDashboard({ rows }: { rows: ReviewBudgetResult[] }) {
  const totalBudget = rows.reduce((sum, row) => sum + row.totalBudget, 0);
  const netImpact = rows.reduce((sum, row) => sum + row.netImpact, 0);
  const feedbacks = rows.reduce((sum, row) => sum + row.input.expectedFeedbacks, 0);
  const orders = rows.reduce((sum, row) => sum + row.input.expectedOrders, 0);
  const samples = rows.reduce((sum, row) => sum + row.input.sampleQuantity, 0);
  const overallRoi = totalBudget ? netImpact / totalBudget : 0;
  const impactRows = [...rows]
    .sort((a, b) => b.netImpact - a.netImpact)
    .slice(0, 8)
    .map((row) => ({ name: row.input.sku || row.input.productName, value: row.netImpact }));
  const budgetRows = [
    { name: "样品成本", value: rows.reduce((sum, row) => sum + row.sampleCost, 0) },
    { name: "物流成本", value: rows.reduce((sum, row) => sum + row.shippingCost, 0) },
    { name: "服务/平台费", value: rows.reduce((sum, row) => sum + row.totalBudget - row.sampleCost - row.shippingCost, 0) }
  ];

  return (
    <ModuleDashboardShell
      metrics={[
        ["净收益", currency.format(netImpact), netImpact >= 0 ? "good" : "bad", "转化订单预计毛利 - 测评总预算", true],
        ["整体 ROI", percent(overallRoi), overallRoi >= 0 ? "good" : "bad", "净收益 ÷ 测评总预算", true],
        ["总预算", currency.format(totalBudget), "watch", "样品+物流+服务+平台费总投入（折算人民币）", true],
        ["单条反馈成本", decimalCurrency.format(feedbacks ? totalBudget / feedbacks : 0), "neutral", "总预算 ÷ 预计反馈数", true],
        ["测评项目", `${rows.length}`, "neutral", "纳入测算的测评项目数量"],
        ["预计反馈", integer.format(feedbacks), "neutral", "预计获得的评价/反馈总数"],
        ["留评率", percent(samples ? feedbacks / samples : 0), samples && feedbacks / samples < 0.1 ? "watch" : "neutral", "预计反馈 ÷ 样品数，衡量样品转化为评价的效率"]
      ]}
      leftTitle="测评净收益排行"
      leftData={impactRows}
      rightTitle="测评预算结构"
      rightData={budgetRows}
    />
  );
}

function ClearanceDashboard({ calculation }: { calculation: WorkspaceCalculation }) {
  const summary = calculation.clearance.summary;

  return (
    <ModuleDashboardShell
      metrics={[
        ["净利润", currency.format(summary.netProfit), summary.netProfit >= 0 ? "good" : "bad", "总收入 - 成本 - 平台费 - 推广费 - 退货损失", true],
        ["总库存", integer.format(summary.totalStock), "neutral", "待清货总库存件数", true],
        ["最长周期", `${summary.maxClearanceWeeks} 周`, "neutral", "清完全部库存所需的最长渠道周期", true],
        ["总垫资", currency.format(summary.totalAdvance), "watch", "清货过程中需预先垫付的资金（折算人民币）", true],
        ["清货 SKU", `${summary.skuCount}`, "neutral", "纳入测算的清货商品数量"],
        ["总收入", currency.format(summary.totalRevenue), "neutral", "三渠道清货合计收入（折算人民币）"]
      ]}
      leftTitle="渠道收入"
      leftData={summary.channelRevenue}
      rightTitle="费用结构"
      rightData={summary.costStructure}
    />
  );
}

function ModuleDashboardShell({
  metrics,
  leftTitle,
  leftData,
  rightTitle,
  rightData
}: {
  metrics: Array<[string, string, ("neutral" | RiskLevel)?, string?, boolean?]>;
  leftTitle: string;
  leftData: Array<{ name: string; value: number }>;
  rightTitle: string;
  rightData: Array<{ name: string; value: number }>;
}) {
  const heroMetrics = metrics.filter((metric) => metric[4]);
  const restMetrics = metrics.filter((metric) => !metric[4]);
  return (
    <div className="module-dashboard">
      {heroMetrics.length > 0 ? (
        <div className="metric-hero-grid">
          {heroMetrics.map(([label, value, tone, hint]) => (
            <MetricTile key={label} hero label={label} value={value} tone={tone ?? "neutral"} hint={hint} />
          ))}
        </div>
      ) : null}
      <div className={heroMetrics.length > 0 ? "metric-secondary-grid" : "metric-grid"}>
        {restMetrics.map(([label, value, tone, hint]) => (
          <MetricTile key={label} label={label} value={value} tone={tone ?? "neutral"} hint={hint} />
        ))}
      </div>
      <div className="chart-grid">
        <div className="chart-panel">
          <h3>{leftTitle}</h3>
          {hasChartData(leftData) ? (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={leftData} margin={{ top: 8, right: 8, bottom: 28, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11 }}
                  interval={0}
                  angle={-25}
                  textAnchor="end"
                  height={48}
                  tickFormatter={(value: string) => truncateLabel(value)}
                />
                <YAxis tick={{ fontSize: 12 }} width={48} />
                <Tooltip formatter={(value) => currency.format(Number(value))} />
                <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                  {leftData.map((item, index) => (
                    <Cell key={item.name} fill={item.value >= 0 ? chartColors[index % chartColors.length] : "#dc2626"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <ChartEmpty />
          )}
        </div>
        <div className="chart-panel">
          <h3>{rightTitle}</h3>
          {hasChartData(rightData) ? (
            <>
              <ResponsiveContainer width="100%" height={220}>
                <PieChart>
                  <Pie data={rightData} dataKey="value" nameKey="name" outerRadius={82} innerRadius={42} paddingAngle={3}>
                    {rightData.map((item, index) => (
                      <Cell key={item.name} fill={chartColors[index % chartColors.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value) => currency.format(Number(value))} />
                </PieChart>
              </ResponsiveContainer>
              <div className="legend-list">
                {rightData.map((item, index) => (
                  <span key={item.name}>
                    <i style={{ background: chartColors[index % chartColors.length] }} />
                    {item.name}
                  </span>
                ))}
              </div>
            </>
          ) : (
            <ChartEmpty />
          )}
        </div>
      </div>
    </div>
  );
}

function ProductModule({
  calculation,
  query,
  mutate
}: {
  calculation: WorkspaceCalculation;
  query: string;
  mutate: (updater: (workspace: BudgetWorkspace) => BudgetWorkspace) => void;
}) {
  const rows = filterResults(calculation.products, query);
  return (
    <section className="section full-width">
      <ModuleHeader
        moduleKey="products"
        onAdd={() => mutate((workspace) => ({ ...workspace, products: [...workspace.products, createEmptyProduct()] }))}
      />
      <ProductDashboard rows={calculation.products} />
      <DecisionSuggestionCard
        title="选品开发建议"
        items={rows.map((item) => ({
          name: item.input.sku || item.input.productName,
          riskLevel: item.riskLevel,
          suggestion: item.suggestion
        }))}
        goodLabel="建议开发"
        watchLabel="谨慎开发"
        badLabel="暂不建议"
      />
      <EditableTable
        rows={calculation.workspace.products}
        columns={productColumns}
        createRow={createEmptyProduct}
        onRowsChange={(products) => mutate((workspace) => ({ ...workspace, products }))}
        onUpdate={(id, key, value) => mutate((workspace) => ({ ...workspace, products: updateRow(workspace.products, id, key, value) }))}
        onRemove={(id) => mutate((workspace) => ({ ...workspace, products: workspace.products.filter((item) => item.id !== id) }))}
      />
      <ResultTable
        title="选品利润预测"
        primary={["状态", "SKU", "商品", "净收入", "毛利率", "净利润", "净利率", "ROI", "建议"]}
        headers={["状态", "SKU", "商品", "净收入", "毛利率", "成本合计", "退货损耗", "费用合计", "净利润", "净利率", "ROI", "资金回报率", "年化资金回报", "单件利润", "单位边际贡献", "保本销量", "保本售价 $", "建议售价 $", "最高采购价 $", "建议"]}
        rows={rows.map((item) => [
          <StatusPill key="s" riskLevel={item.riskLevel} />,
          item.input.sku,
          item.input.productName,
          currency.format(item.netRevenue),
          percent(item.grossMarginRate),
          currency.format(item.totalCost),
          currency.format(item.returnLoss),
          currency.format(item.totalFee),
          colorMoney(item.netProfit),
          percent(item.profitRate),
          percent(item.roi),
          percent(item.returnOnCapital),
          item.annualizedReturnOnCapital > 0 ? percent(item.annualizedReturnOnCapital) : "—",
          decimalCurrency.format(item.unitProfit),
          decimalCurrency.format(item.unitContribution),
          item.breakEvenUnits === -1 ? "无法回本" : item.breakEvenUnits === 0 ? "—" : `${integer.format(item.breakEvenUnits)} 件`,
          `$${item.breakEvenPrice.toFixed(2)}`,
          item.suggestedPrice > 0 ? `$${item.suggestedPrice.toFixed(2)}` : "—",
          `$${item.maxPurchaseCost.toFixed(2)}`,
          item.suggestion
        ])}
      />
    </section>
  );
}

function AdsModule({
  calculation,
  query,
  mutate
}: {
  calculation: WorkspaceCalculation;
  query: string;
  mutate: (updater: (workspace: BudgetWorkspace) => BudgetWorkspace) => void;
}) {
  const rows = filterResults(calculation.ads, query);
  return (
    <section className="section full-width">
      <ModuleHeader moduleKey="ads" onAdd={() => mutate((workspace) => ({ ...workspace, ads: [...workspace.ads, createEmptyAd()] }))} />
      <AdsDashboard rows={calculation.ads} exchangeRate={calculation.workspace.exchangeRate} />
      <DecisionSuggestionCard
        title="广告投放建议"
        items={rows.map((item) => ({
          name: item.input.sku || item.input.productName,
          riskLevel: item.riskLevel,
          suggestion: item.suggestion
        }))}
        goodLabel="健康放量"
        watchLabel="持续观察"
        badLabel="优化或暂停"
      />
      <EditableTable
        rows={calculation.workspace.ads}
        columns={adColumns}
        createRow={createEmptyAd}
        onRowsChange={(ads) => mutate((workspace) => ({ ...workspace, ads }))}
        onUpdate={(id, key, value) => mutate((workspace) => ({ ...workspace, ads: updateRow(workspace.ads, id, key, value) }))}
        onRemove={(id) => mutate((workspace) => ({ ...workspace, ads: workspace.ads.filter((item) => item.id !== id) }))}
      />
      <ResultTable
        title="广告利润跟踪"
        primary={["状态", "SKU", "周期", "总销售额", "ACOS", "保本ACOS", "TACOS", "预算消耗", "广告后利润", "建议"]}
        headers={["状态", "SKU", "周期", "总销售额", "广告占比", "自然占比", "ACOS", "保本ACOS", "TACOS", "ROAS", "CTR", "CPM", "转化率", "客单价", "CPA", "保本CPA", "预算消耗", "剩余预算", "保本追投空间", "广告后利润", "利润率", "建议"]}
        rows={rows.map((item) => [
          <StatusPill key="s" riskLevel={item.riskLevel} />,
          item.input.sku,
          item.input.period,
          currency.format(item.totalSales),
          percent(item.adSalesRatio),
          percent(item.naturalSalesRatio),
          colorRate(item.acos, item.breakEvenAcos),
          percent(item.breakEvenAcos),
          percent(item.tacos),
          item.roas.toFixed(2),
          item.input.impressions > 0 ? percent(item.ctr) : "—",
          item.input.impressions > 0 ? decimalCurrency.format(item.cpm) : "—",
          percent(item.conversionRate),
          decimalCurrency.format(item.avgOrderValue),
          decimalCurrency.format(item.cpa),
          colorRate(item.cpa, item.maxCpa),
          percent(item.budgetUsageRate),
          colorMoney(item.remainingBudget),
          currency.format(item.breakEvenSpendHeadroom),
          colorMoney(item.adAfterProfit),
          percent(item.profitRate),
          item.suggestion
        ])}
      />
    </section>
  );
}

function ReviewsModule({
  calculation,
  query,
  mutate
}: {
  calculation: WorkspaceCalculation;
  query: string;
  mutate: (updater: (workspace: BudgetWorkspace) => BudgetWorkspace) => void;
}) {
  const rows = filterResults(calculation.reviews, query);
  const typeSummary = summarizeReviewsByType(rows);
  const complianceItems = rows
    .filter((item) => item.suggestion.includes("合规风险"))
    .map((item) => ({ name: item.input.sku || item.input.productName, suggestion: item.suggestion }));
  return (
    <section className="section full-width">
      <ModuleHeader
        moduleKey="reviews"
        onAdd={() => mutate((workspace) => ({ ...workspace, reviews: [...workspace.reviews, createEmptyReview()] }))}
      />
      <ComplianceAlert items={complianceItems} />
      <ReviewsDashboard rows={calculation.reviews} />
      <DecisionSuggestionCard
        title="测评投入建议"
        items={rows.map((item) => ({
          name: item.input.sku || item.input.productName,
          riskLevel: item.riskLevel,
          suggestion: item.suggestion
        }))}
        goodLabel="值得投入"
        watchLabel="小规模试投"
        badLabel="不建议"
      />
      <EditableTable
        rows={calculation.workspace.reviews}
        columns={reviewColumns}
        createRow={createEmptyReview}
        onRowsChange={(reviews) => mutate((workspace) => ({ ...workspace, reviews }))}
        onUpdate={(id, key, value) => mutate((workspace) => ({ ...workspace, reviews: updateRow(workspace.reviews, id, key, value) }))}
        onRemove={(id) => mutate((workspace) => ({ ...workspace, reviews: workspace.reviews.filter((item) => item.id !== id) }))}
      />
      <ResultTable
        title="测评费用预测"
        primary={["状态", "SKU", "类型", "总预算", "单条反馈成本", "净收益", "ROI", "回本周期", "建议"]}
        headers={["状态", "SKU", "类型", "样品数", "留评率", "反馈转化", "总预算", "单条反馈成本", "单笔订单成本", "回本订单数", "目标评价", "目标所需样品", "目标所需预算", "预计毛利", "净收益", "ROI", "年化ROI", "回本周期", "周期", "建议"]}
        rows={rows.map((item) => [
          <StatusPill key="s" riskLevel={item.riskLevel} />,
          item.input.sku,
          item.input.reviewType,
          integer.format(item.input.sampleQuantity),
          percent(item.feedbackRate),
          percent(item.reviewConversionRate),
          currency.format(item.totalBudget),
          decimalCurrency.format(item.costPerFeedback),
          decimalCurrency.format(item.costPerOrder),
          item.breakEvenOrders > 0 ? `${integer.format(item.breakEvenOrders)} 单` : "—",
          item.input.targetFeedbacks > 0 ? `${integer.format(item.input.targetFeedbacks)} 条` : "—",
          item.requiredSamplesForTarget > 0 ? `${integer.format(item.requiredSamplesForTarget)} 件` : "—",
          item.requiredBudgetForTarget > 0 ? currency.format(item.requiredBudgetForTarget) : "—",
          currency.format(item.expectedGrossProfit),
          colorMoney(item.netImpact),
          percent(item.roi),
          percent(item.annualizedRoi),
          item.paybackWeeks > 0 ? `${integer.format(item.paybackWeeks)} 周` : "—",
          `${item.input.cycleWeeks} 周`,
          item.suggestion
        ])}
      />
      {typeSummary.length > 0 ? (
        <ResultTable
          title="按测评类型汇总对比"
          headers={["测评类型", "项目数", "总预算", "预计反馈", "预计订单", "平均留评率", "单条反馈成本", "净收益", "ROI"]}
          rows={typeSummary.map((row) => [
            row.type,
            integer.format(row.count),
            currency.format(row.totalBudget),
            integer.format(row.feedbacks),
            integer.format(row.orders),
            percent(row.feedbackRate),
            decimalCurrency.format(row.costPerFeedback),
            colorMoney(row.netImpact),
            percent(row.roi)
          ])}
        />
      ) : null}
    </section>
  );
}

interface ReviewTypeSummary {
  type: string;
  count: number;
  totalBudget: number;
  feedbacks: number;
  orders: number;
  samples: number;
  feedbackRate: number;
  costPerFeedback: number;
  netImpact: number;
  roi: number;
}

// 按测评类型聚合，便于横向对比不同渠道（样品测试 / 达人测款 / Vine 等）的投入产出。
function summarizeReviewsByType(rows: ReviewBudgetResult[]): ReviewTypeSummary[] {
  const map = new Map<string, ReviewTypeSummary>();
  for (const row of rows) {
    const type = row.input.reviewType?.trim() || "未分类";
    const entry =
      map.get(type) ??
      { type, count: 0, totalBudget: 0, feedbacks: 0, orders: 0, samples: 0, feedbackRate: 0, costPerFeedback: 0, netImpact: 0, roi: 0 };
    entry.count += 1;
    entry.totalBudget += row.totalBudget;
    entry.feedbacks += row.input.expectedFeedbacks;
    entry.orders += row.input.expectedOrders;
    entry.samples += row.input.sampleQuantity;
    entry.netImpact += row.netImpact;
    map.set(type, entry);
  }
  return [...map.values()].map((entry) => ({
    ...entry,
    feedbackRate: entry.samples > 0 ? entry.feedbacks / entry.samples : 0,
    costPerFeedback: entry.feedbacks > 0 ? entry.totalBudget / entry.feedbacks : 0,
    roi: entry.totalBudget > 0 ? entry.netImpact / entry.totalBudget : 0
  }));
}

type ClearanceTab = "basic" | "skus" | "detail";

const clearanceTabs: Array<{ key: ClearanceTab; label: string }> = [
  { key: "basic", label: "基础设置" },
  { key: "skus", label: "SKU 录入" },
  { key: "detail", label: "自动预算明细" }
];

const clearanceChannelOptions: Array<{ key: ClearanceChannelKey; name: string }> = [
  { key: "onsite", name: "站内广告" },
  { key: "offsite", name: "站外推广" },
  { key: "provider", name: "清货商清货" }
];

// 三条清货渠道的主题色，用于在明细/弹窗中以小圆点快速区分渠道（与渠道收入图配色一致）。
const channelTone: Record<ClearanceChannelKey, string> = {
  onsite: "#0f766e",
  offsite: "#d97706",
  provider: "#2563eb"
};

function ChannelTag({ channelKey, name }: { channelKey: ClearanceChannelKey; name: string }) {
  return (
    <span className="ch-tag">
      <span className="ch-dot" style={{ background: channelTone[channelKey] }} />
      {name}
    </span>
  );
}

// 按所选清货方式过滤渠道；未选择（空）视为全部渠道。
function pickChannels(result: SkuResult, selected: ClearanceChannelKey[]): ChannelResult[] {
  if (selected.length === 0) return result.channels;
  return result.channels.filter((channel) => selected.includes(channel.key));
}

interface ClearanceView {
  revenue: number;
  cost: number;
  platformFee: number;
  promotion: number;
  refund: number;
  totalSpend: number;
  advance: number;
  netProfit: number;
  profitRate: number;
  weeks: number;
  grossUnitsByKey: Record<ClearanceChannelKey, number | null>;
  warnings: string[];
  riskLevel: RiskLevel;
  suggestion: string;
}

// 按所选渠道重新评估状态与建议（口径与服务端 buildSuggestion 一致）。
function evaluateClearanceSuggestion(
  netProfit: number,
  weeks: number,
  cost: number,
  warnings: string[]
): { riskLevel: RiskLevel; suggestion: string } {
  if (warnings.length > 0) return { riskLevel: "bad", suggestion: "参数缺失，需先补齐销量或售价" };
  if (netProfit >= 0 && weeks <= 4) return { riskLevel: "good", suggestion: "建议执行，利润为正且周期可控" };
  if (netProfit >= 0) return { riskLevel: "watch", suggestion: "可执行，建议压缩清货周期" };
  if (netProfit > -cost * 0.2) return { riskLevel: "watch", suggestion: "小亏止损，可调整渠道比例" };
  return { riskLevel: "bad", suggestion: "重亏风险，建议重新定价或降低费用" };
}

// 根据所选渠道重新聚合单个 SKU 的损益（口径与 calculateSku 一致）。
function buildClearanceView(result: SkuResult, selected: ClearanceChannelKey[]): ClearanceView {
  const channels = pickChannels(result, selected);
  const sum = (getter: (c: ChannelResult) => number) => channels.reduce((acc, c) => acc + getter(c), 0);
  const revenue = sum((c) => c.revenue);
  const cost = sum((c) => c.purchaseCost + c.firstLegCost);
  const platformFee = sum((c) => c.platformFee);
  const promotion = sum((c) => c.promotionFee);
  const refund = sum((c) => c.refundAmount);
  const advance = sum((c) => c.advanceAmount);
  // 总支出 = 采购/头程 + 平台费 + 推广/佣金 + 退货损失（不含垫资，与净利润口径一致）
  const totalSpend = cost + platformFee + promotion + refund;
  const netProfit = revenue - cost - platformFee - promotion - refund;
  const weeksVals = channels.filter((c) => c.allocatedStock > 0).map((c) => c.clearanceWeeks);
  const weeks = weeksVals.length ? Math.max(...weeksVals) : 0;
  const warnings = channels.flatMap((c) => c.warnings);
  const isIncluded = (key: ClearanceChannelKey) => selected.length === 0 || selected.includes(key);
  const grossUnitsByKey = {
    onsite: isIncluded("onsite") ? result.channels.find((c) => c.key === "onsite")?.grossUnits ?? 0 : null,
    offsite: isIncluded("offsite") ? result.channels.find((c) => c.key === "offsite")?.grossUnits ?? 0 : null,
    provider: isIncluded("provider") ? result.channels.find((c) => c.key === "provider")?.grossUnits ?? 0 : null
  } as Record<ClearanceChannelKey, number | null>;
  const evaluation = evaluateClearanceSuggestion(netProfit, weeks, cost, warnings);

  return {
    revenue,
    cost,
    platformFee,
    promotion,
    refund,
    totalSpend,
    advance,
    netProfit,
    profitRate: revenue ? netProfit / revenue : 0,
    weeks,
    grossUnitsByKey,
    warnings,
    riskLevel: evaluation.riskLevel,
    suggestion: evaluation.suggestion
  };
}

function ChannelFilter({
  selected,
  onChange
}: {
  selected: ClearanceChannelKey[];
  onChange: (next: ClearanceChannelKey[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handle = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handle);
    return () => document.removeEventListener("mousedown", handle);
  }, [open]);

  const toggle = (key: ClearanceChannelKey) => {
    onChange(selected.includes(key) ? selected.filter((item) => item !== key) : [...selected, key]);
  };
  const label =
    selected.length === 0
      ? "全部渠道"
      : clearanceChannelOptions
          .filter((option) => selected.includes(option.key))
          .map((option) => option.name)
          .join("、");

  return (
    <div className="channel-filter" ref={ref}>
      <span className="channel-filter-label">清货方式</span>
      <button type="button" className="channel-filter-trigger" onClick={() => setOpen((value) => !value)}>
        <Filter size={14} />
        <span>{label}</span>
        <ChevronDown size={14} />
      </button>
      {open ? (
        <div className="channel-filter-menu">
          <label className="channel-filter-option">
            <input type="checkbox" checked={selected.length === 0} onChange={() => onChange([])} />
            <span>全部渠道</span>
          </label>
          <div className="channel-filter-divider" />
          {clearanceChannelOptions.map((option) => (
            <label key={option.key} className="channel-filter-option">
              <input type="checkbox" checked={selected.includes(option.key)} onChange={() => toggle(option.key)} />
              <span>{option.name}</span>
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ClearanceModule({
  calculation,
  query,
  mutate
}: {
  calculation: WorkspaceCalculation;
  query: string;
  mutate: (updater: (workspace: BudgetWorkspace) => BudgetWorkspace) => void;
}) {
  const [tab, setTab] = useState<ClearanceTab>("basic");
  const [detailSkuId, setDetailSkuId] = useState<string>("");
  const [cellDetail, setCellDetail] = useState<{ result: SkuResult; metric: ClearanceMetric } | null>(null);
  const [selectedChannels, setSelectedChannels] = useState<ClearanceChannelKey[]>([]);
  const fx = calculation.workspace.exchangeRate;
  const detailCell = (result: SkuResult, metric: ClearanceMetric, node: ReactNode) => (
    <button type="button" className="cell-link" title="点击查看计算来源" onClick={() => setCellDetail({ result, metric })}>
      {node}
    </button>
  );
  const rows = filterClearance(calculation.clearance.results, query);
  const detailRows = rows.length ? rows : calculation.clearance.results;
  const detailResult = detailRows.find((item) => item.input.id === detailSkuId) ?? detailRows[0] ?? null;
  const assumptions = calculation.workspace.clearance.assumptions;
  const allocQtyText = (view: ClearanceView) => {
    const fmt = (value: number | null) => (value === null ? "—" : integer.format(value));
    return `${fmt(view.grossUnitsByKey.onsite)} / ${fmt(view.grossUnitsByKey.offsite)} / ${fmt(view.grossUnitsByKey.provider)}`;
  };
  const updateAssumption = (key: keyof ClearanceAssumptions, value: number | boolean) =>
    mutate((workspace) => ({
      ...workspace,
      clearance: {
        ...workspace.clearance,
        assumptions: {
          ...workspace.clearance.assumptions,
          [key]: value
        }
      }
    }));
  const addSku = () => {
    mutate((workspace) => ({
      ...workspace,
      clearance: { ...workspace.clearance, skus: [...workspace.clearance.skus, createEmptySku()] }
    }));
    setTab("skus");
  };

  return (
    <section className="section full-width">
      <ModuleHeader
        moduleKey="clearance"
        actions={
          <button
            className="button secondary"
            type="button"
            title="导出当前清货方案为 Excel（含基础设置、SKU、逐项明细、看板与渠道拆分）"
            onClick={() => (window.location.href = "/api/workspace/clearance/export")}
          >
            <Download size={16} />
            导出 Excel
          </button>
        }
      />
      <ClearanceDashboard calculation={calculation} />
      <DecisionSuggestionCard
        title="清货策略建议"
        items={rows.map((item) => {
          const view = buildClearanceView(item, selectedChannels);
          return {
            name: item.input.sku || item.input.productName,
            riskLevel: view.riskLevel,
            suggestion: view.suggestion
          };
        })}
        goodLabel="建议执行"
        watchLabel="关注"
        badLabel="高风险"
      />
      <div className="module-tabs clearance-module-tabs">
        {clearanceTabs.map((item) => (
          <button
            key={item.key}
            type="button"
            className={tab === item.key ? "module-tab active" : "module-tab"}
            onClick={() => setTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {calculation.clearance.allocationWarning ? (
        <div className="warning-line">
          <AlertTriangle size={16} />
          <span>{calculation.clearance.allocationWarning}，系统已按比例归一化计算</span>
        </div>
      ) : null}

      {tab === "basic" ? (
        <div className="tab-panel">
          <div className="field-grid clearance-field-grid">
            <NumberField label="清货商分配占比" value={assumptions.clearanceProviderAllocationRate} suffix="%" mode="percent" hint="分配给清货商渠道的库存比例（三渠道合计应为 100%）" onChange={(value) => updateAssumption("clearanceProviderAllocationRate", value)} />
            <NumberField label="站内广告分配占比" value={assumptions.onsiteAllocationRate} suffix="%" mode="percent" hint="分配给站内广告渠道的库存比例" onChange={(value) => updateAssumption("onsiteAllocationRate", value)} />
            <NumberField label="站外推广分配占比" value={assumptions.offsiteAllocationRate} suffix="%" mode="percent" hint="分配给站外推广渠道的库存比例" onChange={(value) => updateAssumption("offsiteAllocationRate", value)} />
            <NumberField label="站外推广次数" value={assumptions.offsitePromotionsPerWeek} suffix="次/周" step={1} hint="站外渠道每周开展推广的次数" onChange={(value) => updateAssumption("offsitePromotionsPerWeek", value)} />
            <NumberField label="站外垫资系数" value={assumptions.offsiteAdvanceFactor} suffix="倍" hint="站外推广费需预先垫付的倍数，1=全额垫付" onChange={(value) => updateAssumption("offsiteAdvanceFactor", value)} />
            <NumberField label="清货商垫资系数" value={assumptions.clearanceProviderAdvanceFactor} suffix="倍" hint="清货商佣金需预先垫付的倍数" onChange={(value) => updateAssumption("clearanceProviderAdvanceFactor", value)} />
            <NumberField label="仓储费" value={assumptions.platformStorageFeePerUnitWeek} suffix="$/件/周" hint="每件每周的平台仓储费（美元）" onChange={(value) => updateAssumption("platformStorageFeePerUnitWeek", value)} />
          </div>
          <label className="toggle-row">
            <input
              type="checkbox"
              checked={assumptions.providerIncludesPlatformFee}
              onChange={(event) => updateAssumption("providerIncludesPlatformFee", event.target.checked)}
            />
            <span>清货商渠道计入平台佣金、配送费和仓储费</span>
          </label>
          <label className="toggle-row">
            <input
              type="checkbox"
              checked={!!assumptions.offsiteIncludesAdFee}
              onChange={(event) => updateAssumption("offsiteIncludesAdFee", event.target.checked)}
            />
            <span>站外渠道计算广告费（推广/佣金叠加：出单 × 售价 × 广告费率）</span>
          </label>
          <label className="toggle-row">
            <input
              type="checkbox"
              checked={!!assumptions.providerIncludesAdFee}
              onChange={(event) => updateAssumption("providerIncludesAdFee", event.target.checked)}
            />
            <span>清货商渠道计算广告费（推广/佣金叠加：出单 × 收购价 × 广告费率）</span>
          </label>
        </div>
      ) : null}

      {tab === "skus" ? (
        <div className="tab-panel">
          <div className="tab-toolbar">
            <button className="button secondary" type="button" onClick={addSku}>
              <Plus size={16} />
              新增行
            </button>
          </div>
          <EditableTable
            rows={calculation.workspace.clearance.skus}
            columns={clearanceColumns}
            createRow={createEmptySku}
            onRowsChange={(skus) => mutate((workspace) => ({ ...workspace, clearance: { ...workspace.clearance, skus } }))}
            onUpdate={(id, key, value) =>
              mutate((workspace) => ({
                ...workspace,
                clearance: { ...workspace.clearance, skus: updateRow(workspace.clearance.skus, id, key, value) }
              }))
            }
            onRemove={(id) =>
              mutate((workspace) => ({
                ...workspace,
                clearance: { ...workspace.clearance, skus: workspace.clearance.skus.filter((item) => item.id !== id) }
              }))
            }
          />
          {calculation.workspace.clearance.skus.length === 0 ? (
            <p className="tab-empty">暂无 SKU，点击上方「新增行」开始录入。</p>
          ) : null}
        </div>
      ) : null}

      {tab === "detail" ? (
        <div className="tab-panel">
          <div className="tab-toolbar detail-toolbar">
            <ChannelFilter selected={selectedChannels} onChange={setSelectedChannels} />
          </div>
          <ResultTable
            title="清货预测明细（点击金额查看计算来源）"
            stickyProduct={false}
            headerHints={{ 待清货数: "站内/站外/清货" }}
            headers={["状态", "SKU", "商品", "库存", "待清货数", "周期", "总收入", "总成本", "平台费", "推广/佣金", "退货损失", "垫资", "净利润", "净利率", "建议"]}
            rows={rows.map((item) => {
              const view = buildClearanceView(item, selectedChannels);
              return [
                <StatusPill key="s" riskLevel={view.riskLevel} />,
                item.input.sku,
                item.input.productName,
                integer.format(item.currentStock),
                detailCell(item, "allocation", allocQtyText(view)),
                detailCell(item, "weeks", view.weeks >= 999 ? "无法完成" : view.weeks > 0 ? `${view.weeks} 周` : "—"),
                detailCell(item, "revenue", currency.format(view.revenue)),
                detailCell(item, "cost", currency.format(view.cost)),
                detailCell(item, "platformFee", currency.format(view.platformFee)),
                detailCell(item, "promotion", currency.format(view.promotion)),
                detailCell(item, "refund", currency.format(view.refund)),
                detailCell(item, "advance", currency.format(view.advance)),
                detailCell(item, "netProfit", colorMoney(view.netProfit)),
                percent(view.profitRate),
                view.suggestion
              ];
            })}
            footer={(() => {
              if (rows.length === 0) return undefined;
              const views = rows.map((r) => buildClearanceView(r, selectedChannels));
              const s = (getter: (v: ClearanceView) => number) => views.reduce((acc, v) => acc + getter(v), 0);
              const grossOf = (k: ClearanceChannelKey) => views.reduce((acc, v) => acc + (v.grossUnitsByKey[k] ?? 0), 0);
              const showGross = (k: ClearanceChannelKey) =>
                selectedChannels.length === 0 || selectedChannels.includes(k) ? integer.format(grossOf(k)) : "—";
              const tRevenue = s((v) => v.revenue);
              const tNet = s((v) => v.netProfit);
              return [
                "合计",
                "",
                `${rows.length} 个 SKU`,
                integer.format(rows.reduce((acc, r) => acc + r.currentStock, 0)),
                `${showGross("onsite")} / ${showGross("offsite")} / ${showGross("provider")}`,
                "—",
                currency.format(tRevenue),
                currency.format(s((v) => v.cost)),
                currency.format(s((v) => v.platformFee)),
                currency.format(s((v) => v.promotion)),
                currency.format(s((v) => v.refund)),
                currency.format(s((v) => v.advance)),
                colorMoney(tNet),
                percent(tRevenue ? tNet / tRevenue : 0),
                ""
              ];
            })()}
          />
          {rows.length === 0 ? (
            <p className="tab-empty">暂无可计算的明细，请先在「SKU 录入」中填写数据。</p>
          ) : null}
          {detailResult ? (
            <ClearanceProductDetail
              result={detailResult}
              results={detailRows}
              selectedId={detailResult.input.id}
              onSelect={setDetailSkuId}
              assumptions={assumptions}
              fx={fx}
            />
          ) : null}
        </div>
      ) : null}

      {cellDetail ? (
        <MetricDetailModal
          result={cellDetail.result}
          metric={cellDetail.metric}
          fx={fx}
          assumptions={assumptions}
          selectedChannels={selectedChannels}
          onClose={() => setCellDetail(null)}
        />
      ) : null}
    </section>
  );
}

interface DetailMetric {
  label: string;
  value: ReactNode;
  bold?: boolean;
  steps: ReactNode[];
}

function ClearanceProductDetail({
  result,
  results,
  selectedId,
  onSelect,
  assumptions,
  fx
}: {
  result: SkuResult;
  results: SkuResult[];
  selectedId: string;
  onSelect: (id: string) => void;
  assumptions: ClearanceAssumptions;
  fx: number;
}) {
  const [activeKey, setActiveKey] = useState<ClearanceChannelKey>("onsite");
  const input = result.input;
  const usd = (value: number) => `$${value.toFixed(2)}`;
  const m2 = (value: number) => decimalCurrency.format(value);
  const allocSum = assumptions.onsiteAllocationRate + assumptions.offsiteAllocationRate + assumptions.clearanceProviderAllocationRate;
  const rateOf = (key: ClearanceChannelKey) =>
    key === "onsite" ? assumptions.onsiteAllocationRate : key === "offsite" ? assumptions.offsiteAllocationRate : assumptions.clearanceProviderAllocationRate;
  const ratioOf = (key: ClearanceChannelKey) => (allocSum > 0 ? rateOf(key) / allocSum : 0);

  const channel = result.channels.find((c) => c.key === activeKey) ?? result.channels[0];
  const weeksForCalc = channel.clearanceWeeks >= 999 ? 0 : channel.clearanceWeeks;
  const advanceFactor = activeKey === "onsite" ? 0 : activeKey === "offsite" ? assumptions.offsiteAdvanceFactor : assumptions.clearanceProviderAdvanceFactor;
  const cost = channel.purchaseCost + channel.firstLegCost;
  // 总支出 = 采购/头程 + 平台费 + 推广/佣金 + 退货损失（不含垫资）
  const spend = cost + channel.platformFee + channel.promotionFee + channel.refundAmount;
  const allocated = channel.allocatedStock;

  const basicInfo: Array<[string, string]> = [
    ["SKU", input.sku || "—"],
    ["ASIN", input.asin || "—"],
    ["商品名称", input.productName || "—"],
    ["当前库存", `${integer.format(result.currentStock)} 件`],
    ["采购成本(单件)", usd(input.purchaseUnitCost)],
    ["头程运费(单件)", usd(input.firstLegUnitCost)],
    ["配送费", usd(input.fulfillmentFee)],
    ["平台佣金", percent(input.platformCommissionRate)],
    ["退货率", percent(input.refundRate)],
    ["仓储费(/周)", `${usd(assumptions.platformStorageFeePerUnitWeek)}/件/周`]
  ];

  const allocStep = `分配数量 = 总库存 ${integer.format(result.currentStock)} × 分配比例 ${percent(ratioOf(activeKey))} = ${integer.format(allocated)} 件`;
  const grossSteps =
    activeKey === "provider"
      ? [allocStep, `清货商不补单：待清货数 = 分配数量 ${integer.format(allocated)} 件 = ${integer.format(channel.grossUnits)} 件`]
      : [allocStep, `待清货数 = ⌈分配数量 ${integer.format(allocated)} ÷ (1 − 退货率 ${percent(channel.refundRate)})⌉ = ${integer.format(channel.grossUnits)} 件`];

  const weeksSteps =
    allocated <= 0
      ? ["该渠道未分配库存，无需清货"]
      : channel.weeklySales <= 0
        ? [`待清货数 ${integer.format(channel.grossUnits)} ÷ 周销量 0 → 无法完成清货`]
        : [`周期 = ⌈待清货数 ${integer.format(channel.grossUnits)} ÷ 周销量 ${integer.format(channel.weeklySales)}⌉ = ${channel.clearanceWeeks} 周`];

  const promoBase = channel.commission;
  const adFeeStep = `广告费 = 销售额 ${m2(channel.revenue)} × 广告费率 ${percent(input.adFeeRate)} = ${m2(channel.adFee)}`;
  const promoTotalStep = `推广/佣金合计 = 佣金 ${m2(promoBase)} + 广告费 ${m2(channel.adFee)} = ${m2(channel.promotionFee)}`;
  const promoSteps =
    activeKey === "onsite"
      ? [`站内广告费（推广费）= 销售额 ${m2(channel.revenue)} × 广告费率 ${percent(input.adFeeRate)} = ${m2(channel.promotionFee)}`]
      : activeKey === "offsite"
        ? channel.adFee > 0
          ? [`站外佣金 = 单次推广费 ¥${input.offsitePromotionFeePerTime.toFixed(2)} × ${assumptions.offsitePromotionsPerWeek} 次/周 × ${weeksForCalc} 周 = ${m2(promoBase)}`, adFeeStep, promoTotalStep]
          : [`站外佣金 = 单次推广费 ¥${input.offsitePromotionFeePerTime.toFixed(2)} × ${assumptions.offsitePromotionsPerWeek} 次/周 × ${weeksForCalc} 周 = ${m2(channel.promotionFee)}（未勾选计算广告费）`]
        : channel.adFee > 0
          ? [`清货商佣金 = (收购额 ${m2(channel.revenue)} − 退款额 ${m2(channel.refundAmount)}) × 佣金率 ${percent(input.clearanceProviderCommissionRate)} = ${m2(promoBase)}（退款订单不计佣金）`, adFeeStep, promoTotalStep]
          : [`清货商佣金 = (收购额 ${m2(channel.revenue)} − 退款额 ${m2(channel.refundAmount)}) × 佣金率 ${percent(input.clearanceProviderCommissionRate)} = ${m2(channel.promotionFee)}（退款订单不计佣金；未勾选计算广告费）`];

  const platformSteps =
    activeKey === "provider" && !assumptions.providerIncludesPlatformFee
      ? ["按基础设置，清货商渠道不计入平台佣金/配送费/仓储费 = ¥0.00"]
      : [
          `平台佣金 = 销售额 ${m2(channel.revenue)} × 佣金率 ${percent(input.platformCommissionRate)} = ${m2(channel.platformCommission)}`,
          `配送费 = 待清货数 ${integer.format(channel.grossUnits)} × 配送单价 ${usd(input.fulfillmentFee)} × 汇率 ${fx} = ${m2(channel.fulfillmentCost)}`,
          `仓储费 = 待清货数 ${integer.format(channel.grossUnits)} × 仓储费 ${usd(assumptions.platformStorageFeePerUnitWeek)} × 周期 ${weeksForCalc} 周 × 汇率 ${fx} = ${m2(channel.storageFee)}`,
          `平台费合计 = ${m2(channel.platformFee)}`
        ];

  const advanceSteps =
    activeKey === "onsite"
      ? ["站内渠道不计垫资 = ¥0.00"]
      : [`垫资 = 佣金 ${m2(channel.commission)} × 垫资系数 ${advanceFactor} = ${m2(channel.advanceAmount)}（仅佣金计垫资，不含广告费）`];

  const enabled = allocated > 0;
  const evaluation = evaluateClearanceSuggestion(channel.netProfit, channel.clearanceWeeks, cost, channel.warnings);
  const matchLabel = !enabled
    ? "未分配库存"
    : channel.warnings.length > 0
      ? "①参数缺失 → 高风险"
      : channel.netProfit >= 0 && channel.clearanceWeeks <= 4
        ? "②利润为正且周期≤4周 → 健康"
        : channel.netProfit >= 0
          ? "③利润为正但周期>4周 → 关注"
          : channel.netProfit > -cost * 0.2
            ? "④小亏(>−成本×20%) → 关注"
            : "⑤重亏 → 高风险";

  const metrics: DetailMetric[] = [
    { label: "分配比例", value: percent(ratioOf(activeKey)), steps: [`本渠道占比 ${percent(rateOf(activeKey))} ÷ 三渠道合计 ${percent(allocSum)} = ${percent(ratioOf(activeKey))}`] },
    { label: "分配数量", value: `${integer.format(allocated)} 件`, steps: [allocStep] },
    { label: "售价", value: `${usd(channel.priceUsd)}（≈${m2(channel.priceUsd * fx)}）`, steps: [`取「${channel.name}」对应清货单价 ${usd(channel.priceUsd)}`] },
    { label: "待清货数", value: `${integer.format(channel.grossUnits)} 件`, bold: true, steps: grossSteps },
    { label: "周期", value: channel.clearanceWeeks >= 999 ? "无法完成" : enabled ? `${channel.clearanceWeeks} 周` : "—", bold: true, steps: weeksSteps },
    { label: "总收入", value: m2(channel.revenue), steps: [`待清货数 ${integer.format(channel.grossUnits)} × 售价 ${usd(channel.priceUsd)} × 汇率 ${fx} = ${m2(channel.revenue)}`] },
    {
      label: "总支出",
      value: m2(spend),
      bold: true,
      steps: [
        `总支出 = 采购/头程 + 平台费 + 推广/佣金 + 退货损失`,
        `= ${m2(cost)} + ${m2(channel.platformFee)} + ${m2(channel.promotionFee)} + ${m2(channel.refundAmount)} = ${m2(spend)}`
      ]
    },
    {
      label: "采购/头程",
      value: m2(cost),
      steps: [
        `采购 = 待清货数 ${integer.format(channel.grossUnits)} × 采购单价 ${usd(input.purchaseUnitCost)} × 汇率 ${fx} = ${m2(channel.purchaseCost)}`,
        `头程 = 待清货数 ${integer.format(channel.grossUnits)} × 头程单价 ${usd(input.firstLegUnitCost)} × 汇率 ${fx} = ${m2(channel.firstLegCost)}`,
        `采购/头程合计 = ${m2(cost)}`
      ]
    },
    { label: "平台费", value: m2(channel.platformFee), steps: platformSteps },
    { label: "推广/佣金", value: m2(channel.promotionFee), steps: promoSteps },
    {
      label: "退货损失",
      value: m2(channel.refundAmount),
      steps: [
        `退货件数 = 待清货数 ${integer.format(channel.grossUnits)} × 退货率 ${percent(channel.refundRate)} = ${integer.format(channel.refundUnits)} 件`,
        `退货损失 = 退货件数 ${integer.format(channel.refundUnits)} × 售价 ${usd(channel.priceUsd)} × 汇率 ${fx} = ${m2(channel.refundAmount)}`
      ]
    },
    {
      label: "净利润",
      value: <span className={channel.netProfit >= 0 ? "positive" : "negative"}>{m2(channel.netProfit)}</span>,
      steps: [`净利润 = 总收入 ${m2(channel.revenue)} − 采购/头程 ${m2(cost)} − 平台费 ${m2(channel.platformFee)} − 推广/佣金 ${m2(channel.promotionFee)} − 退货损失 ${m2(channel.refundAmount)} = ${m2(channel.netProfit)}`, `（即 总收入 ${m2(channel.revenue)} − 总支出 ${m2(spend)} = ${m2(channel.netProfit)}）`]
    },
    { label: "净利率", value: percent(channel.profitRate), steps: [`净利率 = 净利润 ${m2(channel.netProfit)} ÷ 总收入 ${m2(channel.revenue)} = ${percent(channel.profitRate)}`] },
    { label: "垫资", value: m2(channel.advanceAmount), steps: advanceSteps },
    {
      label: "建议",
      value: enabled ? evaluation.suggestion : "该渠道未分配库存，不参与清货",
      steps: [
        "①有参数缺失警告 → 高风险",
        "②净利润≥0 且 周期≤4周 → 健康",
        "③净利润≥0（周期>4周）→ 关注",
        "④亏损但 > −采购/头程×20% → 关注（小亏止损）",
        "⑤其余 → 高风险",
        `本渠道命中：${matchLabel}`
      ]
    },
    {
      label: "状态",
      value: enabled ? <StatusPill riskLevel={evaluation.riskLevel} /> : <span className="muted-text">未启用</span>,
      steps: [`依据「建议」同一判定：净利润 ${m2(channel.netProfit)}、周期 ${channel.clearanceWeeks >= 999 ? "无法完成" : `${channel.clearanceWeeks} 周`} → ${enabled ? riskLabel[evaluation.riskLevel] : "未分配"}`]
    }
  ];

  return (
    <div className="clearance-detail-block">
      <div className="clearance-detail-head">
        <h3>单品清货详情计算</h3>
        <label className="clearance-detail-picker">
          <span>选择商品</span>
          <select value={selectedId} onChange={(event) => onSelect(event.target.value)}>
            {results.map((item) => (
              <option key={item.input.id} value={item.input.id}>
                {item.input.sku || item.input.productName || "未命名 SKU"}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="clearance-detail-split">
        <div className="clearance-detail-pane">
          <h4>基础设置 + 商品录入（仅查看）</h4>
          <dl className="clearance-basic-grid">
            {basicInfo.map(([label, value]) => (
              <div key={label} className="clearance-basic-row">
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="clearance-detail-pane">
          <h4>金额 / 费用计算详情</h4>
          <div className="channel-detail-tabs">
            {clearanceChannelOptions.map((option) => (
              <button
                key={option.key}
                type="button"
                className={activeKey === option.key ? "channel-tab active" : "channel-tab"}
                style={activeKey === option.key ? { borderColor: channelTone[option.key], color: channelTone[option.key] } : undefined}
                onClick={() => setActiveKey(option.key)}
              >
                <span className="ch-dot" style={{ background: channelTone[option.key] }} />
                {option.name}
              </button>
            ))}
          </div>
          <div className="channel-summary">
            <div className="channel-summary-item">
              <span className="cs-label">分配数量</span>
              <span className="cs-value">{enabled ? `${integer.format(allocated)} 件` : "未分配"}</span>
            </div>
            <div className="channel-summary-item">
              <span className="cs-label">清货周期</span>
              <span className="cs-value">
                {channel.clearanceWeeks >= 999 ? "无法完成" : enabled ? `${channel.clearanceWeeks} 周` : "—"}
              </span>
            </div>
            <div className="channel-summary-item">
              <span className="cs-label">净利润</span>
              <span className={channel.netProfit >= 0 ? "cs-value positive" : "cs-value negative"}>{m2(channel.netProfit)}</span>
            </div>
            <div className="channel-summary-item">
              <span className="cs-label">状态</span>
              <span className="cs-value">
                {enabled ? <StatusPill riskLevel={evaluation.riskLevel} /> : <span className="muted-text">未启用</span>}
              </span>
            </div>
          </div>
          <div className="metric-detail-list">
            {metrics.map((metric) => (
              <div key={metric.label} className={metric.bold ? "metric-detail-item accent" : "metric-detail-item"}>
                <div className="metric-detail-top">
                  <span className="metric-detail-label">{metric.label}</span>
                  <span className={metric.bold ? "metric-detail-value strong" : "metric-detail-value"}>{metric.value}</span>
                </div>
                <ul className="metric-detail-steps">
                  {metric.steps.map((step, index) => (
                    <li key={index}>{step}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function NumberField({
  label,
  value,
  suffix,
  onChange,
  mode = "number",
  step = 0.01,
  hint
}: {
  label: string;
  value: number;
  suffix?: string;
  onChange: (value: number) => void;
  mode?: "number" | "percent";
  step?: number;
  hint?: string;
}) {
  const displayValue = mode === "percent" ? Math.round(value * 10000) / 100 : value;
  return (
    <label className="field" title={hint}>
      <span>
        {label}
        {hint ? <span className="th-hint">?</span> : null}
      </span>
      <div className="field-control">
        <input
          type="number"
          min={0}
          step={mode === "percent" ? 0.1 : step}
          value={Number.isFinite(displayValue) ? displayValue : 0}
          onChange={(event) => onChange(mode === "percent" ? Number(event.target.value) / 100 : Number(event.target.value))}
        />
        {suffix ? <em>{suffix}</em> : null}
      </div>
    </label>
  );
}

function ResultTable({
  title,
  headers,
  rows,
  footer,
  primary,
  headerHints,
  stickyProduct = true
}: {
  title: string;
  headers: string[];
  rows: Array<Array<ReactNode>>;
  footer?: Array<ReactNode>;
  // 传入核心列表头名时，默认只展示核心列并提供「全部列」切换；不传则展示全部列（向后兼容）。
  primary?: string[];
  // 表头名 → 悬浮说明，渲染为表头后的「?」提示。
  headerHints?: Record<string, string>;
  // 是否冻结「商品」列，默认冻结；传 false 时商品列随内容滚动并收窄。
  stickyProduct?: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const hasPrimary = Array.isArray(primary) && primary.length > 0;
  const visibleIndices =
    hasPrimary && !showAll
      ? headers.map((header, index) => (primary!.includes(header) ? index : -1)).filter((index) => index >= 0)
      : headers.map((_, index) => index);
  const visibleHeaders = visibleIndices.map((index) => headers[index]);
  const pickCells = (cells: Array<ReactNode>) => visibleIndices.map((index) => cells[index]);
  const hiddenCount = headers.length - visibleHeaders.length;

  return (
    <div className="result-block">
      <div className="result-head">
        <div>
          <h3>{title}</h3>
          {hasPrimary ? (
            <p>默认展示核心判断列，点击「全部列」可查看完整指标；横向滚动时保留关键识别列。</p>
          ) : null}
        </div>
        {hasPrimary ? (
          <div className="result-head-actions">
            <button type="button" className="result-col-toggle" onClick={() => setShowAll((value) => !value)}>
              {showAll ? "仅核心列" : `全部列 +${hiddenCount}`}
            </button>
            <span className="result-count">{rows.length} 条结果</span>
          </div>
        ) : null}
      </div>
      <div className="table-scroll">
        <table className="result-table">
          <thead>
            <tr>
              {visibleHeaders.map((header) => {
                const hint = headerHints?.[header];
                return (
                  <th key={header} className={resultColumnClass(header, stickyProduct)} title={hint}>
                    {header}
                    {hint ? <span className="th-hint">?</span> : null}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {pickCells(row).map((cell, cellIndex) => (
                  <td key={cellIndex} className={resultColumnClass(visibleHeaders[cellIndex] ?? "", stickyProduct)}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
            {footer ? (
              <tr className="detail-strong-row">
                {pickCells(footer).map((cell, cellIndex) => (
                  <td key={cellIndex} className={resultColumnClass(visibleHeaders[cellIndex] ?? "", stickyProduct)}>
                    {cell}
                  </td>
                ))}
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {rows.length === 0 ? <p className="tab-empty">暂无匹配结果，请调整搜索条件或先录入数据。</p> : null}
    </div>
  );
}

function ClearanceChannels({ result, assumptions }: { result: SkuResult; assumptions: ClearanceAssumptions }) {
  const channels = result.channels;
  const input = result.input;
  const usd = (value: number) => `$${value.toFixed(2)}`;
  const sum = (getter: (c: ChannelResult) => number) => channels.reduce((acc, c) => acc + getter(c), 0);
  const finiteWeeks = channels.filter((c) => c.allocatedStock > 0 && c.clearanceWeeks < 999).map((c) => c.clearanceWeeks);
  const weeksText = (weeks: number, stock: number) => (stock <= 0 ? "—" : weeks >= 999 ? "无法完成" : `${weeks} 周`);
  const money = (value: number) => decimalCurrency.format(value);
  const signed = (value: number) => <span className={value >= 0 ? "positive" : "negative"}>{decimalCurrency.format(value)}</span>;
  const totalSpend = (c: ChannelResult) => c.revenue - c.netProfit;

  type DetailRow = {
    label: string;
    param?: string;
    hint?: string;
    cell: (c: ChannelResult) => ReactNode;
    total: ReactNode;
    strong?: boolean;
  };

  const sections: Array<{ title: string; rows: DetailRow[] }> = [
    {
      title: "数量与周期",
      rows: [
        { label: "分配库存（件）", param: `占比 站内${percent(assumptions.onsiteAllocationRate)}/站外${percent(assumptions.offsiteAllocationRate)}/清货${percent(assumptions.clearanceProviderAllocationRate)}`, hint: "按基础设置中的分配占比拆分总库存", cell: (c) => integer.format(c.allocatedStock), total: integer.format(sum((c) => c.allocatedStock)) },
        { label: "实际出单（件）", param: `退货率 ${percent(input.refundRate)}`, hint: "站内/站外按退货补单 ⌈分配库存 ÷ (1−退货率)⌉；清货商 = 分配库存", cell: (c) => integer.format(c.grossUnits), total: integer.format(sum((c) => c.grossUnits)) },
        { label: "退货（件）", param: `退货率 ${percent(input.refundRate)}`, hint: "实际出单 × 退货率", cell: (c) => integer.format(c.refundUnits), total: integer.format(sum((c) => c.refundUnits)) },
        { label: "渠道单价（$）", param: "—", hint: "该渠道清货单价（美元）", cell: (c) => usd(c.priceUsd), total: "—" },
        { label: "周销量（件/周）", param: "—", hint: "该渠道每周可消化件数", cell: (c) => integer.format(c.weeklySales), total: "—" },
        { label: "清货周期（周）", param: "—", hint: "实际出单 ÷ 周销量，向上取整", cell: (c) => weeksText(c.clearanceWeeks, c.allocatedStock), total: finiteWeeks.length ? `${Math.max(...finiteWeeks)} 周` : "—" }
      ]
    },
    {
      title: "收入",
      rows: [
        { label: "销售收入", param: "出单×单价×汇率", hint: "实际出单 × 渠道单价 × 汇率", cell: (c) => money(c.revenue), total: money(sum((c) => c.revenue)), strong: true }
      ]
    },
    {
      title: "支出",
      rows: [
        { label: "采购成本", param: `采购单价 ${usd(input.purchaseUnitCost)}/件`, hint: "实际出单 × 采购单价 × 汇率", cell: (c) => money(c.purchaseCost), total: money(sum((c) => c.purchaseCost)) },
        { label: "头程运费", param: `头程单价 ${usd(input.firstLegUnitCost)}/件`, hint: "实际出单 × 头程单价 × 汇率", cell: (c) => money(c.firstLegCost), total: money(sum((c) => c.firstLegCost)) },
        { label: "平台佣金", param: `佣金率 ${percent(input.platformCommissionRate)}`, hint: "销售额 × 平台佣金率（清货商渠道视基础设置开关而定）", cell: (c) => money(c.platformCommission), total: money(sum((c) => c.platformCommission)) },
        { label: "配送费", param: `配送单价 ${usd(input.fulfillmentFee)}/件`, hint: "实际出单 × 配送单价 × 汇率", cell: (c) => money(c.fulfillmentCost), total: money(sum((c) => c.fulfillmentCost)) },
        { label: "仓储费", param: `仓储费 ${usd(assumptions.platformStorageFeePerUnitWeek)}/件/周`, hint: "实际出单 × 仓储费 × 周期 × 汇率", cell: (c) => money(c.storageFee), total: money(sum((c) => c.storageFee)) },
        { label: "推广/佣金", param: `站内广告 ${percent(input.adFeeRate)}·站外单次 ¥${input.offsitePromotionFeePerTime.toFixed(2)}·清货佣金 ${percent(input.clearanceProviderCommissionRate)}`, hint: `站内 = 销售额×广告费率；站外 = 单次费(人民币)×次数×周数${assumptions.offsiteIncludesAdFee ? "＋广告费(销售额×广告费率)" : ""}；清货商 = (收购额−退款额)×佣金率${assumptions.providerIncludesAdFee ? "＋广告费(销售额×广告费率)" : ""}`, cell: (c) => money(c.promotionFee), total: money(sum((c) => c.promotionFee)) },
        { label: "退货损失", param: `退货率 ${percent(input.refundRate)}`, hint: "退货件数 × 渠道单价 × 汇率", cell: (c) => money(c.refundAmount), total: money(sum((c) => c.refundAmount)) },
        { label: "支出合计", param: "—", hint: "采购+头程+平台佣金+配送+仓储+推广/佣金+退货损失", cell: (c) => money(totalSpend(c)), total: money(sum(totalSpend)), strong: true }
      ]
    },
    {
      title: "结果",
      rows: [
        { label: "净利润", param: "收入−支出", hint: "销售收入 − 支出合计", cell: (c) => signed(c.netProfit), total: signed(result.netProfit), strong: true },
        { label: "净利率", param: "—", hint: "净利润 ÷ 销售收入", cell: (c) => percent(c.profitRate), total: percent(result.profitRate) },
        { label: "垫资", param: `站外系数 ${assumptions.offsiteAdvanceFactor}·清货系数 ${assumptions.clearanceProviderAdvanceFactor}`, hint: "佣金 × 对应垫资系数（仅佣金计垫资，不含广告费）", cell: (c) => money(c.advanceAmount), total: money(sum((c) => c.advanceAmount)) }
      ]
    }
  ];

  return (
    <div className="table-scroll">
      <table className="result-table detail-statement">
        <thead>
          <tr>
            <th className="detail-item-col">项目</th>
            <th className="detail-param-col">单价 / 费率</th>
            {channels.map((channel) => (
              <th key={channel.key}>{channel.name}</th>
            ))}
            <th>合计</th>
          </tr>
        </thead>
        <tbody>
          {sections.map((section) => (
            <Fragment key={section.title}>
              <tr className="detail-group-row">
                <td colSpan={channels.length + 3}>{section.title}</td>
              </tr>
              {section.rows.map((row) => (
                <tr key={row.label} className={row.strong ? "detail-strong-row" : undefined}>
                  <td className="detail-item-col" title={row.hint}>
                    {row.label}
                    {row.hint ? <span className="th-hint">?</span> : null}
                  </td>
                  <td className="detail-param-col">{row.param ?? "—"}</td>
                  {channels.map((channel) => (
                    <td key={channel.key}>{row.cell(channel)}</td>
                  ))}
                  <td>{row.total}</td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type ClearanceMetric = "allocation" | "weeks" | "revenue" | "spend" | "cost" | "platformFee" | "promotion" | "refund" | "advance" | "netProfit";

function MetricDetailModal({
  result,
  metric,
  fx,
  assumptions,
  selectedChannels,
  onClose
}: {
  result: SkuResult;
  metric: ClearanceMetric;
  fx: number;
  assumptions: ClearanceAssumptions;
  selectedChannels: ClearanceChannelKey[];
  onClose: () => void;
}) {
  const m2 = (value: number) => decimalCurrency.format(value);
  const usd = (value: number) => `$${value.toFixed(2)}`;
  const input = result.input;
  const channels = pickChannels(result, selectedChannels);
  const filtered = buildClearanceView(result, selectedChannels);
  const channelFilterText =
    selectedChannels.length === 0
      ? ""
      : `（已按清货方式筛选：${clearanceChannelOptions.filter((o) => selectedChannels.includes(o.key)).map((o) => o.name).join("、")}）`;
  const allocSum = assumptions.onsiteAllocationRate + assumptions.offsiteAllocationRate + assumptions.clearanceProviderAllocationRate;
  const allocRatio = (rate: number) => (allocSum > 0 ? rate / allocSum : 0);
  const weeksOf = (c: ChannelResult) => (c.clearanceWeeks >= 999 ? 0 : c.clearanceWeeks);
  // 推广/佣金的计算基数（不含最终等号），三渠道公式不同
  const promoBasis = (c: ChannelResult) => {
    if (c.key === "onsite") return `销售额 ${m2(c.revenue)} × 广告费率 ${percent(input.adFeeRate)}`;
    const base =
      c.key === "offsite"
        ? `¥${input.offsitePromotionFeePerTime.toFixed(2)} × ${assumptions.offsitePromotionsPerWeek} 次/周 × ${weeksOf(c)} 周`
        : `(收购额 ${m2(c.revenue)} − 退款额 ${m2(c.refundAmount)}) × 佣金率 ${percent(input.clearanceProviderCommissionRate)}`;
    if (c.adFee > 0) return `佣金[${base} = ${m2(c.commission)}] + 广告费 ${m2(c.adFee)}`;
    return base;
  };

  const configs: Record<
    ClearanceMetric,
    {
      label: string;
      formula: string;
      channelValue: (c: ChannelResult) => number;
      expr: (c: ChannelResult) => string;
      skuFormula?: string;
      format?: (value: number) => string;
      valueHeader?: string;
    }
  > = {
    allocation: {
      label: "待清货数",
      valueHeader: "件数",
      format: (value) => integer.format(value),
      formula: `待清货数 = 分配库存 ÷ (1 − 退货率 ${percent(input.refundRate)}) 向上取整（含退货补单；清货商不补单）。分配库存 = 总库存 ${integer.format(result.currentStock)} 件 × 分配比例（站内 ${percent(allocRatio(assumptions.onsiteAllocationRate))} / 站外 ${percent(allocRatio(assumptions.offsiteAllocationRate))} / 清货商 ${percent(allocRatio(assumptions.clearanceProviderAllocationRate))}）`,
      channelValue: (c) => c.grossUnits,
      expr: (c) => {
        if (c.key === "provider") return `分配库存 ${integer.format(c.allocatedStock)} 件（不补单）= ${integer.format(c.grossUnits)} 件`;
        return `分配库存 ${integer.format(c.allocatedStock)} ÷ (1 − ${percent(c.refundRate)}) ⌈向上取整⌉ = ${integer.format(c.grossUnits)} 件`;
      }
    },
    weeks: {
      label: "清货周期",
      valueHeader: "周期",
      formula: "各渠道周期 = ⌈待清货数 ÷ 周销量⌉（向上取整）；整体清货周期 = 三渠道中最长的周期（需全部清完）",
      channelValue: (c) => c.clearanceWeeks,
      expr: () => ""
    },
    revenue: {
      label: "总收入",
      formula: "总收入 = 各渠道销售收入之和；\n单渠道销售收入 = 实际出单 × 渠道单价 × 汇率",
      channelValue: (c) => c.revenue,
      expr: (c) => `${integer.format(c.grossUnits)} 件 × ${usd(c.priceUsd)} × ${fx} = ${m2(c.revenue)}`
    },
    spend: {
      label: "总支出",
      formula: "总支出 = 采购/头程 + 平台费 + 推广/佣金 + 退货损失（不含垫资）；\n净利润 = 总收入 − 总支出",
      channelValue: (c) => c.purchaseCost + c.firstLegCost + c.platformFee + c.promotionFee + c.refundAmount,
      expr: (c) =>
        `采购/头程 ${m2(c.purchaseCost + c.firstLegCost)} + 平台费 ${m2(c.platformFee)} + 推广/佣金 ${m2(c.promotionFee)} + 退货损失 ${m2(c.refundAmount)} = ${m2(c.purchaseCost + c.firstLegCost + c.platformFee + c.promotionFee + c.refundAmount)}`,
      skuFormula: `${m2(filtered.cost)} + ${m2(filtered.platformFee)} + ${m2(filtered.promotion)} + ${m2(filtered.refund)} = ${m2(filtered.totalSpend)}`
    },
    cost: {
      label: "采购/头程",
      formula: `采购/头程 = 各渠道（采购成本 + 头程运费）之和；\n采购成本 = 出单 × 采购单价 × 汇率，\n头程运费 = 出单 × 头程单价 × 汇率（采购单价 ${usd(result.input.purchaseUnitCost)}/件，头程单价 ${usd(result.input.firstLegUnitCost)}/件）`,
      channelValue: (c) => c.purchaseCost + c.firstLegCost,
      expr: (c) =>
        `采购 ${integer.format(c.grossUnits)}件 × ${usd(result.input.purchaseUnitCost)} × ${fx} = ${m2(c.purchaseCost)}；头程 ${integer.format(c.grossUnits)}件 × ${usd(result.input.firstLegUnitCost)} × ${fx} = ${m2(c.firstLegCost)}`
    },
    platformFee: {
      label: "平台费",
      formula: `平台费 = 平台佣金 + 配送费 + 仓储费。\n佣金 = 销售额 × 佣金率(${percent(input.platformCommissionRate)})；\n配送 = 出单 × 配送单价(${usd(input.fulfillmentFee)}/件) × 汇率；\n仓储 = 出单 × 仓储费(${usd(assumptions.platformStorageFeePerUnitWeek)}/件/周) × 周期 × 汇率`,
      channelValue: (c) => c.platformFee,
      expr: (c) =>
        `佣金 销售额${m2(c.revenue)}×${percent(input.platformCommissionRate)}=${m2(c.platformCommission)}；配送 ${integer.format(c.grossUnits)}件×${usd(input.fulfillmentFee)}×${fx}=${m2(c.fulfillmentCost)}；仓储 ${integer.format(c.grossUnits)}件×${usd(assumptions.platformStorageFeePerUnitWeek)}×${c.clearanceWeeks >= 999 ? 0 : c.clearanceWeeks}周×${fx}=${m2(c.storageFee)}`
    },
    promotion: {
      label: "推广/佣金",
      formula: `站内 = 销售额 × 广告费率(${percent(input.adFeeRate)})；\n站外 = 单次推广费(¥${input.offsitePromotionFeePerTime.toFixed(2)}，人民币) × ${assumptions.offsitePromotionsPerWeek} 次/周 × 周数${assumptions.offsiteIncludesAdFee ? " + 广告费(销售额×广告费率)" : ""}；\n清货商 = (收购额 − 退款额) × 佣金率(${percent(input.clearanceProviderCommissionRate)})，退款订单不计佣金${assumptions.providerIncludesAdFee ? " + 广告费(销售额×广告费率)" : ""}`,
      channelValue: (c) => c.promotionFee,
      expr: (c) => `${promoBasis(c)} = ${m2(c.promotionFee)}`
    },
    refund: {
      label: "退货损失",
      formula: "退货损失 = 各渠道（退货件数 × 渠道单价 × 汇率）之和；\n退货件数 = 实际出单 × 退货率",
      channelValue: (c) => c.refundAmount,
      expr: (c) => `${integer.format(c.refundUnits)} 件 × ${usd(c.priceUsd)} × ${fx} = ${m2(c.refundAmount)}`
    },
    advance: {
      label: "垫资",
      formula: `垫资 = 佣金 × 垫资系数（仅佣金计垫资，不含广告费）。站内不计垫资；\n站外系数 ${assumptions.offsiteAdvanceFactor}；\n清货商系数 ${assumptions.clearanceProviderAdvanceFactor}`,
      channelValue: (c) => c.advanceAmount,
      expr: (c) => {
        if (c.key === "onsite") return `站内渠道不计垫资 = ${m2(c.advanceAmount)}`;
        const factor = c.key === "offsite" ? assumptions.offsiteAdvanceFactor : assumptions.clearanceProviderAdvanceFactor;
        return `佣金 ${m2(c.commission)} × 系数 ${factor} = ${m2(c.advanceAmount)}`;
      }
    },
    netProfit: {
      label: "净利润",
      formula: "净利润 = 总收入 − 总支出（总支出 = 采购/头程 + 平台费 + 推广/佣金 + 退货损失）",
      channelValue: (c) => c.netProfit,
      expr: (c) => `收入 ${m2(c.revenue)} − 支出 ${m2(c.revenue - c.netProfit)} = ${m2(c.netProfit)}`,
      skuFormula: `总收入 ${m2(filtered.revenue)} − 总支出 ${m2(filtered.totalSpend)} = ${m2(filtered.netProfit)}`
    }
  };

  const config = configs[metric];
  const total = channels.reduce((acc, c) => acc + config.channelValue(c), 0);
  const fmt = config.format ?? m2;
  const ratioForChannel = (c: ChannelResult) =>
    c.key === "onsite"
      ? allocRatio(assumptions.onsiteAllocationRate)
      : c.key === "offsite"
        ? allocRatio(assumptions.offsiteAllocationRate)
        : allocRatio(assumptions.clearanceProviderAllocationRate);
  const sumAllocated = channels.reduce((acc, c) => acc + c.allocatedStock, 0);
  const sumGross = channels.reduce((acc, c) => acc + c.grossUnits, 0);

  // 顶部结果横幅：把该指标的「合计」结果做大号强调，点开即一眼看到结论。
  const bannerLabel =
    metric === "allocation"
      ? "待清货数合计"
      : metric === "weeks"
        ? selectedChannels.length === 0
          ? "整体清货周期"
          : "所选渠道周期"
        : `${config.label}合计`;
  const bannerValue: ReactNode =
    metric === "allocation"
      ? `${integer.format(sumGross)} 件`
      : metric === "weeks"
        ? filtered.weeks >= 999
          ? "无法完成"
          : filtered.weeks > 0
            ? `${filtered.weeks} 周`
            : "—"
        : metric === "netProfit"
          ? colorMoney(total)
          : fmt(total);
  const bannerTone = metric === "netProfit" ? (total >= 0 ? "good" : "bad") : "neutral";

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3>
              {config.label}
              <span className="modal-sub">{result.input.sku || result.input.productName || "未命名 SKU"}</span>
            </h3>
          </div>
          <button className="icon-button" type="button" title="关闭" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        <div className={`modal-banner tone-${bannerTone}`}>
          <span className="modal-banner-label">{bannerLabel}</span>
          <span className="modal-banner-value">{bannerValue}</span>
        </div>
        <div className="modal-formula">
          <span className="modal-formula-tag">公式</span>
          <div className="modal-formula-body">
            {config.formula}
            {channelFilterText ? <span className="modal-filter-note">{channelFilterText}</span> : null}
          </div>
        </div>
        <div className="table-scroll">
          {metric === "allocation" ? (
            <table className="result-table detail-statement">
              <thead>
                <tr>
                  <th className="detail-item-col">步骤</th>
                  {channels.map((channel) => (
                    <th key={channel.key} className="num-col">
                      <ChannelTag channelKey={channel.key} name={channel.name} />
                    </th>
                  ))}
                  <th className="num-col">合计</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="detail-item-col">① 分配比例</td>
                  {channels.map((channel) => (
                    <td key={channel.key} className="num-col">
                      {percent(ratioForChannel(channel))}
                    </td>
                  ))}
                  <td className="num-col">{selectedChannels.length === 0 ? "100%" : "—"}</td>
                </tr>
                <tr>
                  <td className="detail-item-col">② 分配库存 = 总库存 × 比例</td>
                  {channels.map((channel) => (
                    <td key={channel.key} className="num-col">
                      {integer.format(channel.allocatedStock)}
                    </td>
                  ))}
                  <td className="num-col">{integer.format(sumAllocated)}</td>
                </tr>
                <tr>
                  <td className="detail-item-col">③ 退货率</td>
                  {channels.map((channel) => (
                    <td key={channel.key} className="num-col">
                      {percent(channel.refundRate)}
                    </td>
                  ))}
                  <td className="num-col">—</td>
                </tr>
                <tr className="detail-strong-row">
                  <td className="detail-item-col">④ 待清货数 = ⌈② ÷ (1−③)⌉（清货商不补单）</td>
                  {channels.map((channel) => (
                    <td key={channel.key} className="num-col">
                      {integer.format(channel.grossUnits)}
                    </td>
                  ))}
                  <td className="num-col">{integer.format(sumGross)}</td>
                </tr>
              </tbody>
            </table>
          ) : metric === "weeks" ? (
            <table className="result-table">
              <thead>
                <tr>
                  <th>渠道</th>
                  <th>计算过程</th>
                  <th className="num-col">周期</th>
                </tr>
              </thead>
              <tbody>
                {channels.map((channel) => {
                  const weeksText =
                    channel.allocatedStock <= 0 ? "—" : channel.clearanceWeeks >= 999 ? "无法完成" : `${channel.clearanceWeeks} 周`;
                  const exprText =
                    channel.allocatedStock <= 0
                      ? "未分配库存"
                      : channel.weeklySales <= 0
                        ? `待清货数 ${integer.format(channel.grossUnits)} ÷ 周销量 0 → 无法完成`
                        : `待清货数 ${integer.format(channel.grossUnits)} ÷ 周销量 ${integer.format(channel.weeklySales)} ⌈向上取整⌉ = ${channel.clearanceWeeks} 周`;
                  return (
                    <tr key={channel.key}>
                      <td><ChannelTag channelKey={channel.key} name={channel.name} /></td>
                      <td className="modal-expr">{exprText}</td>
                      <td className="num-col">{weeksText}</td>
                    </tr>
                  );
                })}
                <tr className="detail-strong-row">
                  <td>{selectedChannels.length === 0 ? "整体清货周期" : "所选渠道周期"}</td>
                  <td className="modal-expr">取所选渠道中最长周期（需全部清完）</td>
                  <td className="num-col">{filtered.weeks >= 999 ? "无法完成" : filtered.weeks > 0 ? `${filtered.weeks} 周` : "—"}</td>
                </tr>
              </tbody>
            </table>
          ) : (
            <table className="result-table">
              <thead>
                <tr>
                  <th>渠道</th>
                  <th>计算过程</th>
                  <th className="num-col">{config.valueHeader ?? "金额"}</th>
                </tr>
              </thead>
              <tbody>
                {channels.map((channel) => (
                  <tr key={channel.key}>
                    <td><ChannelTag channelKey={channel.key} name={channel.name} /></td>
                    <td className="modal-expr">{config.expr(channel)}</td>
                    <td className="num-col">{fmt(config.channelValue(channel))}</td>
                  </tr>
                ))}
                <tr className="detail-strong-row">
                  <td>合计</td>
                  <td className="modal-expr">{config.skuFormula ?? fmt(total)}</td>
                  <td className="num-col">{metric === "netProfit" ? colorMoney(total) : fmt(total)}</td>
                </tr>
              </tbody>
            </table>
          )}
        </div>
        <p className="modal-tip">
          {metric === "allocation"
            ? "提示：待清货数已含退货补单（站内/站外 = ⌈分配库存 ÷ (1−退货率)⌉，清货商按分配库存），因此三渠道合计会略大于总库存；收入按待清货数计算。"
            : metric === "weeks"
              ? "提示：整体清货周期取三渠道中最长者；若某渠道有库存但周销量为 0，则无法完成清货。"
              : `提示：金额按汇率 ${fx} 由美元折算为人民币；想看完整逐项损益，可查看上方表格或本页明细。`}
        </p>
      </div>
    </div>
  );
}

function colorMoney(value: number) {
  return <span className={value >= 0 ? "positive" : "negative"}>{currency.format(value)}</span>;
}

function colorRate(value: number, threshold: number) {
  return <span className={value <= threshold ? "positive" : "negative"}>{percent(value)}</span>;
}

function updateRow<T extends { id: string }>(rows: T[], id: string, key: keyof T, value: string | number | boolean): T[] {
  return rows.map((row) => (row.id === id ? { ...row, [key]: value } : row));
}

function matchesQuery(values: Array<string | number | undefined>, query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return values.some((value) => String(value ?? "").toLowerCase().includes(needle));
}

function filterResults<T extends ProductBudgetResult | AdBudgetResult | ReviewBudgetResult>(rows: T[], query: string) {
  return rows.filter((row) => matchesQuery([row.input.sku, row.input.asin, row.input.productName], query));
}

function filterClearance(rows: SkuResult[], query: string) {
  return rows.filter((row) => matchesQuery([row.input.sku, row.input.asin, row.input.productName], query));
}

function App() {
  const [calculation, setCalculation] = useState<WorkspaceResponse | null>(null);
  const [activePage, setActivePage] = useState<PageKey>("overview");
  const [query, setQuery] = useState("");
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const boot = async () => {
      try {
        setCalculation(await api.getWorkspace());
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "初始化失败");
      } finally {
        setLoading(false);
      }
    };
    void boot();
  }, []);

  const mutate = (updater: (workspace: BudgetWorkspace) => BudgetWorkspace) => {
    setCalculation((current) => {
      if (!current) return current;
      const nextWorkspace = {
        ...updater(current.workspace),
        updatedAt: new Date().toISOString()
      };
      setDirty(true);
      return { ...calculateWorkspace(nextWorkspace), plans: current.plans, activeId: current.activeId };
    });
  };

  const confirmDiscardIfDirty = () =>
    !dirty || window.confirm("当前方案有未保存的修改，切换/操作将丢失这些修改，确定继续？");

  const handleSwitchPlan = async (id: string) => {
    if (!calculation || id === calculation.activeId) return;
    if (!confirmDiscardIfDirty()) return;
    setLoading(true);
    setMessage("");
    try {
      setCalculation(await api.switchPlan(id));
      setDirty(false);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "切换方案失败");
    } finally {
      setLoading(false);
    }
  };

  const handleCreatePlan = async () => {
    if (!confirmDiscardIfDirty()) return;
    const name = window.prompt("请输入新方案名称", "新建方案");
    if (name === null) return;
    setLoading(true);
    setMessage("");
    try {
      setCalculation(await api.createPlan(name.trim() || "新建方案"));
      setDirty(false);
      setMessage("已创建新方案");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "新增方案失败");
    } finally {
      setLoading(false);
    }
  };

  const handleRenamePlan = async () => {
    if (!calculation) return;
    const name = window.prompt("重命名当前方案", calculation.workspace.name);
    if (name === null || !name.trim()) return;
    setMessage("");
    try {
      setCalculation(await api.renamePlan(calculation.activeId, name.trim()));
      setDirty(false);
      setMessage("已重命名");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "重命名失败");
    }
  };

  const handleDeletePlan = async () => {
    if (!calculation) return;
    if (calculation.plans.length <= 1) {
      setMessage("至少保留一个方案，无法删除");
      return;
    }
    if (!window.confirm(`确定删除方案「${calculation.workspace.name}」？该操作不可恢复。`)) return;
    setLoading(true);
    setMessage("");
    try {
      setCalculation(await api.deletePlan(calculation.activeId));
      setDirty(false);
      setMessage("已删除方案");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "删除方案失败");
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!calculation) return;
    setSaving(true);
    setMessage("");
    try {
      const saved = await api.saveWorkspace(calculation.workspace);
      setCalculation(saved);
      setDirty(false);
      setMessage("已保存");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setLoading(true);
    try {
      const reset = await api.resetWorkspace();
      setCalculation(reset);
      setDirty(false);
      setMessage("已重置为样例数据");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "重置失败");
    } finally {
      setLoading(false);
    }
  };

  if (loading && !calculation) {
    return (
      <main className="app-shell">
        <div className="loading-panel">
          <RefreshCw className="spin" size={22} />
          <span>加载中</span>
        </div>
      </main>
    );
  }

  if (!calculation) {
    return (
      <main className="app-shell">
        <div className="loading-panel">
          <AlertTriangle size={22} />
          <span>{message || "暂无数据"}</span>
        </div>
      </main>
    );
  }

  const pageContent =
    activePage === "overview" ? (
      <WorkspaceDashboard calculation={calculation} />
    ) : activePage === "products" ? (
      <ProductModule calculation={calculation} query={query} mutate={mutate} />
    ) : activePage === "ads" ? (
      <AdsModule calculation={calculation} query={query} mutate={mutate} />
    ) : activePage === "reviews" ? (
      <ReviewsModule calculation={calculation} query={query} mutate={mutate} />
    ) : (
      <ClearanceModule calculation={calculation} query={query} mutate={mutate} />
    );

  return (
    <main className="app-shell">
      <div className="workspace-layout">
        <SidebarNav active={activePage} onChange={setActivePage} />
        <div className="workspace-main">
          <header className="topbar">
            <div className="brand-block">
              <div className="brand-icon">
                <FileSpreadsheet size={22} />
              </div>
              <div>
                <span className="page-kicker">当前方案 · {calculation.workspace.name}</span>
                <h1>{navigationMeta[activePage].label}</h1>
                <p>{navigationMeta[activePage].description}</p>
              </div>
            </div>
            <div className="toolbar">
              <span className={dirty ? "dirty-dot active" : "dirty-dot"}>{dirty ? "有未保存更改" : message || "数据已同步"}</span>
              <button className="button secondary subtle-danger" type="button" onClick={handleReset}>
                <RotateCcw size={16} />
                重置样例
              </button>
              <button className="button secondary" type="button" onClick={() => (window.location.href = "/api/workspace/export")}>
                <Download size={16} />
                导出 Excel
              </button>
              <button className="button primary" type="button" onClick={handleSave} disabled={saving || !dirty}>
                <Save size={16} />
                {saving ? "保存中" : dirty ? "保存" : "已保存"}
              </button>
            </div>
          </header>

          <section className="scenario-strip">
            <div className="labeled-control plan-control">
              <span>预算方案</span>
              <div className="plan-bar">
                <select
                  className="plan-select"
                  value={calculation.activeId}
                  aria-label="选择预算方案"
                  title="选择预算方案，切换查看"
                  onChange={(event) => handleSwitchPlan(event.target.value)}
                >
                  {calculation.plans.map((plan: PlanMeta) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.name}（{plan.skuCount} 条）
                    </option>
                  ))}
                </select>
                <button className="icon-button" type="button" title="新增方案" aria-label="新增方案" onClick={handleCreatePlan}>
                  <FilePlus2 size={16} />
                </button>
                <button className="icon-button" type="button" title="重命名当前方案" aria-label="重命名当前方案" onClick={handleRenamePlan}>
                  <Pencil size={15} />
                </button>
                <button className="icon-button danger" type="button" title="删除当前方案" aria-label="删除当前方案" onClick={handleDeletePlan}>
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
            <div className="labeled-control">
              <span>全局汇率</span>
              <div className="field-control compact-rate" title="美元兑人民币汇率，所有带 $ 的金额按此折算为人民币">
                <input
                  type="number"
                  min={0}
                  step={0.0001}
                  aria-label="美元兑人民币汇率"
                  value={calculation.workspace.exchangeRate}
                  onChange={(event) => mutate((workspace) => ({ ...workspace, exchangeRate: Number(event.target.value) }))}
                />
                <em>¥/$</em>
              </div>
            </div>
            <div className="labeled-control search-control">
              <span>搜索定位</span>
              <div className="search-box">
                <Search size={16} />
                <input value={query} placeholder="搜索 SKU / ASIN / 商品名称" aria-label="搜索" onChange={(event) => setQuery(event.target.value)} />
              </div>
            </div>
          </section>

          <p className="currency-note">
            录入说明：表头带 <strong>$</strong> 的金额请按<strong>美元</strong>录入，带 <strong>%</strong> 的按百分比录入；测算结果统一按上方汇率折算为<strong>人民币（¥）</strong>展示。将鼠标悬停在表头 <span className="th-hint">?</span> 上可查看各字段口径。
          </p>

          {pageContent}
        </div>
      </div>
    </main>
  );
}

export default App;

import type {
  AdBudgetInput,
  AdBudgetResult,
  BudgetWorkspace,
  ChannelResult,
  ClearanceAssumptions,
  ClearanceChannelKey,
  ClearanceScenario,
  ClearanceSkuInput,
  DashboardSummary,
  ModuleSummary,
  ProductBudgetInput,
  ProductBudgetResult,
  ReviewBudgetInput,
  ReviewBudgetResult,
  RiskLevel,
  ScenarioCalculation,
  SkuResult,
  WorkspaceCalculation
} from "../types";

const EPSILON = 0.00001;

const toNumber = (value: unknown, fallback = 0): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const clampRate = (rate: number): number => Math.min(Math.max(toNumber(rate), 0), 0.99);

const money = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

const safeDivide = (numerator: number, denominator: number): number =>
  denominator === 0 ? 0 : numerator / denominator;

const makeId = (): string => {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
};

export const defaultAssumptions: ClearanceAssumptions = {
  exchangeRate: 7.2,
  clearanceProviderAllocationRate: 0.6,
  onsiteAllocationRate: 0.25,
  offsiteAllocationRate: 0.15,
  offsiteAdvanceFactor: 1,
  clearanceProviderAdvanceFactor: 0.3,
  offsitePromotionsPerWeek: 1,
  platformStorageFeePerUnitWeek: 0,
  providerIncludesPlatformFee: true,
  offsiteIncludesAdFee: false,
  providerIncludesAdFee: false
};

export const createEmptySku = (): ClearanceSkuInput => ({
  id: makeId(),
  sku: "",
  asin: "",
  productName: "",
  currentStock: 0,
  purchaseUnitCost: 0,
  firstLegUnitCost: 0,
  fulfillmentFee: 0,
  platformCommissionRate: 0.15,
  refundRate: 0.08,
  adFeeRate: 0.3,
  onsitePrice: 0,
  offsitePrice: 0,
  clearanceProviderPrice: 0,
  onsiteWeeklySales: 0,
  offsiteWeeklySales: 0,
  clearanceProviderWeeklySales: 0,
  offsitePromotionFeePerTime: 0,
  clearanceProviderCommissionRate: 0.3
});

const normalizeAllocation = (assumptions: ClearanceAssumptions) => {
  const onsite = Math.max(0, toNumber(assumptions.onsiteAllocationRate));
  const offsite = Math.max(0, toNumber(assumptions.offsiteAllocationRate));
  const provider = Math.max(0, toNumber(assumptions.clearanceProviderAllocationRate));
  const sum = onsite + offsite + provider;

  if (sum <= EPSILON) {
    return {
      onsite: 0,
      offsite: 0,
      provider: 0,
      sum
    };
  }

  return {
    onsite: onsite / sum,
    offsite: offsite / sum,
    provider: provider / sum,
    sum
  };
};

const allocateStock = (stock: number, assumptions: ClearanceAssumptions) => {
  const normalized = normalizeAllocation(assumptions);
  const currentStock = Math.max(0, Math.round(toNumber(stock)));
  const onsite = Math.round(currentStock * normalized.onsite);
  const offsite = Math.round(currentStock * normalized.offsite);
  const provider = Math.max(0, currentStock - onsite - offsite);

  return { onsite, offsite, provider };
};

const getGrossUnits = (allocatedStock: number, refundRate: number, grossUpRefunds: boolean) => {
  if (allocatedStock <= 0) return 0;
  if (!grossUpRefunds) return allocatedStock;
  const safeRefundRate = clampRate(refundRate);
  return Math.ceil(allocatedStock / (1 - safeRefundRate));
};

interface ChannelOptions {
  key: ClearanceChannelKey;
  name: string;
  allocatedStock: number;
  priceUsd: number;
  weeklySales: number;
  refundRate: number;
  exchangeRate: number;
  purchaseUnitCost: number;
  firstLegUnitCost: number;
  fulfillmentFee: number;
  platformCommissionRate: number;
  storageFeePerUnitWeek: number;
  promotionFeeRmb: number;
  adFeeRmb: number;
  advanceFactor: number;
  includesPlatformFee: boolean;
  grossUpRefunds: boolean;
}

const calculateChannel = (options: ChannelOptions): ChannelResult => {
  const refundRate = clampRate(options.refundRate);
  const exchangeRate = Math.max(0, toNumber(options.exchangeRate));
  const allocatedStock = Math.max(0, Math.round(toNumber(options.allocatedStock)));
  const priceUsd = Math.max(0, toNumber(options.priceUsd));
  const weeklySales = Math.max(0, toNumber(options.weeklySales));
  const grossUnits = getGrossUnits(allocatedStock, refundRate, options.grossUpRefunds);
  const clearanceWeeks =
    allocatedStock <= 0 ? 0 : weeklySales <= 0 ? 999 : Math.max(1, Math.ceil(grossUnits / weeklySales));
  const refundUnits = Math.round(grossUnits * refundRate);
  const revenueUsd = grossUnits * priceUsd;
  const refundUsd = refundUnits * priceUsd;
  const revenue = money(revenueUsd * exchangeRate);
  const purchaseCost = money(grossUnits * Math.max(0, options.purchaseUnitCost) * exchangeRate);
  const firstLegCost = money(grossUnits * Math.max(0, options.firstLegUnitCost) * exchangeRate);
  const platformCommission = options.includesPlatformFee
    ? money(revenueUsd * clampRate(options.platformCommissionRate) * exchangeRate)
    : 0;
  const fulfillmentCost = options.includesPlatformFee
    ? money(grossUnits * Math.max(0, options.fulfillmentFee) * exchangeRate)
    : 0;
  const storageFee = options.includesPlatformFee
    ? money(grossUnits * Math.max(0, options.storageFeePerUnitWeek) * Math.max(0, clearanceWeeks) * exchangeRate)
    : 0;
  const platformFee = money(platformCommission + fulfillmentCost + storageFee);
  // 推广/佣金拆分为两部分（均已折算为人民币）：
  //   commission 佣金：站内=广告费本身；站外=站外推广费基数(单次×次数×周数)；清货商=收购佣金。
  //   adFee 推广费/广告费：站外/清货商渠道按开关可选叠加的广告费。
  // 推广/佣金合计 promotionFee = 佣金 + 广告费。
  const adFee = money(Math.max(0, options.adFeeRmb));
  const commission = money(Math.max(0, options.promotionFeeRmb));
  const promotionFee = money(commission + adFee);
  const refundAmount = money(refundUsd * exchangeRate);
  // 垫资仅针对「佣金」（站外推广 / 清货商清货的佣金）计提，不含广告费。
  const advanceAmount = money(commission * Math.max(0, options.advanceFactor));
  const netProfit = money(revenue - purchaseCost - firstLegCost - platformFee - promotionFee - refundAmount);
  const profitRate = safeDivide(netProfit, revenue);
  const warnings: string[] = [];

  if (allocatedStock > 0 && weeklySales <= 0) {
    warnings.push(`${options.name}已分配库存但周销量为 0`);
  }

  if (allocatedStock > 0 && priceUsd <= 0) {
    warnings.push(`${options.name}售价未填写`);
  }

  return {
    key: options.key,
    name: options.name,
    allocatedStock,
    grossUnits,
    weeklySales,
    clearanceWeeks,
    refundRate,
    refundUnits,
    priceUsd,
    revenueUsd: money(revenueUsd),
    refundUsd: money(refundUsd),
    revenue,
    purchaseCost,
    firstLegCost,
    platformCommission,
    fulfillmentCost,
    storageFee,
    platformFee,
    promotionFee,
    commission,
    adFee,
    refundAmount,
    advanceAmount,
    netProfit,
    profitRate,
    warnings
  };
};

const buildSuggestion = (result: Omit<SkuResult, "suggestion" | "riskLevel">) => {
  if (result.warnings.length > 0) {
    return {
      riskLevel: "bad" as const,
      suggestion: "参数缺失，需先补齐销量或售价"
    };
  }

  if (result.netProfit >= 0 && result.clearanceWeeks <= 4) {
    return {
      riskLevel: "good" as const,
      suggestion: "建议执行，利润为正且周期可控"
    };
  }

  if (result.netProfit >= 0) {
    return {
      riskLevel: "watch" as const,
      suggestion: "可执行，建议压缩清货周期"
    };
  }

  if (result.netProfit > -result.totalCost * 0.2) {
    return {
      riskLevel: "watch" as const,
      suggestion: "小亏止损，可调整渠道比例"
    };
  }

  return {
    riskLevel: "bad" as const,
    suggestion: "重亏风险，建议重新定价或降低费用"
  };
};

export const calculateSku = (input: ClearanceSkuInput, assumptions: ClearanceAssumptions): SkuResult => {
  const allocation = allocateStock(input.currentStock, assumptions);
  const exchangeRate = Math.max(0, toNumber(assumptions.exchangeRate));
  const storageFeePerUnitWeek = Math.max(0, toNumber(assumptions.platformStorageFeePerUnitWeek));
  // 清货商按「成交订单」结算佣金：产生退款的订单不计佣金，故佣金基数需扣除退款数量。
  // 此处退款数量口径与清货商渠道（不补单）保持一致：refundUnits = round(分配库存 × 退货率)。
  const providerRefundRate = clampRate(input.refundRate);
  const providerAllocated = Math.max(0, Math.round(toNumber(allocation.provider)));
  const providerRefundUnits = Math.round(providerAllocated * providerRefundRate);
  const providerCommissionableUnits = Math.max(0, providerAllocated - providerRefundUnits);
  const providerCommissionUsd =
    providerCommissionableUnits * Math.max(0, input.clearanceProviderPrice) * clampRate(input.clearanceProviderCommissionRate);

  const onsite = calculateChannel({
    key: "onsite",
    name: "站内广告",
    allocatedStock: allocation.onsite,
    priceUsd: input.onsitePrice,
    weeklySales: input.onsiteWeeklySales,
    refundRate: input.refundRate,
    exchangeRate,
    purchaseUnitCost: input.purchaseUnitCost,
    firstLegUnitCost: input.firstLegUnitCost,
    fulfillmentFee: input.fulfillmentFee,
    platformCommissionRate: input.platformCommissionRate,
    storageFeePerUnitWeek,
    // 站内广告费 = 出单 × 售价(美元) × 广告费率 × 汇率
    promotionFeeRmb:
      getGrossUnits(allocation.onsite, input.refundRate, true) * Math.max(0, input.onsitePrice) * clampRate(input.adFeeRate) * exchangeRate,
    // 站内渠道的「推广/佣金」本身即广告费，无需再额外叠加
    adFeeRmb: 0,
    advanceFactor: 0,
    includesPlatformFee: true,
    grossUpRefunds: true
  });

  const offsiteWeeksPreview =
    allocation.offsite <= 0 || input.offsiteWeeklySales <= 0
      ? allocation.offsite <= 0
        ? 0
        : 999
      : Math.max(1, Math.ceil(getGrossUnits(allocation.offsite, input.refundRate, true) / input.offsiteWeeklySales));

  const offsite = calculateChannel({
    key: "offsite",
    name: "站外推广",
    allocatedStock: allocation.offsite,
    priceUsd: input.offsitePrice,
    weeklySales: input.offsiteWeeklySales,
    refundRate: input.refundRate,
    exchangeRate,
    purchaseUnitCost: input.purchaseUnitCost,
    firstLegUnitCost: input.firstLegUnitCost,
    fulfillmentFee: input.fulfillmentFee,
    platformCommissionRate: input.platformCommissionRate,
    storageFeePerUnitWeek,
    // 站外推广费本身即人民币，不再乘汇率
    promotionFeeRmb:
      Math.max(0, input.offsitePromotionFeePerTime) *
      Math.max(0, assumptions.offsitePromotionsPerWeek) *
      Math.max(0, offsiteWeeksPreview),
    // 站外广告费（开关开启时叠加）= 出单 × 售价(美元) × 广告费率 × 汇率
    adFeeRmb: assumptions.offsiteIncludesAdFee
      ? getGrossUnits(allocation.offsite, input.refundRate, true) * Math.max(0, input.offsitePrice) * clampRate(input.adFeeRate) * exchangeRate
      : 0,
    advanceFactor: Math.max(0, assumptions.offsiteAdvanceFactor),
    includesPlatformFee: true,
    grossUpRefunds: true
  });

  const provider = calculateChannel({
    key: "provider",
    name: "清货商清货",
    allocatedStock: allocation.provider,
    priceUsd: input.clearanceProviderPrice,
    weeklySales: input.clearanceProviderWeeklySales,
    refundRate: input.refundRate,
    exchangeRate,
    purchaseUnitCost: input.purchaseUnitCost,
    firstLegUnitCost: input.firstLegUnitCost,
    fulfillmentFee: input.fulfillmentFee,
    platformCommissionRate: input.platformCommissionRate,
    storageFeePerUnitWeek,
    // 清货商佣金 = (分配库存 − 退款数量) × 收购价(美元) × 佣金率，再换算成人民币（退款订单不计佣金）
    promotionFeeRmb: providerCommissionUsd * exchangeRate,
    // 清货商广告费（开关开启时叠加）= 分配库存(清货商不补单) × 收购价(美元) × 广告费率 × 汇率
    adFeeRmb: assumptions.providerIncludesAdFee
      ? providerAllocated * Math.max(0, input.clearanceProviderPrice) * clampRate(input.adFeeRate) * exchangeRate
      : 0,
    advanceFactor: Math.max(0, assumptions.clearanceProviderAdvanceFactor),
    includesPlatformFee: assumptions.providerIncludesPlatformFee,
    grossUpRefunds: false
  });

  const channels = [onsite, offsite, provider];
  const totalRevenue = money(channels.reduce((sum, channel) => sum + channel.revenue, 0));
  const totalCost = money(channels.reduce((sum, channel) => sum + channel.purchaseCost + channel.firstLegCost, 0));
  const platformFee = money(channels.reduce((sum, channel) => sum + channel.platformFee, 0));
  const totalPromotionFee = money(channels.reduce((sum, channel) => sum + channel.promotionFee, 0));
  const totalRefund = money(channels.reduce((sum, channel) => sum + channel.refundAmount, 0));
  const totalFee = money(platformFee + totalPromotionFee);
  const totalAdvance = money(channels.reduce((sum, channel) => sum + channel.advanceAmount, 0));
  const netProfit = money(totalRevenue - totalCost - platformFee - totalPromotionFee - totalRefund);
  const clearanceWeeks = Math.max(...channels.map((channel) => channel.clearanceWeeks));
  const warnings = channels.flatMap((channel) => channel.warnings);
  const baseResult = {
    input,
    channels,
    currentStock: Math.max(0, Math.round(input.currentStock)),
    clearanceWeeks,
    totalGrossUnits: channels.reduce((sum, channel) => sum + channel.grossUnits, 0),
    totalRevenue,
    totalCost,
    platformFee,
    totalPromotionFee,
    totalRefund,
    totalFee,
    totalAdvance,
    netProfit,
    profitRate: safeDivide(netProfit, totalRevenue),
    warnings
  };
  const suggestion = buildSuggestion(baseResult);

  return {
    ...baseResult,
    ...suggestion
  };
};

export const calculateScenario = (scenario: ClearanceScenario): ScenarioCalculation => {
  const assumptions = { ...defaultAssumptions, ...scenario.assumptions };
  const results = scenario.skus
    .filter((sku) => sku.sku.trim() || sku.productName.trim())
    .map((sku) => calculateSku(sku, assumptions));
  const totalRevenue = money(results.reduce((sum, result) => sum + result.totalRevenue, 0));
  const totalCost = money(results.reduce((sum, result) => sum + result.totalCost, 0));
  const platformFee = money(results.reduce((sum, result) => sum + result.platformFee, 0));
  const totalPromotionFee = money(results.reduce((sum, result) => sum + result.totalPromotionFee, 0));
  const totalRefund = money(results.reduce((sum, result) => sum + result.totalRefund, 0));
  const totalFee = money(platformFee + totalPromotionFee);
  const totalAdvance = money(results.reduce((sum, result) => sum + result.totalAdvance, 0));
  const netProfit = money(totalRevenue - totalCost - platformFee - totalPromotionFee - totalRefund);
  const skuCount = results.length;
  const totalStock = results.reduce((sum, result) => sum + result.currentStock, 0);
  const finiteWeeks = results.map((result) => result.clearanceWeeks).filter((weeks) => weeks < 999);
  const maxClearanceWeeks = finiteWeeks.length ? Math.max(...finiteWeeks) : 0;
  const averageClearanceWeeks = finiteWeeks.length
    ? Math.round((finiteWeeks.reduce((sum, weeks) => sum + weeks, 0) / finiteWeeks.length) * 10) / 10
    : 0;
  const allocation = normalizeAllocation(assumptions);
  const allocationWarning =
    Math.abs(allocation.sum - 1) > 0.0001 ? `三渠道分配比例当前合计 ${(allocation.sum * 100).toFixed(1)}%` : null;

  const channelRevenue = ["onsite", "offsite", "provider"].map((key) => {
    const channel = key as ClearanceChannelKey;
    const name = channel === "onsite" ? "站内广告" : channel === "offsite" ? "站外推广" : "清货商清货";
    return {
      name,
      value: money(results.reduce((sum, result) => sum + (result.channels.find((item) => item.key === channel)?.revenue ?? 0), 0))
    };
  });

  const channelStock = ["onsite", "offsite", "provider"].map((key) => {
    const channel = key as ClearanceChannelKey;
    const name = channel === "onsite" ? "站内广告" : channel === "offsite" ? "站外推广" : "清货商清货";
    return {
      name,
      value: results.reduce((sum, result) => sum + (result.channels.find((item) => item.key === channel)?.allocatedStock ?? 0), 0)
    };
  });

  const summary: DashboardSummary = {
    skuCount,
    totalStock,
    maxClearanceWeeks,
    averageClearanceWeeks,
    totalRevenue,
    totalCost,
    platformFee,
    totalPromotionFee,
    totalRefund,
    totalFee,
    totalAdvance,
    netProfit,
    profitRate: safeDivide(netProfit, totalRevenue),
    lossSkuCount: results.filter((result) => result.netProfit < 0).length,
    highRiskSkuCount: results.filter((result) => result.riskLevel === "bad").length,
    channelRevenue,
    channelStock,
    costStructure: [
      { name: "采购+头程", value: totalCost },
      { name: "平台费", value: platformFee },
      { name: "推广费", value: totalPromotionFee },
      { name: "退款", value: totalRefund }
    ]
  };

  return {
    scenario: {
      ...scenario,
      assumptions
    },
    results,
    summary,
    allocationSum: allocation.sum,
    allocationWarning
  };
};

export const seededScenario = (): ClearanceScenario => {
  const now = new Date().toISOString();

  return {
    id: makeId(),
    name: "清货预测模型样例",
    createdAt: now,
    updatedAt: now,
    assumptions: defaultAssumptions,
    skus: [
      {
        id: makeId(),
        sku: "SKU-001",
        asin: "B0XXXXX001",
        productName: "Example 瑜伽垫",
        currentStock: 500,
        purchaseUnitCost: 2.57,
        firstLegUnitCost: 1.11,
        platformCommissionRate: 0.15,
        fulfillmentFee: 4.5,
        refundRate: 0.08,
        adFeeRate: 0.3,
        onsitePrice: 14.99,
        offsitePrice: 9.99,
        clearanceProviderPrice: 5,
        onsiteWeeklySales: 35,
        offsiteWeeklySales: 140,
        clearanceProviderWeeklySales: 300,
        offsitePromotionFeePerTime: 350,
        clearanceProviderCommissionRate: 0.3
      },
      {
        id: makeId(),
        sku: "SKU-002",
        asin: "B0XXXXX002",
        productName: "Example 手机支架",
        currentStock: 1200,
        purchaseUnitCost: 0.72,
        firstLegUnitCost: 0.35,
        platformCommissionRate: 0.15,
        fulfillmentFee: 3.2,
        refundRate: 0.07,
        adFeeRate: 0.25,
        onsitePrice: 9.99,
        offsitePrice: 6.99,
        clearanceProviderPrice: 3.5,
        onsiteWeeklySales: 56,
        offsiteWeeklySales: 210,
        clearanceProviderWeeklySales: 720,
        offsitePromotionFeePerTime: 560,
        clearanceProviderCommissionRate: 0.3
      },
      {
        id: makeId(),
        sku: "SKU-003",
        asin: "B0XXXXX003",
        productName: "Example LED灯带",
        currentStock: 800,
        purchaseUnitCost: 1.67,
        firstLegUnitCost: 0.83,
        platformCommissionRate: 0.15,
        fulfillmentFee: 3.8,
        refundRate: 0.09,
        adFeeRate: 0.28,
        onsitePrice: 19.99,
        offsitePrice: 12.99,
        clearanceProviderPrice: 7,
        onsiteWeeklySales: 42,
        offsiteWeeklySales: 175,
        clearanceProviderWeeklySales: 480,
        offsitePromotionFeePerTime: 420,
        clearanceProviderCommissionRate: 0.3
      }
    ]
  };
};

const buildRisk = (netProfit: number, revenue: number, watchFloorRate = -0.1): RiskLevel => {
  if (netProfit >= 0 && safeDivide(netProfit, revenue) >= 0.1) return "good";
  if (netProfit >= revenue * watchFloorRate) return "watch";
  return "bad";
};

const buildProductSuggestion = (
  riskLevel: RiskLevel,
  profitRate: number,
  roi: number,
  grossMarginRate: number,
  breakEvenUnits: number,
  expectedUnits: number
) => {
  if (breakEvenUnits === -1) return "单位边际贡献为负，开发费无法回收，建议重构售价或成本";
  if (breakEvenUnits > 0 && expectedUnits > 0 && breakEvenUnits > expectedUnits)
    return `预估销量低于保本销量(${breakEvenUnits} 件)，开发费难回收，建议加大销量或压低开发费`;
  if (grossMarginRate < 0.2) return "毛利率偏低(<20%)，抗风险能力弱，建议优化采购/物流成本";
  if (riskLevel === "good" && roi >= 0.3) return "建议开发，利润率和 ROI 均较好";
  if (riskLevel === "good") return "可开发，建议继续压低成本";
  if (profitRate >= 0) return "谨慎开发，需关注广告和退款波动";
  return "暂不建议开发，需调整售价或成本结构";
};

const buildAdSuggestion = (
  riskLevel: RiskLevel,
  acos: number,
  targetAcos: number,
  breakEvenAcos: number,
  budgetUsageRate: number,
  adSalesRatio: number,
  ctr: number
) => {
  if (acos > breakEvenAcos) return "ACOS 已超保本线，广告处于亏损投放，建议优化或暂停";
  if (budgetUsageRate > 1.1) return "广告超预算，建议收紧预算或优化投放";
  if (ctr > 0 && ctr < 0.003) return "点击率偏低(<0.3%)，建议优化主图/标题/精准度提升 CTR";
  if (acos > targetAcos) return "ACOS 超目标，建议降价测试或优化关键词";
  if (adSalesRatio > 0.8) return "广告依赖度过高(>80%)，自然单薄弱，建议夯实 Listing 与自然排名";
  if (riskLevel === "good") return "广告表现健康，可按节奏放量";
  if (riskLevel === "watch") return "广告基本可控，需持续跟踪利润";
  return "广告后利润偏低，建议暂停或重构投放";
};

const COMPLIANCE_RISK_KEYWORDS = ["刷", "操纵", "虚假", "返现", "返款", "review group", "fake"];

const buildReviewSuggestion = (
  riskLevel: RiskLevel,
  costPerFeedback: number,
  costPerOrder: number,
  feedbackRate: number,
  reviewType: string
) => {
  const type = (reviewType || "").toLowerCase();
  if (COMPLIANCE_RISK_KEYWORDS.some((keyword) => type.includes(keyword.toLowerCase())))
    return "⚠ 合规风险：涉嫌操纵评论，违反平台政策易封号，建议改用 Vine/达人测款等合规渠道";
  if (feedbackRate > 0 && feedbackRate < 0.1) return "留评率偏低(<10%)，建议优化跟评话术或更换测评渠道";
  if (riskLevel === "good") return "投入产出较好，可进入下一轮放量";
  if (riskLevel === "watch") return `可小规模执行，反馈成本约 ¥${Math.round(costPerFeedback)}`;
  if (costPerOrder > 0) return "成本偏高，建议降低样品或服务费用";
  return "缺少转化目标，建议补齐订单或反馈预估";
};

export const createEmptyProduct = (): ProductBudgetInput => ({
  id: makeId(),
  sku: "",
  asin: "",
  productName: "",
  category: "",
  targetMarket: "US",
  expectedUnits: 0,
  sellingPrice: 0,
  purchaseUnitCost: 0,
  firstLegUnitCost: 0,
  fulfillmentFee: 0,
  storageFee: 0,
  platformCommissionRate: 0.15,
  paymentFeeRate: 0.03,
  refundRate: 0.08,
  returnUnsellableRate: 0.3,
  discountRate: 0.05,
  adCostRate: 0.2,
  taxRate: 0,
  developmentCost: 0,
  turnoverDays: 60,
  targetNetMarginRate: 0.2
});

export const createEmptyAd = (): AdBudgetInput => ({
  id: makeId(),
  sku: "",
  asin: "",
  productName: "",
  period: new Date().toISOString().slice(0, 7),
  plannedBudget: 0,
  actualSpend: 0,
  targetSales: 0,
  adSales: 0,
  naturalSales: 0,
  targetAcos: 0.25,
  cpc: 0,
  impressions: 0,
  clicks: 0,
  orders: 0,
  grossMarginRate: 0.35,
  otherFeesRate: 0.05
});

export const createEmptyReview = (): ReviewBudgetInput => ({
  id: makeId(),
  sku: "",
  asin: "",
  productName: "",
  reviewType: "样品测试",
  sampleQuantity: 0,
  sampleUnitCost: 0,
  shippingUnitCost: 0,
  serviceFee: 0,
  platformFee: 0,
  expectedFeedbacks: 0,
  expectedOrders: 0,
  sellingPrice: 0,
  grossMarginRate: 0.35,
  cycleWeeks: 2,
  targetFeedbacks: 0
});

export const calculateProductBudget = (input: ProductBudgetInput, exchangeRate: number): ProductBudgetResult => {
  const units = Math.max(0, Math.round(toNumber(input.expectedUnits)));
  const fx = Math.max(0, toNumber(exchangeRate));
  const revenueUsd = units * Math.max(0, input.sellingPrice);
  const revenue = money(revenueUsd * fx);
  const discount = money(revenue * clampRate(input.discountRate));
  const netRevenue = money(revenue - discount);
  const purchaseCost = money(units * Math.max(0, input.purchaseUnitCost) * fx);
  const firstLegCost = money(units * Math.max(0, input.firstLegUnitCost) * fx);
  const fulfillmentCost = money(units * Math.max(0, input.fulfillmentFee) * fx);
  const storageCost = money(units * Math.max(0, input.storageFee) * fx);
  const platformFee = money(netRevenue * clampRate(input.platformCommissionRate));
  const paymentFee = money(netRevenue * clampRate(input.paymentFeeRate));
  const refundAmount = money(netRevenue * clampRate(input.refundRate));
  const adCost = money(netRevenue * clampRate(input.adCostRate));
  const taxAmount = money(netRevenue * clampRate(input.taxRate));
  const developmentCost = money(Math.max(0, input.developmentCost) * fx);
  // 退货损耗：退回且无法二次销售的货值损失 = 销量 × 退货率 × 不可售率 × (采购+头程) × 汇率。
  // 退款(refundAmount)已计提退还给买家的销售额，此处补充被退回且报废的商品落地成本损失（两者不重复）。
  const returnLoss = money(
    units *
      clampRate(input.refundRate) *
      clampRate(input.returnUnsellableRate) *
      (Math.max(0, input.purchaseUnitCost) + Math.max(0, input.firstLegUnitCost)) *
      fx
  );
  const totalCost = money(purchaseCost + firstLegCost + fulfillmentCost + storageCost + developmentCost + returnLoss);
  const totalFee = money(platformFee + paymentFee + refundAmount + adCost + taxAmount);
  const netProfit = money(netRevenue - totalCost - totalFee);
  const profitRate = safeDivide(netProfit, netRevenue);
  // ROI = 净利润 / 总投入资金（落地成本 + 平台/广告等费用），即每投入 1 元可回收的利润
  const investment = money(totalCost + totalFee);
  const roi = safeDivide(netProfit, investment);
  const unitProfit = safeDivide(netProfit, units);
  const unitVariableCostUsd =
    Math.max(0, input.purchaseUnitCost) + Math.max(0, input.firstLegUnitCost) + Math.max(0, input.fulfillmentFee) + Math.max(0, input.storageFee);
  // 费用均按"折后净收入"计提，因此保本价口径需用乘法而非把各费率简单相加。
  // 单件净利 = 售价×(1-折扣)×(1-费率合计) - 单位变动成本
  const discountFactor = 1 - clampRate(input.discountRate);
  const feeRateSum =
    clampRate(input.platformCommissionRate) +
    clampRate(input.paymentFeeRate) +
    clampRate(input.refundRate) +
    clampRate(input.adCostRate) +
    clampRate(input.taxRate);
  const netRevenueFactor = discountFactor * (1 - feeRateSum);
  const breakEvenPrice = money(netRevenueFactor > 0 ? unitVariableCostUsd / netRevenueFactor : 0);
  const maxPurchaseCost = money(
    Math.max(
      0,
      Math.max(0, input.sellingPrice) * netRevenueFactor -
        Math.max(0, input.firstLegUnitCost) -
        Math.max(0, input.fulfillmentFee) -
        Math.max(0, input.storageFee)
    )
  );
  // 毛利（不含税/广告等运营费用前的商品利润）：净收入 − 落地成本（采购+头程+配送+仓储）。
  const landedCost = money(purchaseCost + firstLegCost + fulfillmentCost + storageCost);
  const grossProfit = money(netRevenue - landedCost);
  const grossMarginRate = safeDivide(grossProfit, netRevenue);
  // 边际贡献：开发费是唯一的一次性固定成本，其余成本/费用均随销量线性变化。
  // 总边际贡献 = 净利润 + 开发费（把固定成本加回），单位边际贡献 = 总边际贡献 ÷ 销量。
  const developmentCostYuan = money(Math.max(0, input.developmentCost) * fx);
  const totalContribution = money(netProfit + developmentCostYuan);
  const unitContribution = money(safeDivide(totalContribution, units));
  // 保本销量：回收开发费所需的销量。-1 表示单位边际贡献≤0，无论卖多少都无法回本。
  const breakEvenUnits =
    developmentCostYuan <= 0 ? 0 : unitContribution > 0 ? Math.ceil(developmentCostYuan / unitContribution) : -1;
  // 前期资金占用：上架前需垫付的现金（采购+头程+一次性开发费）。
  const capitalOccupied = money(purchaseCost + firstLegCost + developmentCostYuan);
  const returnOnCapital = safeDivide(netProfit, capitalOccupied);
  // 年化资金回报：把单批资金回报按动销周转天数折算到一年（365 天）。
  const turnoverDays = Math.max(0, toNumber(input.turnoverDays));
  const annualizedReturnOnCapital = turnoverDays > 0 ? returnOnCapital * (365 / turnoverDays) : 0;
  // 目标利润倒推建议售价：求达到目标净利率 m 所需的售价。
  // 单件净利 = 售价×netRevenueFactor − C；目标 净利/净收入(=售价×折扣因子) = m
  // ⇒ 售价 = C ÷ (netRevenueFactor − m×折扣因子)，C = 单位变动成本 + 单件开发费 + 单件退货损耗（USD）。
  const targetMargin = clampRate(input.targetNetMarginRate);
  const devPerUnitUsd = units > 0 ? Math.max(0, input.developmentCost) / units : 0;
  const returnLossPerUnitUsd =
    clampRate(input.refundRate) *
    clampRate(input.returnUnsellableRate) *
    (Math.max(0, input.purchaseUnitCost) + Math.max(0, input.firstLegUnitCost));
  const fixedPerUnitUsd = unitVariableCostUsd + devPerUnitUsd + returnLossPerUnitUsd;
  const priceDenom = netRevenueFactor - targetMargin * discountFactor;
  const suggestedPrice = money(priceDenom > 0 ? fixedPerUnitUsd / priceDenom : 0);
  const riskLevel = buildRisk(netProfit, netRevenue);

  return {
    input,
    revenue,
    discount,
    netRevenue,
    purchaseCost,
    firstLegCost,
    fulfillmentCost,
    storageCost,
    platformFee,
    paymentFee,
    refundAmount,
    returnLoss,
    adCost,
    taxAmount,
    totalCost,
    totalFee,
    netProfit,
    profitRate,
    roi,
    unitProfit,
    breakEvenPrice,
    maxPurchaseCost,
    grossProfit,
    grossMarginRate,
    unitContribution,
    breakEvenUnits,
    capitalOccupied,
    returnOnCapital,
    annualizedReturnOnCapital,
    suggestedPrice,
    suggestion: buildProductSuggestion(riskLevel, profitRate, roi, grossMarginRate, breakEvenUnits, units),
    riskLevel
  };
};

export const calculateAdBudget = (input: AdBudgetInput, exchangeRate: number): AdBudgetResult => {
  const fx = Math.max(0, toNumber(exchangeRate));
  const actualSpend = money(Math.max(0, input.actualSpend) * fx);
  const plannedBudget = money(Math.max(0, input.plannedBudget) * fx);
  const adSales = money(Math.max(0, input.adSales) * fx);
  const naturalSales = money(Math.max(0, input.naturalSales) * fx);
  const targetSales = money(Math.max(0, input.targetSales) * fx);
  const totalSales = money(adSales + naturalSales);
  const acos = safeDivide(actualSpend, adSales);
  const tacos = safeDivide(actualSpend, totalSales);
  // 保本 ACOS = 广告前可用于覆盖广告的毛利空间（毛利率 - 其他费用率）。
  // 当实际 ACOS 低于保本 ACOS 时广告才有利可图。
  const breakEvenAcos = Math.max(0, clampRate(input.grossMarginRate) - clampRate(input.otherFeesRate));
  const roas = safeDivide(adSales, actualSpend);
  const conversionRate = safeDivide(Math.max(0, input.orders), Math.max(0, input.clicks));
  const cpa = safeDivide(actualSpend, Math.max(0, input.orders));
  const budgetUsageRate = safeDivide(actualSpend, plannedBudget);
  const salesAchievementRate = safeDivide(totalSales, targetSales);
  const grossProfit = money(totalSales * clampRate(input.grossMarginRate));
  const otherFees = money(totalSales * clampRate(input.otherFeesRate));
  const adAfterProfit = money(grossProfit - otherFees - actualSpend);
  const profitRate = safeDivide(adAfterProfit, totalSales);
  const impressions = Math.max(0, Math.round(toNumber(input.impressions)));
  const clicks = Math.max(0, toNumber(input.clicks));
  const orders = Math.max(0, toNumber(input.orders));
  // 点击率 CTR = 点击 ÷ 曝光；千次曝光成本 CPM = 花费 ÷ 曝光 × 1000。
  const ctr = safeDivide(clicks, impressions);
  const cpm = money(safeDivide(actualSpend, impressions) * 1000);
  // 实际 CPC 由花费/点击反推，可与录入的计划 CPC 对比。
  const realCpc = safeDivide(actualSpend, clicks);
  // 客单价（广告口径）= 广告销售额 ÷ 广告订单数。
  const avgOrderValue = safeDivide(adSales, orders);
  // 广告销售占比（广告依赖度）= 广告销售额 ÷ 总销售额；自然销售占比为其补集。
  const adSalesRatio = safeDivide(adSales, totalSales);
  const naturalSalesRatio = safeDivide(naturalSales, totalSales);
  // 保本 ROAS = 1 ÷ 保本 ACOS；最大可接受 CPA = 客单价 × 保本 ACOS。
  const breakEvenRoas = breakEvenAcos > 0 ? 1 / breakEvenAcos : 0;
  const maxCpa = money(avgOrderValue * breakEvenAcos);
  const remainingBudget = money(plannedBudget - actualSpend);
  // 保本追投空间：在当前广告销售额下，达到保本 ACOS 前还能增加的广告花费（>0 表示仍有放量空间）。
  const breakEvenSpendHeadroom = money(Math.max(0, breakEvenAcos * adSales - actualSpend));
  const riskLevel: RiskLevel =
    adAfterProfit >= 0 && acos <= clampRate(input.targetAcos) && acos <= breakEvenAcos && budgetUsageRate <= 1.05
      ? "good"
      : adAfterProfit >= 0
        ? "watch"
        : "bad";

  return {
    input,
    totalSales,
    acos,
    tacos,
    breakEvenAcos,
    roas,
    conversionRate,
    cpa,
    budgetUsageRate,
    salesAchievementRate,
    grossProfit,
    adAfterProfit,
    profitRate,
    ctr,
    cpm,
    realCpc,
    avgOrderValue,
    adSalesRatio,
    naturalSalesRatio,
    breakEvenRoas,
    maxCpa,
    remainingBudget,
    breakEvenSpendHeadroom,
    suggestion: buildAdSuggestion(riskLevel, acos, clampRate(input.targetAcos), breakEvenAcos, budgetUsageRate, adSalesRatio, ctr),
    riskLevel
  };
};

export const calculateReviewBudget = (input: ReviewBudgetInput, exchangeRate: number): ReviewBudgetResult => {
  const fx = Math.max(0, toNumber(exchangeRate));
  const samples = Math.max(0, Math.round(input.sampleQuantity));
  const feedbacks = Math.max(0, Math.round(input.expectedFeedbacks));
  const orders = Math.max(0, Math.round(input.expectedOrders));
  const sampleCost = money(samples * Math.max(0, input.sampleUnitCost) * fx);
  const shippingCost = money(samples * Math.max(0, input.shippingUnitCost) * fx);
  const serviceFee = money(Math.max(0, input.serviceFee) * fx);
  const platformFee = money(Math.max(0, input.platformFee) * fx);
  const totalBudget = money(sampleCost + shippingCost + serviceFee + platformFee);
  const costPerSample = safeDivide(totalBudget, samples);
  const costPerFeedback = safeDivide(totalBudget, feedbacks);
  const costPerOrder = safeDivide(totalBudget, orders);
  const expectedRevenue = money(orders * Math.max(0, input.sellingPrice) * fx);
  const expectedGrossProfit = money(expectedRevenue * clampRate(input.grossMarginRate));
  const netImpact = money(expectedGrossProfit - totalBudget);
  const roi = safeDivide(netImpact, totalBudget);
  // 留评率 = 预计反馈 ÷ 样品数；反馈转化 = 转化订单 ÷ 反馈数；单样转化 = 转化订单 ÷ 样品数。
  const feedbackRate = safeDivide(feedbacks, samples);
  const reviewConversionRate = safeDivide(orders, feedbacks);
  const ordersPerSample = safeDivide(orders, samples);
  // 回本周期（周）= 总预算 ÷ 每周毛利；按测评周期把转化毛利摊到每周。
  const cycleWeeks = Math.max(0, toNumber(input.cycleWeeks));
  const weeklyGrossProfit = cycleWeeks > 0 ? expectedGrossProfit / cycleWeeks : expectedGrossProfit;
  const paybackWeeks = weeklyGrossProfit > 0 ? Math.ceil(safeDivide(totalBudget, weeklyGrossProfit)) : 0;
  // 回本订单数：覆盖测评总预算所需的转化订单数 = 总预算 ÷ 单笔订单毛利。
  const unitGrossProfit = Math.max(0, input.sellingPrice) * clampRate(input.grossMarginRate) * fx;
  const breakEvenOrders = unitGrossProfit > 0 ? Math.ceil(safeDivide(totalBudget, unitGrossProfit)) : 0;
  // 年化 ROI：按测评周期把单周期 ROI 线性年化（52 周）。
  const annualizedRoi = cycleWeeks > 0 ? roi * (52 / cycleWeeks) : roi;
  // 目标评价数倒推：按当前留评率/单条反馈成本，达到目标评价数所需的样品数与预算。
  const targetFeedbacks = Math.max(0, Math.round(toNumber(input.targetFeedbacks)));
  const requiredSamplesForTarget = feedbackRate > 0 ? Math.ceil(targetFeedbacks / feedbackRate) : 0;
  const requiredBudgetForTarget = money(costPerFeedback > 0 ? targetFeedbacks * costPerFeedback : 0);
  const riskLevel = netImpact >= 0 && feedbacks > 0 ? "good" : netImpact >= -totalBudget * 0.25 && feedbacks > 0 ? "watch" : "bad";

  return {
    input,
    sampleCost,
    shippingCost,
    totalBudget,
    costPerSample,
    costPerFeedback,
    costPerOrder,
    expectedGrossProfit,
    netImpact,
    roi,
    feedbackRate,
    reviewConversionRate,
    ordersPerSample,
    paybackWeeks,
    breakEvenOrders,
    annualizedRoi,
    requiredSamplesForTarget,
    requiredBudgetForTarget,
    suggestion: buildReviewSuggestion(riskLevel, costPerFeedback, costPerOrder, feedbackRate, input.reviewType),
    riskLevel
  };
};

const summarizeModule = (
  rows: Array<{ netProfit?: number; adAfterProfit?: number; netImpact?: number; totalBudget?: number; totalCost?: number; totalFee?: number; revenue?: number; totalSales?: number; netRevenue?: number; riskLevel: RiskLevel }>
): ModuleSummary => {
  const totalRevenue = money(rows.reduce((sum, row) => sum + (row.revenue ?? row.totalSales ?? row.netRevenue ?? 0), 0));
  const totalCost = money(rows.reduce((sum, row) => sum + (row.totalCost ?? 0), 0));
  const totalFee = money(rows.reduce((sum, row) => sum + (row.totalFee ?? 0), 0));
  const totalBudget = money(rows.reduce((sum, row) => sum + (row.totalBudget ?? 0), 0));
  const netProfit = money(rows.reduce((sum, row) => sum + (row.netProfit ?? row.adAfterProfit ?? row.netImpact ?? 0), 0));

  return {
    totalRevenue,
    totalCost,
    totalFee,
    totalBudget,
    netProfit,
    profitRate: safeDivide(netProfit, totalRevenue || totalBudget),
    riskCount: rows.filter((row) => row.riskLevel === "bad").length
  };
};

export const seededWorkspace = (): BudgetWorkspace => {
  const now = new Date().toISOString();
  const clearance = seededScenario();

  return {
    id: makeId(),
    name: "跨境电商费用预算系统",
    createdAt: now,
    updatedAt: now,
    exchangeRate: 7.2,
    products: [
      {
        id: makeId(),
        sku: "NEW-001",
        asin: "B0NEW001",
        productName: "Example 便携收纳包",
        category: "Travel",
        targetMarket: "US",
        expectedUnits: 1000,
        sellingPrice: 18.99,
        purchaseUnitCost: 3.2,
        firstLegUnitCost: 1.1,
        fulfillmentFee: 4.2,
        storageFee: 0.25,
        platformCommissionRate: 0.15,
        paymentFeeRate: 0.03,
        refundRate: 0.07,
        returnUnsellableRate: 0.3,
        discountRate: 0.08,
        adCostRate: 0.18,
        taxRate: 0,
        developmentCost: 600,
        turnoverDays: 60,
        targetNetMarginRate: 0.2
      },
      {
        id: makeId(),
        sku: "NEW-002",
        asin: "B0NEW002",
        productName: "Example 宠物梳",
        category: "Pet",
        targetMarket: "US",
        expectedUnits: 1500,
        sellingPrice: 12.99,
        purchaseUnitCost: 1.35,
        firstLegUnitCost: 0.55,
        fulfillmentFee: 3.6,
        storageFee: 0.16,
        platformCommissionRate: 0.15,
        paymentFeeRate: 0.03,
        refundRate: 0.06,
        returnUnsellableRate: 0.3,
        discountRate: 0.05,
        adCostRate: 0.2,
        taxRate: 0,
        developmentCost: 400,
        turnoverDays: 45,
        targetNetMarginRate: 0.2
      }
    ],
    ads: [
      {
        id: makeId(),
        sku: "SKU-001",
        asin: "B0XXXXX001",
        productName: "Example 瑜伽垫",
        period: "2026-06",
        plannedBudget: 1200,
        actualSpend: 980,
        targetSales: 6000,
        adSales: 4100,
        naturalSales: 1800,
        targetAcos: 0.25,
        cpc: 0.85,
        impressions: 96000,
        clicks: 1153,
        orders: 205,
        grossMarginRate: 0.38,
        otherFeesRate: 0.05
      },
      {
        id: makeId(),
        sku: "SKU-002",
        asin: "B0XXXXX002",
        productName: "Example 手机支架",
        period: "2026-06",
        plannedBudget: 1600,
        actualSpend: 1900,
        targetSales: 8000,
        adSales: 5200,
        naturalSales: 1700,
        targetAcos: 0.22,
        cpc: 0.76,
        impressions: 178000,
        clicks: 2500,
        orders: 260,
        grossMarginRate: 0.32,
        otherFeesRate: 0.05
      }
    ],
    reviews: [
      {
        id: makeId(),
        sku: "NEW-001",
        asin: "B0NEW001",
        productName: "Example 便携收纳包",
        reviewType: "样品测试",
        sampleQuantity: 30,
        sampleUnitCost: 4.3,
        shippingUnitCost: 2.2,
        serviceFee: 300,
        platformFee: 0,
        expectedFeedbacks: 18,
        expectedOrders: 120,
        sellingPrice: 18.99,
        grossMarginRate: 0.35,
        cycleWeeks: 3,
        targetFeedbacks: 30
      },
      {
        id: makeId(),
        sku: "NEW-002",
        asin: "B0NEW002",
        productName: "Example 宠物梳",
        reviewType: "达人测款",
        sampleQuantity: 20,
        sampleUnitCost: 1.9,
        shippingUnitCost: 2.5,
        serviceFee: 500,
        platformFee: 0,
        expectedFeedbacks: 10,
        expectedOrders: 70,
        sellingPrice: 12.99,
        grossMarginRate: 0.34,
        cycleWeeks: 2,
        targetFeedbacks: 20
      }
    ],
    clearance: {
      ...clearance,
      id: makeId(),
      name: "清货预测模型样例",
      createdAt: now,
      updatedAt: now
    }
  };
};

export const calculateWorkspace = (workspace: BudgetWorkspace): WorkspaceCalculation => {
  const fx = Math.max(0, toNumber(workspace.exchangeRate || workspace.clearance.assumptions.exchangeRate || 7.2));
  const normalizedWorkspace: BudgetWorkspace = {
    ...workspace,
    exchangeRate: fx,
    clearance: {
      ...workspace.clearance,
      assumptions: {
        ...workspace.clearance.assumptions,
        exchangeRate: fx
      }
    }
  };
  const products = normalizedWorkspace.products
    .filter((item) => item.sku.trim() || item.productName.trim())
    .map((item) => calculateProductBudget(item, fx));
  const ads = normalizedWorkspace.ads
    .filter((item) => item.sku.trim() || item.productName.trim())
    .map((item) => calculateAdBudget(item, fx));
  const reviews = normalizedWorkspace.reviews
    .filter((item) => item.sku.trim() || item.productName.trim())
    .map((item) => calculateReviewBudget(item, fx));
  const clearance = calculateScenario(normalizedWorkspace.clearance);
  const productSummary = summarizeModule(products);
  const adSummary = summarizeModule(ads.map((item) => ({ ...item, totalSales: item.totalSales, totalBudget: item.input.plannedBudget * fx })));
  const reviewSummary = summarizeModule(reviews);
  const clearanceSummary: ModuleSummary = {
    totalRevenue: clearance.summary.totalRevenue,
    totalCost: clearance.summary.totalCost,
    totalFee: clearance.summary.totalFee,
    totalBudget: clearance.summary.totalAdvance,
    netProfit: clearance.summary.netProfit,
    profitRate: clearance.summary.profitRate,
    riskCount: clearance.summary.highRiskSkuCount
  };

  return {
    workspace: normalizedWorkspace,
    products,
    ads,
    reviews,
    clearance,
    summary: {
      products: productSummary,
      ads: adSummary,
      reviews: reviewSummary,
      clearance: clearanceSummary,
      totalNetProfit: money(productSummary.netProfit + adSummary.netProfit + reviewSummary.netProfit + clearanceSummary.netProfit),
      totalBudget: money(productSummary.totalCost + productSummary.totalFee + adSummary.totalBudget + reviewSummary.totalBudget + clearanceSummary.totalBudget),
      totalRiskCount: productSummary.riskCount + adSummary.riskCount + reviewSummary.riskCount + clearanceSummary.riskCount
    }
  };
};

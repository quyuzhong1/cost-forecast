export interface ClearanceAssumptions {
  exchangeRate: number;
  clearanceProviderAllocationRate: number;
  onsiteAllocationRate: number;
  offsiteAllocationRate: number;
  offsiteAdvanceFactor: number;
  clearanceProviderAdvanceFactor: number;
  offsitePromotionsPerWeek: number;
  platformStorageFeePerUnitWeek: number;
  providerIncludesPlatformFee: boolean;
  offsiteIncludesAdFee: boolean;
  providerIncludesAdFee: boolean;
}

export interface ClearanceSkuInput {
  id: string;
  sku: string;
  asin: string;
  productName: string;
  currentStock: number;
  purchaseUnitCost: number;
  firstLegUnitCost: number;
  fulfillmentFee: number;
  platformCommissionRate: number;
  refundRate: number;
  adFeeRate: number;
  onsitePrice: number;
  offsitePrice: number;
  clearanceProviderPrice: number;
  onsiteWeeklySales: number;
  offsiteWeeklySales: number;
  clearanceProviderWeeklySales: number;
  offsitePromotionFeePerTime: number;
  clearanceProviderCommissionRate: number;
}

export interface ClearanceScenario {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  assumptions: ClearanceAssumptions;
  skus: ClearanceSkuInput[];
}

export type ClearanceChannelKey = "onsite" | "offsite" | "provider";

export interface ChannelResult {
  key: ClearanceChannelKey;
  name: string;
  allocatedStock: number;
  grossUnits: number;
  weeklySales: number;
  clearanceWeeks: number;
  refundRate: number;
  refundUnits: number;
  priceUsd: number;
  revenueUsd: number;
  refundUsd: number;
  revenue: number;
  purchaseCost: number;
  firstLegCost: number;
  platformCommission: number;
  fulfillmentCost: number;
  storageFee: number;
  platformFee: number;
  promotionFee: number;
  commission: number;
  adFee: number;
  refundAmount: number;
  advanceAmount: number;
  netProfit: number;
  profitRate: number;
  warnings: string[];
}

export interface SkuResult {
  input: ClearanceSkuInput;
  channels: ChannelResult[];
  currentStock: number;
  clearanceWeeks: number;
  totalGrossUnits: number;
  totalRevenue: number;
  totalCost: number;
  platformFee: number;
  totalPromotionFee: number;
  totalRefund: number;
  totalFee: number;
  totalAdvance: number;
  netProfit: number;
  profitRate: number;
  suggestion: string;
  riskLevel: "good" | "watch" | "bad";
  warnings: string[];
}

export interface DashboardSummary {
  skuCount: number;
  totalStock: number;
  maxClearanceWeeks: number;
  averageClearanceWeeks: number;
  totalRevenue: number;
  totalCost: number;
  platformFee: number;
  totalPromotionFee: number;
  totalRefund: number;
  totalFee: number;
  totalAdvance: number;
  netProfit: number;
  profitRate: number;
  lossSkuCount: number;
  highRiskSkuCount: number;
  channelRevenue: Array<{ name: string; value: number }>;
  channelStock: Array<{ name: string; value: number }>;
  costStructure: Array<{ name: string; value: number }>;
}

export interface ScenarioCalculation {
  scenario: ClearanceScenario;
  results: SkuResult[];
  summary: DashboardSummary;
  allocationSum: number;
  allocationWarning: string | null;
}

export type RiskLevel = "good" | "watch" | "bad";

export interface ProductBudgetInput {
  id: string;
  sku: string;
  asin: string;
  productName: string;
  category: string;
  targetMarket: string;
  expectedUnits: number;
  sellingPrice: number;
  purchaseUnitCost: number;
  firstLegUnitCost: number;
  fulfillmentFee: number;
  storageFee: number;
  platformCommissionRate: number;
  paymentFeeRate: number;
  refundRate: number;
  returnUnsellableRate: number;
  discountRate: number;
  adCostRate: number;
  taxRate: number;
  developmentCost: number;
  turnoverDays: number;
  targetNetMarginRate: number;
}

export interface ProductBudgetResult {
  input: ProductBudgetInput;
  revenue: number;
  discount: number;
  netRevenue: number;
  purchaseCost: number;
  firstLegCost: number;
  fulfillmentCost: number;
  storageCost: number;
  platformFee: number;
  paymentFee: number;
  refundAmount: number;
  returnLoss: number;
  adCost: number;
  taxAmount: number;
  totalCost: number;
  totalFee: number;
  netProfit: number;
  profitRate: number;
  roi: number;
  unitProfit: number;
  breakEvenPrice: number;
  maxPurchaseCost: number;
  grossProfit: number;
  grossMarginRate: number;
  unitContribution: number;
  breakEvenUnits: number;
  capitalOccupied: number;
  returnOnCapital: number;
  annualizedReturnOnCapital: number;
  suggestedPrice: number;
  suggestion: string;
  riskLevel: RiskLevel;
}

export interface AdBudgetInput {
  id: string;
  sku: string;
  asin: string;
  productName: string;
  period: string;
  plannedBudget: number;
  actualSpend: number;
  targetSales: number;
  adSales: number;
  naturalSales: number;
  targetAcos: number;
  cpc: number;
  impressions: number;
  clicks: number;
  orders: number;
  grossMarginRate: number;
  otherFeesRate: number;
}

export interface AdBudgetResult {
  input: AdBudgetInput;
  totalSales: number;
  acos: number;
  tacos: number;
  breakEvenAcos: number;
  roas: number;
  conversionRate: number;
  cpa: number;
  budgetUsageRate: number;
  salesAchievementRate: number;
  grossProfit: number;
  adAfterProfit: number;
  profitRate: number;
  ctr: number;
  cpm: number;
  realCpc: number;
  avgOrderValue: number;
  adSalesRatio: number;
  naturalSalesRatio: number;
  breakEvenRoas: number;
  maxCpa: number;
  remainingBudget: number;
  breakEvenSpendHeadroom: number;
  suggestion: string;
  riskLevel: RiskLevel;
}

export interface ReviewBudgetInput {
  id: string;
  sku: string;
  asin: string;
  productName: string;
  reviewType: string;
  sampleQuantity: number;
  sampleUnitCost: number;
  shippingUnitCost: number;
  serviceFee: number;
  platformFee: number;
  expectedFeedbacks: number;
  expectedOrders: number;
  sellingPrice: number;
  grossMarginRate: number;
  cycleWeeks: number;
  targetFeedbacks: number;
}

export interface ReviewBudgetResult {
  input: ReviewBudgetInput;
  sampleCost: number;
  shippingCost: number;
  totalBudget: number;
  costPerSample: number;
  costPerFeedback: number;
  costPerOrder: number;
  expectedGrossProfit: number;
  netImpact: number;
  roi: number;
  feedbackRate: number;
  reviewConversionRate: number;
  ordersPerSample: number;
  paybackWeeks: number;
  breakEvenOrders: number;
  annualizedRoi: number;
  requiredSamplesForTarget: number;
  requiredBudgetForTarget: number;
  suggestion: string;
  riskLevel: RiskLevel;
}

export interface BudgetWorkspace {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  exchangeRate: number;
  products: ProductBudgetInput[];
  ads: AdBudgetInput[];
  reviews: ReviewBudgetInput[];
  clearance: ClearanceScenario;
}

export interface ModuleSummary {
  totalRevenue: number;
  totalCost: number;
  totalFee: number;
  totalBudget: number;
  netProfit: number;
  profitRate: number;
  riskCount: number;
}

export interface WorkspaceCalculation {
  workspace: BudgetWorkspace;
  products: ProductBudgetResult[];
  ads: AdBudgetResult[];
  reviews: ReviewBudgetResult[];
  clearance: ScenarioCalculation;
  summary: {
    products: ModuleSummary;
    ads: ModuleSummary;
    reviews: ModuleSummary;
    clearance: ModuleSummary;
    totalNetProfit: number;
    totalBudget: number;
    totalRiskCount: number;
  };
}

export interface PlanMeta {
  id: string;
  name: string;
  updatedAt: string;
  skuCount: number;
}

export interface WorkspaceResponse extends WorkspaceCalculation {
  plans: PlanMeta[];
  activeId: string;
}

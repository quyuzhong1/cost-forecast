import ExcelJS from "exceljs";
import type { WorkspaceCalculation } from "../src/types";
import { calculateWorkspace } from "../src/lib/calculations";

const yuanFormat = '"¥"#,##0.00;[Red]-"¥"#,##0.00';
const usdFormat = '"$"#,##0.00;[Red]-"$"#,##0.00';
const percentFormat = "0.00%";
const intFormat = "#,##0";

const headerFill = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FF17324D" } };
const sectionFill = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FFEFF6F5" } };

const title = (sheet: ExcelJS.Worksheet, text: string, range: string) => {
  sheet.addRow([text]);
  sheet.mergeCells(range);
  sheet.getCell("A1").font = { bold: true, size: 16, color: { argb: "FF17324D" } };
  sheet.addRow([]);
};

const styleHeader = (row: ExcelJS.Row) => {
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.fill = headerFill;
  row.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
};

const finishSheet = (sheet: ExcelJS.Worksheet) => {
  sheet.eachRow((row) => {
    row.eachCell((cell) => {
      cell.border = {
        top: { style: "thin", color: { argb: "FFD8E0EA" } },
        left: { style: "thin", color: { argb: "FFD8E0EA" } },
        bottom: { style: "thin", color: { argb: "FFD8E0EA" } },
        right: { style: "thin", color: { argb: "FFD8E0EA" } }
      };
      cell.alignment = { vertical: "middle", wrapText: true };
    });
  });
  sheet.columns.forEach((column) => {
    let width = 12;
    column.eachCell?.({ includeEmpty: true }, (cell) => {
      const text = cell.value == null ? "" : String(cell.value);
      width = Math.max(width, Math.min(30, text.length + 2));
    });
    column.width = width;
  });
};

const addRows = (sheet: ExcelJS.Worksheet, headers: string[], rows: unknown[][], formats: Record<number, string> = {}) => {
  sheet.addRow(headers);
  styleHeader(sheet.getRow(sheet.rowCount));
  rows.forEach((values) => {
    const row = sheet.addRow(values);
    Object.entries(formats).forEach(([index, format]) => {
      row.getCell(Number(index)).numFmt = format;
    });
  });
};

const addDashboard = (workbook: ExcelJS.Workbook, calc: WorkspaceCalculation) => {
  const sheet = workbook.addWorksheet("总览看板", { views: [{ state: "frozen", ySplit: 3 }] });
  title(sheet, "跨境电商费用预算系统 - 总览看板", "A1:H1");
  const rows = [
    ["产品选品", calc.summary.products.totalRevenue, calc.summary.products.totalBudget, calc.summary.products.netProfit, calc.summary.products.profitRate, calc.summary.products.riskCount],
    ["广告跟踪", calc.summary.ads.totalRevenue, calc.summary.ads.totalBudget, calc.summary.ads.netProfit, calc.summary.ads.profitRate, calc.summary.ads.riskCount],
    ["测评预算", 0, calc.summary.reviews.totalBudget, calc.summary.reviews.netProfit, calc.summary.reviews.profitRate, calc.summary.reviews.riskCount],
    ["清货预算", calc.summary.clearance.totalRevenue, calc.summary.clearance.totalBudget, calc.summary.clearance.netProfit, calc.summary.clearance.profitRate, calc.summary.clearance.riskCount]
  ];
  addRows(sheet, ["模块", "收入/¥", "预算/垫资/¥", "净利润/¥", "利润率/ROI", "高风险数"], rows, {
    2: yuanFormat,
    3: yuanFormat,
    4: yuanFormat,
    5: percentFormat,
    6: intFormat
  });
  sheet.addRow([]);
  sheet.addRow(["合计净利润", calc.summary.totalNetProfit, "资金投入(估算)", calc.summary.totalBudget, "总风险数", calc.summary.totalRiskCount]);
  sheet.getRow(sheet.rowCount).fill = sectionFill;
  sheet.getRow(sheet.rowCount).font = { bold: true };
  sheet.getRow(sheet.rowCount).getCell(2).numFmt = yuanFormat;
  sheet.getRow(sheet.rowCount).getCell(4).numFmt = yuanFormat;
  finishSheet(sheet);
};

const addProducts = (workbook: ExcelJS.Workbook, calc: WorkspaceCalculation) => {
  const sheet = workbook.addWorksheet("产品选品利润预算", { views: [{ state: "frozen", ySplit: 3 }] });
  title(sheet, "产品选品利润预算", "A1:Y1");
  addRows(
    sheet,
    ["SKU", "ASIN", "商品名称", "类目", "站点", "预估销量", "售价/USD", "净收入/¥", "毛利/¥", "毛利率", "总成本/¥", "退货损耗/¥", "总费用/¥", "净利润/¥", "净利率", "ROI", "资金回报率", "年化资金回报", "单件利润/¥", "单位边际贡献/¥", "保本销量/件", "保本售价/USD", "建议售价/USD", "最高采购价/USD", "建议"],
    calc.products.map((item) => [
      item.input.sku,
      item.input.asin,
      item.input.productName,
      item.input.category,
      item.input.targetMarket,
      item.input.expectedUnits,
      item.input.sellingPrice,
      item.netRevenue,
      item.grossProfit,
      item.grossMarginRate,
      item.totalCost,
      item.returnLoss,
      item.totalFee,
      item.netProfit,
      item.profitRate,
      item.roi,
      item.returnOnCapital,
      item.annualizedReturnOnCapital,
      item.unitProfit,
      item.unitContribution,
      item.breakEvenUnits === -1 ? "无法回本" : item.breakEvenUnits === 0 ? "—" : item.breakEvenUnits,
      item.breakEvenPrice,
      item.suggestedPrice > 0 ? item.suggestedPrice : "—",
      item.maxPurchaseCost,
      item.suggestion
    ]),
    { 6: intFormat, 7: usdFormat, 8: yuanFormat, 9: yuanFormat, 10: percentFormat, 11: yuanFormat, 12: yuanFormat, 13: yuanFormat, 14: yuanFormat, 15: percentFormat, 16: percentFormat, 17: percentFormat, 18: percentFormat, 19: yuanFormat, 20: yuanFormat, 21: intFormat, 22: usdFormat, 23: usdFormat, 24: usdFormat }
  );
  finishSheet(sheet);
};

const addAds = (workbook: ExcelJS.Workbook, calc: WorkspaceCalculation) => {
  const sheet = workbook.addWorksheet("广告费用预算跟踪", { views: [{ state: "frozen", ySplit: 3 }] });
  title(sheet, "广告费用预算与利润跟踪", "A1:AB1");
  addRows(
    sheet,
    ["SKU", "ASIN", "商品名称", "周期", "预算/USD", "实际花费/USD", "剩余预算/¥", "广告销售/USD", "自然销售/USD", "总销售/¥", "广告占比", "自然占比", "曝光量", "CTR", "CPM/¥", "ACOS", "保本ACOS", "TACOS", "ROAS", "转化率", "客单价/¥", "CPA/¥", "保本CPA/¥", "预算消耗", "保本追投空间/¥", "广告后利润/¥", "利润率", "建议"],
    calc.ads.map((item) => [
      item.input.sku,
      item.input.asin,
      item.input.productName,
      item.input.period,
      item.input.plannedBudget,
      item.input.actualSpend,
      item.remainingBudget,
      item.input.adSales,
      item.input.naturalSales,
      item.totalSales,
      item.adSalesRatio,
      item.naturalSalesRatio,
      item.input.impressions,
      item.ctr,
      item.cpm,
      item.acos,
      item.breakEvenAcos,
      item.tacos,
      item.roas,
      item.conversionRate,
      item.avgOrderValue,
      item.cpa,
      item.maxCpa,
      item.budgetUsageRate,
      item.breakEvenSpendHeadroom,
      item.adAfterProfit,
      item.profitRate,
      item.suggestion
    ]),
    { 5: usdFormat, 6: usdFormat, 7: yuanFormat, 8: usdFormat, 9: usdFormat, 10: yuanFormat, 11: percentFormat, 12: percentFormat, 13: intFormat, 14: percentFormat, 15: yuanFormat, 16: percentFormat, 17: percentFormat, 18: percentFormat, 19: "0.00", 20: percentFormat, 21: yuanFormat, 22: yuanFormat, 23: yuanFormat, 24: percentFormat, 25: yuanFormat, 26: yuanFormat, 27: percentFormat }
  );
  finishSheet(sheet);
};

const addReviews = (workbook: ExcelJS.Workbook, calc: WorkspaceCalculation) => {
  const sheet = workbook.addWorksheet("产品测评费用预算", { views: [{ state: "frozen", ySplit: 3 }] });
  title(sheet, "产品测评费用预算", "A1:Y1");
  addRows(
    sheet,
    ["SKU", "ASIN", "商品名称", "测评类型", "样品数", "样品成本/¥", "物流成本/¥", "总预算/¥", "预计反馈", "预计转化订单", "留评率", "反馈转化", "单条反馈成本/¥", "单笔订单成本/¥", "回本订单数", "目标评价", "目标所需样品", "目标所需预算/¥", "预计毛利/¥", "净收益/¥", "ROI", "年化ROI", "回本周期/周", "周期/周", "建议"],
    calc.reviews.map((item) => [
      item.input.sku,
      item.input.asin,
      item.input.productName,
      item.input.reviewType,
      item.input.sampleQuantity,
      item.sampleCost,
      item.shippingCost,
      item.totalBudget,
      item.input.expectedFeedbacks,
      item.input.expectedOrders,
      item.feedbackRate,
      item.reviewConversionRate,
      item.costPerFeedback,
      item.costPerOrder,
      item.breakEvenOrders > 0 ? item.breakEvenOrders : "—",
      item.input.targetFeedbacks > 0 ? item.input.targetFeedbacks : "—",
      item.requiredSamplesForTarget > 0 ? item.requiredSamplesForTarget : "—",
      item.requiredBudgetForTarget > 0 ? item.requiredBudgetForTarget : "—",
      item.expectedGrossProfit,
      item.netImpact,
      item.roi,
      item.annualizedRoi,
      item.paybackWeeks > 0 ? item.paybackWeeks : "—",
      item.input.cycleWeeks,
      item.suggestion
    ]),
    { 5: intFormat, 6: yuanFormat, 7: yuanFormat, 8: yuanFormat, 9: intFormat, 10: intFormat, 11: percentFormat, 12: percentFormat, 13: yuanFormat, 14: yuanFormat, 15: intFormat, 16: intFormat, 17: intFormat, 18: yuanFormat, 19: yuanFormat, 20: yuanFormat, 21: percentFormat, 22: percentFormat, 23: intFormat, 24: intFormat }
  );
  finishSheet(sheet);
};

const addClearance = (workbook: ExcelJS.Workbook, calc: WorkspaceCalculation) => {
  const sheet = workbook.addWorksheet("商品清货费用预算", { views: [{ state: "frozen", ySplit: 3 }] });
  title(sheet, "商品清货费用预算", "A1:O1");
  addRows(
    sheet,
    ["SKU", "ASIN", "商品名称", "库存", "周期/周", "总收入/¥", "总成本/¥", "平台费/¥", "总佣金/广告/¥", "总退货损失/¥", "总费用/¥", "总垫资/¥", "净利润/¥", "净利率", "建议"],
    calc.clearance.results.map((item) => [
      item.input.sku,
      item.input.asin,
      item.input.productName,
      item.currentStock,
      item.clearanceWeeks >= 999 ? "无法完成" : item.clearanceWeeks,
      item.totalRevenue,
      item.totalCost,
      item.platformFee,
      item.totalPromotionFee,
      item.totalRefund,
      item.totalFee,
      item.totalAdvance,
      item.netProfit,
      item.profitRate,
      item.suggestion
    ]),
    { 4: intFormat, 6: yuanFormat, 7: yuanFormat, 8: yuanFormat, 9: yuanFormat, 10: yuanFormat, 11: yuanFormat, 12: yuanFormat, 13: yuanFormat, 14: percentFormat }
  );
  finishSheet(sheet);
};

export const buildWorkspaceWorkbook = async (calculation: WorkspaceCalculation) => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Cross-border Budget System";
  workbook.created = new Date();
  workbook.modified = new Date();
  const calc = calculateWorkspace(calculation.workspace);

  addDashboard(workbook, calc);
  addProducts(workbook, calc);
  addAds(workbook, calc);
  addReviews(workbook, calc);
  addClearance(workbook, calc);

  workbook.worksheets.forEach((sheet) => {
    sheet.properties.defaultRowHeight = 22;
  });

  return workbook;
};

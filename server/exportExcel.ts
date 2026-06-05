import ExcelJS from "exceljs";
import type { ClearanceScenario, SkuResult } from "../src/types";
import { calculateScenario } from "../src/lib/calculations";

const yuanFormat = '"¥"#,##0.00;[Red]-"¥"#,##0.00';
const usdFormat = '"$"#,##0.00;[Red]-"$"#,##0.00';
const percentFormat = "0.00%";
const integerFormat = "#,##0";

const applyHeader = (row: ExcelJS.Row) => {
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1F3A5F" }
  };
  row.alignment = { vertical: "middle", horizontal: "center" };
  row.height = 24;
};

const applyTitle = (cell: ExcelJS.Cell) => {
  cell.font = { bold: true, size: 16, color: { argb: "FF17324D" } };
};

const borderSheet = (worksheet: ExcelJS.Worksheet) => {
  worksheet.eachRow((row) => {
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
};

const autoWidth = (worksheet: ExcelJS.Worksheet, minimum = 10, maximum = 28) => {
  worksheet.columns.forEach((column) => {
    let width = minimum;
    column.eachCell?.({ includeEmpty: true }, (cell) => {
      const value = cell.value;
      const text =
        value === null || value === undefined
          ? ""
          : typeof value === "object" && "richText" in value
            ? value.richText.map((item) => item.text).join("")
            : String(value);
      width = Math.max(width, Math.min(maximum, text.length + 2));
    });
    column.width = width;
  });
};

const addMetricRows = (worksheet: ExcelJS.Worksheet, metrics: Array<[string, number | string, string?]>) => {
  metrics.forEach(([label, value, format]) => {
    const row = worksheet.addRow([label, value]);
    row.getCell(1).font = { bold: true, color: { argb: "FF334155" } };
    row.getCell(2).numFmt = format || "";
  });
};

const addBaseSheet = (workbook: ExcelJS.Workbook, scenario: ClearanceScenario) => {
  const sheet = workbook.addWorksheet("基础参数设置", { views: [{ state: "frozen", ySplit: 4 }] });
  const assumptions = scenario.assumptions;
  sheet.addRow(["基础参数设置"]);
  applyTitle(sheet.getCell("A1"));
  sheet.mergeCells("A1:D1");
  sheet.addRow([]);
  sheet.addRow(["全局参数"]);
  sheet.getCell("A3").font = { bold: true, color: { argb: "FF0F766E" } };
  sheet.addRow(["参数", "值", "单位", "说明"]);
  applyHeader(sheet.getRow(4));

  const rows: Array<[string, number | string, string, string, string?]> = [
    ["美元汇率", assumptions.exchangeRate, "¥/$", "外币金额换算人民币", "0.0000"],
    ["清货商库存分配比例", assumptions.clearanceProviderAllocationRate, "%", "清货商渠道库存占比", percentFormat],
    ["站内广告分配比例", assumptions.onsiteAllocationRate, "%", "站内广告渠道库存占比", percentFormat],
    ["站外推广分配比例", assumptions.offsiteAllocationRate, "%", "站外推广渠道库存占比", percentFormat],
    ["站外推广次数/周", assumptions.offsitePromotionsPerWeek, "次", "每周站外推广次数", integerFormat],
    ["站外垫资系数", assumptions.offsiteAdvanceFactor, "倍", "站外推广费垫资比例", "0.00"],
    ["清货商垫资系数", assumptions.clearanceProviderAdvanceFactor, "倍", "清货商佣金垫资比例", "0.00"],
    ["平台仓储费/件/周", assumptions.platformStorageFeePerUnitWeek, "$", "按件按周预估仓储费", usdFormat],
    ["清货商计平台费", assumptions.providerIncludesPlatformFee ? "是" : "否", "-", "是否对清货商渠道计平台佣金和配送费"],
    ["站外渠道计算广告费", assumptions.offsiteIncludesAdFee ? "是" : "否", "-", "站外推广的推广/佣金是否叠加广告费（出单×售价×广告费率）"],
    ["清货商渠道计算广告费", assumptions.providerIncludesAdFee ? "是" : "否", "-", "清货商清货的推广/佣金是否叠加广告费（出单×收购价×广告费率）"]
  ];

  rows.forEach(([label, value, unit, note, format]) => {
    const row = sheet.addRow([label, value, unit, note]);
    if (format) {
      row.getCell(2).numFmt = format;
    }
  });

  borderSheet(sheet);
  autoWidth(sheet, 12, 34);
};

const addSkuSheet = (workbook: ExcelJS.Workbook, scenario: ClearanceScenario) => {
  const sheet = workbook.addWorksheet("商品参数设置", { views: [{ state: "frozen", ySplit: 4 }] });
  sheet.addRow(["商品参数设置"]);
  applyTitle(sheet.getCell("A1"));
  sheet.mergeCells("A1:R1");
  sheet.addRow(["商品基础参数", "", "", "", "", "", "", "", "", "", "清货方式参数"]);
  sheet.getRow(2).font = { bold: true, color: { argb: "FF0F766E" } };
  sheet.addRow(["每商品一行，可在 Web 系统中维护并保存"]);
  sheet.getRow(3).font = { italic: true, color: { argb: "FF64748B" } };
  const header = [
    "SKU",
    "ASIN",
    "商品名称",
    "当前库存/件",
    "采购单价/USD",
    "头程单价/USD",
    "平台佣金比例",
    "配送费/USD",
    "退货率",
    "广告费占比",
    "站内售价/USD",
    "站外售价/USD",
    "清货商收购价/USD",
    "站内周销量",
    "站外周销量",
    "清货商周销量",
    "站外推广费/次/USD",
    "清货商佣金比例"
  ];
  sheet.addRow(header);
  applyHeader(sheet.getRow(4));

  scenario.skus.forEach((sku) => {
    const row = sheet.addRow([
      sku.sku,
      sku.asin,
      sku.productName,
      sku.currentStock,
      sku.purchaseUnitCost,
      sku.firstLegUnitCost,
      sku.platformCommissionRate,
      sku.fulfillmentFee,
      sku.refundRate,
      sku.adFeeRate,
      sku.onsitePrice,
      sku.offsitePrice,
      sku.clearanceProviderPrice,
      sku.onsiteWeeklySales,
      sku.offsiteWeeklySales,
      sku.clearanceProviderWeeklySales,
      sku.offsitePromotionFeePerTime,
      sku.clearanceProviderCommissionRate
    ]);
    [7, 9, 10, 18].forEach((index) => {
      row.getCell(index).numFmt = percentFormat;
    });
    [5, 6, 8, 11, 12, 13, 17].forEach((index) => {
      row.getCell(index).numFmt = usdFormat;
    });
  });

  borderSheet(sheet);
  autoWidth(sheet, 12, 28);
};

const resultRow = (result: SkuResult) => [
  result.input.sku,
  result.input.asin,
  result.input.productName,
  result.currentStock,
  result.clearanceWeeks >= 999 ? "无法完成" : result.clearanceWeeks,
  result.totalRevenue,
  result.totalCost,
  result.platformFee,
  result.totalPromotionFee,
  result.totalRefund,
  result.totalFee,
  result.totalAdvance,
  result.netProfit,
  result.profitRate,
  result.suggestion
];

const addDetailSheet = (workbook: ExcelJS.Workbook, results: SkuResult[]) => {
  const sheet = workbook.addWorksheet("清货预测明细", { views: [{ state: "frozen", ySplit: 3 }] });
  sheet.addRow(["清货预测明细"]);
  applyTitle(sheet.getCell("A1"));
  sheet.mergeCells("A1:O1");
  sheet.addRow([]);
  sheet.addRow([
    "SKU",
    "ASIN",
    "商品名称",
    "当前库存",
    "清货周期/周",
    "总收入/¥",
    "总成本/¥",
    "平台费/¥",
    "总推广费/¥",
    "总退款/¥",
    "总费用/¥",
    "总垫资/¥",
    "净利润/¥",
    "利润率",
    "评估建议"
  ]);
  applyHeader(sheet.getRow(3));
  results.forEach((result) => {
    const row = sheet.addRow(resultRow(result));
    [6, 7, 8, 9, 10, 11, 12, 13].forEach((index) => {
      row.getCell(index).numFmt = yuanFormat;
    });
    row.getCell(14).numFmt = percentFormat;
  });

  borderSheet(sheet);
  autoWidth(sheet, 12, 30);
};

const addChannelSheet = (workbook: ExcelJS.Workbook, results: SkuResult[]) => {
  const sheet = workbook.addWorksheet("渠道拆分明细", { views: [{ state: "frozen", ySplit: 3 }] });
  sheet.addRow(["渠道拆分明细"]);
  applyTitle(sheet.getCell("A1"));
  sheet.mergeCells("A1:W1");
  sheet.addRow([]);
  sheet.addRow([
    "SKU",
    "商品名称",
    "渠道",
    "分配库存",
    "需出单",
    "周销量",
    "清货周期/周",
    "售价/USD",
    "销售额/USD",
    "总收入/¥",
    "采购成本/¥",
    "头程成本/¥",
    "平台佣金/¥",
    "配送费/¥",
    "仓储费/¥",
    "平台费/¥",
    "佣金/¥",
    "广告费/¥",
    "推广费/佣金/¥",
    "退款/¥",
    "垫资/¥",
    "净利润/¥",
    "利润率"
  ]);
  applyHeader(sheet.getRow(3));

  results.forEach((result) => {
    result.channels.forEach((channel) => {
      const row = sheet.addRow([
        result.input.sku,
        result.input.productName,
        channel.name,
        channel.allocatedStock,
        channel.grossUnits,
        channel.weeklySales,
        channel.clearanceWeeks >= 999 ? "无法完成" : channel.clearanceWeeks,
        channel.priceUsd,
        channel.revenueUsd,
        channel.revenue,
        channel.purchaseCost,
        channel.firstLegCost,
        channel.platformCommission,
        channel.fulfillmentCost,
        channel.storageFee,
        channel.platformFee,
        channel.commission,
        channel.adFee,
        channel.promotionFee,
        channel.refundAmount,
        channel.advanceAmount,
        channel.netProfit,
        channel.profitRate
      ]);
      [8, 9].forEach((index) => {
        row.getCell(index).numFmt = usdFormat;
      });
      [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22].forEach((index) => {
        row.getCell(index).numFmt = yuanFormat;
      });
      row.getCell(23).numFmt = percentFormat;
    });
  });

  borderSheet(sheet);
  autoWidth(sheet, 10, 28);
};

const addDashboardSheet = (workbook: ExcelJS.Workbook, results: SkuResult[], scenario: ClearanceScenario) => {
  const calculation = calculateScenario(scenario);
  const sheet = workbook.addWorksheet("汇总看板", { views: [{ state: "frozen", ySplit: 11 }] });
  sheet.addRow(["清货预测 - 汇总看板"]);
  applyTitle(sheet.getCell("A1"));
  sheet.mergeCells("A1:L1");
  sheet.addRow([]);
  addMetricRows(sheet, [
    ["SKU 数量", calculation.summary.skuCount, integerFormat],
    ["总库存", calculation.summary.totalStock, integerFormat],
    ["最长清货周期/周", calculation.summary.maxClearanceWeeks, integerFormat],
    ["总收入", calculation.summary.totalRevenue, yuanFormat],
    ["总成本", calculation.summary.totalCost, yuanFormat],
    ["平台费", calculation.summary.platformFee, yuanFormat],
    ["总推广费", calculation.summary.totalPromotionFee, yuanFormat],
    ["总退款", calculation.summary.totalRefund, yuanFormat],
    ["总垫资", calculation.summary.totalAdvance, yuanFormat],
    ["净利润", calculation.summary.netProfit, yuanFormat],
    ["整体利润率", calculation.summary.profitRate, percentFormat]
  ]);
  sheet.addRow([]);
  sheet.addRow([
    "SKU",
    "总库存",
    "清货总周数",
    "总收入/¥",
    "总成本/¥",
    "平台费/¥",
    "总推广费/¥",
    "总退款/¥",
    "总费用/¥",
    "总垫资/¥",
    "净利润/¥",
    "利润率",
    "建议"
  ]);
  applyHeader(sheet.getRow(sheet.rowCount));
  results.forEach((result) => {
    const row = sheet.addRow([
      result.input.sku,
      result.currentStock,
      result.clearanceWeeks >= 999 ? "无法完成" : result.clearanceWeeks,
      result.totalRevenue,
      result.totalCost,
      result.platformFee,
      result.totalPromotionFee,
      result.totalRefund,
      result.totalFee,
      result.totalAdvance,
      result.netProfit,
      result.profitRate,
      result.suggestion
    ]);
    [4, 5, 6, 7, 8, 9, 10, 11].forEach((index) => {
      row.getCell(index).numFmt = yuanFormat;
    });
    row.getCell(12).numFmt = percentFormat;
  });

  borderSheet(sheet);
  autoWidth(sheet, 12, 28);
};

export const buildScenarioWorkbook = async (scenario: ClearanceScenario) => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Clearance Budget System";
  workbook.created = new Date();
  workbook.modified = new Date();
  workbook.calcProperties.fullCalcOnLoad = true;

  const calculation = calculateScenario(scenario);
  addBaseSheet(workbook, calculation.scenario);
  addSkuSheet(workbook, calculation.scenario);
  addDetailSheet(workbook, calculation.results);
  addDashboardSheet(workbook, calculation.results, calculation.scenario);
  addChannelSheet(workbook, calculation.results);

  workbook.worksheets.forEach((worksheet) => {
    worksheet.properties.defaultRowHeight = 22;
  });

  return workbook;
};

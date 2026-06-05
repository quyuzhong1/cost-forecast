import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type {
  AdBudgetInput,
  BudgetWorkspace,
  ClearanceSkuInput,
  ProductBudgetInput,
  ReviewBudgetInput
} from "../src/types";
import { defaultAssumptions, seededWorkspace } from "../src/lib/calculations";

interface WorkspaceDb {
  activeId: string;
  workspaces: BudgetWorkspace[];
}

const dataDir = path.resolve(process.cwd(), "data");
const dbFile = path.join(dataDir, "budget-workspaces.json");
const legacyFile = path.join(dataDir, "budget-workspace.json");

const ensureId = (id?: string) => id || randomUUID();

const normalizeNumber = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const normalizeProduct = (item: ProductBudgetInput): ProductBudgetInput => ({
  ...item,
  id: ensureId(item.id),
  sku: item.sku ?? "",
  asin: item.asin ?? "",
  productName: item.productName ?? "",
  category: item.category ?? "",
  targetMarket: item.targetMarket ?? "US",
  returnUnsellableRate: normalizeNumber(item.returnUnsellableRate, 0),
  turnoverDays: normalizeNumber(item.turnoverDays, 60),
  targetNetMarginRate: normalizeNumber(item.targetNetMarginRate, 0.2)
});

const normalizeAd = (item: AdBudgetInput): AdBudgetInput => ({
  ...item,
  id: ensureId(item.id),
  sku: item.sku ?? "",
  asin: item.asin ?? "",
  productName: item.productName ?? "",
  period: item.period ?? new Date().toISOString().slice(0, 7),
  impressions: normalizeNumber(item.impressions, 0)
});

const normalizeReview = (item: ReviewBudgetInput): ReviewBudgetInput => ({
  ...item,
  id: ensureId(item.id),
  sku: item.sku ?? "",
  asin: item.asin ?? "",
  productName: item.productName ?? "",
  reviewType: item.reviewType ?? "样品测试",
  targetFeedbacks: normalizeNumber(item.targetFeedbacks, 0)
});

const normalizeClearanceSku = (item: ClearanceSkuInput): ClearanceSkuInput => ({
  ...item,
  id: ensureId(item.id),
  sku: item.sku ?? "",
  asin: item.asin ?? "",
  productName: item.productName ?? ""
});

export const normalizeWorkspace = (workspace: BudgetWorkspace): BudgetWorkspace => {
  const now = new Date().toISOString();
  const seeded = seededWorkspace();

  return {
    ...seeded,
    ...workspace,
    id: ensureId(workspace.id),
    name: workspace.name?.trim() || "未命名方案",
    createdAt: workspace.createdAt || now,
    updatedAt: now,
    exchangeRate: normalizeNumber(workspace.exchangeRate, 7.2),
    products: (workspace.products || []).map(normalizeProduct),
    ads: (workspace.ads || []).map(normalizeAd),
    reviews: (workspace.reviews || []).map(normalizeReview),
    clearance: {
      ...seeded.clearance,
      ...workspace.clearance,
      id: ensureId(workspace.clearance?.id),
      name: workspace.clearance?.name || "清货预测模型",
      createdAt: workspace.clearance?.createdAt || now,
      updatedAt: now,
      assumptions: {
        ...defaultAssumptions,
        ...(workspace.clearance?.assumptions ?? {}),
        exchangeRate: normalizeNumber(workspace.exchangeRate, workspace.clearance?.assumptions?.exchangeRate ?? 7.2)
      },
      skus: (workspace.clearance?.skus || []).map(normalizeClearanceSku)
    }
  };
};

const createSeededWorkspace = (name?: string): BudgetWorkspace => {
  const now = new Date().toISOString();
  return normalizeWorkspace({
    ...seededWorkspace(),
    id: randomUUID(),
    name: name?.trim() || "跨境电商费用预算系统",
    createdAt: now,
    updatedAt: now
  });
};

const createBlankWorkspace = (name?: string): BudgetWorkspace => {
  const now = new Date().toISOString();
  const seeded = seededWorkspace();
  return normalizeWorkspace({
    ...seeded,
    id: randomUUID(),
    name: name?.trim() || "新建方案",
    createdAt: now,
    updatedAt: now,
    products: [],
    ads: [],
    reviews: [],
    clearance: {
      ...seeded.clearance,
      id: randomUUID(),
      name: "清货预测模型",
      createdAt: now,
      updatedAt: now,
      assumptions: { ...defaultAssumptions },
      skus: []
    }
  });
};

const ensureNonEmpty = (db: WorkspaceDb): WorkspaceDb => {
  if (db.workspaces.length === 0) {
    const first = createSeededWorkspace();
    return { activeId: first.id, workspaces: [first] };
  }
  const activeExists = db.workspaces.some((item) => item.id === db.activeId);
  return {
    activeId: activeExists ? db.activeId : db.workspaces[0].id,
    workspaces: db.workspaces
  };
};

const migrateLegacy = async (): Promise<WorkspaceDb | null> => {
  try {
    const raw = await fs.readFile(legacyFile, "utf8");
    const legacy = normalizeWorkspace(JSON.parse(raw) as BudgetWorkspace);
    const db: WorkspaceDb = { activeId: legacy.id, workspaces: [legacy] };
    await writeDb(db);
    return db;
  } catch {
    return null;
  }
};

export const readDb = async (): Promise<WorkspaceDb> => {
  await fs.mkdir(dataDir, { recursive: true });

  try {
    const raw = await fs.readFile(dbFile, "utf8");
    const parsed = JSON.parse(raw) as Partial<WorkspaceDb>;
    const workspaces = (parsed.workspaces || []).map(normalizeWorkspace);
    return ensureNonEmpty({ activeId: parsed.activeId || workspaces[0]?.id || "", workspaces });
  } catch {
    const migrated = await migrateLegacy();
    if (migrated) {
      return ensureNonEmpty(migrated);
    }
    const first = createSeededWorkspace();
    const db: WorkspaceDb = { activeId: first.id, workspaces: [first] };
    await writeDb(db);
    return db;
  }
};

export const writeDb = async (db: WorkspaceDb) => {
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(dbFile, JSON.stringify(db, null, 2), "utf8");
};

export interface PlanMeta {
  id: string;
  name: string;
  updatedAt: string;
  skuCount: number;
}

export const listPlans = async (): Promise<{ plans: PlanMeta[]; activeId: string }> => {
  const db = await readDb();
  return {
    activeId: db.activeId,
    plans: db.workspaces.map((item) => ({
      id: item.id,
      name: item.name,
      updatedAt: item.updatedAt,
      skuCount: item.products.length + item.ads.length + item.reviews.length + item.clearance.skus.length
    }))
  };
};

export const readWorkspace = async (id?: string): Promise<BudgetWorkspace> => {
  const db = await readDb();
  const target = id ? db.workspaces.find((item) => item.id === id) : db.workspaces.find((item) => item.id === db.activeId);
  const workspace = target ?? db.workspaces[0];

  if (id && target && db.activeId !== id) {
    await writeDb({ ...db, activeId: id });
  }

  return workspace;
};

export const writeWorkspace = async (workspace: BudgetWorkspace): Promise<BudgetWorkspace> => {
  const db = await readDb();
  const normalized = normalizeWorkspace({
    ...workspace,
    id: workspace.id || db.activeId
  });
  const index = db.workspaces.findIndex((item) => item.id === normalized.id);

  if (index === -1) {
    db.workspaces.unshift(normalized);
  } else {
    db.workspaces[index] = { ...normalized, createdAt: db.workspaces[index].createdAt };
  }

  db.activeId = normalized.id;
  await writeDb(db);
  return normalized;
};

export const createWorkspace = async (name?: string): Promise<BudgetWorkspace> => {
  const db = await readDb();
  const workspace = createBlankWorkspace(name);
  db.workspaces.unshift(workspace);
  db.activeId = workspace.id;
  await writeDb(db);
  return workspace;
};

export const renameWorkspace = async (id: string, name: string): Promise<BudgetWorkspace | null> => {
  const db = await readDb();
  const index = db.workspaces.findIndex((item) => item.id === id);
  if (index === -1) return null;
  db.workspaces[index] = { ...db.workspaces[index], name: name.trim() || db.workspaces[index].name, updatedAt: new Date().toISOString() };
  await writeDb(db);
  return db.workspaces[index];
};

export const deleteWorkspace = async (id: string): Promise<BudgetWorkspace> => {
  const db = await readDb();
  const remaining = db.workspaces.filter((item) => item.id !== id);
  const next = ensureNonEmpty({
    activeId: db.activeId === id ? remaining[0]?.id ?? "" : db.activeId,
    workspaces: remaining
  });
  await writeDb(next);
  return next.workspaces.find((item) => item.id === next.activeId) ?? next.workspaces[0];
};

export const resetWorkspace = async (): Promise<BudgetWorkspace> => {
  const db = await readDb();
  const index = db.workspaces.findIndex((item) => item.id === db.activeId);
  const seeded = createSeededWorkspace(index >= 0 ? db.workspaces[index].name : undefined);
  const reset = { ...seeded, id: db.activeId || seeded.id };

  if (index === -1) {
    db.workspaces.unshift(reset);
    db.activeId = reset.id;
  } else {
    db.workspaces[index] = reset;
  }

  await writeDb(db);
  return reset;
};

import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { ClearanceScenario, ClearanceSkuInput } from "../src/types";
import { defaultAssumptions, seededScenario } from "../src/lib/calculations";

interface DatabaseShape {
  scenarios: ClearanceScenario[];
}

const dataDir = path.resolve(process.cwd(), "data");
const dataFile = path.join(dataDir, "clearance-scenarios.json");

const ensureId = (id?: string) => id || randomUUID();

const normalizeSku = (sku: ClearanceSkuInput): ClearanceSkuInput => ({
  ...sku,
  id: ensureId(sku.id),
  sku: sku.sku ?? "",
  asin: sku.asin ?? "",
  productName: sku.productName ?? ""
});

export const normalizeScenario = (scenario: ClearanceScenario): ClearanceScenario => {
  const now = new Date().toISOString();

  return {
    ...scenario,
    id: ensureId(scenario.id),
    name: scenario.name?.trim() || "未命名清货方案",
    createdAt: scenario.createdAt || now,
    updatedAt: now,
    assumptions: {
      ...defaultAssumptions,
      ...scenario.assumptions
    },
    skus: (scenario.skus || []).map(normalizeSku)
  };
};

export const readDatabase = async (): Promise<DatabaseShape> => {
  await fs.mkdir(dataDir, { recursive: true });

  try {
    const raw = await fs.readFile(dataFile, "utf8");
    const parsed = JSON.parse(raw) as DatabaseShape;
    return {
      scenarios: (parsed.scenarios || []).map(normalizeScenario)
    };
  } catch (error) {
    const firstScenario = normalizeScenario(seededScenario());
    const database = { scenarios: [firstScenario] };
    await writeDatabase(database);
    return database;
  }
};

export const writeDatabase = async (database: DatabaseShape) => {
  await fs.mkdir(dataDir, { recursive: true });
  await fs.writeFile(dataFile, JSON.stringify(database, null, 2), "utf8");
};

export const listScenarios = async () => {
  const database = await readDatabase();
  return database.scenarios;
};

export const getScenario = async (id: string) => {
  const database = await readDatabase();
  return database.scenarios.find((scenario) => scenario.id === id) ?? null;
};

export const createScenario = async (payload?: Partial<ClearanceScenario>) => {
  const database = await readDatabase();
  const now = new Date().toISOString();
  const scenario = normalizeScenario({
    ...seededScenario(),
    ...payload,
    id: randomUUID(),
    name: payload?.name || "新的清货方案",
    createdAt: now,
    updatedAt: now,
    assumptions: {
      ...defaultAssumptions,
      ...(payload?.assumptions ?? {})
    },
    skus: payload?.skus ?? []
  });

  database.scenarios.unshift(scenario);
  await writeDatabase(database);
  return scenario;
};

export const updateScenario = async (id: string, payload: ClearanceScenario) => {
  const database = await readDatabase();
  const index = database.scenarios.findIndex((scenario) => scenario.id === id);

  if (index === -1) {
    return null;
  }

  const scenario = normalizeScenario({
    ...payload,
    id,
    createdAt: database.scenarios[index].createdAt
  });

  database.scenarios[index] = scenario;
  await writeDatabase(database);
  return scenario;
};

export const deleteScenario = async (id: string) => {
  const database = await readDatabase();
  const nextScenarios = database.scenarios.filter((scenario) => scenario.id !== id);

  if (nextScenarios.length === database.scenarios.length) {
    return false;
  }

  await writeDatabase({ scenarios: nextScenarios });
  return true;
};

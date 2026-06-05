import cors from "cors";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { calculateScenario } from "../src/lib/calculations";
import { calculateWorkspace } from "../src/lib/calculations";
import type { ClearanceScenario } from "../src/types";
import { buildScenarioWorkbook } from "./exportExcel";
import { buildWorkspaceWorkbook } from "./exportWorkspaceExcel";
import {
  createScenario,
  deleteScenario,
  getScenario,
  listScenarios,
  updateScenario
} from "./storage";
import {
  createWorkspace,
  deleteWorkspace,
  listPlans,
  readWorkspace,
  renameWorkspace,
  resetWorkspace,
  writeWorkspace
} from "./workspaceStorage";

const app = express();
const port = Number(process.env.PORT || 4000);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.use(cors());
app.use(express.json({ limit: "10mb" }));

app.get("/api/health", (_request, response) => {
  response.json({ ok: true });
});

const buildWorkspaceResponse = async (workspace: Awaited<ReturnType<typeof readWorkspace>>) => {
  const calculation = calculateWorkspace(workspace);
  const { plans, activeId } = await listPlans();
  return { ...calculation, plans, activeId };
};

app.get("/api/workspace", async (_request, response, next) => {
  try {
    const workspace = await readWorkspace();
    response.json(await buildWorkspaceResponse(workspace));
  } catch (error) {
    next(error);
  }
});

// 导出路由需在 "/api/workspace/:id" 之前注册，否则会被 :id 误匹配（导致返回 JSON 而非下载文件）。
app.get("/api/workspace/export", async (_request, response, next) => {
  try {
    const workspace = await readWorkspace();
    const calculation = calculateWorkspace(workspace);
    const workbook = await buildWorkspaceWorkbook(calculation);
    const buffer = await workbook.xlsx.writeBuffer();
    const encodedName = encodeURIComponent(`${workspace.name || "跨境电商费用预算系统"}-${new Date().toISOString().slice(0, 10)}.xlsx`);

    response.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    response.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodedName}`);
    response.send(Buffer.from(buffer));
  } catch (error) {
    next(error);
  }
});

// 清货模块专用导出：仅导出当前方案的清货预测（基础设置 + SKU 录入 + 逐项明细 + 看板 + 渠道拆分）。
app.get("/api/workspace/clearance/export", async (_request, response, next) => {
  try {
    const workspace = await readWorkspace();
    const fx = Number(workspace.exchangeRate) || workspace.clearance.assumptions?.exchangeRate || 7.2;
    const scenario = {
      ...workspace.clearance,
      name: workspace.clearance.name || `${workspace.name || "清货"}预测`,
      assumptions: { ...workspace.clearance.assumptions, exchangeRate: fx }
    };
    const workbook = await buildScenarioWorkbook(scenario);
    const buffer = await workbook.xlsx.writeBuffer();
    const encodedName = encodeURIComponent(`清货预测明细-${new Date().toISOString().slice(0, 10)}.xlsx`);

    response.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    response.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodedName}`);
    response.send(Buffer.from(buffer));
  } catch (error) {
    next(error);
  }
});

app.get("/api/workspace/:id", async (request, response, next) => {
  try {
    const workspace = await readWorkspace(request.params.id);
    response.json(await buildWorkspaceResponse(workspace));
  } catch (error) {
    next(error);
  }
});

app.put("/api/workspace", async (request, response, next) => {
  try {
    const saved = await writeWorkspace(request.body);
    response.json(await buildWorkspaceResponse(saved));
  } catch (error) {
    next(error);
  }
});

app.post("/api/workspace/reset", async (_request, response, next) => {
  try {
    const workspace = await resetWorkspace();
    response.json(await buildWorkspaceResponse(workspace));
  } catch (error) {
    next(error);
  }
});

app.post("/api/plans", async (request, response, next) => {
  try {
    const workspace = await createWorkspace(request.body?.name);
    response.status(201).json(await buildWorkspaceResponse(workspace));
  } catch (error) {
    next(error);
  }
});

app.patch("/api/plans/:id", async (request, response, next) => {
  try {
    const renamed = await renameWorkspace(request.params.id, String(request.body?.name ?? ""));
    if (!renamed) {
      response.status(404).json({ message: "方案不存在" });
      return;
    }
    response.json(await buildWorkspaceResponse(await readWorkspace(renamed.id)));
  } catch (error) {
    next(error);
  }
});

app.delete("/api/plans/:id", async (request, response, next) => {
  try {
    const active = await deleteWorkspace(request.params.id);
    response.json(await buildWorkspaceResponse(active));
  } catch (error) {
    next(error);
  }
});

app.get("/api/scenarios", async (_request, response, next) => {
  try {
    const scenarios = await listScenarios();
    response.json({
      scenarios: scenarios.map((scenario) => ({
        id: scenario.id,
        name: scenario.name,
        createdAt: scenario.createdAt,
        updatedAt: scenario.updatedAt,
        skuCount: scenario.skus.length
      }))
    });
  } catch (error) {
    next(error);
  }
});

app.post("/api/scenarios", async (request, response, next) => {
  try {
    const scenario = await createScenario(request.body);
    response.status(201).json(calculateScenario(scenario));
  } catch (error) {
    next(error);
  }
});

app.get("/api/scenarios/:id", async (request, response, next) => {
  try {
    const scenario = await getScenario(request.params.id);
    if (!scenario) {
      response.status(404).json({ message: "方案不存在" });
      return;
    }

    response.json(calculateScenario(scenario));
  } catch (error) {
    next(error);
  }
});

app.put("/api/scenarios/:id", async (request, response, next) => {
  try {
    const scenario = await updateScenario(request.params.id, request.body as ClearanceScenario);
    if (!scenario) {
      response.status(404).json({ message: "方案不存在" });
      return;
    }

    response.json(calculateScenario(scenario));
  } catch (error) {
    next(error);
  }
});

app.delete("/api/scenarios/:id", async (request, response, next) => {
  try {
    const removed = await deleteScenario(request.params.id);
    if (!removed) {
      response.status(404).json({ message: "方案不存在" });
      return;
    }

    response.status(204).send();
  } catch (error) {
    next(error);
  }
});

app.get("/api/scenarios/:id/export", async (request, response, next) => {
  try {
    const scenario = await getScenario(request.params.id);
    if (!scenario) {
      response.status(404).json({ message: "方案不存在" });
      return;
    }

    const workbook = await buildScenarioWorkbook(scenario);
    const buffer = await workbook.xlsx.writeBuffer();
    const encodedName = encodeURIComponent(`${scenario.name || "清货预测"}-${new Date().toISOString().slice(0, 10)}.xlsx`);

    response.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    response.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodedName}`);
    response.send(Buffer.from(buffer));
  } catch (error) {
    next(error);
  }
});

if (process.env.NODE_ENV === "production") {
  const distDir = path.resolve(__dirname, "../dist");
  app.use(express.static(distDir));
  app.get("*", (_request, response) => {
    response.sendFile(path.join(distDir, "index.html"));
  });
}

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  console.error(error);
  response.status(500).json({
    message: error instanceof Error ? error.message : "服务器内部错误"
  });
});

app.listen(port, () => {
  console.log(`Clearance budget API running at http://localhost:${port}`);
});

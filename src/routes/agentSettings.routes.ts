import { Router, Request, Response, NextFunction } from "express";
import {
  getAgentSettings,
  upsertAgentSettings,
  deleteAgentSettings,
} from "../services/agentSettings.service.js";

const router = Router();

function getOwnerId(_req: Request): string | null {
  return null;
}

async function handleGetSettings(req: Request, res: Response, next: NextFunction) {
  try {
    const ownerId = getOwnerId(req) || "default";
    const settings = await getAgentSettings(ownerId);
    if (!settings) {
      res.status(404).json({ success: false, error: "No settings found" });
      return;
    }
    res.json({ success: true, data: settings });
  } catch (err) {
    next(err);
  }
}

async function handleUpsertSettings(req: Request, res: Response, next: NextFunction) {
  try {
    const ownerId = getOwnerId(req) || "default";
    const result = await upsertAgentSettings(ownerId, req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

async function handleDeleteSettings(req: Request, res: Response, next: NextFunction) {
  try {
    const ownerId = getOwnerId(req) || "default";
    await deleteAgentSettings(ownerId);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

// V1 paths
router.get("/v1/agent/settings", handleGetSettings);
router.put("/v1/agent/settings", handleUpsertSettings);
router.delete("/v1/agent/settings", handleDeleteSettings);

// Legacy compatibility paths
router.get("/api/agent-settings", handleGetSettings);
router.put("/api/agent-settings", handleUpsertSettings);
router.delete("/api/agent-settings", handleDeleteSettings);

export default router;

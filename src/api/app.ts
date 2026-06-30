import express from "express";
import type { AppSupabaseClient } from "@/services/supabase/client";
import { authMiddleware, requireAuth } from "@/api/middleware/auth";
import { errorHandler, sendSuccess } from "@/api/middleware/errorHandler";
import { createApiRouter } from "@/api/routes";

export function createApiApp(db: AppSupabaseClient): express.Express {
  const app = express();

  app.use(express.json({ limit: "1mb" }));
  app.use(authMiddleware);

  app.get("/health", (_req, res) => {
    sendSuccess(res, { status: "ok" });
  });

  app.use("/api", requireAuth, createApiRouter(db));
  app.use(errorHandler);

  return app;
}

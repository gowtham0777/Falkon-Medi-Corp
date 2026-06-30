import type { Response, Router } from "express";
import { authMiddleware, requireAuth, type ApiRequest } from "@/api/middleware/auth";
import type { AuthController } from "@/api/controllers/auth";

export function mountAuthRoutes(router: Router, controller: AuthController): void {
  router.get("/auth/session", authMiddleware, requireAuth, (req, res) => {
    controller.getSession(req as ApiRequest, res as Response);
  });
}

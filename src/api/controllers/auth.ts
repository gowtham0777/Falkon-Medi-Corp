import type { Response } from "express";
import type { ApiRequest } from "../middleware/auth.js";
import { sendSuccess } from "../middleware/errorHandler.js";

export class AuthController {
  getSession(req: ApiRequest, res: Response): void {
    sendSuccess(res, {
      userId: req.userId ?? null
    });
  }
}

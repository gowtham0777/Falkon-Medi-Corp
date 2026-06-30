import type { Router } from "express";
import { asyncHandler } from "@/api/utils/asyncHandler";
import { validateParams, validateQuery } from "@/api/utils/validation";
import { requireAuth } from "@/api/middleware/auth";
import {
  companyGstinQuerySchema,
  companyListAccessibleQuerySchema,
  companyParamSchema
} from "@/api/schemas/companies";
import type { CompanyController } from "@/api/controllers/companies";

export function mountCompanyRoutes(router: Router, controller: CompanyController): void {
  router.get(
    "/companies",
    requireAuth,
    validateQuery(companyListAccessibleQuerySchema),
    asyncHandler((req, res) => controller.listAccessible(req as any, res))
  );

  router.get(
    "/companies/by-gstin",
    requireAuth,
    validateQuery(companyGstinQuerySchema),
    asyncHandler((req, res) => controller.getByGstin(req as any, res))
  );

  router.get(
    "/companies/:companyId",
    requireAuth,
    validateParams(companyParamSchema),
    asyncHandler((req, res) => controller.getById(req as any, res))
  );
}


import type { Router } from "express";
import { asyncHandler } from "@/api/utils/asyncHandler";
import { validateBody, validateParams, validateQuery } from "@/api/utils/validation";
import { companyScopeMiddleware, requireCompanyScope } from "@/api/middleware/auth";
import {
  purchaseFinancialYearQuerySchema,
  purchaseIngestBodySchema,
  purchaseParamSchema,
  purchaseSupplierParamSchema,
  purchaseSupplierQuerySchema
} from "@/api/schemas/purchases";
import type { PurchaseController } from "@/api/controllers/purchases";

export function mountPurchaseRoutes(router: Router, controller: PurchaseController): void {
  router.post(
    "/companies/:companyId/purchases/ingest",
    companyScopeMiddleware,
    requireCompanyScope,
    validateBody(purchaseIngestBodySchema),
    asyncHandler((req, res) => controller.ingest(req as any, res))
  );

  router.get(
    "/companies/:companyId/purchases",
    companyScopeMiddleware,
    requireCompanyScope,
    validateQuery(purchaseFinancialYearQuerySchema),
    asyncHandler((req, res) => controller.listByFinancialYear(req as any, res))
  );

  router.get(
    "/companies/:companyId/purchases/:purchaseId",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(purchaseParamSchema),
    asyncHandler((req, res) => controller.getById(req as any, res))
  );

  router.get(
    "/companies/:companyId/suppliers/:supplierId/purchases",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(purchaseSupplierParamSchema),
    validateQuery(purchaseSupplierQuerySchema),
    asyncHandler((req, res) => controller.listForSupplier(req as any, res))
  );

  router.get(
    "/companies/:companyId/suppliers/:supplierId/purchases/total",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(purchaseSupplierParamSchema),
    validateQuery(purchaseSupplierQuerySchema),
    asyncHandler((req, res) => controller.getSupplierTotal(req as any, res))
  );
}


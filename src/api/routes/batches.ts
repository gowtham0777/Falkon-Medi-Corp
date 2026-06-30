import type { Router } from "express";
import { asyncHandler } from "@/api/utils/asyncHandler";
import { validateParams } from "@/api/utils/validation";
import { companyScopeMiddleware, requireCompanyScope } from "@/api/middleware/auth";
import { batchListProductQuerySchema, batchParamSchema } from "@/api/schemas/batches";
import type { BatchController } from "@/api/controllers/batches";

export function mountBatchRoutes(router: Router, controller: BatchController): void {
  router.get(
    "/companies/:companyId/products/:productId/batches",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(batchListProductQuerySchema),
    asyncHandler((req, res) => controller.listForProduct(req as any, res))
  );

  router.get(
    "/companies/:companyId/batches/:batchId/price-history",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(batchParamSchema),
    asyncHandler((req, res) => controller.getPriceHistory(req as any, res))
  );

  router.get(
    "/companies/:companyId/batches/:batchId/is-expired",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(batchParamSchema),
    asyncHandler((req, res) => controller.isExpired(req as any, res))
  );

  router.get(
    "/companies/:companyId/batches/:batchId/days-until-expiry",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(batchParamSchema),
    asyncHandler((req, res) => controller.getDaysUntilExpiry(req as any, res))
  );

  router.get(
    "/companies/:companyId/batches/:batchId",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(batchParamSchema),
    asyncHandler((req, res) => controller.getById(req as any, res))
  );
}


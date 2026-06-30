import type { Router } from "express";
import { asyncHandler } from "@/api/utils/asyncHandler";
import { validateQuery } from "@/api/utils/validation";
import { companyScopeMiddleware, requireCompanyScope } from "@/api/middleware/auth";
import { purchaseFinancialYearQuerySchema } from "@/api/schemas/purchases";
import { reportExpiredBatchesQuerySchema } from "@/api/schemas/reports";
import { salesFinancialYearQuerySchema } from "@/api/schemas/sales";
import type { ReportsController } from "@/api/controllers/reports";

export function mountReportRoutes(router: Router, controller: ReportsController): void {
  router.get(
    "/companies/:companyId/reports/inventory/expired-batches",
    companyScopeMiddleware,
    requireCompanyScope,
    validateQuery(reportExpiredBatchesQuerySchema),
    asyncHandler((req, res) => controller.expiredBatches(req as any, res))
  );

  router.get(
    "/companies/:companyId/reports/sales",
    companyScopeMiddleware,
    requireCompanyScope,
    validateQuery(salesFinancialYearQuerySchema),
    asyncHandler((req, res) => controller.salesByFinancialYear(req as any, res))
  );

  router.get(
    "/companies/:companyId/reports/purchases",
    companyScopeMiddleware,
    requireCompanyScope,
    validateQuery(purchaseFinancialYearQuerySchema),
    asyncHandler((req, res) => controller.purchasesByFinancialYear(req as any, res))
  );
}


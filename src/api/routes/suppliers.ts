import type { Router } from "express";
import { asyncHandler } from "@/api/utils/asyncHandler";
import { validateQuery, validateBody, validateParams } from "@/api/utils/validation";
import { companyScopeMiddleware, requireCompanyScope } from "@/api/middleware/auth";
import {
  supplierSearchQuerySchema,
  supplierParamSchema,
  supplierCreateBodySchema,
  supplierUpdateStatusBodySchema
} from "@/api/schemas/suppliers";
import type { SupplierController } from "@/api/controllers/suppliers";

/**
 * Mount supplier routes on the given router.
 * All routes are company-scoped.
 */
export function mountSupplierRoutes(router: Router, controller: SupplierController): void {
  /**
   * Search suppliers
   * GET /companies/:companyId/suppliers?search=abc&limit=25
   */
  router.get(
    "/companies/:companyId/suppliers",
    companyScopeMiddleware,
    requireCompanyScope,
    validateQuery(supplierSearchQuerySchema),
    asyncHandler((req, res) => controller.search(req as any, res))
  );

  /**
   * Get supplier by ID
   * GET /companies/:companyId/suppliers/:supplierId
   */
  router.get(
    "/companies/:companyId/suppliers/:supplierId",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(supplierParamSchema),
    asyncHandler((req, res) => controller.getById(req as any, res))
  );

  /**
   * Get supplier balance
   * GET /companies/:companyId/suppliers/:supplierId/balance
   */
  router.get(
    "/companies/:companyId/suppliers/:supplierId/balance",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(supplierParamSchema),
    asyncHandler((req, res) => controller.getBalance(req as any, res))
  );

  /**
   * Create supplier
   * POST /companies/:companyId/suppliers
   */
  router.post(
    "/companies/:companyId/suppliers",
    companyScopeMiddleware,
    requireCompanyScope,
    validateBody(supplierCreateBodySchema),
    asyncHandler((req, res) => controller.create(req as any, res))
  );

  /**
   * Update supplier status
   * PATCH /companies/:companyId/suppliers/:supplierId/status
   */
  router.patch(
    "/companies/:companyId/suppliers/:supplierId/status",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(supplierParamSchema),
    validateBody(supplierUpdateStatusBodySchema),
    asyncHandler((req, res) => controller.updateStatus(req as any, res))
  );
}

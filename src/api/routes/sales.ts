import type { Router } from "express";
import { asyncHandler } from "@/api/utils/asyncHandler";
import { validateBody, validateParams, validateQuery } from "@/api/utils/validation";
import { companyScopeMiddleware, requireCompanyScope } from "@/api/middleware/auth";
import {
  salesCreateInvoiceBodySchema,
  salesCustomerParamSchema,
  salesCustomerQuerySchema,
  salesFinancialYearQuerySchema,
  salesParamSchema
} from "@/api/schemas/sales";
import type { SalesController } from "@/api/controllers/sales";

export function mountSalesRoutes(router: Router, controller: SalesController): void {
  router.post(
    "/companies/:companyId/sales",
    companyScopeMiddleware,
    requireCompanyScope,
    validateBody(salesCreateInvoiceBodySchema),
    asyncHandler((req, res) => controller.createInvoice(req as any, res))
  );

  router.get(
    "/companies/:companyId/sales",
    companyScopeMiddleware,
    requireCompanyScope,
    validateQuery(salesFinancialYearQuerySchema),
    asyncHandler((req, res) => controller.listByFinancialYear(req as any, res))
  );

  router.get(
    "/companies/:companyId/sales/:invoiceId",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(salesParamSchema),
    asyncHandler((req, res) => controller.getById(req as any, res))
  );

  router.get(
    "/companies/:companyId/customers/:customerId/sales",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(salesCustomerParamSchema),
    validateQuery(salesCustomerQuerySchema),
    asyncHandler((req, res) => controller.listForCustomer(req as any, res))
  );

  router.get(
    "/companies/:companyId/customers/:customerId/sales/total",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(salesCustomerParamSchema),
    validateQuery(salesCustomerQuerySchema),
    asyncHandler((req, res) => controller.getCustomerTotal(req as any, res))
  );
}


import type { Router } from "express";
import { asyncHandler } from "@/api/utils/asyncHandler";
import { validateParams, validateQuery } from "@/api/utils/validation";
import { companyScopeMiddleware, requireCompanyScope } from "@/api/middleware/auth";
import {
  ledgerCustomerParamSchema,
  ledgerCustomerQuerySchema,
  ledgerDateRangeQuerySchema,
  ledgerSupplierParamSchema,
  ledgerSupplierQuerySchema
} from "@/api/schemas/ledger";
import type { LedgerController } from "@/api/controllers/ledger";

export function mountLedgerRoutes(router: Router, controller: LedgerController): void {
  router.get(
    "/companies/:companyId/customers/:customerId/ledger",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(ledgerCustomerParamSchema),
    validateQuery(ledgerCustomerQuerySchema),
    asyncHandler((req, res) => controller.getCustomerLedger(req as any, res))
  );

  router.get(
    "/companies/:companyId/customers/:customerId/ledger/summary",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(ledgerCustomerParamSchema),
    validateQuery(ledgerCustomerQuerySchema),
    asyncHandler((req, res) => controller.getCustomerLedgerSummary(req as any, res))
  );

  router.get(
    "/companies/:companyId/customers/:customerId/balance-as-of",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(ledgerCustomerParamSchema),
    validateQuery(ledgerDateRangeQuerySchema),
    asyncHandler((req, res) => controller.getCustomerBalanceAsOf(req as any, res))
  );

  router.get(
    "/companies/:companyId/suppliers/:supplierId/ledger",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(ledgerSupplierParamSchema),
    validateQuery(ledgerSupplierQuerySchema),
    asyncHandler((req, res) => controller.getSupplierLedger(req as any, res))
  );

  router.get(
    "/companies/:companyId/suppliers/:supplierId/ledger/summary",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(ledgerSupplierParamSchema),
    validateQuery(ledgerSupplierQuerySchema),
    asyncHandler((req, res) => controller.getSupplierLedgerSummary(req as any, res))
  );

  router.get(
    "/companies/:companyId/suppliers/:supplierId/balance-as-of",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(ledgerSupplierParamSchema),
    validateQuery(ledgerDateRangeQuerySchema),
    asyncHandler((req, res) => controller.getSupplierBalanceAsOf(req as any, res))
  );
}


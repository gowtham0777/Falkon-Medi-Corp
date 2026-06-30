import type { Router } from "express";
import { asyncHandler } from "@/api/utils/asyncHandler";
import { validateQuery, validateBody, validateParams } from "@/api/utils/validation";
import { companyScopeMiddleware, requireCompanyScope } from "@/api/middleware/auth";
import {
  customerSearchQuerySchema,
  customerGetParamSchema,
  customerCreateBodySchema,
  customerUpdateStatusParamSchema,
  customerUpdateStatusBodySchema
} from "@/api/schemas/customers";
import type { CustomerController } from "@/api/controllers/customers";

/**
 * Mount customer routes on the given router.
 * All routes are company-scoped.
 *
 * Usage:
 * const router = express.Router();
 * mountCustomerRoutes(router, customerController);
 * app.use('/api', router);
 */
export function mountCustomerRoutes(router: Router, controller: CustomerController): void {
  /**
   * Search customers
   * GET /companies/:companyId/customers?search=abc&limit=25
   */
  router.get(
    "/companies/:companyId/customers",
    companyScopeMiddleware,
    requireCompanyScope,
    validateQuery(customerSearchQuerySchema),
    asyncHandler((req, res) => controller.search(req as any, res))
  );

  /**
   * Get customer by ID
   * GET /companies/:companyId/customers/:customerId
   */
  router.get(
    "/companies/:companyId/customers/:customerId",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(customerGetParamSchema),
    asyncHandler((req, res) => controller.getById(req as any, res))
  );

  /**
   * Get customer balance
   * GET /companies/:companyId/customers/:customerId/balance
   */
  router.get(
    "/companies/:companyId/customers/:customerId/balance",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(customerGetParamSchema),
    asyncHandler((req, res) => controller.getBalance(req as any, res))
  );

  /**
   * Create customer
   * POST /companies/:companyId/customers
   * Body: { code, name, stateCode, billingAddress, ... }
   */
  router.post(
    "/companies/:companyId/customers",
    companyScopeMiddleware,
    requireCompanyScope,
    validateBody(customerCreateBodySchema),
    asyncHandler((req, res) => controller.create(req as any, res))
  );

  /**
   * Update customer status
   * PATCH /companies/:companyId/customers/:customerId/status
   * Body: { status: "active" | "inactive" | "blocked" }
   */
  router.patch(
    "/companies/:companyId/customers/:customerId/status",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(customerUpdateStatusParamSchema),
    validateBody(customerUpdateStatusBodySchema),
    asyncHandler((req, res) => controller.updateStatus(req as any, res))
  );
}

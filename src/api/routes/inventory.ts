import type { Router } from "express";
import { asyncHandler } from "@/api/utils/asyncHandler";
import { validateParams, validateQuery } from "@/api/utils/validation";
import { companyScopeMiddleware, requireCompanyScope } from "@/api/middleware/auth";
import {
  inventoryFefoQuerySchema,
  inventoryHasStockQuerySchema,
  inventoryMovementHistoryQuerySchema,
  inventoryProductQuerySchema
} from "@/api/schemas/inventory";
import type { InventoryController } from "@/api/controllers/inventory";

export function mountInventoryRoutes(router: Router, controller: InventoryController): void {
  router.get(
    "/companies/:companyId/inventory/current",
    companyScopeMiddleware,
    requireCompanyScope,
    asyncHandler((req, res) => controller.getCurrent(req as any, res))
  );

  router.get(
    "/companies/:companyId/inventory/products/:productId",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(inventoryProductQuerySchema),
    asyncHandler((req, res) => controller.getProductInventory(req as any, res))
  );

  router.get(
    "/companies/:companyId/inventory/products/:productId/total",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(inventoryProductQuerySchema),
    asyncHandler((req, res) => controller.getProductTotal(req as any, res))
  );

  router.get(
    "/companies/:companyId/inventory/fefo",
    companyScopeMiddleware,
    requireCompanyScope,
    validateQuery(inventoryFefoQuerySchema),
    asyncHandler((req, res) => controller.listFefoAvailable(req as any, res))
  );

  router.get(
    "/companies/:companyId/inventory/fefo/plan",
    companyScopeMiddleware,
    requireCompanyScope,
    validateQuery(inventoryFefoQuerySchema),
    asyncHandler((req, res) => controller.planFefo(req as any, res))
  );

  router.get(
    "/companies/:companyId/inventory/movements",
    companyScopeMiddleware,
    requireCompanyScope,
    validateQuery(inventoryMovementHistoryQuerySchema),
    asyncHandler((req, res) => controller.getMovementHistory(req as any, res))
  );

  router.get(
    "/companies/:companyId/inventory/expired",
    companyScopeMiddleware,
    requireCompanyScope,
    asyncHandler((req, res) => controller.getExpired(req as any, res))
  );

  router.get(
    "/companies/:companyId/inventory/has-stock",
    companyScopeMiddleware,
    requireCompanyScope,
    validateQuery(inventoryHasStockQuerySchema),
    asyncHandler((req, res) => controller.hasAvailableStock(req as any, res))
  );
}


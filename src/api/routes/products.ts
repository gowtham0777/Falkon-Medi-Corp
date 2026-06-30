import type { Router } from "express";
import { asyncHandler } from "@/api/utils/asyncHandler";
import { validateParams, validateQuery } from "@/api/utils/validation";
import { companyScopeMiddleware, requireCompanyScope } from "@/api/middleware/auth";
import {
  productFindHsnQuerySchema,
  productListCategoryQuerySchema,
  productParamSchema,
  productSearchQuerySchema
} from "@/api/schemas/products";
import type { ProductController } from "@/api/controllers/products";

export function mountProductRoutes(router: Router, controller: ProductController): void {
  router.get(
    "/companies/:companyId/products",
    companyScopeMiddleware,
    requireCompanyScope,
    validateQuery(productSearchQuerySchema),
    asyncHandler((req, res) => controller.search(req as any, res))
  );

  router.get(
    "/companies/:companyId/products/category/:categoryId",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(productListCategoryQuerySchema),
    asyncHandler((req, res) => controller.listByCategory(req as any, res))
  );

  router.get(
    "/companies/:companyId/products/hsn/:hsnCode",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(productFindHsnQuerySchema),
    asyncHandler((req, res) => controller.findByHsn(req as any, res))
  );

  router.get(
    "/companies/:companyId/products/:productId",
    companyScopeMiddleware,
    requireCompanyScope,
    validateParams(productParamSchema),
    asyncHandler((req, res) => controller.getById(req as any, res))
  );
}


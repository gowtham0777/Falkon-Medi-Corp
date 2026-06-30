import type { Response } from "express";
import { ProductService } from "@/services";
import type { ApiRequest } from "@/api/middleware/auth";
import { sendSuccess } from "@/api/middleware/errorHandler";
import type {
  ProductSearchQuery,
  ProductParam,
  ProductListCategoryQuery,
  ProductFindHsnQuery,
  ProductDetailsResponse
} from "@/api/schemas/products";
import type { ProductRecord } from "@/services/products/types";
import type { AppSupabaseClient } from "@/services/supabase/client";

function requireCompanyId(companyId: string | undefined): string {
  if (!companyId) {
    throw new Error("Authenticated company scope is required.");
  }

  return companyId;
}

/**
 * Product controller.
 * Thin wrapper around ProductService.
 */
export class ProductController {
  private productService: ProductService;

  constructor(db: AppSupabaseClient) {
    this.productService = new ProductService(db);
  }

  /**
   * Search products.
   * GET /api/companies/:companyId/products?search=...&limit=25
   */
  async search(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as ProductSearchQuery;
    const companyId = requireCompanyId(req.companyId);

    const products = await this.productService.searchProducts({
      companyId,
      search: query.search,
      limit: query.limit
    });

    const response = products.map(mapProductToResponse);
    sendSuccess(res, response);
  }

  /**
   * Get a single product.
   * GET /api/companies/:companyId/products/:productId
   */
  async getById(req: ApiRequest, res: Response): Promise<void> {
    const params = req.params as ProductParam;
    const companyId = requireCompanyId(req.companyId);

    const product = await this.productService.getProduct(companyId, params.productId);

    sendSuccess(res, mapProductToResponse(product));
  }

  /**
   * List products by category.
   * GET /api/companies/:companyId/products/category/:categoryId
   */
  async listByCategory(req: ApiRequest, res: Response): Promise<void> {
    const params = req.params as ProductListCategoryQuery;
    const companyId = requireCompanyId(req.companyId);

    const products = await this.productService.listProductsByCategory(companyId, params.categoryId);

    const response = products.map(mapProductToResponse);
    sendSuccess(res, response);
  }

  /**
   * Find products by HSN code.
   * GET /api/companies/:companyId/products/hsn/:hsnCode
   */
  async findByHsn(req: ApiRequest, res: Response): Promise<void> {
    const params = req.params as ProductFindHsnQuery;
    const companyId = requireCompanyId(req.companyId);

    const products = await this.productService.findProductsByHsn(companyId, params.hsnCode);

    const response = products.map(mapProductToResponse);
    sendSuccess(res, response);
  }
}

function mapProductToResponse(product: ProductRecord): ProductDetailsResponse {
  return {
    id: product.id,
    sku: product.sku,
    name: product.name,
    manufacturer_id: product.manufacturerId,
    hsn_code: product.hsnCode,
    unit: product.unit,
    pack_size: product.packSize,
    category_id: product.categoryId,
    default_gst_rate_id: product.defaultGstRateId,
    status: product.status
  };
}

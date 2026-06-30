import { z } from "zod";

/**
 * Validation schemas for product endpoints.
 */

export const productSearchQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  search: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(25)
});

export type ProductSearchQuery = z.infer<typeof productSearchQuerySchema>;

export const productParamSchema = z.object({
  productId: z.string().uuid("Invalid product ID")
});

export type ProductParam = z.infer<typeof productParamSchema>;

export const productListCategoryQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  categoryId: z.string().uuid("Invalid category ID")
});

export type ProductListCategoryQuery = z.infer<typeof productListCategoryQuerySchema>;

export const productFindHsnQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  hsnCode: z.string().regex(/^\d{4,8}$/, "HSN code must be 4-8 digits")
});

export type ProductFindHsnQuery = z.infer<typeof productFindHsnQuerySchema>;

export const productDetailsResponseSchema = z.object({
  id: z.string().uuid(),
  sku: z.string(),
  name: z.string(),
  manufacturer_id: z.string().uuid().nullable(),
  hsn_code: z.string(),
  unit: z.string(),
  pack_size: z.string().nullable(),
  category_id: z.string().uuid().nullable(),
  default_gst_rate_id: z.string().uuid(),
  status: z.enum(["active", "inactive", "discontinued"])
});

export type ProductDetailsResponse = z.infer<typeof productDetailsResponseSchema>;

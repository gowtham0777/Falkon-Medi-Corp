import { z } from "zod";

/**
 * Validation schemas for batch endpoints.
 */

export const batchParamSchema = z.object({
  batchId: z.string().uuid("Invalid batch ID")
});

export type BatchParam = z.infer<typeof batchParamSchema>;

export const batchListProductQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  productId: z.string().uuid("Invalid product ID")
});

export type BatchListProductQuery = z.infer<typeof batchListProductQuerySchema>;

export const batchPriceHistoryQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  batchId: z.string().uuid("Invalid batch ID")
});

export type BatchPriceHistoryQuery = z.infer<typeof batchPriceHistoryQuerySchema>;

export const batchDetailsResponseSchema = z.object({
  id: z.string().uuid(),
  product_id: z.string().uuid(),
  batch_number: z.string(),
  manufacturing_date: z.string().date().nullable(),
  expiry_date: z.string().date(),
  status: z.enum(["active", "blocked", "expired", "recalled"])
});

export type BatchDetailsResponse = z.infer<typeof batchDetailsResponseSchema>;

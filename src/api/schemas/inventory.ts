import { z } from "zod";

/**
 * Validation schemas for inventory endpoints.
 */

export const inventoryCurrentQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID")
});

export type InventoryCurrentQuery = z.infer<typeof inventoryCurrentQuerySchema>;

export const inventoryProductQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  productId: z.string().uuid("Invalid product ID")
});

export type InventoryProductQuery = z.infer<typeof inventoryProductQuerySchema>;

export const inventoryFefoQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  productId: z.string().uuid("Invalid product ID"),
  quantity: z.coerce.number().int().positive("Quantity must be positive")
});

export type InventoryFefoQuery = z.infer<typeof inventoryFefoQuerySchema>;

export const inventoryMovementHistoryQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  productId: z.string().uuid("Invalid product ID").optional(),
  batchId: z.string().uuid("Invalid batch ID").optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(50)
});

export type InventoryMovementHistoryQuery = z.infer<typeof inventoryMovementHistoryQuerySchema>;

export const inventoryHasStockQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  productId: z.string().uuid("Invalid product ID"),
  quantity: z.coerce.number().int().positive("Quantity must be positive")
});

export type InventoryHasStockQuery = z.infer<typeof inventoryHasStockQuerySchema>;

export const inventoryProductInventoryResponseSchema = z.object({
  productId: z.string().uuid(),
  productName: z.string(),
  totalQuantity: z.number(),
  batches: z.array(
    z.object({
      batchId: z.string().uuid(),
      batchNumber: z.string(),
      quantity: z.number(),
      expiryDate: z.string().date()
    })
  )
});

export type InventoryProductInventoryResponse = z.infer<typeof inventoryProductInventoryResponseSchema>;

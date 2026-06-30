import { z } from "zod";

export const purchaseIngestBodySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  supplierId: z.string().uuid("Invalid supplier ID"),
  supplierInvoiceNumber: z.string().min(1, "Supplier invoice number is required").max(50),
  supplierInvoiceDate: z.string().date("Invalid supplier invoice date"),
  financialYear: z.string().min(1, "Financial year is required").max(20),
  postingKey: z.string().min(1, "Posting key is required").max(100),
  items: z.array(z.object({
    productId: z.string().uuid("Invalid product ID"),
    batchNumber: z.string().min(1, "Batch number is required").max(50),
    manufacturingDate: z.string().date("Invalid manufacturing date").optional().nullable(),
    expiryDate: z.string().date("Invalid expiry date"),
    quantity: z.number().positive("Quantity must be positive"),
    freeQuantity: z.number().nonnegative("Free quantity must be non-negative").optional(),
    purchaseRate: z.number().nonnegative("Purchase rate must be non-negative"),
    saleRate: z.number().nonnegative("Sale rate must be non-negative"),
    mrp: z.number().nonnegative("MRP must be non-negative"),
    discountAmount: z.number().nonnegative("Discount amount must be non-negative").optional(),
    gstRateId: z.string().uuid("Invalid GST rate ID")
  })).min(1, "Purchase requires at least one item")
});

export type PurchaseIngestBody = z.infer<typeof purchaseIngestBodySchema>;

export const purchaseParamSchema = z.object({
  purchaseId: z.string().uuid("Invalid purchase ID")
});

export type PurchaseParam = z.infer<typeof purchaseParamSchema>;

export const purchaseSupplierParamSchema = z.object({
  supplierId: z.string().uuid("Invalid supplier ID")
});

export type PurchaseSupplierParam = z.infer<typeof purchaseSupplierParamSchema>;

export const purchaseSupplierQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  fromDate: z.string().date("Invalid from date").optional(),
  toDate: z.string().date("Invalid to date").optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(25),
  offset: z.coerce.number().int().min(0).default(0)
});

export type PurchaseSupplierQuery = z.infer<typeof purchaseSupplierQuerySchema>;

export const purchaseFinancialYearQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  financialYear: z.string().min(1, "Financial year is required").max(20),
  limit: z.coerce.number().int().min(1).max(1000).default(1000)
});

export type PurchaseFinancialYearQuery = z.infer<typeof purchaseFinancialYearQuerySchema>;

export const purchaseDetailsResponseSchema = z.object({
  id: z.string().uuid(),
  companyId: z.string().uuid(),
  supplierId: z.string().uuid(),
  purchaseNumber: z.string(),
  supplierInvoiceNumber: z.string(),
  supplierInvoiceDate: z.string().date(),
  financialYear: z.string(),
  totalAmount: z.number(),
  createdAt: z.string().datetime()
});

export type PurchaseDetailsResponse = z.infer<typeof purchaseDetailsResponseSchema>;

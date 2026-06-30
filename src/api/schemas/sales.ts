import { z } from "zod";

export const salesCreateInvoiceBodySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  customerId: z.string().uuid("Invalid customer ID"),
  invoiceDate: z.string().date("Invalid invoice date"),
  financialYear: z.string().min(1, "Financial year is required").max(20),
  postingKey: z.string().min(1, "Posting key is required").max(100),
  items: z.array(z.object({
    productId: z.string().uuid("Invalid product ID"),
    batchId: z.string().uuid("Invalid batch ID"),
    quantity: z.number().positive("Quantity must be positive"),
    saleRate: z.number().nonnegative("Sale rate must be zero or greater"),
    discountAmount: z.number().nonnegative("Discount amount must be non-negative").optional().default(0),
    gstRateId: z.string().uuid("Invalid GST rate ID"),
    descriptionSnapshot: z.string().trim().min(1).optional(),
    manufacturerSnapshot: z.string().trim().min(1).optional(),
    hsnSnapshot: z.string().trim().min(1).optional(),
    packSnapshot: z.string().trim().min(1).optional()
  })).min(1, "Sales invoice requires at least one item")
});

export type SalesCreateInvoiceBody = z.infer<typeof salesCreateInvoiceBodySchema>;

export const salesParamSchema = z.object({
  invoiceId: z.string().uuid("Invalid invoice ID")
});

export type SalesParam = z.infer<typeof salesParamSchema>;

export const salesCustomerParamSchema = z.object({
  customerId: z.string().uuid("Invalid customer ID")
});

export type SalesCustomerParam = z.infer<typeof salesCustomerParamSchema>;

export const salesCustomerQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  fromDate: z.string().date("Invalid from date").optional(),
  toDate: z.string().date("Invalid to date").optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(25),
  offset: z.coerce.number().int().min(0).default(0)
});

export type SalesCustomerQuery = z.infer<typeof salesCustomerQuerySchema>;

export const salesFinancialYearQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  financialYear: z.string().min(1, "Financial year is required").max(20),
  limit: z.coerce.number().int().min(1).max(1000).default(1000)
});

export type SalesFinancialYearQuery = z.infer<typeof salesFinancialYearQuerySchema>;

export const salesDetailsResponseSchema = z.object({
  id: z.string().uuid(),
  companyId: z.string().uuid(),
  customerId: z.string().uuid(),
  invoiceNumber: z.string(),
  invoiceDate: z.string().date(),
  financialYear: z.string(),
  totalAmount: z.number(),
  createdAt: z.string().datetime()
});

export type SalesDetailsResponse = z.infer<typeof salesDetailsResponseSchema>;

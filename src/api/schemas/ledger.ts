import { z } from "zod";

/**
 * Validation schemas for ledger endpoints.
 */

export const ledgerCustomerQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  fromDate: z.string().date("Invalid from date").optional(),
  toDate: z.string().date("Invalid to date").optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(50),
  offset: z.coerce.number().int().min(0).default(0)
});

export type LedgerCustomerQuery = z.infer<typeof ledgerCustomerQuerySchema>;

export const ledgerSupplierQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  fromDate: z.string().date("Invalid from date").optional(),
  toDate: z.string().date("Invalid to date").optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(50),
  offset: z.coerce.number().int().min(0).default(0)
});

export type LedgerSupplierQuery = z.infer<typeof ledgerSupplierQuerySchema>;

export const ledgerDateRangeQuerySchema = z.object({
  fromDate: z.string().date("Invalid from date").optional(),
  toDate: z.string().date("Invalid to date").optional()
});

export type LedgerDateRangeQuery = z.infer<typeof ledgerDateRangeQuerySchema>;

export const ledgerCustomerParamSchema = z.object({
  customerId: z.string().uuid("Invalid customer ID")
});

export type LedgerCustomerParam = z.infer<typeof ledgerCustomerParamSchema>;

export const ledgerSupplierParamSchema = z.object({
  supplierId: z.string().uuid("Invalid supplier ID")
});

export type LedgerSupplierParam = z.infer<typeof ledgerSupplierParamSchema>;

export const ledgerEntryResponseSchema = z.object({
  id: z.string().uuid(),
  referenceType: z.string(),
  referenceNumber: z.string(),
  referenceDate: z.string().date(),
  debit: z.number().nonnegative(),
  credit: z.number().nonnegative(),
  description: z.string()
});

export type LedgerEntryResponse = z.infer<typeof ledgerEntryResponseSchema>;

export const ledgerSummaryResponseSchema = z.object({
  totalDebit: z.number().nonnegative(),
  totalCredit: z.number().nonnegative(),
  balance: z.number(),
  entryCount: z.number().int().nonnegative()
});

export type LedgerSummaryResponse = z.infer<typeof ledgerSummaryResponseSchema>;

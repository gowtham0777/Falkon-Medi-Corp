import { z } from "zod";

/**
 * Validation schemas for company endpoints.
 */

export const companyListAccessibleQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(1000).default(50),
  offset: z.coerce.number().int().min(0).default(0)
});

export type CompanyListAccessibleQuery = z.infer<typeof companyListAccessibleQuerySchema>;

export const companyParamSchema = z.object({
  companyId: z.string().uuid("Invalid company ID")
});

export type CompanyParam = z.infer<typeof companyParamSchema>;

export const companyGstinQuerySchema = z.object({
  gstin: z.string().regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, "Invalid GSTIN format")
});

export type CompanyGstinQuery = z.infer<typeof companyGstinQuerySchema>;

export const companyDetailsResponseSchema = z.object({
  id: z.string().uuid(),
  legalName: z.string(),
  tradeName: z.string().nullable(),
  gstin: z.string(),
  stateCode: z.string(),
  registeredAddress: z.string(),
  status: z.enum(["active", "inactive", "blocked"]),
  createdAt: z.string().datetime()
});

export type CompanyDetailsResponse = z.infer<typeof companyDetailsResponseSchema>;

import { z } from "zod";

/**
 * Validation schemas for supplier endpoints.
 */

export const supplierSearchQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  search: z.string().optional(),
  status: z.enum(["active", "inactive", "blocked"]).optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(25),
  offset: z.coerce.number().int().min(0).default(0)
});

export type SupplierSearchQuery = z.infer<typeof supplierSearchQuerySchema>;

export const supplierCreateBodySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  code: z
    .string()
    .min(1, "Code is required")
    .max(50, "Code must be ≤ 50 characters")
    .regex(/^[A-Z0-9_-]+$/, "Code format invalid"),
  name: z.string().min(1, "Name is required").max(255, "Name must be ≤ 255 characters"),
  gstin: z
    .string()
    .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, "Invalid GSTIN format")
    .optional()
    .nullable(),
  stateCode: z.string().regex(/^\d{2}$/, "State code must be 2 digits"),
  drugLicenseNumber: z.string().max(50, "Drug license number must be ≤ 50 characters").optional().nullable(),
  address: z.string().min(1, "Address is required").max(500, "Address must be ≤ 500 characters"),
  phone: z
    .string()
    .regex(/^\+?[0-9\s\-()]{7,}$/, "Invalid phone number")
    .optional()
    .nullable(),
  email: z.string().email("Invalid email address").optional().nullable(),
  openingBalance: z.number().default(0)
});

export type SupplierCreateBody = z.infer<typeof supplierCreateBodySchema>;

export const supplierUpdateStatusBodySchema = z.object({
  status: z.enum(["active", "inactive", "blocked"])
});

export type SupplierUpdateStatusBody = z.infer<typeof supplierUpdateStatusBodySchema>;

export const supplierParamSchema = z.object({
  supplierId: z.string().uuid("Invalid supplier ID")
});

export type SupplierParam = z.infer<typeof supplierParamSchema>;

export const supplierDetailsResponseSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  gstin: z.string().nullable(),
  stateCode: z.string(),
  drugLicenseNumber: z.string().nullable(),
  address: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  openingBalance: z.number(),
  status: z.enum(["active", "inactive", "blocked"]),
  createdAt: z.string().datetime()
});

export type SupplierDetailsResponse = z.infer<typeof supplierDetailsResponseSchema>;

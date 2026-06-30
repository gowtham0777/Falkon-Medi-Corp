import { z } from "zod";

/**
 * Validation schemas for customer endpoints.
 * Each schema matches the service layer request types.
 */

// Query/filter schemas
export const customerSearchQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  search: z.string().optional(),
  status: z.enum(["active", "inactive", "blocked"]).optional(),
  limit: z.coerce.number().int().min(1).max(1000).default(25),
  offset: z.coerce.number().int().min(0).default(0)
});

export type CustomerSearchQuery = z.infer<typeof customerSearchQuerySchema>;

// Get by ID schemas
export const customerGetQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID")
});

export type CustomerGetQuery = z.infer<typeof customerGetQuerySchema>;

export const customerGetParamSchema = z.object({
  customerId: z.string().uuid("Invalid customer ID")
});

export type CustomerGetParam = z.infer<typeof customerGetParamSchema>;

// Create customer schemas
export const customerCreateBodySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  code: z
    .string()
    .min(1, "Code is required")
    .max(50, "Code must be ≤ 50 characters")
    .regex(/^[A-Z0-9_-]+$/, "Code must contain only uppercase letters, numbers, hyphens, and underscores"),
  name: z.string().min(1, "Name is required").max(255, "Name must be ≤ 255 characters"),
  gstin: z
    .string()
    .regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, "Invalid GSTIN format")
    .optional()
    .nullable(),
  stateCode: z.string().regex(/^\d{2}$/, "State code must be 2 digits (e.g., '27' for Maharashtra)"),
  drugLicenseNumber: z.string().max(50, "Drug license number must be ≤ 50 characters").optional().nullable(),
  billingAddress: z.string().min(1, "Billing address is required").max(500, "Address must be ≤ 500 characters"),
  shippingAddress: z.string().max(500, "Address must be ≤ 500 characters").optional().nullable(),
  phone: z
    .string()
    .regex(/^\+?[0-9\s\-()]{7,}$/, "Invalid phone number")
    .optional()
    .nullable(),
  email: z.string().email("Invalid email address").optional().nullable(),
  creditLimit: z.number().nonnegative("Credit limit must be non-negative").optional().default(0),
  openingBalance: z.number().default(0)
});

export type CustomerCreateBody = z.infer<typeof customerCreateBodySchema>;

// Update customer status schemas
export const customerUpdateStatusBodySchema = z.object({
  status: z.enum(["active", "inactive", "blocked"])
});

export type CustomerUpdateStatusBody = z.infer<typeof customerUpdateStatusBodySchema>;

export const customerUpdateStatusParamSchema = z.object({
  customerId: z.string().uuid("Invalid customer ID")
});

export type CustomerUpdateStatusParam = z.infer<typeof customerUpdateStatusParamSchema>;

// Response schemas (informational)
export const customerDetailsResponseSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  gstin: z.string().nullable(),
  stateCode: z.string(),
  drugLicenseNumber: z.string().nullable(),
  billingAddress: z.string(),
  shippingAddress: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  creditLimit: z.number(),
  openingBalance: z.number(),
  status: z.enum(["active", "inactive", "blocked"]),
  createdAt: z.string().datetime()
});

export type CustomerDetailsResponse = z.infer<typeof customerDetailsResponseSchema>;

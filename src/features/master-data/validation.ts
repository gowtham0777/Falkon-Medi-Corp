import { z } from "zod";

const gstinPattern = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const indianBusinessPhonePattern = /^[0-9+\-() ]{7,20}$/;

export const requiredText = (label: string) => z.string().trim().min(1, `${label} is required.`);

export const optionalText = z.string().trim().optional();

export const optionalBusinessPhone = z
  .string()
  .trim()
  .refine((value) => value.length === 0 || indianBusinessPhonePattern.test(value), "Enter a valid phone number.")
  .optional();

export const optionalEmail = z
  .string()
  .trim()
  .refine((value) => value.length === 0 || z.string().email().safeParse(value).success, "Enter a valid email address.")
  .optional();

export const optionalGstin = z
  .string()
  .trim()
  .refine((value) => value.length === 0 || gstinPattern.test(value.toUpperCase()), "Enter a valid GSTIN.")
  .optional();

export const numericAmount = (label: string, minimum = 0) =>
  z.coerce.number().min(minimum, `${label} must be at least ${String(minimum)}.`);

export const effectiveDate = z.string().trim().min(1, "Date is required.");

export const stateCode = z.string().trim().regex(/^\d{2}$/, "State code must be a 2-digit code.");

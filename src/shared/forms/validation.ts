import { z } from "zod/v3";

export const requiredString = (fieldName: string) =>
  z.string().trim().min(1, { message: `${fieldName} is required` });

export const optionalTrimmedString = z
  .string()
  .trim()
  .transform((value) => (value.length ? value : undefined))
  .optional();

export const positiveNumber = (fieldName: string) =>
  z.coerce.number().positive({ message: `${fieldName} must be greater than zero` });

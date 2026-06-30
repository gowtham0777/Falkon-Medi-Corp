import { z } from "zod";

import {
  numericAmount,
  optionalBusinessPhone,
  optionalEmail,
  optionalGstin,
  optionalText,
  requiredText,
  stateCode
} from "../master-data/validation.js";

export const customerFormSchema = z.object({
  code: requiredText("Customer code"),
  name: requiredText("Customer name"),
  gstin: optionalGstin,
  stateCode,
  drugLicenseNumber: optionalText,
  billingAddress: requiredText("Billing address"),
  shippingAddress: optionalText,
  phone: optionalBusinessPhone,
  email: optionalEmail,
  creditLimit: numericAmount("Credit limit", 0),
  openingBalance: z.coerce.number(),
  status: z.enum(["active", "inactive", "blocked"])
});

export type CustomerFormValues = z.infer<typeof customerFormSchema>;

import { z } from "zod";

import {
  optionalBusinessPhone,
  optionalEmail,
  optionalGstin,
  optionalText,
  requiredText,
  stateCode
} from "../master-data/validation.js";

export const supplierFormSchema = z.object({
  code: requiredText("Supplier code"),
  name: requiredText("Supplier name"),
  gstin: optionalGstin,
  stateCode,
  drugLicenseNumber: optionalText,
  address: requiredText("Address"),
  phone: optionalBusinessPhone,
  email: optionalEmail,
  openingBalance: z.coerce.number(),
  status: z.enum(["active", "inactive", "blocked"])
});

export type SupplierFormValues = z.infer<typeof supplierFormSchema>;

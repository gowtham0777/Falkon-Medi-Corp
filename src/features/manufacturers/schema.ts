import { z } from "zod";

import { optionalBusinessPhone, optionalEmail, optionalGstin, optionalText, requiredText } from "../master-data/validation.js";

export const manufacturerFormSchema = z.object({
  name: requiredText("Manufacturer name"),
  code: optionalText,
  gstin: optionalGstin,
  drugLicenseNumber: optionalText,
  address: optionalText,
  phone: optionalBusinessPhone,
  email: optionalEmail
});

export type ManufacturerFormValues = z.infer<typeof manufacturerFormSchema>;

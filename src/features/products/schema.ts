import { z } from "zod";

import { optionalText, requiredText } from "../master-data/validation.js";

export const productFormSchema = z.object({
  sku: requiredText("SKU"),
  name: requiredText("Product name"),
  manufacturerId: requiredText("Manufacturer"),
  categoryId: requiredText("Category"),
  defaultGstRateId: requiredText("Default GST rate"),
  hsnCode: z.string().trim().regex(/^\d{4,8}$/, "HSN code must be 4-8 digits."),
  unit: requiredText("Unit"),
  packSize: optionalText,
  status: z.enum(["active", "inactive", "discontinued"])
});

export type ProductFormValues = z.infer<typeof productFormSchema>;

import { z } from "zod";

import { effectiveDate, numericAmount, optionalText, requiredText } from "../master-data/validation.js";

export const gstRateFormSchema = z
  .object({
    name: requiredText("GST rate label"),
    ratePercent: numericAmount("Total GST", 0),
    cgstPercent: numericAmount("CGST", 0),
    sgstPercent: numericAmount("SGST", 0),
    igstPercent: numericAmount("IGST", 0),
    effectiveFrom: effectiveDate,
    effectiveTo: optionalText
  })
  .superRefine((values, context) => {
    if (Number((values.cgstPercent + values.sgstPercent).toFixed(2)) !== Number(values.ratePercent.toFixed(2))) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sgstPercent"],
        message: "CGST + SGST must equal the total GST rate."
      });
    }

    if (Number(values.igstPercent.toFixed(2)) !== Number(values.ratePercent.toFixed(2))) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["igstPercent"],
        message: "IGST must equal the total GST rate."
      });
    }

    if (values.effectiveTo && values.effectiveTo < values.effectiveFrom) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["effectiveTo"],
        message: "Effective-to date cannot be earlier than effective-from date."
      });
    }
  });

export type GstRateFormValues = z.infer<typeof gstRateFormSchema>;

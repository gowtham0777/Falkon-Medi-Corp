import { z } from "zod";

export const reportExpiredBatchesQuerySchema = z.object({
  companyId: z.string().uuid("Invalid company ID").optional(),
  asOfDate: z.string().date("Invalid as-of date").optional()
});

export type ReportExpiredBatchesQuery = z.infer<typeof reportExpiredBatchesQuerySchema>;


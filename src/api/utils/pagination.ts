import { z } from "zod";

export const paginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(1000).default(25),
  offset: z.coerce.number().int().min(0).default(0)
});

export const dateRangeQuerySchema = z.object({
  fromDate: z.string().date("Invalid from date").optional(),
  toDate: z.string().date("Invalid to date").optional()
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
export type DateRangeQuery = z.infer<typeof dateRangeQuerySchema>;

export function toDateRange(query: DateRangeQuery): { from?: string; to?: string } {
  return {
    from: query.fromDate,
    to: query.toDate
  };
}


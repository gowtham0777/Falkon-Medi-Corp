import { format, parseISO } from "date-fns";

export function formatDisplayDate(value: string | Date, pattern = "dd MMM yyyy") {
  const date = typeof value === "string" ? parseISO(value) : value;
  return format(date, pattern);
}

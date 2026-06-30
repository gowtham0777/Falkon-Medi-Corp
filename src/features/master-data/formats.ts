import { format } from "date-fns";

export function formatDateCell(value: string | null | undefined): string {
  if (!value) {
    return "—";
  }

  return format(new Date(value), "dd MMM yyyy");
}

export function normalizeOptionalText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeGstin(value: string): string | null {
  const normalized = value.trim().toUpperCase();
  return normalized.length > 0 ? normalized : null;
}

export function formatBooleanStatus(value: boolean): "Active" | "Inactive" {
  return value ? "Active" : "Inactive";
}

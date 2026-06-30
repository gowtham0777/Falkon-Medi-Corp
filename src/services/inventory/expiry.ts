import type { ExpiryFilter, ExpiryStatus } from "./types.js";

const MS_PER_DAY = 86_400_000;

function parseDateOnly(value: string): number {
  const parts = value.split("-").map(Number);
  const year = parts[0] ?? 0;
  const month = parts[1] ?? 1;
  const day = parts[2] ?? 1;
  return Date.UTC(year, month - 1, day);
}

export function toDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function addDays(dateOnly: string, days: number): string {
  return toDateOnly(new Date(parseDateOnly(dateOnly) + days * MS_PER_DAY));
}

export function daysUntilExpiry(expiryDate: string, today: string = toDateOnly(new Date())): number {
  return Math.round((parseDateOnly(expiryDate) - parseDateOnly(today)) / MS_PER_DAY);
}

export function getExpiryStatus(expiryDate: string, today: string = toDateOnly(new Date())): ExpiryStatus {
  const days = daysUntilExpiry(expiryDate, today);

  if (days < 0) {
    return "Expired";
  }

  if (days <= 30) {
    return "Expiring within 30 days";
  }

  if (days <= 60) {
    return "Expiring within 60 days";
  }

  if (days <= 90) {
    return "Expiring within 90 days";
  }

  return "Safe";
}

export function expiryStatusMatchesFilter(status: ExpiryStatus, filter: ExpiryFilter | undefined): boolean {
  if (!filter || filter === "all") {
    return true;
  }

  if (filter === "expired") {
    return status === "Expired";
  }

  if (filter === "within_30") {
    return status === "Expiring within 30 days";
  }

  if (filter === "within_60") {
    return status === "Expiring within 30 days" || status === "Expiring within 60 days";
  }

  return status !== "Expired" && status !== "Safe";
}

export function getExpiryThresholdFromFilter(filter: string | undefined): number | null {
  if (filter === "within_30") {
    return 30;
  }

  if (filter === "within_60") {
    return 60;
  }

  if (filter === "within_90") {
    return 90;
  }

  return null;
}

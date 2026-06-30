import type { SalesHistoryMonthRange } from "./types";

export const FINANCIAL_YEAR_MONTH_SEQUENCE = [
  { monthIndex: 3, monthName: "April" },
  { monthIndex: 4, monthName: "May" },
  { monthIndex: 5, monthName: "June" },
  { monthIndex: 6, monthName: "July" },
  { monthIndex: 7, monthName: "August" },
  { monthIndex: 8, monthName: "September" },
  { monthIndex: 9, monthName: "October" },
  { monthIndex: 10, monthName: "November" },
  { monthIndex: 11, monthName: "December" },
  { monthIndex: 0, monthName: "January" },
  { monthIndex: 1, monthName: "February" },
  { monthIndex: 2, monthName: "March" }
] as const;

export function parseFinancialYearCode(financialYear: string): { startYear: number; endYear: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(financialYear.trim());
  if (!match) {
    return null;
  }

  const startYear = Number(match[1]);
  const endYearSuffix = Number(match[2]);
  if (!Number.isInteger(startYear) || !Number.isInteger(endYearSuffix)) {
    return null;
  }

  const endYear = Number(String(startYear).slice(0, 2) + String(endYearSuffix).padStart(2, "0"));
  if (endYear !== startYear + 1) {
    return null;
  }

  return { startYear, endYear };
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  return new Date(Date.UTC(year, monthIndex, day)).toISOString().slice(0, 10);
}

export function buildFinancialYearMonthRanges(financialYear: string): SalesHistoryMonthRange[] {
  const years = parseFinancialYearCode(financialYear);
  if (!years) {
    return [];
  }

  return FINANCIAL_YEAR_MONTH_SEQUENCE.map((month) => {
    const calendarYear = month.monthIndex >= 3 ? years.startYear : years.endYear;
    const startDate = toIsoDate(calendarYear, month.monthIndex, 1);
    const endDateExclusive = toIsoDate(month.monthIndex === 11 ? calendarYear + 1 : calendarYear, (month.monthIndex + 1) % 12, 1);

    return {
      monthIndex: month.monthIndex,
      monthName: month.monthName,
      calendarYear,
      startDate,
      endDateExclusive,
      label: `${month.monthName} ${String(calendarYear)}`
    };
  });
}

export function getMonthRangeLabel(monthRange: SalesHistoryMonthRange): string {
  return monthRange.label;
}

export function getDefaultMonthRange(financialYear: string, currentDate = new Date()): SalesHistoryMonthRange | null {
  const ranges = buildFinancialYearMonthRanges(financialYear);
  if (ranges.length === 0) {
    return null;
  }

  const currentIso = currentDate.toISOString().slice(0, 10);
  const currentMatch = ranges.find((range) => currentIso >= range.startDate && currentIso < range.endDateExclusive);
  return currentMatch ?? ranges[0] ?? null;
}

export function findMonthRange(financialYear: string, monthIndex: number): SalesHistoryMonthRange | null {
  return buildFinancialYearMonthRanges(financialYear).find((range) => range.monthIndex === monthIndex) ?? null;
}

export function isIsoDateWithinRange(value: string, startDate: string, endDateExclusive: string): boolean {
  return value >= startDate && value < endDateExclusive;
}

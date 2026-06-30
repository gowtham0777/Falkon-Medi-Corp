import { buildFinancialYearMonthRanges, isIsoDateWithinRange } from "./dateRanges";
import type {
  SalesHistoryGstRateGroup,
  SalesHistoryGstSummaryRecord,
  SalesHistoryInvoiceRecord,
  SalesHistoryMonthRange,
  SalesHistoryMonthSummary,
  SalesHistoryRegisterRow,
  SalesHistoryTaxBreakdownRecord
} from "./types";

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function sumMoney(values: number[]): number {
  return roundMoney(values.reduce((sum, value) => sum + value, 0));
}

export function normalizeTaxableAmount(value: number | null | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? roundMoney(value) : 0;
}

export function buildMonthSummaries(
  financialYear: string,
  invoices: readonly Pick<SalesHistoryInvoiceRecord, "invoiceDate" | "status" | "netAmount">[]
): SalesHistoryMonthSummary[] {
  const ranges = buildFinancialYearMonthRanges(financialYear);
  return ranges.map((range) => {
    const monthInvoices = invoices.filter((invoice) => isIsoDateWithinRange(invoice.invoiceDate, range.startDate, range.endDateExclusive));
    const postedInvoices = monthInvoices.filter((invoice) => invoice.status === "posted");
    const cancelledInvoices = monthInvoices.filter((invoice) => invoice.status === "cancelled");

    return {
      ...range,
      postedInvoiceCount: postedInvoices.length,
      cancelledInvoiceCount: cancelledInvoices.length,
      postedNetAmount: sumMoney(postedInvoices.map((invoice) => invoice.netAmount))
    };
  });
}

export function buildGstRateGroups(rows: readonly SalesHistoryTaxBreakdownRecord[]): SalesHistoryGstRateGroup[] {
  const groups = new Map<string, SalesHistoryGstRateGroup>();

  for (const row of rows) {
    if (groups.has(row.gstRateId)) {
      continue;
    }

    groups.set(row.gstRateId, {
      gstRateId: row.gstRateId,
      gstRateLabel: row.gstRateLabel,
      gstRatePercent: row.gstRatePercent,
      cgstPercent: row.cgstPercent,
      sgstPercent: row.sgstPercent,
      igstPercent: row.igstPercent
    });
  }

  return [...groups.values()].sort((left, right) => {
    const leftPercent = left.gstRatePercent ?? Number.POSITIVE_INFINITY;
    const rightPercent = right.gstRatePercent ?? Number.POSITIVE_INFINITY;
    return leftPercent - rightPercent || left.gstRateLabel.localeCompare(right.gstRateLabel);
  });
}

export function groupTaxBreakdownsByInvoice(
  rows: readonly SalesHistoryTaxBreakdownRecord[]
): Map<string, Map<string, SalesHistoryTaxBreakdownRecord>> {
  const grouped = new Map<string, Map<string, SalesHistoryTaxBreakdownRecord>>();

  for (const row of rows) {
    const invoiceGroup = grouped.get(row.invoiceId) ?? new Map<string, SalesHistoryTaxBreakdownRecord>();
    invoiceGroup.set(row.gstRateId, row);
    grouped.set(row.invoiceId, invoiceGroup);
  }

  return grouped;
}

export function buildMonthlyRegisterRows(
  invoices: readonly SalesHistoryInvoiceRecord[],
  taxBreakdowns: readonly SalesHistoryTaxBreakdownRecord[]
): SalesHistoryRegisterRow[] {
  const groupedBreakdowns = groupTaxBreakdownsByInvoice(taxBreakdowns);

  return invoices.map((invoice) => {
    const breakdowns = groupedBreakdowns.get(invoice.invoiceId) ?? new Map<string, SalesHistoryTaxBreakdownRecord>();
    const gstAmountsByRate: Record<string, { taxableAmount: number; cgstAmount: number; sgstAmount: number; igstAmount: number }> = {};

    for (const [gstRateId, row] of breakdowns.entries()) {
      gstAmountsByRate[gstRateId] = {
        taxableAmount: normalizeTaxableAmount(row.taxableAmount),
        cgstAmount: normalizeTaxableAmount(row.cgstAmount),
        sgstAmount: normalizeTaxableAmount(row.sgstAmount),
        igstAmount: normalizeTaxableAmount(row.igstAmount)
      };
    }

    return {
      ...invoice,
      gstAmountsByRate
    };
  });
}

export function calculateMonthlyGstSummary(rows: readonly SalesHistoryTaxBreakdownRecord[]): SalesHistoryGstSummaryRecord[] {
  const grouped = new Map<string, SalesHistoryGstSummaryRecord>();

  for (const row of rows) {
    const existing =
      grouped.get(row.gstRateId) ??
      ({
        gstRateId: row.gstRateId,
        gstRateLabel: row.gstRateLabel,
        taxableAmount: 0,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        totalTaxAmount: 0
      } satisfies SalesHistoryGstSummaryRecord);

    existing.taxableAmount = roundMoney(existing.taxableAmount + row.taxableAmount);
    existing.cgstAmount = roundMoney(existing.cgstAmount + row.cgstAmount);
    existing.sgstAmount = roundMoney(existing.sgstAmount + row.sgstAmount);
    existing.igstAmount = roundMoney(existing.igstAmount + row.igstAmount);
    existing.totalTaxAmount = roundMoney(existing.cgstAmount + existing.sgstAmount + existing.igstAmount);
    grouped.set(row.gstRateId, existing);
  }

  return [...grouped.values()].sort((left, right) => {
    const leftPercent = Number.parseFloat(left.gstRateLabel) || Number.POSITIVE_INFINITY;
    const rightPercent = Number.parseFloat(right.gstRateLabel) || Number.POSITIVE_INFINITY;
    return leftPercent - rightPercent || left.gstRateLabel.localeCompare(right.gstRateLabel);
  });
}

export function calculateInvoiceTotals(rows: readonly SalesHistoryInvoiceRecord[]) {
  const postedRows = rows.filter((row) => row.status === "posted");
  const cancelledRows = rows.filter((row) => row.status === "cancelled");

  return {
    postedInvoiceCount: postedRows.length,
    cancelledInvoiceCount: cancelledRows.length,
    totalTaxableAmount: sumMoney(postedRows.map((row) => row.taxableAmount)),
    totalCgstAmount: sumMoney(postedRows.map((row) => row.cgstAmount)),
    totalSgstAmount: sumMoney(postedRows.map((row) => row.sgstAmount)),
    totalIgstAmount: sumMoney(postedRows.map((row) => row.igstAmount)),
    totalTaxAmount: sumMoney(postedRows.map((row) => row.cgstAmount + row.sgstAmount + row.igstAmount)),
    totalRoundOffAmount: sumMoney(postedRows.map((row) => row.roundOffAmount)),
    totalNetAmount: sumMoney(postedRows.map((row) => row.netAmount))
  };
}

export function getInvoiceRateValue(
  invoice: SalesHistoryRegisterRow,
  gstRateId: string,
  key: "taxableAmount" | "cgstAmount" | "sgstAmount" | "igstAmount"
): number {
  return roundMoney(invoice.gstAmountsByRate[gstRateId]?.[key] ?? 0);
}

export function getRegisterTotalForRate(
  invoices: readonly SalesHistoryRegisterRow[],
  gstRateId: string,
  key: "taxableAmount" | "cgstAmount" | "sgstAmount" | "igstAmount"
): number {
  return roundMoney(
    invoices.reduce((sum, invoice) => sum + getInvoiceRateValue(invoice, gstRateId, key), 0)
  );
}

export function getCalendarMonthLabel(monthRange: SalesHistoryMonthRange): string {
  return `${monthRange.monthName} ${String(monthRange.calendarYear)}`;
}

export function sortInvoicesForRegister(rows: readonly SalesHistoryInvoiceRecord[]): SalesHistoryInvoiceRecord[] {
  return [...rows].sort((left, right) => left.invoiceDate.localeCompare(right.invoiceDate) || left.invoiceNumber.localeCompare(right.invoiceNumber));
}

export function sortTaxBreakdownsForRegister(rows: readonly SalesHistoryTaxBreakdownRecord[]): SalesHistoryTaxBreakdownRecord[] {
  return [...rows].sort((left, right) =>
    left.invoiceDate.localeCompare(right.invoiceDate) ||
    left.invoiceNumber.localeCompare(right.invoiceNumber) ||
    left.gstRateLabel.localeCompare(right.gstRateLabel)
  );
}

export function buildRegisterColumnTotals(
  invoices: readonly SalesHistoryRegisterRow[],
  gstRateGroups: readonly SalesHistoryGstRateGroup[]
) {
  return gstRateGroups.map((group) => ({
    gstRateId: group.gstRateId,
    taxableAmount: getRegisterTotalForRate(invoices, group.gstRateId, "taxableAmount"),
    cgstAmount: getRegisterTotalForRate(invoices, group.gstRateId, "cgstAmount"),
    sgstAmount: getRegisterTotalForRate(invoices, group.gstRateId, "sgstAmount"),
    igstAmount: getRegisterTotalForRate(invoices, group.gstRateId, "igstAmount")
  }));
}

export function getRegisteredMonthRange(financialYear: string, monthIndex: number): SalesHistoryMonthRange | null {
  return buildFinancialYearMonthRanges(financialYear).find((range) => range.monthIndex === monthIndex) ?? null;
}

export function isMonthInFinancialYear(financialYear: string, isoDate: string): boolean {
  return buildFinancialYearMonthRanges(financialYear).some((range) => isIsoDateWithinRange(isoDate, range.startDate, range.endDateExclusive));
}

export function hasTaxBreakdowns(rows: SalesHistoryTaxBreakdownRecord[]): boolean {
  return rows.length > 0;
}

export function isCancelledInvoice(invoice: Pick<SalesHistoryInvoiceRecord, "status">): boolean {
  return invoice.status === "cancelled";
}

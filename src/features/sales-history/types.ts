import type { SalesInvoicePostingReceipt } from "@/services/sales/types";

export interface SalesHistoryFinancialYearRecord {
  id: string;
  yearCode: string;
  startsOn: string;
  endsOn: string;
  isCurrent: boolean;
  isClosed: boolean;
}

export interface SalesHistoryMonthRange {
  monthIndex: number;
  monthName: string;
  calendarYear: number;
  startDate: string;
  endDateExclusive: string;
  label: string;
}

export interface SalesHistoryMonthSummary extends SalesHistoryMonthRange {
  postedInvoiceCount: number;
  cancelledInvoiceCount: number;
  postedNetAmount: number;
}

export type SalesHistoryInvoiceStatus = "posted" | "cancelled";

export interface SalesHistoryInvoiceRecord {
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  customerName: string;
  customerGstin: string | null;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  roundOffAmount: number;
  netAmount: number;
  status: SalesHistoryInvoiceStatus;
  postedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
}

export interface SalesHistoryInvoiceFilterValues {
  invoiceNumber: string;
  customerName: string;
  customerGstin: string;
  status: "all" | SalesHistoryInvoiceStatus;
}

export interface SalesHistoryTaxBreakdownRecord {
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  customerName: string;
  customerGstin: string | null;
  status: SalesHistoryInvoiceStatus;
  gstRateId: string;
  gstRateLabel: string;
  gstRatePercent: number | null;
  cgstPercent: number | null;
  sgstPercent: number | null;
  igstPercent: number | null;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
}

export interface SalesHistoryGstRateGroup {
  gstRateId: string;
  gstRateLabel: string;
  gstRatePercent: number | null;
  cgstPercent: number | null;
  sgstPercent: number | null;
  igstPercent: number | null;
}

export interface SalesHistoryGstSummaryRecord {
  gstRateId: string;
  gstRateLabel: string;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalTaxAmount: number;
}

export interface SalesHistoryRegisterCellValues {
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
}

export interface SalesHistoryRegisterRow extends SalesHistoryInvoiceRecord {
  gstAmountsByRate: Record<string, SalesHistoryRegisterCellValues>;
}

export type SalesHistoryInvoiceDetails = SalesInvoicePostingReceipt;

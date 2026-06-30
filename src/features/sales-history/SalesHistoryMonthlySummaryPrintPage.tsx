import { ArrowLeft, Printer } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { useCompany } from "@/app/company/CompanyContext";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useSalesHistoryMonthlyInvoices, useSalesHistoryMonthlyTaxBreakdown } from "./hooks";
import { buildFinancialYearMonthRanges, getMonthRangeLabel } from "./dateRanges";
import {
  buildGstRateGroups,
  buildMonthlyRegisterRows,
  calculateInvoiceTotals,
  calculateMonthlyGstSummary,
  sortInvoicesForRegister,
  sortTaxBreakdownsForRegister
} from "./summary";
import { MonthlyGstSummary } from "./components/MonthlyGstSummary";
import "@/features/sales-history/print.css";

const EMPTY_FILTERS = {
  invoiceNumber: "",
  customerName: "",
  customerGstin: "",
  status: "all" as const
};

function formatIsoDate(value: string): string {
  if (!value) {
    return "-";
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(parsed);
}

function createMoneyFormatter() {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function getPrintableMonthIndex(value: string | null): number | null {
  if (!value) {
    return null;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed >= 0 && parsed <= 11 ? parsed : null;
}

export function SalesHistoryMonthlySummaryPrintPage() {
  const { currentCompany } = useCompany();
  const [searchParams] = useSearchParams();
  const hasAutoPrintedRef = useRef(false);
  const moneyFormatter = useMemo(() => createMoneyFormatter(), []);

  const financialYear = searchParams.get("financialYear") ?? "";
  const monthIndex = getPrintableMonthIndex(searchParams.get("monthIndex"));
  const autoPrint = searchParams.get("autoPrint") === "1";
  const monthRange = useMemo(() => {
    if (!financialYear || monthIndex === null) {
      return null;
    }

    return buildFinancialYearMonthRanges(financialYear).find((range) => range.monthIndex === monthIndex) ?? null;
  }, [financialYear, monthIndex]);

  const invoicesQuery = useSalesHistoryMonthlyInvoices(
    financialYear || null,
    monthRange?.startDate ?? null,
    monthRange?.endDateExclusive ?? null,
    EMPTY_FILTERS
  );
  const taxBreakdownQuery = useSalesHistoryMonthlyTaxBreakdown(financialYear || null, monthRange?.startDate ?? null, monthRange?.endDateExclusive ?? null);

  const invoiceRows = useMemo(() => invoicesQuery.data ?? [], [invoicesQuery.data]);
  const taxBreakdownRows = useMemo(() => taxBreakdownQuery.data ?? [], [taxBreakdownQuery.data]);
  const sortedInvoiceRows = useMemo(() => sortInvoicesForRegister(invoiceRows), [invoiceRows]);
  const activeTaxRows = useMemo(() => sortTaxBreakdownsForRegister(taxBreakdownRows).filter((row) => row.status === "posted"), [taxBreakdownRows]);
  const registerRows = useMemo(() => buildMonthlyRegisterRows(sortedInvoiceRows, taxBreakdownRows), [sortedInvoiceRows, taxBreakdownRows]);
  const gstRateGroups = useMemo(() => buildGstRateGroups(taxBreakdownRows), [taxBreakdownRows]);
  const gstSummaryRows = useMemo(() => calculateMonthlyGstSummary(activeTaxRows), [activeTaxRows]);
  const invoiceTotals = useMemo(() => calculateInvoiceTotals(invoiceRows), [invoiceRows]);
  const registerTotals = useMemo(() => calculateInvoiceTotals(sortedInvoiceRows), [sortedInvoiceRows]);

  useEffect(() => {
    if (!autoPrint || hasAutoPrintedRef.current) {
      return;
    }

    if (invoicesQuery.isPending || taxBreakdownQuery.isPending) {
      return;
    }

    if (invoicesQuery.error || taxBreakdownQuery.error) {
      return;
    }

    hasAutoPrintedRef.current = true;
    const timer = window.setTimeout(() => {
      window.print();
    }, 150);

    return () => {
      window.clearTimeout(timer);
    };
  }, [autoPrint, invoicesQuery.error, invoicesQuery.isPending, taxBreakdownQuery.error, taxBreakdownQuery.isPending]);

  const error = invoicesQuery.error ?? taxBreakdownQuery.error ?? null;

  if (!currentCompany) {
    return (
      <div className="sales-history-print-shell min-h-screen bg-white p-4">
        <EmptyState
          title="No company selected"
          description="Select a company before downloading the monthly GST summary."
          action={
            <Button asChild>
              <Link to="/select-company">Select Company</Link>
            </Button>
          }
        />
      </div>
    );
  }

  if (!financialYear || monthIndex === null || !monthRange) {
    return (
      <div className="sales-history-print-shell min-h-screen bg-white p-4">
        <EmptyState title="Monthly summary unavailable" description="Choose a financial year and month from Sales History before downloading the summary." />
      </div>
    );
  }

  if (invoicesQuery.isPending || taxBreakdownQuery.isPending) {
    return (
      <div className="sales-history-print-shell min-h-screen bg-white p-4">
        <LoadingState label="Loading monthly GST summary" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="sales-history-print-shell min-h-screen bg-white p-4">
        <EmptyState
          title="Unable to load monthly GST summary."
          description="Retry to download the monthly register and tax summary."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                void invoicesQuery.refetch();
                void taxBreakdownQuery.refetch();
              }}
            >
              Retry
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="sales-history-print-shell min-h-screen bg-white p-4">
      <div className="no-print mx-auto mb-4 flex max-w-[297mm] items-center justify-between gap-3">
        <Button asChild variant="secondary">
          <Link to="/sales-history">
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back
          </Link>
        </Button>
        <div className="flex items-center gap-3">
          <StatusBadge tone="neutral">{currentCompany.tradeName ?? currentCompany.legalName}</StatusBadge>
          <Button
            variant="primary"
            onClick={() => {
              window.print();
            }}
          >
            <Printer className="size-4" aria-hidden="true" />
            Print / Download PDF
          </Button>
        </div>
      </div>

      <div className="sales-history-summary-document mx-auto max-w-[297mm] space-y-4 border border-border bg-card p-4 text-sm text-foreground">
        <header className="space-y-1 border-b border-border pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">Sales History</p>
              <h1 className="text-2xl font-semibold text-foreground">Monthly GST Summary</h1>
              <p className="text-sm text-muted-foreground">
                {currentCompany.tradeName ?? currentCompany.legalName} | Financial Year {financialYear} | {getMonthRangeLabel(monthRange)}
              </p>
            </div>
            <div className="text-right text-xs text-muted-foreground">
              <div>Printed on {formatIsoDate(new Date().toISOString().slice(0, 10))}</div>
              <div className="mt-1">
                <StatusBadge tone="neutral">
                  {invoiceTotals.postedInvoiceCount} posted / {invoiceTotals.cancelledInvoiceCount} cancelled
                </StatusBadge>
              </div>
            </div>
          </div>
        </header>

        <MonthlyGstSummary
          registerRows={registerRows}
          gstRateGroups={gstRateGroups}
          gstSummaryRows={gstSummaryRows}
          totals={{
            postedInvoiceCount: registerTotals.postedInvoiceCount,
            cancelledInvoiceCount: registerTotals.cancelledInvoiceCount,
            totalTaxableAmount: registerTotals.totalTaxableAmount,
            totalCgstAmount: registerTotals.totalCgstAmount,
            totalSgstAmount: registerTotals.totalSgstAmount,
            totalIgstAmount: registerTotals.totalIgstAmount,
            totalTaxAmount: registerTotals.totalTaxAmount,
            totalRoundOffAmount: registerTotals.totalRoundOffAmount,
            totalNetAmount: registerTotals.totalNetAmount
          }}
          monthLabel={getMonthRangeLabel(monthRange)}
          formatMoney={(value) => moneyFormatter.format(value)}
          formatDate={formatIsoDate}
        />
      </div>
    </div>
  );
}

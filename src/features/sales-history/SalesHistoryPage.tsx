import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useCompany } from "@/app/company/CompanyContext";
import { useSalesHistoryFinancialYears, useSalesHistoryInvoiceDetails, useSalesHistoryMonthSummaries, useSalesHistoryMonthlyInvoices, useSalesHistoryMonthlyTaxBreakdown } from "./hooks";
import { buildFinancialYearMonthRanges, getDefaultMonthRange, getMonthRangeLabel, isIsoDateWithinRange } from "./dateRanges";
import {
  buildGstRateGroups,
  buildMonthlyRegisterRows,
  calculateInvoiceTotals,
  calculateMonthlyGstSummary,
  sortInvoicesForRegister,
  sortTaxBreakdownsForRegister
} from "./summary";
import type { SalesHistoryInvoiceFilterValues } from "./types";
import { FinancialYearSelector } from "./components/FinancialYearSelector";
import { MonthSelector } from "./components/MonthSelector";
import { MonthlyInvoiceTable } from "./components/MonthlyInvoiceTable";
import { MonthlyGstSummary } from "./components/MonthlyGstSummary";
import { SalesHistoryFilters } from "./components/SalesHistoryFilters";
import { SalesInvoiceDetails } from "./components/SalesInvoiceDetails";
import { downloadMonthlyGstSummaryPdf } from "./pdf";

const DEFAULT_FILTERS: SalesHistoryInvoiceFilterValues = {
  invoiceNumber: "",
  customerName: "",
  customerGstin: "",
  status: "all"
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

function escapeCsv(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value);
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function SalesHistoryPage() {
  const { currentCompanyId, currentCompany } = useCompany();
  const financialYearsQuery = useSalesHistoryFinancialYears();
  const [selectedFinancialYear, setSelectedFinancialYear] = useState<string>("");
  const [selectedMonthIndex, setSelectedMonthIndex] = useState<number | null>(null);
  const [filters, setFilters] = useState<SalesHistoryInvoiceFilterValues>(DEFAULT_FILTERS);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const moneyFormatter = useMemo(() => createMoneyFormatter(), []);

  const financialYears = useMemo(() => financialYearsQuery.data ?? [], [financialYearsQuery.data]);
  const selectedFinancialYearRecord =
    financialYears.find((year) => year.yearCode === selectedFinancialYear) ??
    financialYears.find((year) => year.isCurrent && !year.isClosed) ??
    financialYears.find((year) => !year.isClosed) ??
    financialYears[0] ??
    null;

  useEffect(() => {
    if (!currentCompanyId) {
      setSelectedFinancialYear("");
      setSelectedMonthIndex(null);
      setFilters(DEFAULT_FILTERS);
      setSelectedInvoiceId(null);
      return;
    }

    const preferred =
      financialYears.find((year) => year.isCurrent && !year.isClosed) ??
      financialYears.find((year) => !year.isClosed) ??
      financialYears[0] ??
      null;

    if (!preferred) {
      setSelectedFinancialYear("");
      setSelectedMonthIndex(null);
      setSelectedInvoiceId(null);
      setFilters(DEFAULT_FILTERS);
      return;
    }

    setSelectedFinancialYear((current) => (financialYears.some((year) => year.yearCode === current) ? current : preferred.yearCode));
  }, [currentCompanyId, financialYears]);

  useEffect(() => {
    setSelectedMonthIndex(null);
    setSelectedInvoiceId(null);
  }, [selectedFinancialYear]);

  const monthSummariesQuery = useSalesHistoryMonthSummaries(selectedFinancialYear || null);
  const monthRanges = useMemo(() => (selectedFinancialYear ? buildFinancialYearMonthRanges(selectedFinancialYear) : []), [selectedFinancialYear]);

  useEffect(() => {
    if (!selectedFinancialYear || selectedMonthIndex !== null || !monthSummariesQuery.data) {
      return;
    }

    const currentIso = new Date().toISOString().slice(0, 10);
    const currentMonth = monthRanges.find((range) => isIsoDateWithinRange(currentIso, range.startDate, range.endDateExclusive));
    const currentSummary = currentMonth ? monthSummariesQuery.data.find((summary) => summary.monthIndex === currentMonth.monthIndex) ?? null : null;
    const activeSummary = monthSummariesQuery.data.find((summary) => summary.postedInvoiceCount > 0 || summary.cancelledInvoiceCount > 0) ?? null;
    const defaultSummary = currentSummary && (currentSummary.postedInvoiceCount > 0 || currentSummary.cancelledInvoiceCount > 0) ? currentSummary : activeSummary;
    const nextMonthIndex = defaultSummary?.monthIndex ?? monthRanges[0]?.monthIndex ?? null;
    setSelectedMonthIndex(nextMonthIndex);
  }, [monthRanges, monthSummariesQuery.data, selectedFinancialYear, selectedMonthIndex]);

  const selectedMonthRange =
    selectedMonthIndex === null || !selectedFinancialYear ? null : monthRanges.find((range) => range.monthIndex === selectedMonthIndex) ?? null;
  const activeMonthLabel = selectedMonthRange ? getMonthRangeLabel(selectedMonthRange) : "";

  const monthlyInvoicesQuery = useSalesHistoryMonthlyInvoices(
    selectedFinancialYear || null,
    selectedMonthRange?.startDate ?? null,
    selectedMonthRange?.endDateExclusive ?? null,
    filters
  );
  const monthlyTaxBreakdownQuery = useSalesHistoryMonthlyTaxBreakdown(
    selectedFinancialYear || null,
    selectedMonthRange?.startDate ?? null,
    selectedMonthRange?.endDateExclusive ?? null
  );
  const invoiceDetailsQuery = useSalesHistoryInvoiceDetails(selectedInvoiceId, Boolean(selectedInvoiceId));

  const invoiceRows = useMemo(() => monthlyInvoicesQuery.data ?? [], [monthlyInvoicesQuery.data]);
  const taxBreakdownRows = useMemo(() => monthlyTaxBreakdownQuery.data ?? [], [monthlyTaxBreakdownQuery.data]);
  const sortedInvoiceRows = useMemo(() => sortInvoicesForRegister(invoiceRows), [invoiceRows]);
  const activeTaxRows = useMemo(() => sortTaxBreakdownsForRegister(taxBreakdownRows).filter((row) => row.status === "posted"), [taxBreakdownRows]);
  const registerRows = useMemo(() => buildMonthlyRegisterRows(sortedInvoiceRows, taxBreakdownRows), [sortedInvoiceRows, taxBreakdownRows]);
  const gstRateGroups = useMemo(() => buildGstRateGroups(taxBreakdownRows), [taxBreakdownRows]);
  const gstSummaryRows = useMemo(() => calculateMonthlyGstSummary(activeTaxRows), [activeTaxRows]);
  const invoiceTotals = useMemo(() => calculateInvoiceTotals(invoiceRows), [invoiceRows]);
  const registerTotals = useMemo(() => calculateInvoiceTotals(sortedInvoiceRows), [sortedInvoiceRows]);
  const defaultMonthRange = selectedFinancialYear ? getDefaultMonthRange(selectedFinancialYear) : null;
  const selectedMonthLabel = activeMonthLabel.length > 0 ? activeMonthLabel : defaultMonthRange?.label ?? "-";
  const monthSelectorRows = useMemo(
    () => monthSummariesQuery.data ?? monthRanges.map((range) => ({ ...range, postedInvoiceCount: 0, cancelledInvoiceCount: 0, postedNetAmount: 0 })),
    [monthSummariesQuery.data, monthRanges]
  );

  const pageError =
    financialYearsQuery.error instanceof Error
      ? financialYearsQuery.error
      : monthSummariesQuery.error instanceof Error
        ? monthSummariesQuery.error
        : monthlyInvoicesQuery.error instanceof Error
          ? monthlyInvoicesQuery.error
          : monthlyTaxBreakdownQuery.error instanceof Error
            ? monthlyTaxBreakdownQuery.error
            : null;

  const handleSelectFinancialYear = (value: string) => {
    setSelectedFinancialYear(value);
    setFilters(DEFAULT_FILTERS);
  };

  const handleClearFilters = () => {
    setFilters(DEFAULT_FILTERS);
  };

  const handleExportCsv = () => {
    if (!selectedMonthRange || invoiceRows.length === 0 || typeof window === "undefined") {
      return;
    }

    const rows = invoiceRows.map((invoice) => {
      const breakdown = taxBreakdownRows.filter((row) => row.invoiceId === invoice.invoiceId);
      const row: Record<string, string | number | null> = {
        "Invoice Number": invoice.invoiceNumber,
        "Invoice Date": invoice.invoiceDate,
        Customer: invoice.customerName,
        "Customer GSTIN": invoice.customerGstin ?? "",
        "Taxable Value": invoice.taxableAmount,
        CGST: invoice.cgstAmount,
        SGST: invoice.sgstAmount,
        IGST: invoice.igstAmount,
        "Round Off": invoice.roundOffAmount,
        "Net Amount": invoice.netAmount,
        Status: invoice.status
      };

      for (const rateGroup of gstRateGroups) {
        const rateRow = breakdown.find((item) => item.gstRateId === rateGroup.gstRateId);
        row[`${rateGroup.gstRateLabel} Taxable`] = rateRow?.taxableAmount ?? 0;
        row[`${rateGroup.gstRateLabel} CGST`] = rateRow?.cgstAmount ?? 0;
        row[`${rateGroup.gstRateLabel} SGST`] = rateRow?.sgstAmount ?? 0;
        row[`${rateGroup.gstRateLabel} IGST`] = rateRow?.igstAmount ?? 0;
      }

      return row;
    });

    const headers = [...new Set(rows.flatMap((row) => Object.keys(row)))];
    const csv = [
      headers.map(escapeCsv).join(","),
      ...rows.map((row) => headers.map((header) => escapeCsv(row[header] ?? "")).join(","))
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `sales-history-${selectedFinancialYear}-${selectedMonthRange.monthName.toLowerCase()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadMonthlyPdf = () => {
    if (!selectedMonthRange || isDownloadingPdf || !currentCompany) {
      return;
    }

    setIsDownloadingPdf(true);

    try {
      downloadMonthlyGstSummaryPdf({
        company: currentCompany,
        financialYear: selectedFinancialYear,
        monthRange: selectedMonthRange,
        registerRows,
        gstRateGroups,
        gstSummaryRows,
        totals: {
          postedInvoiceCount: registerTotals.postedInvoiceCount,
          cancelledInvoiceCount: registerTotals.cancelledInvoiceCount,
          totalTaxableAmount: registerTotals.totalTaxableAmount,
          totalCgstAmount: registerTotals.totalCgstAmount,
          totalSgstAmount: registerTotals.totalSgstAmount,
          totalIgstAmount: registerTotals.totalIgstAmount,
          totalTaxAmount: registerTotals.totalTaxAmount,
          totalRoundOffAmount: registerTotals.totalRoundOffAmount,
          totalNetAmount: registerTotals.totalNetAmount
        },
        formatMoney: (value) => moneyFormatter.format(value),
        formatDate: formatIsoDate
      });
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  if (!currentCompanyId) {
    return (
      <EmptyState
        title="No company selected"
        description="Select a company before opening sales history."
        action={
          <Button asChild>
            <Link to="/select-company">Select Company</Link>
          </Button>
        }
      />
    );
  }

  if (financialYearsQuery.isPending) {
    return <LoadingState label="Loading sales history" />;
  }

  if (pageError) {
    return (
      <EmptyState
        title="Unable to load sales history."
        description="Retry to load the month register and invoice history."
        action={
          <Button
            variant="secondary"
            onClick={() => {
              void financialYearsQuery.refetch();
              void monthSummariesQuery.refetch();
              void monthlyInvoicesQuery.refetch();
              void monthlyTaxBreakdownQuery.refetch();
            }}
          >
            Retry
          </Button>
        }
      />
    );
  }

  if (!financialYears.length) {
    return <EmptyState title="No financial years found." description="Create or reopen a financial year for this company before reviewing sales history." />;
  }

  if (!selectedFinancialYearRecord || !selectedFinancialYear) {
    return <LoadingState label="Preparing sales history" />;
  }

  if (!selectedMonthRange) {
    return <LoadingState label="Loading selected month" />;
  }

  return (
    <div className="space-y-6">
      <header className="space-y-3 border-b border-border pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">Sales History</p>
            <h1 className="mt-1 text-2xl font-semibold text-foreground">Monthly Sales History and GST Summary</h1>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" onClick={handleExportCsv} disabled={invoiceRows.length === 0}>
              Export CSV
            </Button>
            <Button asChild variant="secondary">
              <Link to="/billing">Back to Billing</Link>
            </Button>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-[260px_1fr]">
          <FinancialYearSelector financialYears={financialYears} value={selectedFinancialYear} onChange={handleSelectFinancialYear} />
          <div className="space-y-2">
            <div className="text-sm font-medium text-foreground">Selected Month: {selectedMonthLabel}</div>
            <MonthSelector
              months={monthSelectorRows}
              selectedMonthIndex={selectedMonthIndex}
              onSelectMonth={(monthIndex) => {
                setSelectedMonthIndex(monthIndex);
              }}
              formatMoney={(value) => moneyFormatter.format(value)}
            />
          </div>
        </div>
      </header>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-foreground">Invoice List</h2>
          <StatusBadge tone="neutral">
            {invoiceTotals.postedInvoiceCount} posted / {invoiceTotals.cancelledInvoiceCount} cancelled
          </StatusBadge>
        </div>
        <SalesHistoryFilters value={filters} onChange={setFilters} onClear={handleClearFilters} />
        {monthlyInvoicesQuery.isPending ? (
          <LoadingState label="Loading monthly invoices" />
        ) : (
          <MonthlyInvoiceTable
            invoices={invoiceRows}
            monthLabel={activeMonthLabel}
            formatMoney={(value) => moneyFormatter.format(value)}
            formatDate={formatIsoDate}
            onView={setSelectedInvoiceId}
          />
        )}
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-foreground">Monthly GST Summary</h2>
          <Button variant="secondary" onClick={handleDownloadMonthlyPdf} disabled={isDownloadingPdf}>
            {isDownloadingPdf ? "Downloading..." : "Download PDF"}
          </Button>
        </div>
        {monthlyTaxBreakdownQuery.isPending ? (
          <LoadingState label="Loading GST register" />
        ) : (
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
            monthLabel={activeMonthLabel}
            formatMoney={(value) => moneyFormatter.format(value)}
            formatDate={formatIsoDate}
          />
        )}
      </section>

      <SalesInvoiceDetails
        open={Boolean(selectedInvoiceId)}
        loading={invoiceDetailsQuery.isPending}
        errorMessage={invoiceDetailsQuery.error instanceof Error ? "Unable to load invoice details." : null}
        invoice={invoiceDetailsQuery.data ?? null}
        formatMoney={(value) => moneyFormatter.format(value)}
        formatDate={formatIsoDate}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedInvoiceId(null);
          }
        }}
      />
    </div>
  );
}

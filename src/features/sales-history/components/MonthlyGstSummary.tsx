import { EmptyState } from "@/components/ui/EmptyState";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { cn } from "@/lib/utils";
import { buildRegisterColumnTotals, getInvoiceRateValue } from "../summary";
import type {
  SalesHistoryGstRateGroup,
  SalesHistoryGstSummaryRecord,
  SalesHistoryRegisterRow
} from "../types";

interface MonthlyGstSummaryProps {
  registerRows: SalesHistoryRegisterRow[];
  gstRateGroups: SalesHistoryGstRateGroup[];
  gstSummaryRows: SalesHistoryGstSummaryRecord[];
  totals: {
    postedInvoiceCount: number;
    cancelledInvoiceCount: number;
    totalTaxableAmount: number;
    totalCgstAmount: number;
    totalSgstAmount: number;
    totalIgstAmount: number;
    totalTaxAmount: number;
    totalRoundOffAmount: number;
    totalNetAmount: number;
  };
  monthLabel: string;
  formatMoney: (value: number) => string;
  formatDate: (value: string) => string;
}

export function MonthlyGstSummary({
  registerRows,
  gstRateGroups,
  gstSummaryRows,
  totals,
  monthLabel,
  formatMoney,
  formatDate
}: MonthlyGstSummaryProps) {
  if (registerRows.length === 0) {
    return (
      <EmptyState
        title={`No GST register rows found for ${monthLabel}.`}
        description="The monthly register is built from posted and cancelled invoices in the selected month."
      />
    );
  }

  const activeRows = registerRows.filter((row) => row.status === "posted");
  const registerTotals = buildRegisterColumnTotals(activeRows, gstRateGroups);

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto border border-border bg-card">
        <table className="min-w-full border-collapse text-sm">
          <thead className="sticky top-0 z-[1] bg-muted">
            <tr>
              <th rowSpan={2} className="sticky left-0 z-[2] border-b border-border bg-muted px-3 py-2 text-left text-xs font-semibold uppercase text-muted-foreground">
                Bill No.
              </th>
              <th rowSpan={2} className="border-b border-border px-3 py-2 text-left text-xs font-semibold uppercase text-muted-foreground">
                Bill Date
              </th>
              <th rowSpan={2} className="border-b border-border px-3 py-2 text-left text-xs font-semibold uppercase text-muted-foreground">
                Customer
              </th>
              {gstRateGroups.map((group) => (
                <th key={group.gstRateId} colSpan={4} className="border-b border-border px-3 py-2 text-center text-xs font-semibold uppercase text-muted-foreground">
                  {group.gstRateLabel}
                </th>
              ))}
              <th rowSpan={2} className="border-b border-border px-3 py-2 text-right text-xs font-semibold uppercase text-muted-foreground">
                Net Amount
              </th>
            </tr>
            <tr>
              {gstRateGroups.flatMap((group) => [
                <th key={`${group.gstRateId}-taxable`} className="border-b border-border px-3 py-2 text-right text-xs font-semibold uppercase text-muted-foreground">
                  Taxable
                </th>,
                <th key={`${group.gstRateId}-cgst`} className="border-b border-border px-3 py-2 text-right text-xs font-semibold uppercase text-muted-foreground">
                  CGST
                </th>,
                <th key={`${group.gstRateId}-sgst`} className="border-b border-border px-3 py-2 text-right text-xs font-semibold uppercase text-muted-foreground">
                  SGST
                </th>,
                <th key={`${group.gstRateId}-igst`} className="border-b border-border px-3 py-2 text-right text-xs font-semibold uppercase text-muted-foreground">
                  IGST
                </th>
              ])}
            </tr>
          </thead>
          <tbody>
            {registerRows.map((invoice) => (
              <tr key={invoice.invoiceId} className={cn("border-b border-border last:border-b-0 hover:bg-muted/60", invoice.status === "cancelled" ? "bg-red-50/40" : "")}>
                <td className="sticky left-0 z-[1] border-b border-border bg-card px-3 py-2 font-medium text-foreground">
                  <div className="flex flex-col">
                    <span>{invoice.invoiceNumber}</span>
                    <span className="text-[11px] text-muted-foreground">
                      <StatusBadge tone={invoice.status === "cancelled" ? "danger" : "success"}>{invoice.status}</StatusBadge>
                    </span>
                  </div>
                </td>
                <td className="border-b border-border px-3 py-2 text-foreground">{formatDate(invoice.invoiceDate)}</td>
                <td className="border-b border-border px-3 py-2 text-foreground">{invoice.customerName || "-"}</td>
                {gstRateGroups.flatMap((group) => [
                  <td key={`${invoice.invoiceId}-${group.gstRateId}-taxable`} className="border-b border-border px-3 py-2 text-right tabular-nums">
                    {formatMoney(getInvoiceRateValue(invoice, group.gstRateId, "taxableAmount"))}
                  </td>,
                  <td key={`${invoice.invoiceId}-${group.gstRateId}-cgst`} className="border-b border-border px-3 py-2 text-right tabular-nums">
                    {formatMoney(getInvoiceRateValue(invoice, group.gstRateId, "cgstAmount"))}
                  </td>,
                  <td key={`${invoice.invoiceId}-${group.gstRateId}-sgst`} className="border-b border-border px-3 py-2 text-right tabular-nums">
                    {formatMoney(getInvoiceRateValue(invoice, group.gstRateId, "sgstAmount"))}
                  </td>,
                  <td key={`${invoice.invoiceId}-${group.gstRateId}-igst`} className="border-b border-border px-3 py-2 text-right tabular-nums">
                    {formatMoney(getInvoiceRateValue(invoice, group.gstRateId, "igstAmount"))}
                  </td>
                ])}
                <td className="border-b border-border px-3 py-2 text-right tabular-nums font-semibold">{formatMoney(invoice.netAmount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-muted">
            <tr>
              <td className="sticky left-0 z-[2] border-t border-border bg-muted px-3 py-2 text-sm font-semibold text-foreground">
                Posted totals
              </td>
              <td className="border-t border-border px-3 py-2 text-sm text-muted-foreground" colSpan={2}>
                {totals.postedInvoiceCount} posted / {totals.cancelledInvoiceCount} cancelled
              </td>
              {registerTotals.flatMap((rateTotals) => [
                <td key={`${rateTotals.gstRateId}-taxable-total`} className="border-t border-border px-3 py-2 text-right tabular-nums font-semibold">
                  {formatMoney(rateTotals.taxableAmount)}
                </td>,
                <td key={`${rateTotals.gstRateId}-cgst-total`} className="border-t border-border px-3 py-2 text-right tabular-nums font-semibold">
                  {formatMoney(rateTotals.cgstAmount)}
                </td>,
                <td key={`${rateTotals.gstRateId}-sgst-total`} className="border-t border-border px-3 py-2 text-right tabular-nums font-semibold">
                  {formatMoney(rateTotals.sgstAmount)}
                </td>,
                <td key={`${rateTotals.gstRateId}-igst-total`} className="border-t border-border px-3 py-2 text-right tabular-nums font-semibold">
                  {formatMoney(rateTotals.igstAmount)}
                </td>
              ])}
              <td className="border-t border-border px-3 py-2 text-right tabular-nums font-semibold">{formatMoney(totals.totalNetAmount)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="border border-border bg-card">
        <div className="border-b border-border px-3 py-2 text-sm font-semibold text-foreground">Monthly GST Summary</div>
        {gstSummaryRows.length === 0 ? (
          <div className="px-3 py-4 text-sm text-muted-foreground">No active GST totals for this month.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full border-collapse text-sm">
              <thead className="bg-muted">
                <tr>
                  <th className="border-b border-border px-3 py-2 text-left text-xs font-semibold uppercase text-muted-foreground">GST Rate</th>
                  <th className="border-b border-border px-3 py-2 text-right text-xs font-semibold uppercase text-muted-foreground">Taxable Value</th>
                  <th className="border-b border-border px-3 py-2 text-right text-xs font-semibold uppercase text-muted-foreground">CGST</th>
                  <th className="border-b border-border px-3 py-2 text-right text-xs font-semibold uppercase text-muted-foreground">SGST</th>
                  <th className="border-b border-border px-3 py-2 text-right text-xs font-semibold uppercase text-muted-foreground">IGST</th>
                  <th className="border-b border-border px-3 py-2 text-right text-xs font-semibold uppercase text-muted-foreground">Total Tax</th>
                </tr>
              </thead>
              <tbody>
                {gstSummaryRows.map((row) => (
                  <tr key={row.gstRateId} className="border-b border-border last:border-b-0">
                    <td className="border-b border-border px-3 py-2 font-medium text-foreground">{row.gstRateLabel}</td>
                    <td className="border-b border-border px-3 py-2 text-right tabular-nums">{formatMoney(row.taxableAmount)}</td>
                    <td className="border-b border-border px-3 py-2 text-right tabular-nums">{formatMoney(row.cgstAmount)}</td>
                    <td className="border-b border-border px-3 py-2 text-right tabular-nums">{formatMoney(row.sgstAmount)}</td>
                    <td className="border-b border-border px-3 py-2 text-right tabular-nums">{formatMoney(row.igstAmount)}</td>
                    <td className="border-b border-border px-3 py-2 text-right tabular-nums font-semibold">{formatMoney(row.totalTaxAmount)}</td>
                  </tr>
                ))}
                <tr className="bg-muted">
                  <td className="border-t border-border px-3 py-2 font-semibold text-foreground">Total</td>
                  <td className="border-t border-border px-3 py-2 text-right tabular-nums font-semibold">{formatMoney(totals.totalTaxableAmount)}</td>
                  <td className="border-t border-border px-3 py-2 text-right tabular-nums font-semibold">{formatMoney(totals.totalCgstAmount)}</td>
                  <td className="border-t border-border px-3 py-2 text-right tabular-nums font-semibold">{formatMoney(totals.totalSgstAmount)}</td>
                  <td className="border-t border-border px-3 py-2 text-right tabular-nums font-semibold">{formatMoney(totals.totalIgstAmount)}</td>
                  <td className="border-t border-border px-3 py-2 text-right tabular-nums font-semibold">{formatMoney(totals.totalTaxAmount)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

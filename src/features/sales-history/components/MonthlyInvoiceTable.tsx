import { Link } from "react-router-dom";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { cn } from "@/lib/utils";
import type { SalesHistoryInvoiceRecord } from "../types";

interface MonthlyInvoiceTableProps {
  invoices: SalesHistoryInvoiceRecord[];
  monthLabel: string;
  formatMoney: (value: number) => string;
  formatDate: (value: string) => string;
  onView: (invoiceId: string) => void;
}

export function MonthlyInvoiceTable({ invoices, monthLabel, formatMoney, formatDate, onView }: MonthlyInvoiceTableProps) {
  if (invoices.length === 0) {
    return <EmptyState title={`No sales invoices found for ${monthLabel}.`} description="Try a different month or clear the filters." />;
  }

  return (
    <div className="overflow-x-auto border border-border bg-card">
      <table className="min-w-full border-collapse text-sm">
        <thead className="sticky top-0 z-[1] bg-muted">
          <tr>
            {["Bill No.", "Bill Date", "Customer", "Customer GSTIN", "Taxable Value", "CGST", "SGST", "IGST", "Round Off", "Net Amount", "Status", "Actions"].map((header) => (
              <th key={header} className={cn("border-b border-border px-3 py-2 text-left text-xs font-semibold uppercase text-muted-foreground", header === "Bill No." ? "sticky left-0 z-[2] bg-muted" : "")}>
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {invoices.map((invoice) => (
            <tr key={invoice.invoiceId} className="border-b border-border last:border-b-0 hover:bg-muted/60">
              <td className="sticky left-0 z-[1] border-b border-border bg-card px-3 py-2 font-medium text-foreground">
                {invoice.invoiceNumber}
              </td>
              <td className="border-b border-border px-3 py-2 text-foreground">{formatDate(invoice.invoiceDate)}</td>
              <td className="border-b border-border px-3 py-2 text-foreground">{invoice.customerName || "-"}</td>
              <td className="border-b border-border px-3 py-2 text-foreground">{invoice.customerGstin ?? "-"}</td>
              <td className="border-b border-border px-3 py-2 text-right tabular-nums">{formatMoney(invoice.taxableAmount)}</td>
              <td className="border-b border-border px-3 py-2 text-right tabular-nums">{formatMoney(invoice.cgstAmount)}</td>
              <td className="border-b border-border px-3 py-2 text-right tabular-nums">{formatMoney(invoice.sgstAmount)}</td>
              <td className="border-b border-border px-3 py-2 text-right tabular-nums">{formatMoney(invoice.igstAmount)}</td>
              <td className="border-b border-border px-3 py-2 text-right tabular-nums">{formatMoney(invoice.roundOffAmount)}</td>
              <td className="border-b border-border px-3 py-2 text-right tabular-nums font-semibold">{formatMoney(invoice.netAmount)}</td>
              <td className="border-b border-border px-3 py-2">
                <StatusBadge tone={invoice.status === "cancelled" ? "danger" : "success"}>{invoice.status}</StatusBadge>
              </td>
              <td className="border-b border-border px-3 py-2">
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      onView(invoice.invoiceId);
                    }}
                  >
                    View
                  </Button>
                  <Button asChild variant="ghost" size="sm">
                    <Link
                      to={`/sales/invoices/${invoice.invoiceId}/print?autoPrint=1`}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => {
                        onView(invoice.invoiceId);
                      }}
                    >
                      Print/Reprint
                    </Link>
                  </Button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

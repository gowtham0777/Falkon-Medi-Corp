import { Link } from "react-router-dom";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { amountToWords } from "@/features/billing/amountInWords";
import type { SalesHistoryInvoiceDetails } from "../types";

interface SalesInvoiceDetailsProps {
  open: boolean;
  loading: boolean;
  errorMessage: string | null;
  invoice: SalesHistoryInvoiceDetails | null;
  formatMoney: (value: number) => string;
  formatDate: (value: string) => string;
  onOpenChange: (open: boolean) => void;
}

export function SalesInvoiceDetails({
  open,
  loading,
  errorMessage,
  invoice,
  formatMoney,
  formatDate,
  onOpenChange
}: SalesInvoiceDetailsProps) {
  const footer = invoice ? (
    <div className="flex flex-wrap items-center justify-end gap-3">
      <Button asChild variant="secondary">
        <Link
          to={`/sales/invoices/${invoice.invoiceId}/print?autoPrint=1`}
          target="_blank"
          rel="noreferrer"
          onClick={() => {
            onOpenChange(false);
          }}
        >
          Print/Reprint
        </Link>
      </Button>
      <Button
        variant="secondary"
        onClick={() => {
          onOpenChange(false);
        }}
      >
        Close
      </Button>
    </div>
  ) : (
    <Button
      variant="secondary"
      onClick={() => {
        onOpenChange(false);
      }}
    >
      Close
    </Button>
  );

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      title={invoice ? `Invoice ${invoice.invoiceNumber}` : "Invoice Details"}
      description={invoice ? `${invoice.status.toUpperCase()} invoice` : "Authoritative invoice snapshot"}
      footer={footer}
      className="w-[min(960px,100vw)]"
    >
      {loading ? (
        <LoadingState label="Loading invoice details" />
      ) : errorMessage ? (
        <EmptyState title="Unable to load invoice details" description={errorMessage} />
      ) : invoice ? (
        <div className="space-y-6">
          <section className="grid gap-3 rounded-md border border-border p-3 text-sm sm:grid-cols-2">
            <Detail label="Bill No." value={invoice.invoiceNumber} />
            <Detail label="Bill Date" value={formatDate(invoice.invoiceDate)} />
            <Detail label="Status" value={<StatusBadge tone={invoice.status === "cancelled" ? "danger" : "success"}>{invoice.status}</StatusBadge>} />
            <Detail label="Posted Date" value={invoice.postedAt ? formatDate(invoice.postedAt.slice(0, 10)) : "-"} />
            <Detail label="Customer" value={invoice.customerName} />
            <Detail label="Customer GSTIN" value={invoice.gstin ?? "-"} />
            <Detail label="Billing Address" value={invoice.billingAddress} fullWidth />
            {invoice.status === "cancelled" ? (
              <>
                <Detail label="Cancellation Date" value={invoice.cancelledAt ? formatDate(invoice.cancelledAt.slice(0, 10)) : "-"} />
                <Detail label="Cancellation Reason" value={invoice.cancellationReason ?? "-"} fullWidth />
              </>
            ) : null}
          </section>

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-foreground">Items</h3>
            <div className="overflow-x-auto border border-border bg-card">
              <table className="min-w-full border-collapse text-sm">
                <thead className="bg-muted">
                  <tr>
                    {["Manufacturer", "Description", "Pack", "HSN", "Batch", "Expiry", "Qty", "Sale Rate", "Discount", "GST Rate", "Taxable", "CGST", "SGST", "IGST", "Amount"].map((header) => (
                      <th key={header} className="border-b border-border px-3 py-2 text-left text-xs font-semibold uppercase text-muted-foreground">
                        {header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {invoice.lines.map((line) => (
                    <tr key={`${invoice.invoiceId}-${String(line.lineNumber)}`} className="border-b border-border last:border-b-0">
                      <td className="border-b border-border px-3 py-2">{line.manufacturerSnapshot}</td>
                      <td className="border-b border-border px-3 py-2">{line.descriptionSnapshot}</td>
                      <td className="border-b border-border px-3 py-2">{line.packSnapshot}</td>
                      <td className="border-b border-border px-3 py-2">{line.hsnSnapshot}</td>
                      <td className="border-b border-border px-3 py-2">{line.batchNumberSnapshot}</td>
                      <td className="border-b border-border px-3 py-2">{formatDate(line.expiryDateSnapshot)}</td>
                      <td className="border-b border-border px-3 py-2 text-right tabular-nums">{line.fulfilledQuantity}</td>
                      <td className="border-b border-border px-3 py-2 text-right tabular-nums">{formatMoney(line.saleRateSnapshot)}</td>
                      <td className="border-b border-border px-3 py-2 text-right tabular-nums">{formatMoney(line.discountAmount)}</td>
                      <td className="border-b border-border px-3 py-2 text-right tabular-nums">
                        {line.gstRatePercentSnapshot === null ? "-" : `${String(line.gstRatePercentSnapshot)}%`}
                      </td>
                      <td className="border-b border-border px-3 py-2 text-right tabular-nums">{formatMoney(line.taxableAmount)}</td>
                      <td className="border-b border-border px-3 py-2 text-right tabular-nums">{formatMoney(line.cgstAmount)}</td>
                      <td className="border-b border-border px-3 py-2 text-right tabular-nums">{formatMoney(line.sgstAmount)}</td>
                      <td className="border-b border-border px-3 py-2 text-right tabular-nums">{formatMoney(line.igstAmount)}</td>
                      <td className="border-b border-border px-3 py-2 text-right tabular-nums font-semibold">{formatMoney(line.totalAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="grid gap-3 rounded-md border border-border p-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <Detail label="Goods Value" value={formatMoney(invoice.subtotalAmount)} />
            <Detail label="Discount" value={formatMoney(invoice.discountAmount)} />
            <Detail label="Taxable Value" value={formatMoney(invoice.taxableAmount)} />
            <Detail label="CGST" value={formatMoney(invoice.cgstAmount)} />
            <Detail label="SGST" value={formatMoney(invoice.sgstAmount)} />
            <Detail label="IGST" value={formatMoney(invoice.igstAmount)} />
            <Detail label="Round Off" value={formatMoney(invoice.roundOffAmount)} />
            <Detail label="Net Amount" value={formatMoney(invoice.totalAmount)} />
            <Detail label="Amount in Words" value={amountToWords(Math.round(invoice.totalAmount))} fullWidth />
          </section>
        </div>
      ) : null}
    </Drawer>
  );
}

function Detail({ label, value, fullWidth = false }: { label: string; value: string | ReactNode; fullWidth?: boolean }) {
  return (
    <div className={fullWidth ? "sm:col-span-2 lg:col-span-3" : ""}>
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 text-sm text-foreground">{value}</div>
    </div>
  );
}

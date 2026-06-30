import { EmptyState } from "@/components/ui/EmptyState";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { SalesPriceHistoryRecord } from "@/services/sales/types";

interface PriceHistoryProps {
  customerHistory: SalesPriceHistoryRecord[];
  generalHistory: SalesPriceHistoryRecord[];
  productName: string;
}

function HistoryTable({ title, rows, badgeTone }: { title: string; rows: SalesPriceHistoryRecord[]; badgeTone: "success" | "neutral" }) {
  return (
    <section className="rounded-xl border border-border bg-muted/20 p-3">
      <div className="flex items-center justify-between gap-3">
        <h4 className="text-sm font-semibold text-foreground">{title}</h4>
        <StatusBadge tone={badgeTone}>{rows.length} rows</StatusBadge>
      </div>

      {rows.length === 0 ? (
        <div className="mt-3">
          <EmptyState title="No price history available." description="Historical sales will appear here after posted invoices exist." />
        </div>
      ) : (
        <div className="mt-3 overflow-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted uppercase text-muted-foreground">
              <tr>
                <th className="p-2">Invoice</th>
                <th className="p-2">Date</th>
                <th className="p-2">Customer</th>
                <th className="p-2">Batch</th>
                <th className="p-2">Qty</th>
                <th className="p-2">Rate</th>
                <th className="p-2">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.invoiceId}:${row.productId}:${row.batchId ?? "no-batch"}`} className="border-t border-border align-top">
                  <td className="p-2 font-medium text-foreground">{row.invoiceNumber}</td>
                  <td className="p-2 text-muted-foreground">{row.invoiceDate}</td>
                  <td className="p-2 text-muted-foreground">{row.customerName}</td>
                  <td className="p-2 text-muted-foreground">{row.batchNumber ?? "-"}</td>
                  <td className="p-2 text-foreground">{row.quantity.toFixed(3)}</td>
                  <td className="p-2 text-foreground">{row.saleRate.toFixed(2)}</td>
                  <td className="p-2 text-foreground">{row.totalAmount.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function PriceHistory({ customerHistory, generalHistory, productName }: PriceHistoryProps) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div>
        <h3 className="text-sm font-semibold text-foreground">Price history</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Historical customer and general sale rates are advisory only. The database still calculates the authoritative price.
        </p>
      </div>

      <div className="mt-4 space-y-4">
        <div className="rounded-xl border border-border bg-muted/30 p-3">
          <p className="text-xs uppercase text-muted-foreground">Product</p>
          <p className="mt-1 text-sm font-medium text-foreground">{productName}</p>
        </div>
        <HistoryTable title="Customer-specific history" rows={customerHistory} badgeTone="success" />
        <HistoryTable title="General product history" rows={generalHistory} badgeTone="neutral" />
      </div>
    </section>
  );
}

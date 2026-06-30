import { Trash2 } from "lucide-react";
/* eslint-disable @typescript-eslint/no-unnecessary-condition, @typescript-eslint/restrict-template-expressions */
import { Fragment } from "react";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { BillingDraftItem } from "@/features/billing/types";
import { calculateBillingLinePreview, parseBillingNumber } from "@/features/billing/types";
import { FefoAllocationPreview } from "@/features/billing/components/FefoAllocationPreview";
import { PriceHistory } from "@/features/billing/components/PriceHistory";
import type { SalesLinePreview } from "@/services/sales/types";

interface BillingItemsTableProps {
  items: BillingDraftItem[];
  linePreviews: Record<string, SalesLinePreview>;
  onQuantityChange: (itemId: string, value: string) => void;
  onDiscountChange: (itemId: string, value: string) => void;
  onRemoveItem: (itemId: string) => void;
  onClearItems: () => void;
  disabled?: boolean;
}

function formatSaleRate(preview: SalesLinePreview | undefined): string {
  if (!preview || preview.allocations.length === 0) {
    return "-";
  }

  const saleRates = [...new Set(preview.allocations.map((allocation) => allocation.saleRate?.toFixed(2) ?? "-"))];
  return saleRates.length === 1 ? saleRates[0] ?? "-" : "Mixed";
}

function formatMrp(preview: SalesLinePreview | undefined): string {
  if (!preview || preview.allocations.length === 0) {
    return "-";
  }

  const mrpValues = [...new Set(preview.allocations.map((allocation) => allocation.mrp?.toFixed(2) ?? "-"))];
  return mrpValues.length === 1 ? mrpValues[0] ?? "-" : "Mixed";
}

export function BillingItemsTable({
  items,
  linePreviews,
  onQuantityChange,
  onDiscountChange,
  onRemoveItem,
  onClearItems,
  disabled = false
}: BillingItemsTableProps) {
  if (items.length === 0) {
    return (
      <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Billing item grid</h2>
            <p className="mt-1 text-xs text-muted-foreground">Add products to start building the invoice draft.</p>
          </div>
        </div>
        <div className="mt-4">
          <EmptyState title="No billing items yet." description="Use product search to add items to this draft." />
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Billing item grid</h2>
          <p className="mt-1 text-xs text-muted-foreground">Edit quantities and discounts. Duplicate products update the same row.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={onClearItems} disabled={disabled}>
          Clear all
        </Button>
      </div>

      <div className="mt-4 overflow-auto rounded-xl border border-border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted text-xs uppercase text-muted-foreground">
            <tr>
              <th className="min-w-56 p-2">Product</th>
              <th className="min-w-24 p-2">SKU</th>
              <th className="min-w-24 p-2">HSN</th>
              <th className="min-w-28 p-2">Qty</th>
              <th className="min-w-24 p-2">Avail</th>
              <th className="min-w-28 p-2">Rate</th>
              <th className="min-w-24 p-2">MRP</th>
              <th className="min-w-28 p-2">Discount</th>
              <th className="min-w-28 p-2">Gross</th>
              <th className="min-w-28 p-2">Taxable</th>
              <th className="w-12 p-2"> </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const itemKey = item.rowId ?? item.id ?? item.productId;
              const preview = linePreviews[itemKey] ?? null;
              const localPreview = calculateBillingLinePreview(item);
              const quantity = parseBillingNumber(item.quantity);
              const gstPercent = item.gstPercent ?? 0;
              const lineStatus = preview?.lineStatus ?? "checking";

              return (
                <Fragment key={itemKey}>
                  <tr className="border-t border-border align-top">
                    <td className="p-2">
                      <div className="font-medium text-foreground">{item.productName}</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {item.manufacturerName ?? "-"} | {item.categoryName ?? "-"} | GST {gstPercent.toFixed(2)}%
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <StatusBadge tone={lineStatus === "ready" ? "success" : lineStatus === "checking" ? "neutral" : "warning"}>
                          {lineStatus.replace("_", " ")}
                        </StatusBadge>
                        <span className="text-xs text-muted-foreground">{item.unit}{item.packSize ? ` / ${item.packSize}` : ""}</span>
                      </div>
                    </td>
                    <td className="p-2 text-muted-foreground">{item.sku}</td>
                    <td className="p-2 text-muted-foreground">{item.hsnCode}</td>
                    <td className="p-2">
                      <Input
                        type="number"
                        min="0.001"
                        step="0.001"
                        value={item.quantity}
                        disabled={disabled}
                        onChange={(event) => {
                          onQuantityChange(itemKey, event.target.value);
                        }}
                      />
                      {quantity > item.availableQuantity ? <p className="mt-1 text-xs text-danger">Exceeds available stock</p> : null}
                    </td>
                    <td className="p-2">
                      <StatusBadge tone={item.stockStatus === "Available" ? "success" : item.stockStatus === "Low stock" ? "warning" : "danger"}>
                        {item.availableQuantity.toFixed(3)}
                      </StatusBadge>
                    </td>
                    <td className="p-2 text-foreground">{formatSaleRate(preview ?? undefined)}</td>
                    <td className="p-2 text-foreground">{formatMrp(preview ?? undefined)}</td>
                    <td className="p-2">
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.discountAmount}
                        disabled={disabled}
                        onChange={(event) => {
                          onDiscountChange(itemKey, event.target.value);
                        }}
                      />
                    </td>
                    <td className="p-2 text-foreground">{(preview?.subtotal ?? localPreview.subtotal).toFixed(2)}</td>
                    <td className="p-2 text-foreground">{(preview?.taxableTotal ?? localPreview.taxableTotal).toFixed(2)}</td>
                    <td className="p-2">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${item.productName}`}
                        disabled={disabled}
                        onClick={() => {
                          if (!disabled) {
                            onRemoveItem(itemKey);
                          }
                        }}
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </td>
                  </tr>
                  {preview ? (
                    <tr className="border-t border-border bg-muted/20">
                      <td colSpan={11} className="p-3">
                        <div className="grid gap-4 xl:grid-cols-2">
                        <FefoAllocationPreview
                            allocations={preview.allocations}
                            lineStatus={preview.lineStatus}
                            requestedQuantity={preview.requestedQuantity}
                            allocatedQuantity={preview.allocatedQuantity}
                            remainingQuantity={preview.remainingQuantity}
                            blockingMessages={preview.blockingMessages}
                          />
                          <PriceHistory
                            customerHistory={preview.customerHistory}
                            generalHistory={preview.generalHistory}
                            productName={item.productName ?? "Item"}
                          />
                        </div>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

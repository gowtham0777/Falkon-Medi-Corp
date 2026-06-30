import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { SalesInvoicePreview } from "@/services/sales/types";

interface InvoiceTotalsProps {
  preview: SalesInvoicePreview | null | undefined;
  isLoading: boolean;
  error: Error | null;
  hasDraftItems: boolean;
  hasCustomerSelected: boolean;
  onRetry: () => void;
}

export function InvoiceTotals({ preview, isLoading, error, hasDraftItems, hasCustomerSelected, onRetry }: InvoiceTotalsProps) {
  if (error) {
    return (
      <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">Invoice totals</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Preview only - final amounts are calculated by the database when posted.
              </p>
            </div>
            <StatusBadge tone="danger">Preview failed</StatusBadge>
          </div>
          <p className="text-sm text-danger">{error.message}</p>
          <Button variant="secondary" size="sm" onClick={onRetry}>
            <RefreshCw className="size-4" aria-hidden="true" />
            Retry preview
          </Button>
        </div>
      </section>
    );
  }

  if (isLoading) {
    return (
      <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        <LoadingState label="Calculating invoice preview" />
      </section>
    );
  }

  if (!hasDraftItems) {
    return (
      <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        <EmptyState title="No invoice totals yet." description="Add products to the draft to preview totals." />
      </section>
    );
  }

  if (!preview) {
    return (
      <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        {hasCustomerSelected ? (
          <LoadingState label="Preparing invoice preview" />
        ) : (
          <EmptyState title="Select a customer to preview invoice totals." description="Totals will appear after the customer is selected." />
        )}
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Invoice totals</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Preview only - final amounts are calculated by the database when posted.
          </p>
        </div>
        <StatusBadge tone={preview.isReadyForPosting ? "success" : "warning"}>
          {preview.isReadyForPosting ? "Ready for posting" : "Preview incomplete"}
        </StatusBadge>
      </div>

      {preview.blockingMessages.length > 0 ? (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          {preview.blockingMessages.map((message) => (
            <p key={message}>{message}</p>
          ))}
        </div>
      ) : null}

      <dl className="mt-4 grid grid-cols-[1fr_auto] gap-x-4 gap-y-3 text-sm">
        <dt className="text-muted-foreground">Subtotal</dt>
        <dd className="font-medium text-foreground">{preview.subtotal.toFixed(2)}</dd>
        <dt className="text-muted-foreground">Discount total</dt>
        <dd className="font-medium text-foreground">{preview.discountTotal.toFixed(2)}</dd>
        <dt className="text-muted-foreground">Taxable total</dt>
        <dd className="font-medium text-foreground">{preview.taxableTotal.toFixed(2)}</dd>
        <dt className="text-muted-foreground">CGST</dt>
        <dd className="font-medium text-foreground">{preview.cgstTotal.toFixed(2)}</dd>
        <dt className="text-muted-foreground">SGST</dt>
        <dd className="font-medium text-foreground">{preview.sgstTotal.toFixed(2)}</dd>
        <dt className="text-muted-foreground">IGST</dt>
        <dd className="font-medium text-foreground">{preview.igstTotal.toFixed(2)}</dd>
        <dt className="text-muted-foreground">Estimated total</dt>
        <dd className="font-semibold text-foreground">{preview.grandTotal.toFixed(2)}</dd>
      </dl>
    </section>
  );
}

import { StatusBadge } from "@/components/ui/StatusBadge";
import { calculateBillingPreviewTotals, type BillingDraftItem } from "@/features/billing/types";

interface BillingPreviewTotalsProps {
  items: BillingDraftItem[];
}

export function BillingPreviewTotals({ items }: BillingPreviewTotalsProps) {
  const totals = calculateBillingPreviewTotals(items);

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Preview totals</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Preview only - final amounts are calculated by the database when posted.
          </p>
        </div>
        <StatusBadge tone="neutral">Draft only</StatusBadge>
      </div>

      <dl className="mt-4 grid grid-cols-[1fr_auto] gap-x-4 gap-y-3 text-sm">
        <dt className="text-muted-foreground">Subtotal</dt>
        <dd className="font-medium text-foreground">{totals.subtotal.toFixed(2)}</dd>
        <dt className="text-muted-foreground">Discount total</dt>
        <dd className="font-medium text-foreground">{totals.discountTotal.toFixed(2)}</dd>
        <dt className="text-muted-foreground">Taxable total</dt>
        <dd className="font-medium text-foreground">{totals.taxableTotal.toFixed(2)}</dd>
        <dt className="text-muted-foreground">Estimated total before tax</dt>
        <dd className="font-semibold text-foreground">{totals.estimatedTotalBeforeTax.toFixed(2)}</dd>
      </dl>
    </section>
  );
}

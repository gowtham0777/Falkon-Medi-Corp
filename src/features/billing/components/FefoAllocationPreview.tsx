import { EmptyState } from "@/components/ui/EmptyState";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { SalesFefoAllocationPreviewRow, SalesLineReadiness } from "@/services/sales/types";

interface FefoAllocationPreviewProps {
  allocations: SalesFefoAllocationPreviewRow[];
  lineStatus: SalesLineReadiness;
  requestedQuantity: number;
  allocatedQuantity: number;
  remainingQuantity: number;
  blockingMessages: string[];
}

function toneForStatus(status: SalesLineReadiness) {
  if (status === "ready") {
    return "success";
  }

  if (status === "checking") {
    return "neutral";
  }

  if (status === "error") {
    return "danger";
  }

  return "warning";
}

export function FefoAllocationPreview({
  allocations,
  lineStatus,
  requestedQuantity,
  allocatedQuantity,
  remainingQuantity,
  blockingMessages
}: FefoAllocationPreviewProps) {
  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-foreground">FEFO allocation preview</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Preview only. Final allocation is confirmed by the database when posted.
          </p>
        </div>
        <StatusBadge tone={toneForStatus(lineStatus)}>{lineStatus.replace("_", " ")}</StatusBadge>
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
        <div className="rounded-lg border border-border bg-muted/30 p-3">
          <dt className="text-xs uppercase text-muted-foreground">Requested</dt>
          <dd className="mt-1 font-medium text-foreground">{requestedQuantity.toFixed(3)}</dd>
        </div>
        <div className="rounded-lg border border-border bg-muted/30 p-3">
          <dt className="text-xs uppercase text-muted-foreground">Allocated</dt>
          <dd className="mt-1 font-medium text-foreground">{allocatedQuantity.toFixed(3)}</dd>
        </div>
        <div className="rounded-lg border border-border bg-muted/30 p-3">
          <dt className="text-xs uppercase text-muted-foreground">Remaining</dt>
          <dd className="mt-1 font-medium text-foreground">{remainingQuantity.toFixed(3)}</dd>
        </div>
      </dl>

      {blockingMessages.length > 0 ? (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          {blockingMessages.map((message) => (
            <p key={message}>{message}</p>
          ))}
        </div>
      ) : null}

      {allocations.length === 0 ? (
        <div className="mt-4">
          <EmptyState title="No FEFO allocation yet." description="Add a product and a valid quantity to preview batch allocation." />
        </div>
      ) : (
        <div className="mt-4 overflow-auto rounded-xl border border-border">
          <table className="w-full text-left text-xs">
            <thead className="bg-muted uppercase text-muted-foreground">
              <tr>
                <th className="p-2">Batch</th>
                <th className="p-2">Expiry</th>
                <th className="p-2">Avail</th>
                <th className="p-2">Alloc</th>
                <th className="p-2">Sale rate</th>
                <th className="p-2">MRP</th>
                <th className="p-2">Gross</th>
                <th className="p-2">Discount</th>
                <th className="p-2">Taxable</th>
                <th className="p-2">Total</th>
              </tr>
            </thead>
            <tbody>
              {allocations.map((allocation) => (
                <tr key={allocation.batchId} className="border-t border-border align-top">
                  <td className="p-2">
                    <div className="font-medium text-foreground">{allocation.batchNumber}</div>
                    <div className="mt-1 text-[11px] text-muted-foreground">{allocation.expiryLabel}</div>
                  </td>
                  <td className="p-2 text-muted-foreground">{allocation.expiryDate}</td>
                  <td className="p-2 text-foreground">{allocation.availableQuantity.toFixed(3)}</td>
                  <td className="p-2 text-foreground">{allocation.allocatedQuantity.toFixed(3)}</td>
                  <td className="p-2 text-foreground">{allocation.saleRate?.toFixed(2) ?? "-"}</td>
                  <td className="p-2 text-foreground">{allocation.mrp?.toFixed(2) ?? "-"}</td>
                  <td className="p-2 text-foreground">{allocation.grossAmount.toFixed(2)}</td>
                  <td className="p-2 text-foreground">{allocation.discountAmount.toFixed(2)}</td>
                  <td className="p-2 text-foreground">{allocation.taxableAmount.toFixed(2)}</td>
                  <td className="p-2 font-medium text-foreground">{allocation.totalAmount.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

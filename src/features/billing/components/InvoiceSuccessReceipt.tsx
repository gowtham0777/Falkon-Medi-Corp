import { CheckCircle2 } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import type { SalesInvoicePostingReceipt } from "@/services/sales/types";

interface InvoiceSuccessReceiptProps {
  open: boolean;
  receipt: SalesInvoicePostingReceipt | null;
  onOpenChange: (open: boolean) => void;
  onNewInvoice: () => void;
  onViewDetails: () => void;
}

export function InvoiceSuccessReceipt({ open, receipt, onOpenChange, onNewInvoice, onViewDetails }: InvoiceSuccessReceiptProps) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Invoice posted successfully"
      description="The database has confirmed the final invoice."
      footer={
        <>
          <Button variant="secondary" onClick={onViewDetails}>
            View Invoice Details
          </Button>
          <Button variant="secondary" onClick={onNewInvoice}>
            New Invoice
          </Button>
        </>
      }
    >
      {receipt ? (
        <div className="space-y-4 text-sm">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <CheckCircle2 className="size-5 text-green-600" aria-hidden="true" />
                <p className="font-semibold text-foreground">{receipt.invoiceNumber}</p>
              </div>
              <p className="mt-1 text-muted-foreground">{receipt.customerName}</p>
            </div>
            <StatusBadge tone="success">{receipt.status}</StatusBadge>
          </div>

          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2">
            <dt className="text-muted-foreground">Invoice date</dt>
            <dd className="font-medium text-foreground">{receipt.invoiceDate}</dd>
            <dt className="text-muted-foreground">Item count</dt>
            <dd className="font-medium text-foreground">{receipt.itemCount}</dd>
            <dt className="text-muted-foreground">Taxable amount</dt>
            <dd className="font-medium text-foreground">{receipt.taxableAmount.toFixed(2)}</dd>
            <dt className="text-muted-foreground">CGST</dt>
            <dd className="font-medium text-foreground">{receipt.cgstAmount.toFixed(2)}</dd>
            <dt className="text-muted-foreground">SGST</dt>
            <dd className="font-medium text-foreground">{receipt.sgstAmount.toFixed(2)}</dd>
            <dt className="text-muted-foreground">IGST</dt>
            <dd className="font-medium text-foreground">{receipt.igstAmount.toFixed(2)}</dd>
            <dt className="text-muted-foreground">Grand total</dt>
            <dd className="font-semibold text-foreground">{receipt.totalAmount.toFixed(2)}</dd>
          </dl>

          <div className="rounded-xl border border-border bg-muted/30 p-3">
            <p className="text-xs uppercase text-muted-foreground">Final batches allocated</p>
            <ul className="mt-2 space-y-1 text-xs text-foreground">
              {receipt.lines.flatMap((line) =>
                line.allocations.map((allocation) => (
                  <li key={`${line.lineNumber}:${allocation.batchId}`}>
                    {line.productName} - {allocation.batchNumber} {allocation.quantity.toFixed(3)}
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}

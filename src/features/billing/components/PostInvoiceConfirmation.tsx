import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface PostInvoiceConfirmationProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerName: string;
  itemCount: number;
  totalQuantity: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  grandTotal: number;
  onConfirm: () => void;
}

export function PostInvoiceConfirmation({
  open,
  onOpenChange,
  customerName,
  itemCount,
  totalQuantity,
  taxableAmount,
  cgstAmount,
  sgstAmount,
  igstAmount,
  grandTotal,
  onConfirm
}: PostInvoiceConfirmationProps) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Post invoice?"
      description="Confirm the invoice preview before sending it to the database."
      footer={
        <>
          <StatusBadge tone="neutral">Posting locks stock and invoice data</StatusBadge>
          <div className="flex gap-3">
            <button
              type="button"
              className="rounded-md border border-border px-4 py-2 text-sm text-foreground"
              onClick={() => {
                onOpenChange(false);
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
              onClick={onConfirm}
            >
              Post Invoice
            </button>
          </div>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <div className="rounded-xl border border-border bg-muted/30 p-4">
          <p className="text-xs uppercase text-muted-foreground">Customer</p>
          <p className="mt-1 font-medium text-foreground">{customerName}</p>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <p className="text-xs uppercase text-muted-foreground">Item count</p>
            <p className="mt-1 font-medium text-foreground">{itemCount}</p>
          </div>
          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <p className="text-xs uppercase text-muted-foreground">Total quantity</p>
            <p className="mt-1 font-medium text-foreground">{totalQuantity.toFixed(3)}</p>
          </div>
        </div>

        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2">
          <dt className="text-muted-foreground">Taxable amount</dt>
          <dd className="font-medium text-foreground">{taxableAmount.toFixed(2)}</dd>
          <dt className="text-muted-foreground">CGST</dt>
          <dd className="font-medium text-foreground">{cgstAmount.toFixed(2)}</dd>
          <dt className="text-muted-foreground">SGST</dt>
          <dd className="font-medium text-foreground">{sgstAmount.toFixed(2)}</dd>
          <dt className="text-muted-foreground">IGST</dt>
          <dd className="font-medium text-foreground">{igstAmount.toFixed(2)}</dd>
          <dt className="text-muted-foreground">Grand total</dt>
          <dd className="font-semibold text-foreground">{grandTotal.toFixed(2)}</dd>
        </dl>
      </div>
    </Modal>
  );
}

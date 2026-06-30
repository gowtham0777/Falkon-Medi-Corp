import { useQueryClient } from "@tanstack/react-query";
import { Eye, Plus, ReceiptText, RotateCcw, Save, ShoppingCart, Warehouse } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Link, useNavigate } from "react-router-dom";

import { useAuth } from "@/app/auth/AuthContext";
import { useCompany } from "@/app/company/CompanyContext";
import { useToast } from "@/app/toast/ToastContext";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Drawer } from "@/components/ui/Drawer";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Textarea } from "@/components/ui/Textarea";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { billingKeys, inventoryKeys, purchaseKeys } from "@/lib/queryKeys";
import { useGstRates } from "@/features/gst-rates/hooks";
import { useProductStockSummary, useBatchInventory } from "@/features/inventory/hooks";
import { DataTable } from "@/shared/table/DataTable";
import type { ProductRecord } from "@/services/products/types";
import type { PurchaseDetailRecord } from "@/services/purchases/types";
import type { PurchaseStatus } from "@/services/supabase/database.types";
import type { BatchRow } from "@/services/supabase/database.types";

import {
  buildPurchaseIngestRequest,
  calculatePurchaseLinePreview,
  calculatePurchaseTotals,
  createPurchaseDraftRow,
  getPurchaseTaxMode,
  isBlankPurchaseRow,
  parsePurchaseNumber,
  normalizeSupplierSnapshot
} from "./calculations";
import { clearPurchaseDraft, loadPurchaseDraft, purchaseDraftStorageKey, savePurchaseDraft } from "./draftStorage";
import {
  useCompanyStateCode,
  useFinancialYears,
  usePostPurchase,
  useProductBatches,
  usePurchaseDetail,
  usePurchases,
  useSupplierSearch,
  useProductSearch
} from "./hooks";
import type {
  PurchaseDraft,
  PurchaseDraftRow,
  PurchaseGstRateRecord,
  PurchaseHistoryFilterState,
  PurchasePostingReceipt,
  PurchaseSupplierSnapshot,
  PurchaseWorkspaceTab
} from "./types";
import { validatePurchaseDraft } from "@/services/purchases/validation";

const PAGE_SIZE = 10;
const DEFAULT_LOOKUP_LIMIT = 12;

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function money(value: number): string {
  return new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}

function quantity(value: number): string {
  return new Intl.NumberFormat("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 3 }).format(value);
}

function formatDate(value: string | null | undefined): string {
  if (!value) {
    return "-";
  }

  return new Intl.DateTimeFormat("en-IN").format(new Date(`${value.slice(0, 10)}T00:00:00.000Z`));
}

function createEmptyDraft(companyId: string, financialYear = "", companyStateCode: string | null = null): PurchaseDraft {
  const row = createPurchaseDraftRow(crypto.randomUUID());
  return {
    companyId,
    supplierId: "",
    supplierSnapshot: null,
    supplierInvoiceNumber: "",
    supplierInvoiceDate: todayIso(),
    purchaseDate: todayIso(),
    financialYear,
    taxMode: "unknown",
    referenceNumber: "",
    postingKey: crypto.randomUUID(),
    taxModeSource: { companyStateCode, supplierStateCode: null },
    rows: [row],
    activeRowId: row.id
  };
}

function ensureTrailingBlank(rows: PurchaseDraftRow[]): PurchaseDraftRow[] {
  const compact = rows.filter((row, index) => !(isBlankPurchaseRow(row) && index !== rows.length - 1));
  const lastRow = compact.at(-1);
  const hasBlankTail = lastRow ? isBlankPurchaseRow(lastRow) : false;

  if (compact.length === 0) {
    return [createPurchaseDraftRow(crypto.randomUUID())];
  }

  return hasBlankTail ? compact : [...compact, createPurchaseDraftRow(crypto.randomUUID())];
}

function purchaseStatusTone(status: PurchaseStatus): "success" | "danger" | "neutral" {
  if (status === "posted") {
    return "success";
  }

  return status === "cancelled" ? "danger" : "neutral";
}

function safeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message.replace(/CONTEXT:[\s\S]*/i, "").trim();
  }

  return "Unable to post purchase.";
}

function buildSupplierSnapshot(record: { id: string; code: string; name: string; gstin: string | null; stateCode: string; address: string; phone: string | null }): PurchaseSupplierSnapshot {
  return {
    id: record.id,
    code: record.code,
    name: record.name,
    gstin: record.gstin ?? "",
    stateCode: record.stateCode,
    address: record.address,
    phone: record.phone ?? ""
  };
}

function PurchaseReceiptModal({
  receipt,
  open,
  onOpenChange,
  onNewPurchase,
  onViewPurchase,
  onViewInventory
}: {
  receipt: PurchasePostingReceipt | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNewPurchase: () => void;
  onViewPurchase: () => void;
  onViewInventory: () => void;
}) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Purchase posted"
      description={receipt ? `Purchase ${receipt.purchaseNumber} was posted successfully.` : "Purchase posted successfully."}
      footer={
        <>
          <Button variant="secondary" onClick={onNewPurchase}>
            New Purchase
          </Button>
          <Button variant="secondary" onClick={onViewPurchase}>
            <ReceiptText className="size-4" aria-hidden="true" />
            View Purchase
          </Button>
          <Button onClick={onViewInventory}>
            <Warehouse className="size-4" aria-hidden="true" />
            View Inventory
          </Button>
        </>
      }
    >
      {receipt ? (
        <div className="grid gap-2 text-sm text-muted-foreground">
          <p>Supplier invoice: {receipt.supplierInvoiceNumber}</p>
          <p>Supplier: {receipt.supplierName}</p>
          <p>Purchase date: {receipt.purchaseDate}</p>
          <p>Total items: {receipt.itemCount}</p>
          <p>Taxable amount: {money(receipt.taxableAmount)}</p>
          <p>CGST: {money(receipt.cgstAmount)}</p>
          <p>SGST: {money(receipt.sgstAmount)}</p>
          <p>IGST: {money(receipt.igstAmount)}</p>
          <p>Total purchase amount: {money(receipt.totalAmount)}</p>
        </div>
      ) : null}
    </Modal>
  );
}

function PurchaseSupplierLookup({
  draft,
  suppliers,
  supplierSearch,
  onSearchChange,
  onSelect,
  inputRef
}: {
  draft: PurchaseDraft;
  suppliers: ReturnType<typeof useSupplierSearch>["data"];
  supplierSearch: string;
  onSearchChange: (value: string) => void;
  onSelect: (supplier: PurchaseSupplierSnapshot) => void;
  inputRef: RefObject<HTMLInputElement | null>;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const items = suppliers?.items ?? [];

  useEffect(() => {
    setActiveIndex(0);
  }, [supplierSearch]);

  return (
    <div className="relative">
      <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Supplier</label>
      <Input
        ref={inputRef}
        value={supplierSearch}
        placeholder="Search supplier name, code, GSTIN, or phone"
        onFocus={() => { setOpen(true); }}
        onChange={(event) => {
          onSearchChange(event.target.value);
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (!open || items.length === 0) {
            return;
          }

          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActiveIndex((current) => Math.min(current + 1, items.length - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActiveIndex((current) => Math.max(current - 1, 0));
          } else if (event.key === "Enter") {
            event.preventDefault();
            const selected = items[activeIndex] ?? items[0];
            if (selected) {
              onSelect(buildSupplierSnapshot(selected));
              setOpen(false);
            }
          } else if (event.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {open ? (
        <div className="absolute left-0 top-full z-30 mt-1 max-h-72 w-full overflow-auto rounded-md border border-border bg-card shadow-2xl">
          {items.length > 0 ? (
            items.map((supplier, index) => (
              <button
                key={supplier.id}
                type="button"
                className={`block w-full border-b border-border px-3 py-2 text-left text-sm last:border-b-0 ${
                  index === activeIndex ? "bg-accent text-accent-foreground" : "hover:bg-muted"
                }`}
                onMouseEnter={() => { setActiveIndex(index); }}
                onClick={() => {
                  onSelect(buildSupplierSnapshot(supplier));
                  setOpen(false);
                }}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="font-medium">{supplier.name}</span>
                  <span className="text-xs opacity-80">{supplier.code}</span>
                </div>
                <div className="mt-1 text-xs opacity-80">
                  GSTIN {supplier.gstin ?? "-"} | State {supplier.stateCode} | {supplier.address} | {supplier.phone ?? "-"}
                </div>
              </button>
            ))
          ) : (
            <div className="px-3 py-2 text-sm text-muted-foreground">No active suppliers found.</div>
          )}
        </div>
      ) : null}
      <div className="mt-2 text-xs text-muted-foreground">{draft.supplierSnapshot ? `${draft.supplierSnapshot.name} selected` : "Start typing to find an active supplier."}</div>
    </div>
  );
}

function PurchaseRowEditor({
  row,
  index,
  gstRates,
  companyStateCode,
  supplierStateCode,
  onChange,
  onRemove,
  onSelectProduct,
  onSelectBatch,
  registerProductInput,
  batchCountMap
}: {
  row: PurchaseDraftRow;
  index: number;
  gstRates: PurchaseGstRateRecord[];
  companyStateCode: string | null;
  supplierStateCode: string | null;
  onChange: (rowId: string, patch: Partial<PurchaseDraftRow>) => void;
  onRemove: (rowId: string) => void;
  onSelectProduct: (rowId: string, product: ProductRecord) => void;
  onSelectBatch: (rowId: string, batch: BatchRow) => void;
  registerProductInput: (rowId: string, node: HTMLInputElement | null) => void;
  batchCountMap: Map<string, number>;
}) {
  const [productSearch, setProductSearch] = useState(row.productSnapshot);
  const [productOpen, setProductOpen] = useState(false);
  const [productIndex, setProductIndex] = useState(0);
  const [batchSearch, setBatchSearch] = useState(row.batchNumber);
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchIndex, setBatchIndex] = useState(0);
  const productQuery = useProductSearch(productSearch, DEFAULT_LOOKUP_LIMIT);
  const batchQuery = useProductBatches(row.productId || null);
  const batchOptions = (batchQuery.data ?? []).filter((batch) => !batchSearch.trim() || batch.batch_number.toLowerCase().includes(batchSearch.trim().toLowerCase()));
  const gstRate = gstRates.find((rate) => rate.id === row.gstRateId) ?? null;
  const taxMode = getPurchaseTaxMode(companyStateCode, supplierStateCode);
  const preview = calculatePurchaseLinePreview(row, gstRate, taxMode);
  const selectedBatch = batchOptions.find((batch) => batch.id === row.batchId) ?? null;
  const batchInventory = useBatchInventory(row.batchId);

  useEffect(() => {
    setProductSearch(row.productSnapshot);
  }, [row.productSnapshot]);

  useEffect(() => {
    setBatchSearch(row.batchNumber);
  }, [row.batchNumber]);

  const productItems = productQuery.data?.items ?? [];

  return (
    <tr className="border-t border-border align-top">
      <td className="p-2 text-xs text-muted-foreground">{index + 1}</td>
      <td className="p-2">
        <div className="relative">
          <Input
            ref={(node) => { registerProductInput(row.id, node); }}
            value={productSearch}
            placeholder="Search product"
            onFocus={() => { setProductOpen(true); }}
            onChange={(event) => {
              setProductSearch(event.target.value);
              setProductOpen(true);
            }}
            onKeyDown={(event) => {
              if (!productOpen || productItems.length === 0) {
                return;
              }

              if (event.key === "ArrowDown") {
                event.preventDefault();
                setProductIndex((current) => Math.min(current + 1, productItems.length - 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setProductIndex((current) => Math.max(current - 1, 0));
              } else if (event.key === "Enter") {
                event.preventDefault();
                const selected = productItems[productIndex] ?? productItems[0];
                if (selected) {
                  onSelectProduct(row.id, selected);
                  setProductOpen(false);
                }
              } else if (event.key === "Escape") {
                setProductOpen(false);
              }
            }}
          />
          {productOpen ? (
            <div className="absolute left-0 top-full z-20 mt-1 max-h-72 w-full overflow-auto rounded-md border border-border bg-card shadow-2xl">
              {productItems.length > 0 ? (
                productItems.map((product, indexOption) => {
                  return (
                    <button
                      key={product.id}
                      type="button"
                      className={`block w-full border-b border-border px-3 py-2 text-left text-sm last:border-b-0 ${
                        indexOption === productIndex ? "bg-accent text-accent-foreground" : "hover:bg-muted"
                      }`}
                      onMouseEnter={() => { setProductIndex(indexOption); }}
                      onClick={() => {
                        onSelectProduct(row.id, product);
                        setProductOpen(false);
                      }}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-medium">{product.name}</span>
                        <span className="text-xs opacity-80">{product.sku}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-2 text-xs opacity-80">
                        <span>{product.manufacturerName ?? "-"}</span>
                        <span>Pack {product.packSize ?? product.unit}</span>
                        <span>HSN {product.hsnCode}</span>
                        <span>GST {String(product.gstPercent)}%</span>
                        <span>Batches {batchCountMap.get(product.id) ?? 0}</span>
                      </div>
                    </button>
                  );
                })
              ) : (
                <div className="space-y-2 px-3 py-3 text-sm text-muted-foreground">
                  <p>No matching products found.</p>
                  <Button asChild variant="secondary" size="sm">
                    <Link to="/products">Open Products</Link>
                  </Button>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </td>
      <td className="p-2 text-xs text-muted-foreground">{row.manufacturerSnapshot || "-"}</td>
      <td className="p-2 text-xs text-muted-foreground">{row.packSnapshot || "-"}</td>
      <td className="p-2 text-xs text-muted-foreground">{row.hsnSnapshot || "-"}</td>
      <td className="p-2">
        <div className="relative">
          <Input
            value={batchSearch}
            placeholder="Batch number"
            onFocus={() => { setBatchOpen(true); }}
            onChange={(event) => {
              setBatchSearch(event.target.value);
              setBatchOpen(true);
              onChange(row.id, { batchNumber: event.target.value, batchId: null });
            }}
            onKeyDown={(event) => {
              if (!batchOpen || batchOptions.length === 0) {
                return;
              }

              if (event.key === "ArrowDown") {
                event.preventDefault();
                setBatchIndex((current) => Math.min(current + 1, batchOptions.length - 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setBatchIndex((current) => Math.max(current - 1, 0));
              } else if (event.key === "Enter") {
                event.preventDefault();
                const selected = batchOptions[batchIndex] ?? batchOptions[0];
                if (selected) {
                  onSelectBatch(row.id, selected);
                  setBatchOpen(false);
                }
              } else if (event.key === "Escape") {
                setBatchOpen(false);
              }
            }}
          />
          {batchOpen ? (
            <div className="absolute left-0 top-full z-20 mt-1 max-h-72 w-full overflow-auto rounded-md border border-border bg-card shadow-2xl">
              {batchOptions.length > 0 ? (
                batchOptions.map((batch, indexOption) => (
                  <button
                    key={batch.id}
                    type="button"
                    className={`block w-full border-b border-border px-3 py-2 text-left text-sm last:border-b-0 ${
                      indexOption === batchIndex ? "bg-accent text-accent-foreground" : "hover:bg-muted"
                    }`}
                    onMouseEnter={() => { setBatchIndex(indexOption); }}
                    onClick={() => {
                      onSelectBatch(row.id, batch);
                      setBatchOpen(false);
                    }}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-medium">{batch.batch_number}</span>
                      <span className="text-xs opacity-80">{batch.status}</span>
                    </div>
                    <div className="mt-1 text-xs opacity-80">
                      Exp {batch.expiry_date} | Mfg {batch.manufacturing_date ?? "-"}
                    </div>
                  </button>
                ))
              ) : (
                <div className="px-3 py-2 text-sm text-muted-foreground">New batch will be created on posting.</div>
              )}
            </div>
          ) : null}
        </div>
        <div className="mt-1 text-[11px] text-muted-foreground">
          {selectedBatch ? `Existing batch selected: ${selectedBatch.batch_number}` : "Type a new batch number or choose an existing one."}
          {batchInventory.data ? ` | Current stock ${quantity(batchInventory.data.quantityOnHand)} | Price ${batchInventory.data.sellingRate !== null ? money(batchInventory.data.sellingRate) : "-"}` : ""}
        </div>
      </td>
      <td className="p-2">
        <Input
          type="date"
          value={row.manufacturingDate}
          onChange={(event) => { onChange(row.id, { manufacturingDate: event.target.value }); }}
        />
      </td>
      <td className="p-2">
        <Input type="date" value={row.expiryDate} onChange={(event) => { onChange(row.id, { expiryDate: event.target.value }); }} />
      </td>
      <td className="p-2">
        <Input type="number" min="0.001" step="0.001" value={row.quantity} onChange={(event) => { onChange(row.id, { quantity: event.target.value }); }} />
      </td>
      <td className="p-2">
        <Input type="number" min="0" step="0.001" value={row.freeQuantity} onChange={(event) => { onChange(row.id, { freeQuantity: event.target.value }); }} />
      </td>
      <td className="p-2">
        <Input type="number" min="0" step="0.01" value={row.purchaseRate} onChange={(event) => { onChange(row.id, { purchaseRate: event.target.value }); }} />
      </td>
      <td className="p-2">
        <Input type="number" min="0" step="0.01" value={row.saleRate} onChange={(event) => { onChange(row.id, { saleRate: event.target.value }); }} />
      </td>
      <td className="p-2">
        <Input type="number" min="0" step="0.01" value={row.mrp} onChange={(event) => { onChange(row.id, { mrp: event.target.value }); }} />
      </td>
      <td className="p-2">
        <Input type="number" min="0" step="0.01" value={row.discountAmount} onChange={(event) => { onChange(row.id, { discountAmount: event.target.value }); }} />
      </td>
      <td className="p-2">
        <select
          className="erp-focus-ring h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground"
          value={row.gstRateId}
          onChange={(event) => { onChange(row.id, { gstRateId: event.target.value }); }}
        >
          <option value="">Select GST rate</option>
          {gstRates.map((rate) => (
            <option key={rate.id} value={rate.id}>
              {rate.name} ({String(rate.ratePercent)}%)
            </option>
          ))}
        </select>
      </td>
      <td className="p-2 text-right text-sm">{money(preview.totalAmount)}</td>
      <td className="p-2 text-right">
        <Button variant="ghost" size="sm" disabled={isBlankPurchaseRow(row)} onClick={() => { onRemove(row.id); }}>
          Remove
        </Button>
      </td>
    </tr>
  );
}

function PurchaseDetails({ purchase }: { purchase: PurchaseDetailRecord }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div><span className="text-muted-foreground">Purchase No.</span><div className="font-medium">{purchase.purchaseNumber}</div></div>
        <div><span className="text-muted-foreground">Supplier Invoice</span><div className="font-medium">{purchase.supplierInvoiceNumber}</div></div>
        <div><span className="text-muted-foreground">Supplier</span><div className="font-medium">{purchase.supplierName}</div></div>
        <div><span className="text-muted-foreground">Invoice Date</span><div className="font-medium">{formatDate(purchase.supplierInvoiceDate)}</div></div>
        <div><span className="text-muted-foreground">Financial Year</span><div className="font-medium">{purchase.financialYear}</div></div>
        <div><span className="text-muted-foreground">Status</span><div className="font-medium"><StatusBadge tone={purchaseStatusTone(purchase.status)}>{purchase.status}</StatusBadge></div></div>
      </div>
      <div className="overflow-auto rounded-md border border-border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted text-xs uppercase text-muted-foreground">
            <tr>
              <th className="p-2">Product</th>
              <th className="p-2">Manufacturer</th>
              <th className="p-2">Batch</th>
              <th className="p-2">Expiry</th>
              <th className="p-2">Qty</th>
              <th className="p-2">Free</th>
              <th className="p-2">Purchase</th>
              <th className="p-2">Sale</th>
              <th className="p-2">MRP</th>
              <th className="p-2">GST</th>
            </tr>
          </thead>
          <tbody>
            {purchase.items.map((item) => (
              <tr key={item.id} className="border-t border-border">
                <td className="p-2">{item.productName}</td>
                <td className="p-2">{item.manufacturerName ?? "-"}</td>
                <td className="p-2">{item.batchNumber}</td>
                <td className="p-2">{formatDate(item.expiryDate)}</td>
                <td className="p-2">{quantity(item.quantity)}</td>
                <td className="p-2">{quantity(item.freeQuantity)}</td>
                <td className="p-2">{money(item.purchaseRate)}</td>
                <td className="p-2">{money(item.saleRate ?? 0)}</td>
                <td className="p-2">{money(item.mrp ?? 0)}</td>
                <td className="p-2">{String(item.gstPercent)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
        <div><span className="text-muted-foreground">Subtotal</span><div className="font-medium">{money(purchase.subtotalAmount)}</div></div>
        <div><span className="text-muted-foreground">Discount</span><div className="font-medium">{money(purchase.discountAmount)}</div></div>
        <div><span className="text-muted-foreground">Taxable</span><div className="font-medium">{money(purchase.taxableAmount)}</div></div>
        <div><span className="text-muted-foreground">CGST</span><div className="font-medium">{money(purchase.cgstAmount)}</div></div>
        <div><span className="text-muted-foreground">SGST</span><div className="font-medium">{money(purchase.sgstAmount)}</div></div>
        <div><span className="text-muted-foreground">IGST</span><div className="font-medium">{money(purchase.igstAmount)}</div></div>
        <div><span className="text-muted-foreground">Round Off</span><div className="font-medium">{money(purchase.roundOffAmount)}</div></div>
        <div><span className="text-muted-foreground">Total</span><div className="font-medium">{money(purchase.totalAmount)}</div></div>
      </div>
    </div>
  );
}

function PurchaseHistoryPanel({
  historyFilters,
  setHistoryFilters,
  purchases,
  onView
}: {
  historyFilters: PurchaseHistoryFilterState;
  setHistoryFilters: (value: PurchaseHistoryFilterState) => void;
  purchases: ReturnType<typeof usePurchases>;
  onView: (purchaseId: string) => void;
}) {
  const hasFilters =
    historyFilters.supplierInvoiceNumber.trim().length > 0 ||
    historyFilters.purchaseNumber.trim().length > 0 ||
    historyFilters.supplierName.trim().length > 0 ||
    historyFilters.fromDate.length > 0 ||
    historyFilters.toDate.length > 0 ||
    historyFilters.status !== "all";

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Input
          value={historyFilters.supplierInvoiceNumber}
          placeholder="Search invoice / purchase / supplier"
          onChange={(event) => { setHistoryFilters({ ...historyFilters, supplierInvoiceNumber: event.target.value }); }}
        />
        <Input value={historyFilters.purchaseNumber} placeholder="Purchase number" onChange={(event) => { setHistoryFilters({ ...historyFilters, purchaseNumber: event.target.value }); }} />
        <Input value={historyFilters.supplierName} placeholder="Supplier name" onChange={(event) => { setHistoryFilters({ ...historyFilters, supplierName: event.target.value }); }} />
        <Input type="date" value={historyFilters.fromDate} onChange={(event) => { setHistoryFilters({ ...historyFilters, fromDate: event.target.value }); }} />
        <Input type="date" value={historyFilters.toDate} onChange={(event) => { setHistoryFilters({ ...historyFilters, toDate: event.target.value }); }} />
        <select
          className="erp-focus-ring h-10 rounded-md border border-input bg-card px-3 text-sm text-foreground"
          value={historyFilters.status}
          onChange={(event) => { setHistoryFilters({ ...historyFilters, status: event.target.value as PurchaseHistoryFilterState["status"] }); }}
        >
          <option value="all">All statuses</option>
          <option value="posted">Posted</option>
          <option value="cancelled">Cancelled</option>
          <option value="draft">Draft</option>
        </select>
      </div>
      <div className="flex items-center justify-between">
        <div className="text-xs text-muted-foreground">Compact purchase history for the selected company.</div>
        {hasFilters ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              { setHistoryFilters({
                supplierInvoiceNumber: "",
                purchaseNumber: "",
                supplierName: "",
                fromDate: "",
                toDate: "",
                status: "all"
              }); }
            }
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            Clear
          </Button>
        ) : null}
      </div>
      <DataTable
        data={purchases.data?.items ?? []}
        columns={[
          { accessorKey: "purchaseNumber", header: "Purchase No.", cell: ({ row }) => <span className="font-medium">{row.original.purchaseNumber}</span> },
          { accessorKey: "supplierInvoiceNumber", header: "Supplier Invoice" },
          { accessorKey: "supplierName", header: "Supplier" },
          { accessorKey: "supplierInvoiceDate", header: "Invoice Date", cell: ({ row }) => formatDate(row.original.supplierInvoiceDate) },
          { accessorKey: "taxableAmount", header: "Taxable", cell: ({ row }) => money(row.original.taxableAmount) },
          { accessorKey: "cgstAmount", header: "CGST", cell: ({ row }) => money(row.original.cgstAmount) },
          { accessorKey: "sgstAmount", header: "SGST", cell: ({ row }) => money(row.original.sgstAmount) },
          { accessorKey: "igstAmount", header: "IGST", cell: ({ row }) => money(row.original.igstAmount) },
          { accessorKey: "totalAmount", header: "Total", cell: ({ row }) => money(row.original.totalAmount) },
          { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge tone={purchaseStatusTone(row.original.status)}>{row.original.status}</StatusBadge> },
          {
            id: "actions",
            header: "View",
            cell: ({ row }) => (
              <Button variant="ghost" size="sm" onClick={() => { onView(row.original.id); }}>
                <Eye className="size-4" aria-hidden="true" />
                View
              </Button>
            )
          }
        ]}
        getRowId={(row) => row.id}
        searchValue=""
        onSearchValueChange={() => undefined}
        searchPlaceholder="Search purchases"
        loading={purchases.isPending}
        loadingLabel="Loading purchases"
        emptyMessage={hasFilters ? "No purchases match the current filters." : "No purchases posted yet."}
        errorMessage={purchases.error instanceof Error ? purchases.error.message : null}
        onRetry={() => {
          void purchases.refetch();
        }}
        pageIndex={0}
        pageCount={1}
        canPreviousPage={false}
        canNextPage={false}
        onPreviousPage={() => undefined}
        onNextPage={() => undefined}
        totalLabel={`${String(purchases.data?.total ?? 0)} purchase${purchases.data?.total === 1 ? "" : "s"}`}
        toolbar={null}
      />
    </div>
  );
}

export function PurchaseEditorPage() {
  const { currentCompanyId } = useCompany();
  const { appUser } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<PurchaseWorkspaceTab>("new");
  const [historyPageIndex, setHistoryPageIndex] = useState(0);
  const [historyFilters, setHistoryFilters] = useState<PurchaseHistoryFilterState>({
    supplierInvoiceNumber: "",
    purchaseNumber: "",
    supplierName: "",
    fromDate: "",
    toDate: "",
    status: "all"
  });
  const [supplierSearch, setSupplierSearch] = useState("");
  const debouncedSupplierSearch = useDebouncedValue(supplierSearch, 200);
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const [successOpen, setSuccessOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [selectedPurchaseId, setSelectedPurchaseId] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PurchasePostingReceipt | null>(null);
  const [draft, setDraft] = useState<PurchaseDraft>(() => createEmptyDraft(currentCompanyId ?? "", "", null));
  const supplierInputRefs = useRef<HTMLInputElement | null>(null);
  const productInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const financialYears = useFinancialYears();
  const currentFinancialYear = financialYears.data?.find((year) => year.isCurrent && !year.isClosed) ?? financialYears.data?.find((year) => !year.isClosed) ?? null;
  const companyState = useCompanyStateCode();
  const suppliers = useSupplierSearch(debouncedSupplierSearch, DEFAULT_LOOKUP_LIMIT);
  const productSummary = useProductStockSummary({ search: "", limit: 500, offset: 0 });
  const gstRatesQuery = useGstRates({ search: "", isActive: true, limit: DEFAULT_LOOKUP_LIMIT, offset: 0 });
  const gstRates = useMemo(() => gstRatesQuery.data?.items ?? [], [gstRatesQuery.data?.items]);
  const gstRateMap = useMemo(() => new Map(gstRates.map((rate) => [rate.id, rate])), [gstRates]);
  const batchCountMap = useMemo(
    () => new Map((productSummary.data?.items ?? []).map((item) => [item.productId, item.activeBatchCount])),
    [productSummary.data?.items]
  );
  const purchaseListSearch = [historyFilters.supplierInvoiceNumber, historyFilters.purchaseNumber, historyFilters.supplierName].find((value) => value.trim().length > 0) ?? "";
  const purchases = usePurchases({
    search: purchaseListSearch,
    status: historyFilters.status === "all" ? undefined : historyFilters.status,
    fromDate: historyFilters.fromDate || undefined,
    toDate: historyFilters.toDate || undefined,
    limit: PAGE_SIZE,
    offset: historyPageIndex * PAGE_SIZE
  });
  const postPurchase = usePostPurchase();
  const detail = usePurchaseDetail(selectedPurchaseId, detailsOpen);
  const supplierSnapshot = draft.supplierSnapshot;
  const taxMode = getPurchaseTaxMode(companyState.data ?? null, supplierSnapshot?.stateCode ?? null);
  const rows = useMemo(() => ensureTrailingBlank(draft.rows), [draft.rows]);
  const totals = useMemo(() => calculatePurchaseTotals(rows.filter((row) => !isBlankPurchaseRow(row)), gstRateMap, taxMode), [gstRateMap, rows, taxMode]);
  const validationErrors = useMemo(
    () =>
      validatePurchaseDraft({
        supplier: supplierSnapshot ? { status: "active" } : null,
        supplierInvoiceNumber: draft.supplierInvoiceNumber,
        supplierInvoiceDate: draft.supplierInvoiceDate,
        financialYear: currentFinancialYear ? { yearCode: currentFinancialYear.yearCode, startsOn: currentFinancialYear.startsOn, endsOn: currentFinancialYear.endsOn, isClosed: currentFinancialYear.isClosed } : null,
        lines: rows
          .filter((row) => !isBlankPurchaseRow(row))
          .map((row) => ({
            product: row.productId ? { id: row.productId, requiresBatch: true, status: "active" as const } : null,
            gstRate: row.gstRateId ? { id: row.gstRateId, ratePercent: gstRateMap.get(row.gstRateId)?.ratePercent ?? 0 } : null,
            batchNumber: row.batchNumber,
            manufacturingDate: row.manufacturingDate,
            expiryDate: row.expiryDate,
            quantity: parsePurchaseNumber(row.quantity),
            freeQuantity: parsePurchaseNumber(row.freeQuantity),
            purchaseRate: parsePurchaseNumber(row.purchaseRate),
            saleRate: parsePurchaseNumber(row.saleRate),
            mrp: parsePurchaseNumber(row.mrp),
            discountAmount: parsePurchaseNumber(row.discountAmount)
          }))
      }),
    [currentFinancialYear, draft.supplierInvoiceDate, draft.supplierInvoiceNumber, gstRateMap, rows, supplierSnapshot]
  );
  const draftStorageKey = appUser && currentCompanyId ? purchaseDraftStorageKey(appUser.id, currentCompanyId) : null;
  const postingLocked = postPurchase.isPending || confirmationOpen || successOpen;

  useEffect(() => {
    setDraft((current) =>
      current.taxMode === taxMode &&
      current.taxModeSource.companyStateCode === (companyState.data ?? null) &&
      current.taxModeSource.supplierStateCode === (supplierSnapshot?.stateCode ?? null)
        ? current
        : {
            ...current,
            taxMode,
            taxModeSource: { companyStateCode: companyState.data ?? null, supplierStateCode: supplierSnapshot?.stateCode ?? null }
          }
    );
  }, [companyState.data, supplierSnapshot?.stateCode, taxMode]);

  useEffect(() => {
    if (successOpen && detail.data && detail.data.id === selectedPurchaseId) {
      setReceipt({
        purchaseId: detail.data.id,
        purchaseNumber: detail.data.purchaseNumber,
        supplierInvoiceNumber: detail.data.supplierInvoiceNumber,
        supplierName: detail.data.supplierName,
        purchaseDate: detail.data.supplierInvoiceDate,
        itemCount: detail.data.itemCount,
        taxableAmount: detail.data.taxableAmount,
        cgstAmount: detail.data.cgstAmount,
        sgstAmount: detail.data.sgstAmount,
        igstAmount: detail.data.igstAmount,
        totalAmount: detail.data.totalAmount
      });
    }
  }, [detail.data, selectedPurchaseId, successOpen]);

  useEffect(() => {
    if (!currentCompanyId) {
      return;
    }

    const key = draftStorageKey;
    if (!key || typeof window === "undefined") {
      setDraft(createEmptyDraft(currentCompanyId, currentFinancialYear?.yearCode ?? "", companyState.data ?? null));
      return;
    }

    const restored = loadPurchaseDraft(window.localStorage, key);
    if (restored?.companyId === currentCompanyId) {
      setDraft({
        ...restored,
        rows: ensureTrailingBlank(restored.rows)
      });
    } else {
      setDraft(createEmptyDraft(currentCompanyId, currentFinancialYear?.yearCode ?? "", companyState.data ?? null));
    }
  }, [companyState.data, currentCompanyId, currentFinancialYear?.yearCode, draftStorageKey]);

  useEffect(() => {
    if (!draftStorageKey || typeof window === "undefined") {
      return;
    }

    savePurchaseDraft(window.localStorage, draftStorageKey, {
      ...draft,
      rows: ensureTrailingBlank(draft.rows)
    });
  }, [draft, draftStorageKey]);

  useEffect(() => {
    if (currentFinancialYear && !draft.financialYear) {
      setDraft((current) => ({ ...current, financialYear: currentFinancialYear.yearCode }));
    }
  }, [currentFinancialYear, draft.financialYear]);

  useEffect(() => {
    if (!currentCompanyId) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "F2") {
        event.preventDefault();
        supplierInputRefs.current?.focus();
      }

      if (event.key === "F4") {
        event.preventDefault();
        const targetRow = rows.find((row) => !row.productId) ?? rows[0];
        if (targetRow) {
          productInputRefs.current[targetRow.id]?.focus();
        }
      }

      if (event.ctrlKey && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (draftStorageKey && typeof window !== "undefined") {
          savePurchaseDraft(window.localStorage, draftStorageKey, draft);
          showToast({ title: "Draft saved", description: "The local purchase draft was saved.", tone: "success" });
        }
      }

      if (event.ctrlKey && event.key === "Enter") {
        event.preventDefault();
        if (validationErrors.length === 0 && rows.some((row) => !isBlankPurchaseRow(row))) {
          setConfirmationOpen(true);
        }
      }

      if (event.key === "Escape") {
        setConfirmationOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => { window.removeEventListener("keydown", onKeyDown); };
  }, [currentCompanyId, draft, draftStorageKey, rows, showToast, validationErrors.length]);

  useEffect(() => {
    if (suppliers.error instanceof Error) {
      showToast({ title: "Supplier lookup failed", description: suppliers.error.message, tone: "danger" });
    }
  }, [showToast, suppliers.error]);

  useEffect(() => {
    if (productSummary.error instanceof Error) {
      showToast({ title: "Product lookup failed", description: productSummary.error.message, tone: "danger" });
    }
  }, [productSummary.error, showToast]);

  const updateRow = (rowId: string, patch: Partial<PurchaseDraftRow>) => {
    setDraft((current) => ({
      ...current,
      rows: ensureTrailingBlank(current.rows.map((row) => (row.id === rowId ? { ...row, ...patch } : row)))
    }));
  };

  const removeRow = (rowId: string) => {
    setDraft((current) => ({
      ...current,
      rows: ensureTrailingBlank(current.rows.filter((row) => row.id !== rowId))
    }));
  };

  const selectSupplier = (supplier: PurchaseSupplierSnapshot) => {
    setDraft((current) => {
      const nextTaxMode = getPurchaseTaxMode(companyState.data ?? null, supplier.stateCode);
      return {
        ...current,
        supplierId: supplier.id,
        supplierSnapshot: normalizeSupplierSnapshot(supplier),
        taxMode: nextTaxMode,
        taxModeSource: { companyStateCode: companyState.data ?? null, supplierStateCode: supplier.stateCode }
      };
    });
    setSupplierSearch(supplier.name);
  };

  const selectProduct = (rowId: string, product: ProductRecord) => {
    updateRow(rowId, {
      productId: product.id,
      productSnapshot: product.name,
      manufacturerSnapshot: product.manufacturerName ?? "",
      packSnapshot: `${product.unit}${product.packSize ? ` / ${product.packSize}` : ""}`,
      hsnSnapshot: product.hsnCode,
      gstRateId: product.defaultGstRateId,
      batchId: null
    });
  };

  const selectBatch = (rowId: string, batch: BatchRow) => {
    updateRow(rowId, {
      batchId: batch.id,
      batchNumber: batch.batch_number,
      manufacturingDate: batch.manufacturing_date ?? "",
      expiryDate: batch.expiry_date
    });
  };

  const syncRowRef = (rowId: string, node: HTMLInputElement | null) => {
    productInputRefs.current[rowId] = node;
  };

  const submitPurchase = async () => {
    if (!appUser) {
      showToast({ title: "Session expired", description: "Sign in again before posting a purchase.", tone: "danger" });
      return;
    }

    if (!currentCompanyId) {
      return;
    }

    const lineItems = rows
      .filter((row) => !isBlankPurchaseRow(row))
      .map((row) => ({
        productId: row.productId,
        batchNumber: row.batchNumber.trim(),
        manufacturingDate: row.manufacturingDate || null,
        expiryDate: row.expiryDate,
        quantity: parsePurchaseNumber(row.quantity),
        freeQuantity: parsePurchaseNumber(row.freeQuantity),
        purchaseRate: parsePurchaseNumber(row.purchaseRate),
        saleRate: parsePurchaseNumber(row.saleRate),
        mrp: parsePurchaseNumber(row.mrp),
        discountAmount: parsePurchaseNumber(row.discountAmount),
        gstRateId: row.gstRateId
      }));

    try {
      const result = await postPurchase.mutateAsync(
        buildPurchaseIngestRequest({
          draft,
          companyId: currentCompanyId,
          createdBy: appUser.id,
          items: lineItems
        })
      );

      const postedReceipt: PurchasePostingReceipt = {
        purchaseId: result.purchaseId,
        purchaseNumber: "posted",
        supplierInvoiceNumber: draft.supplierInvoiceNumber,
        supplierName: draft.supplierSnapshot?.name ?? "",
        purchaseDate: draft.supplierInvoiceDate,
        itemCount: lineItems.length,
        taxableAmount: totals.taxableAmount,
        cgstAmount: totals.cgstAmount,
        sgstAmount: totals.sgstAmount,
        igstAmount: totals.igstAmount,
        totalAmount: totals.totalAmount
      };

      setReceipt(postedReceipt);
      setSelectedPurchaseId(result.purchaseId);
      setSuccessOpen(true);
      setConfirmationOpen(false);
      setDetailsOpen(true);
      clearPurchaseDraft(window.localStorage, draftStorageKey ?? "");
      setDraft(createEmptyDraft(currentCompanyId, currentFinancialYear?.yearCode ?? "", companyState.data ?? null));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: purchaseKeys.all(currentCompanyId) }),
        queryClient.invalidateQueries({ queryKey: inventoryKeys.all(currentCompanyId) }),
        queryClient.invalidateQueries({ queryKey: billingKeys.all(currentCompanyId) })
      ]);
      showToast({ title: "Purchase posted", description: `Purchase ${result.purchaseId} was received successfully.`, tone: "success" });
    } catch (error) {
      showToast({ title: "Unable to post purchase", description: safeError(error), tone: "danger" });
    }
  };

  const openNewPurchase = () => {
    setActiveTab("new");
  };

  const currentRows = rows;

  if (!currentCompanyId) {
    return (
      <div className="space-y-6">
        <PageHeader title="Purchases" description="Receive supplier purchases into batches for billing." />
        <p className="text-sm text-muted-foreground">No company selected.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchases"
        description="Compact purchase entry for supplier invoices and batch receiving."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant={activeTab === "new" ? "primary" : "secondary"} onClick={() => { setActiveTab("new"); }}>
              <ShoppingCart className="size-4" aria-hidden="true" />
              New Purchase
            </Button>
            <Button variant={activeTab === "history" ? "primary" : "secondary"} onClick={() => { setActiveTab("history"); }}>
              <ReceiptText className="size-4" aria-hidden="true" />
              Purchase History
            </Button>
            <Button onClick={openNewPurchase}>
              <Plus className="size-4" aria-hidden="true" />
              Start Entry
            </Button>
          </div>
        }
      />

      {activeTab === "new" ? (
        <div className="space-y-4">
          <div className="grid gap-3 rounded-md border border-border bg-card p-4 lg:grid-cols-3">
            <PurchaseSupplierLookup
              draft={draft}
              suppliers={suppliers.data}
              supplierSearch={supplierSearch}
              onSearchChange={setSupplierSearch}
              onSelect={selectSupplier}
              inputRef={supplierInputRefs}
            />
            <div className="space-y-1">
              <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Supplier invoice number</label>
              <Input value={draft.supplierInvoiceNumber} onChange={(event) => { setDraft((current) => ({ ...current, supplierInvoiceNumber: event.target.value })); }} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Supplier invoice date</label>
              <Input type="date" value={draft.supplierInvoiceDate} onChange={(event) => { setDraft((current) => ({ ...current, supplierInvoiceDate: event.target.value })); }} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Purchase date</label>
              <Input type="date" value={draft.purchaseDate} onChange={(event) => { setDraft((current) => ({ ...current, purchaseDate: event.target.value })); }} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Financial year</label>
              <select
                className="erp-focus-ring h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground"
                value={draft.financialYear}
                onChange={(event) => { setDraft((current) => ({ ...current, financialYear: event.target.value })); }}
              >
                <option value="">Select FY</option>
                {(financialYears.data ?? []).map((year) => (
                  <option key={year.id} value={year.yearCode} disabled={year.isClosed}>
                    {year.yearCode}
                    {year.isClosed ? " closed" : ""}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Reference number</label>
              <Input value={draft.referenceNumber} onChange={(event) => { setDraft((current) => ({ ...current, referenceNumber: event.target.value })); }} />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Tax mode</label>
              <div className="h-10 rounded-md border border-border bg-muted px-3 py-2 text-sm">
                <StatusBadge tone={taxMode === "intra-state" ? "success" : taxMode === "inter-state" ? "warning" : "neutral"}>
                  {taxMode === "unknown" ? "Unknown" : taxMode === "intra-state" ? "Intra-state" : "Inter-state"}
                </StatusBadge>
              </div>
            </div>
          </div>

          {draft.supplierSnapshot ? (
            <div className="grid gap-3 rounded-md border border-border bg-card p-4 lg:grid-cols-3">
              <Input value={draft.supplierSnapshot.code} onChange={(event) => { setDraft((current) => ({ ...current, supplierSnapshot: current.supplierSnapshot ? { ...current.supplierSnapshot, code: event.target.value } : current.supplierSnapshot })); }} />
              <Input value={draft.supplierSnapshot.name} onChange={(event) => { setDraft((current) => ({ ...current, supplierSnapshot: current.supplierSnapshot ? { ...current.supplierSnapshot, name: event.target.value } : current.supplierSnapshot })); }} />
              <Input value={draft.supplierSnapshot.gstin} onChange={(event) => { setDraft((current) => ({ ...current, supplierSnapshot: current.supplierSnapshot ? { ...current.supplierSnapshot, gstin: event.target.value } : current.supplierSnapshot })); }} />
              <Input value={draft.supplierSnapshot.stateCode} onChange={(event) => { setDraft((current) => ({ ...current, supplierSnapshot: current.supplierSnapshot ? { ...current.supplierSnapshot, stateCode: event.target.value } : current.supplierSnapshot })); }} />
              <Input value={draft.supplierSnapshot.phone} onChange={(event) => { setDraft((current) => ({ ...current, supplierSnapshot: current.supplierSnapshot ? { ...current.supplierSnapshot, phone: event.target.value } : current.supplierSnapshot })); }} />
              <Textarea value={draft.supplierSnapshot.address} onChange={(event) => { setDraft((current) => ({ ...current, supplierSnapshot: current.supplierSnapshot ? { ...current.supplierSnapshot, address: event.target.value } : current.supplierSnapshot })); }} />
            </div>
          ) : null}

          <div className="overflow-auto rounded-md border border-border bg-card">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="w-12 p-2">S.No</th>
                  <th className="min-w-64 p-2">Product</th>
                  <th className="min-w-40 p-2">Manufacturer</th>
                  <th className="min-w-28 p-2">Pack</th>
                  <th className="min-w-28 p-2">HSN</th>
                  <th className="min-w-40 p-2">Batch Number</th>
                  <th className="min-w-32 p-2">Expiry</th>
                  <th className="min-w-24 p-2">Qty</th>
                  <th className="min-w-24 p-2">Free Qty</th>
                  <th className="min-w-28 p-2">Purchase</th>
                  <th className="min-w-28 p-2">Sale</th>
                  <th className="min-w-28 p-2">MRP</th>
                  <th className="min-w-24 p-2">Discount</th>
                  <th className="min-w-32 p-2">GST</th>
                  <th className="min-w-28 p-2">Line Total</th>
                  <th className="w-20 p-2">Remove</th>
                </tr>
              </thead>
              <tbody>
                {currentRows.map((row, index) => (
                  <PurchaseRowEditor
                    key={row.id}
                    row={row}
                    index={index}
                    gstRates={gstRates}
                    companyStateCode={companyState.data ?? null}
                    supplierStateCode={draft.supplierSnapshot?.stateCode ?? null}
                    onChange={updateRow}
                    onRemove={removeRow}
                    onSelectProduct={selectProduct}
                    onSelectBatch={selectBatch}
                    registerProductInput={syncRowRef}
                    batchCountMap={batchCountMap}
                  />
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid gap-3 rounded-md border border-border bg-card p-4 md:grid-cols-5 xl:grid-cols-10">
            <div><div className="text-xs text-muted-foreground">Items</div><div className="font-medium">{totals.itemCount}</div></div>
            <div><div className="text-xs text-muted-foreground">Purchase Qty</div><div className="font-medium">{quantity(totals.quantityTotal)}</div></div>
            <div><div className="text-xs text-muted-foreground">Free Qty</div><div className="font-medium">{quantity(totals.freeQuantityTotal)}</div></div>
            <div><div className="text-xs text-muted-foreground">Goods Value</div><div className="font-medium">{money(totals.grossAmount)}</div></div>
            <div><div className="text-xs text-muted-foreground">Discount</div><div className="font-medium">{money(totals.discountAmount)}</div></div>
            <div><div className="text-xs text-muted-foreground">Taxable</div><div className="font-medium">{money(totals.taxableAmount)}</div></div>
            <div><div className="text-xs text-muted-foreground">CGST</div><div className="font-medium">{money(totals.cgstAmount)}</div></div>
            <div><div className="text-xs text-muted-foreground">SGST</div><div className="font-medium">{money(totals.sgstAmount)}</div></div>
            <div><div className="text-xs text-muted-foreground">IGST</div><div className="font-medium">{money(totals.igstAmount)}</div></div>
            <div><div className="text-xs text-muted-foreground">Total</div><div className="font-medium">{money(totals.totalAmount)}</div></div>
          </div>

          {validationErrors.length > 0 ? (
            <div className="rounded-md border border-danger bg-card p-4 text-sm text-danger">
              {validationErrors.slice(0, 6).map((error) => (
                <p key={error}>{error}</p>
              ))}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-muted-foreground">F2 supplier, F4 product, Ctrl+S save draft, Ctrl+Enter post.</div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => { setDraft(createEmptyDraft(currentCompanyId, currentFinancialYear?.yearCode ?? "", companyState.data ?? null)); }}>
                <RotateCcw className="size-4" aria-hidden="true" />
                Reset
              </Button>
              <Button variant="secondary" onClick={() => {
                if (draftStorageKey && typeof window !== "undefined") {
                  savePurchaseDraft(window.localStorage, draftStorageKey, draft);
                  showToast({ title: "Draft saved", description: "The local purchase draft was saved.", tone: "success" });
                }
              }}>
                <Save className="size-4" aria-hidden="true" />
                Save Draft
              </Button>
              <Button onClick={() => { setConfirmationOpen(true); }} disabled={validationErrors.length > 0 || postingLocked}>
                Post Purchase
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <PurchaseHistoryPanel
          historyFilters={historyFilters}
          setHistoryFilters={(value) => {
            setHistoryFilters(value);
            setHistoryPageIndex(0);
          }}
          purchases={purchases}
          onView={(purchaseId) => {
            setSelectedPurchaseId(purchaseId);
            setDetailsOpen(true);
          }}
        />
      )}

      <Drawer
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        title="Purchase Details"
        description="Read-only posting record."
        className="w-[min(1080px,100vw)]"
        footer={
          <Button variant="secondary" onClick={() => { setDetailsOpen(false); }}>
            Close
          </Button>
        }
      >
        {detail.isPending ? <p className="text-sm text-muted-foreground">Loading purchase details...</p> : null}
        {detail.error instanceof Error ? <p className="text-sm text-danger">{detail.error.message}</p> : null}
        {detail.data ? <PurchaseDetails purchase={detail.data} /> : null}
      </Drawer>

      <ConfirmDialog
        open={confirmationOpen}
        onOpenChange={setConfirmationOpen}
        title="Post purchase?"
        description={`Post ${String(rows.filter((row) => !isBlankPurchaseRow(row)).length)} purchase line(s) now?`}
        confirmLabel={postPurchase.isPending ? "Posting..." : "Post Purchase"}
        cancelLabel="Cancel"
        onConfirm={() => {
          void submitPurchase();
        }}
      />

      <PurchaseReceiptModal
        receipt={receipt}
        open={successOpen}
        onOpenChange={(open) => {
          setSuccessOpen(open);
        }}
        onNewPurchase={() => {
          setSuccessOpen(false);
          setActiveTab("new");
          setDraft(createEmptyDraft(currentCompanyId, currentFinancialYear?.yearCode ?? "", companyState.data ?? null));
        }}
        onViewPurchase={() => {
          if (selectedPurchaseId) {
            setSuccessOpen(false);
            setDetailsOpen(true);
          }
        }}
        onViewInventory={() => {
          setSuccessOpen(false);
          void navigate("/inventory");
        }}
      />
    </div>
  );
}

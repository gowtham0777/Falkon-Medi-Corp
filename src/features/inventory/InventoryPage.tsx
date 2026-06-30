import type { ColumnDef } from "@tanstack/react-table";
import { Eye, History, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { useCompany } from "@/app/company/CompanyContext";
import { useToast } from "@/app/toast/ToastContext";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { Input } from "@/components/ui/Input";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useCategories } from "@/features/categories/hooks";
import { useManufacturers } from "@/features/manufacturers/hooks";
import { useProducts } from "@/features/products/hooks";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { getExpiryStatus } from "@/services/inventory/expiry";
import { formatMovementQuantity, getStockStatus } from "@/services/inventory/logic";
import type {
  BatchPriceHistoryRecord,
  ExpiryFilter,
  InventoryRecord,
  InventorySort,
  ProductStockSummaryRecord,
  StockFilter,
  StockMovementRecord
} from "@/services/inventory/types";
import { canViewInventoryReconciliation } from "@/services/inventory/types";
import type { BatchStatus, StockMovementType } from "@/services/supabase/database.types";
import { DataTable } from "@/shared/table/DataTable";

import {
  useCurrentInventory,
  useBatchPriceHistory,
  useFefoPreview,
  useInventoryOverview,
  useInventoryReconciliation,
  useProductStockSummary,
  useStockMovements
} from "./hooks";

const PAGE_SIZE = 10;
const LOOKUP_LIMIT = 100;
const LOW_STOCK_THRESHOLD = 10;
const selectClassName = "erp-focus-ring h-10 rounded-md border border-input bg-card px-3 text-sm text-foreground";

type ViewMode = "batch" | "product";

function formatNumber(value: number | null): string {
  return value === null ? "-" : new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(value);
}

function formatCurrency(value: number | null): string {
  return value === null ? "-" : new Intl.NumberFormat("en-IN", { currency: "INR", style: "currency" }).format(value);
}

function formatDate(value: string | null): string {
  return value ? new Intl.DateTimeFormat("en-IN").format(new Date(`${value.slice(0, 10)}T00:00:00.000Z`)) : "-";
}

function movementLabel(value: StockMovementType): string {
  return value
    .split("_")
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(" ");
}

function quantityWithSign(value: number): string {
  return formatMovementQuantity(value);
}

function batchStatusTone(status: BatchStatus): "success" | "warning" | "danger" | "neutral" {
  if (status === "active") {
    return "success";
  }
  return status === "blocked" ? "warning" : "danger";
}

function expiryTone(status: string): "success" | "warning" | "danger" {
  if (status === "Expired") {
    return "danger";
  }
  return status === "Safe" ? "success" : "warning";
}

function stockTone(status: string): "success" | "warning" | "danger" {
  if (status === "Out of stock") {
    return "danger";
  }

  return status === "Low stock" ? "warning" : "success";
}

function stockValue(record: InventoryRecord): number | null {
  return record.purchaseRate === null ? null : record.quantityOnHand * record.purchaseRate;
}

function DetailsGrid({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-[150px_1fr] gap-x-4 gap-y-3 text-sm">{children}</dl>;
}

function Detail({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium text-foreground">{value}</dd>
    </>
  );
}

function BatchDetails({ record }: { record: InventoryRecord }) {
  const expiryStatus = getExpiryStatus(record.expiryDate);
  const stockStatus = getStockStatus(record.quantityOnHand, LOW_STOCK_THRESHOLD);

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-foreground">Batch identity</h3>
        <DetailsGrid>
          <Detail label="Product" value={record.productName} />
          <Detail label="Generic name" value={record.genericName ?? "-"} />
          <Detail label="Manufacturer" value={record.manufacturerName ?? "-"} />
          <Detail label="Category" value={record.categoryName ?? "-"} />
          <Detail label="Batch number" value={record.batchNumber} />
          <Detail label="Manufacturing date" value={formatDate(record.manufacturingDate)} />
          <Detail label="Expiry date" value={formatDate(record.expiryDate)} />
          <Detail label="Batch status" value={<StatusBadge tone={batchStatusTone(record.batchStatus)}>{record.batchStatus}</StatusBadge>} />
          <Detail label="Expiry status" value={<StatusBadge tone={expiryTone(expiryStatus)}>{expiryStatus}</StatusBadge>} />
        </DetailsGrid>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-foreground">Pricing</h3>
        <DetailsGrid>
          <Detail label="Purchase rate" value={formatCurrency(record.purchaseRate)} />
          <Detail label="Selling rate" value={formatCurrency(record.sellingRate)} />
          <Detail label="MRP" value={formatCurrency(record.mrp)} />
          <Detail label="Price effective date" value={formatDate(record.priceEffectiveDate)} />
        </DetailsGrid>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-foreground">Stock</h3>
        <DetailsGrid>
          <Detail label="Quantity on hand" value={formatNumber(record.quantityOnHand)} />
          <Detail label="Created date" value={formatDate(record.createdAt)} />
          <Detail label="Updated date" value={formatDate(record.updatedAt)} />
        </DetailsGrid>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold text-foreground">Product tax details</h3>
        <DetailsGrid>
          <Detail label="GST" value={`${formatNumber(record.gstPercent)}%`} />
          <Detail label="HSN" value={record.hsnCode} />
          <Detail label="Stock status" value={<StatusBadge tone={stockTone(stockStatus)}>{stockStatus}</StatusBadge>} />
        </DetailsGrid>
      </section>
    </div>
  );
}

function FefoPreviewPanel({ selectedProductId }: { selectedProductId: string | null }) {
  const [productId, setProductId] = useState(selectedProductId ?? "");
  const [quantity, setQuantity] = useState("1");
  const products = useProducts({ search: "", status: "active", limit: LOOKUP_LIMIT, offset: 0 });
  const requestedQuantity = Number(quantity);
  const preview = useFefoPreview(productId || null, Number.isFinite(requestedQuantity) ? requestedQuantity : 0);

  useEffect(() => {
    setProductId(selectedProductId ?? "");
  }, [selectedProductId]);

  const rows = preview.data?.rows ?? [];
  const remainingQuantity = preview.data?.remainingQuantity ?? 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-[1fr_180px]">
        <select
          className={selectClassName}
          value={productId}
          aria-label="Select product for FEFO preview"
          onChange={(event) => {
            setProductId(event.target.value);
          }}
        >
          <option value="">Select product</option>
          {(products.data?.items ?? []).map((product) => (
            <option key={product.id} value={product.id}>
              {product.name}
            </option>
          ))}
        </select>
        <Input
          type="number"
          min="0.001"
          step="0.001"
          value={quantity}
          aria-label="Requested quantity"
          onChange={(event) => {
            setQuantity(event.target.value);
          }}
        />
      </div>

      {!productId ? <p className="text-sm text-muted-foreground">Select a product to preview FEFO allocation.</p> : null}
      {productId && requestedQuantity <= 0 ? <p className="text-sm text-danger">Enter a quantity greater than zero.</p> : null}
      {preview.isPending && preview.fetchStatus !== "idle" ? <p className="text-sm text-muted-foreground">Loading FEFO preview...</p> : null}
      {preview.error ? <p className="text-sm text-danger">Unable to load FEFO preview.</p> : null}

      {rows.length > 0 ? (
        <div className="overflow-hidden rounded-md border border-border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-2">Batch</th>
                <th className="p-2">Expiry</th>
                <th className="p-2">Available</th>
                <th className="p-2">Allocated</th>
                <th className="p-2">Sale Rate</th>
                <th className="p-2">MRP</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.batchId} className="border-t border-border">
                  <td className="p-2">
                    <div className="flex items-center gap-2">
                      <span>{row.batchNumber}</span>
                      {row.recommended ? <StatusBadge tone="primary">First FEFO</StatusBadge> : null}
                    </div>
                  </td>
                  <td className="p-2">{formatDate(row.expiryDate)}</td>
                  <td className="p-2">{formatNumber(row.availableQuantity)}</td>
                  <td className="p-2">{formatNumber(row.allocatedQuantity)}</td>
                  <td className="p-2">{formatCurrency(row.sellingRate)}</td>
                  <td className="p-2">{formatCurrency(row.mrp)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : productId && preview.isSuccess ? (
        <p className="text-sm text-muted-foreground">No valid FEFO batches are available for this product.</p>
      ) : null}

      {preview.data ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <StatusBadge tone={remainingQuantity > 0 ? "danger" : "success"}>
            Remaining unfulfilled: {formatNumber(remainingQuantity)}
          </StatusBadge>
          <span className="text-muted-foreground">Allocated {formatNumber(preview.data.allocatedQuantity)} of {formatNumber(preview.data.requestedQuantity)}</span>
        </div>
      ) : null}
    </div>
  );
}

function MovementHistory({ selected }: { selected: InventoryRecord | null }) {
  const [movementType, setMovementType] = useState<"" | StockMovementType>("");
  const query = useStockMovements(
    {
      productId: selected?.productId,
      batchId: selected?.batchId,
      movementType: movementType || undefined,
      limit: PAGE_SIZE,
      offset: 0
    },
    Boolean(selected)
  );

  const columns = useMemo<ColumnDef<StockMovementRecord>[]>(
    () => [
      { accessorKey: "movementDate", header: "Date and Time", cell: ({ row }) => new Date(row.original.movementDate).toLocaleString("en-IN") },
      { accessorKey: "productName", header: "Product" },
      { accessorKey: "batchNumber", header: "Batch" },
      { accessorKey: "movementType", header: "Movement Type", cell: ({ row }) => movementLabel(row.original.movementType) },
      { accessorKey: "quantityDelta", header: "Quantity Change", cell: ({ row }) => quantityWithSign(row.original.quantityDelta) },
      { id: "resultingBalance", header: "Resulting Balance", cell: () => "-" },
      { accessorKey: "sourceDocumentType", header: "Source Type", cell: ({ row }) => row.original.sourceDocumentType ?? "-" },
      { accessorKey: "sourceDocumentReference", header: "Source Reference", cell: ({ row }) => row.original.sourceDocumentReference ?? "-" },
      { accessorKey: "reason", header: "Reason", cell: ({ row }) => row.original.reason ?? "-" },
      { accessorKey: "userId", header: "User", cell: ({ row }) => row.original.userId ?? "-" }
    ],
    []
  );

  return (
    <div className="space-y-3">
      <select
        className={selectClassName}
        value={movementType}
        aria-label="Filter movement type"
        onChange={(event) => {
          setMovementType(event.target.value as "" | StockMovementType);
        }}
      >
        <option value="">All movement types</option>
        <option value="opening_stock">Opening Stock</option>
        <option value="purchase_in">Purchase In</option>
        <option value="sales_out">Sales Out</option>
        <option value="sales_return">Sales Return</option>
        <option value="purchase_return">Purchase Return</option>
        <option value="adjustment_in">Adjustment In</option>
        <option value="adjustment_out">Adjustment Out</option>
      </select>
      <DataTable
        data={query.data?.items ?? []}
        columns={columns}
        getRowId={(row) => row.id}
        searchPlaceholder="Search loaded movements"
        loading={query.isPending && Boolean(selected)}
        emptyMessage="No stock movements match your filters."
        errorMessage={query.error instanceof Error ? query.error.message : null}
        onRetry={() => {
          void query.refetch();
        }}
        totalLabel={`${String(query.data?.total ?? 0)} movement${query.data?.total === 1 ? "" : "s"}`}
      />
    </div>
  );
}

function PriceHistory({ selected }: { selected: InventoryRecord | null }) {
  const query = useBatchPriceHistory(selected?.batchId ?? null, Boolean(selected));
  const columns = useMemo<ColumnDef<BatchPriceHistoryRecord>[]>(
    () => [
      { accessorKey: "effectiveFrom", header: "Effective From", cell: ({ row }) => new Date(row.original.effectiveFrom).toLocaleString("en-IN") },
      { accessorKey: "effectiveTo", header: "Effective To", cell: ({ row }) => (row.original.effectiveTo ? new Date(row.original.effectiveTo).toLocaleString("en-IN") : "Current") },
      { accessorKey: "purchaseRate", header: "Purchase Rate", cell: ({ row }) => formatCurrency(row.original.purchaseRate) },
      { accessorKey: "sellingRate", header: "Sale Rate", cell: ({ row }) => formatCurrency(row.original.sellingRate) },
      { accessorKey: "mrp", header: "MRP", cell: ({ row }) => formatCurrency(row.original.mrp) },
      { accessorKey: "createdAt", header: "Created", cell: ({ row }) => new Date(row.original.createdAt).toLocaleString("en-IN") }
    ],
    []
  );

  return (
    <DataTable
      data={query.data ?? []}
      columns={columns}
      getRowId={(row) => row.id}
      searchPlaceholder="Search loaded prices"
      loading={query.isPending && Boolean(selected)}
      emptyMessage="No batch pricing history found."
      errorMessage={query.error instanceof Error ? query.error.message : null}
      onRetry={() => {
        void query.refetch();
      }}
      totalLabel={`${String(query.data?.length ?? 0)} price record${query.data?.length === 1 ? "" : "s"}`}
    />
  );
}

function ReconciliationSection({ visible }: { visible: boolean }) {
  const query = useInventoryReconciliation(visible);

  if (!visible) {
    return null;
  }

  if (query.isPending) {
    return <section className="rounded-md border border-border bg-card p-4 text-sm text-muted-foreground">Checking reconciliation...</section>;
  }

  if (query.error) {
    return <section className="rounded-md border border-danger bg-card p-4 text-sm text-danger">Unable to load reconciliation status.</section>;
  }

  const status = query.data;
  const mismatch = status.totalMismatches > 0;

  return (
    <section className="space-y-3 rounded-md border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-foreground">Inventory Reconciliation</h2>
          <p className="text-sm text-muted-foreground">Last checked {new Date(status.checkedAt).toLocaleString("en-IN")}</p>
        </div>
        <StatusBadge tone={mismatch ? "danger" : "success"}>{mismatch ? "Mismatch" : "Reconciled"}</StatusBadge>
      </div>
      <p className={mismatch ? "text-sm text-danger" : "text-sm text-muted-foreground"}>
        {mismatch ? "Inventory mismatch detected. Review before billing." : "Inventory is reconciled."}
      </p>
      {mismatch ? (
        <div className="overflow-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-2">Product</th>
                <th className="p-2">Batch</th>
                <th className="p-2">Cached Stock</th>
                <th className="p-2">Movement-Derived Stock</th>
                <th className="p-2">Difference</th>
              </tr>
            </thead>
            <tbody>
              {status.items.map((item) => (
                <tr key={`${item.productId}:${item.batchId}`} className="border-t border-border">
                  <td className="p-2">{item.productName}</td>
                  <td className="p-2">{item.batchNumber}</td>
                  <td className="p-2">{formatNumber(item.cachedStock)}</td>
                  <td className="p-2">{formatNumber(item.movementDerivedStock)}</td>
                  <td className="p-2">{quantityWithSign(item.difference)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

function SummaryCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border bg-card p-4">
      <p className="text-xs font-medium uppercase text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-foreground">{value}</p>
    </div>
  );
}

function InventoryOverviewCards({ lowStockThreshold }: { lowStockThreshold: number }) {
  const query = useInventoryOverview(lowStockThreshold);

  if (query.isPending) {
    return (
      <div className="grid gap-3 md:grid-cols-4">
        {Array.from({ length: 8 }).map((_, index) => (
          <div key={index} className="h-24 animate-pulse rounded-md border border-border bg-muted" />
        ))}
      </div>
    );
  }

  if (query.error) {
    return (
      <div className="rounded-md border border-danger bg-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-danger">Unable to load inventory summary.</p>
          <Button variant="secondary" size="sm" onClick={() => void query.refetch()}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  const overview = query.data;

  return (
    <div className="grid gap-3 md:grid-cols-4">
      <SummaryCard label="Total active products" value={formatNumber(overview.activeProductCount)} />
      <SummaryCard label="Total available stock" value={formatNumber(overview.availableStockQuantity)} />
      <SummaryCard label="Current stock value" value={formatCurrency(overview.currentStockValue)} />
      <SummaryCard label="Low-stock products" value={formatNumber(overview.lowStockProducts)} />
      <SummaryCard label="Expired batches" value={formatNumber(overview.expiredBatches)} />
      <SummaryCard label="Expiring within 30 days" value={formatNumber(overview.expiringWithin30Days)} />
      <SummaryCard label="Expiring within 60 days" value={formatNumber(overview.expiringWithin60Days)} />
      <SummaryCard label="Expiring within 90 days" value={formatNumber(overview.expiringWithin90Days)} />
    </div>
  );
}

export function InventoryPage() {
  const { currentCompanyId, currentRole } = useCompany();
  const { showToast } = useToast();
  const [viewMode, setViewMode] = useState<ViewMode>("batch");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | BatchStatus>("all");
  const [expiryFilter, setExpiryFilter] = useState<ExpiryFilter>("all");
  const [stockFilter, setStockFilter] = useState<StockFilter>("all");
  const [sort, setSort] = useState<InventorySort>("expiry_asc");
  const [manufacturerFilter, setManufacturerFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const [selected, setSelected] = useState<InventoryRecord | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [movementsOpen, setMovementsOpen] = useState(false);
  const debouncedSearch = useDebouncedValue(search, 250);

  const filters = {
    search: debouncedSearch,
    status: statusFilter === "all" ? undefined : statusFilter,
    expiryFilter,
    stockFilter,
    manufacturerId: manufacturerFilter || undefined,
    categoryId: categoryFilter || undefined,
    lowStockThreshold: LOW_STOCK_THRESHOLD,
    limit: PAGE_SIZE,
    offset: pageIndex * PAGE_SIZE,
    sort
  } as const;

  const batchQuery = useCurrentInventory(filters);
  const productQuery = useProductStockSummary(filters);
  const manufacturers = useManufacturers({ search: "", isActive: true, limit: LOOKUP_LIMIT, offset: 0 });
  const categories = useCategories({ search: "", isActive: true, limit: LOOKUP_LIMIT, offset: 0 });
  const canSeeReconciliation = canViewInventoryReconciliation(currentRole);
  const hasFilters =
    search.trim().length > 0 ||
    statusFilter !== "all" ||
    expiryFilter !== "all" ||
    stockFilter !== "all" ||
    manufacturerFilter.length > 0 ||
    categoryFilter.length > 0;

  useEffect(() => {
    if (batchQuery.error instanceof Error) {
      showToast({ title: "Inventory query failed", description: batchQuery.error.message, tone: "danger" });
    }
  }, [batchQuery.error, showToast]);

  useEffect(() => {
    if (productQuery.error instanceof Error) {
      showToast({ title: "Product stock query failed", description: productQuery.error.message, tone: "danger" });
    }
  }, [productQuery.error, showToast]);

  const setQuickView = (view: "all" | "low" | "soon" | "expired" | "out") => {
    setStatusFilter("all");
    setExpiryFilter(view === "soon" ? "within_30" : view === "expired" ? "expired" : "all");
    setStockFilter(view === "low" ? "low_stock" : view === "out" ? "out_of_stock" : "all");
    setPageIndex(0);
  };

  const batchColumns = useMemo<ColumnDef<InventoryRecord>[]>(
    () => [
      { accessorKey: "productName", header: "Product", cell: ({ row }) => <span className="font-medium">{row.original.productName}</span> },
      { accessorKey: "manufacturerName", header: "Manufacturer", cell: ({ row }) => row.original.manufacturerName ?? "-" },
      { accessorKey: "hsnCode", header: "HSN Code" },
      { accessorKey: "batchNumber", header: "Batch Number" },
      { accessorKey: "expiryDate", header: "Expiry Date", cell: ({ row }) => formatDate(row.original.expiryDate) },
      { accessorKey: "quantityOnHand", header: "Available Quantity", cell: ({ row }) => formatNumber(row.original.quantityOnHand) },
      { accessorKey: "purchaseRate", header: "Purchase Rate", cell: ({ row }) => formatCurrency(row.original.purchaseRate) },
      { accessorKey: "sellingRate", header: "Sale Rate", cell: ({ row }) => formatCurrency(row.original.sellingRate) },
      { accessorKey: "mrp", header: "MRP", cell: ({ row }) => formatCurrency(row.original.mrp) },
      { id: "stockValue", header: "Stock Value", cell: ({ row }) => formatCurrency(stockValue(row.original)) },
      {
        id: "expiryStatus",
        header: "Expiry Status",
        cell: ({ row }) => {
          const status = getExpiryStatus(row.original.expiryDate);
          return <StatusBadge tone={expiryTone(status)}>{status}</StatusBadge>;
        }
      },
      {
        id: "stockStatus",
        header: "Stock Status",
        cell: ({ row }) => {
          const status = getStockStatus(row.original.quantityOnHand, LOW_STOCK_THRESHOLD);
          return <StatusBadge tone={stockTone(status)}>{status}</StatusBadge>;
        }
      },
      {
        id: "actions",
        header: "Actions",
        cell: ({ row }) => (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSelected(row.original);
              setDetailsOpen(true);
            }}
          >
            <Eye className="size-4" aria-hidden="true" />
            View
          </Button>
        )
      }
    ],
    []
  );

  const productColumns = useMemo<ColumnDef<ProductStockSummaryRecord>[]>(
    () => [
      { accessorKey: "productName", header: "Product", cell: ({ row }) => <span className="font-medium">{row.original.productName}</span> },
      { accessorKey: "manufacturerName", header: "Manufacturer", cell: ({ row }) => row.original.manufacturerName ?? "-" },
      { accessorKey: "categoryName", header: "Category", cell: ({ row }) => row.original.categoryName ?? "-" },
      { accessorKey: "totalQuantity", header: "Total Quantity", cell: ({ row }) => formatNumber(row.original.totalQuantity) },
      { accessorKey: "activeBatchCount", header: "Number of Active Batches" },
      { accessorKey: "nearestExpiry", header: "Nearest Expiry", cell: ({ row }) => formatDate(row.original.nearestExpiry) },
      { accessorKey: "expiringQuantity", header: "Expiring Quantity", cell: ({ row }) => formatNumber(row.original.expiringQuantity) },
      { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge tone={row.original.status === "In Stock" ? "success" : row.original.status === "Low Stock" ? "warning" : "danger"}>{row.original.status}</StatusBadge> }
    ],
    []
  );

  const inventoryToolbar = (
    <>
      <select className={selectClassName} value={statusFilter} aria-label="Filter by batch status" onChange={(event) => { setStatusFilter(event.target.value as "all" | BatchStatus); setPageIndex(0); }}>
        <option value="all">All statuses</option>
        <option value="active">Active</option>
        <option value="blocked">Blocked</option>
        <option value="expired">Expired</option>
        <option value="recalled">Recalled</option>
      </select>
      <select className={selectClassName} value={expiryFilter} aria-label="Filter by expiry" onChange={(event) => { setExpiryFilter(event.target.value as ExpiryFilter); setPageIndex(0); }}>
        <option value="all">All expiry</option>
        <option value="within_30">Expiring within 30 days</option>
        <option value="within_60">Expiring within 60 days</option>
        <option value="within_90">Expiring within 90 days</option>
        <option value="expired">Expired</option>
      </select>
      <select className={selectClassName} value={stockFilter} aria-label="Filter by stock" onChange={(event) => { setStockFilter(event.target.value as StockFilter); setPageIndex(0); }}>
        <option value="all">All stock</option>
        <option value="in_stock">Available</option>
        <option value="out_of_stock">Out of stock</option>
        <option value="low_stock">Low stock</option>
      </select>
      <select className={selectClassName} value={sort} aria-label="Sort inventory" onChange={(event) => { setSort(event.target.value as InventorySort); setPageIndex(0); }}>
        <option value="expiry_asc">Sort by expiry date</option>
        <option value="product_name">Sort by product name</option>
        <option value="available_quantity">Sort by available quantity</option>
      </select>
      <select className={selectClassName} value={manufacturerFilter} aria-label="Filter by manufacturer" onChange={(event) => { setManufacturerFilter(event.target.value); setPageIndex(0); }}>
        <option value="">All manufacturers</option>
        {(manufacturers.data?.items ?? []).map((manufacturer) => <option key={manufacturer.id} value={manufacturer.id}>{manufacturer.name}</option>)}
      </select>
      <select className={selectClassName} value={categoryFilter} aria-label="Filter by category" onChange={(event) => { setCategoryFilter(event.target.value); setPageIndex(0); }}>
        <option value="">All categories</option>
        {(categories.data?.items ?? []).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
      </select>
      {hasFilters ? (
        <Button variant="secondary" onClick={() => { setSearch(""); setStatusFilter("all"); setExpiryFilter("all"); setStockFilter("all"); setManufacturerFilter(""); setCategoryFilter(""); setSort("expiry_asc"); setPageIndex(0); }}>
          <RotateCcw className="size-4" aria-hidden="true" />
          Clear
        </Button>
      ) : null}
    </>
  );

  if (!currentCompanyId) {
    return (
      <div className="space-y-6">
        <PageHeader title="Inventory" description="View current stock, batches, expiry status, and stock movement history." />
        <p className="text-sm text-muted-foreground">No company selected.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Inventory" description="View current stock, batches, expiry status, and stock movement history." />

      <InventoryOverviewCards lowStockThreshold={LOW_STOCK_THRESHOLD} />

      <div className="inline-flex rounded-md border border-border bg-card p-1">
        <Button variant={viewMode === "batch" ? "primary" : "ghost"} size="sm" onClick={() => { setViewMode("batch"); setPageIndex(0); }}>
          Batch-wise
        </Button>
        <Button variant={viewMode === "product" ? "primary" : "ghost"} size="sm" onClick={() => { setViewMode("product"); setPageIndex(0); }}>
          Product-wise
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant={expiryFilter === "all" && stockFilter === "all" ? "primary" : "secondary"} size="sm" onClick={() => { setQuickView("all"); }}>
          All inventory
        </Button>
        <Button variant={stockFilter === "low_stock" ? "primary" : "secondary"} size="sm" onClick={() => { setQuickView("low"); }}>
          Low stock
        </Button>
        <Button variant={expiryFilter === "within_30" ? "primary" : "secondary"} size="sm" onClick={() => { setQuickView("soon"); }}>
          Expiring soon
        </Button>
        <Button variant={expiryFilter === "expired" ? "primary" : "secondary"} size="sm" onClick={() => { setQuickView("expired"); }}>
          Expired
        </Button>
        <Button variant={stockFilter === "out_of_stock" ? "primary" : "secondary"} size="sm" onClick={() => { setQuickView("out"); }}>
          Out of stock
        </Button>
      </div>

      {viewMode === "batch" ? (
        <DataTable
          data={batchQuery.data?.items ?? []}
          columns={batchColumns}
          getRowId={(row) => row.batchId}
          searchValue={search}
          onSearchValueChange={(value) => {
            setSearch(value);
            setPageIndex(0);
          }}
          searchPlaceholder="Search product or batch number"
          loading={batchQuery.isPending}
          loadingLabel="Loading inventory"
          emptyMessage={hasFilters ? "No search results found." : "No inventory records found."}
          errorMessage={batchQuery.error instanceof Error ? batchQuery.error.message : null}
          onRetry={() => {
            void batchQuery.refetch();
          }}
          pageIndex={pageIndex}
          pageCount={Math.max(Math.ceil((batchQuery.data?.total ?? 0) / PAGE_SIZE), 1)}
          canPreviousPage={pageIndex > 0}
          canNextPage={(pageIndex + 1) * PAGE_SIZE < (batchQuery.data?.total ?? 0)}
          onPreviousPage={() => { setPageIndex((current) => Math.max(current - 1, 0)); }}
          onNextPage={() => { setPageIndex((current) => current + 1); }}
          totalLabel={`${String(batchQuery.data?.total ?? 0)} record${(batchQuery.data?.total ?? 0) === 1 ? "" : "s"}`}
          toolbar={inventoryToolbar}
        />
      ) : (
        <DataTable
          data={productQuery.data?.items ?? []}
          columns={productColumns}
          getRowId={(row) => row.productId}
          searchValue={search}
          onSearchValueChange={(value) => {
            setSearch(value);
            setPageIndex(0);
          }}
          searchPlaceholder="Search product or batch number"
          loading={productQuery.isPending}
          loadingLabel="Loading inventory"
          emptyMessage={hasFilters ? "No search results found." : "No inventory records found."}
          errorMessage={productQuery.error instanceof Error ? productQuery.error.message : null}
          onRetry={() => {
            void productQuery.refetch();
          }}
          pageIndex={pageIndex}
          pageCount={Math.max(Math.ceil((productQuery.data?.total ?? 0) / PAGE_SIZE), 1)}
          canPreviousPage={pageIndex > 0}
          canNextPage={(pageIndex + 1) * PAGE_SIZE < (productQuery.data?.total ?? 0)}
          onPreviousPage={() => { setPageIndex((current) => Math.max(current - 1, 0)); }}
          onNextPage={() => { setPageIndex((current) => current + 1); }}
          totalLabel={`${String(productQuery.data?.total ?? 0)} record${(productQuery.data?.total ?? 0) === 1 ? "" : "s"}`}
          toolbar={inventoryToolbar}
        />
      )}

      <ReconciliationSection visible={canSeeReconciliation} />

      <Drawer
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        title="Batch Details"
        description="Read-only batch, pricing, stock, and tax details."
        className="w-[min(760px,100vw)]"
        footer={
          <>
            <Button variant="secondary" onClick={() => { setDetailsOpen(false); }}>
              Close
            </Button>
            <Button
              onClick={() => {
                setDetailsOpen(false);
                setMovementsOpen(true);
              }}
            >
              <History className="size-4" aria-hidden="true" />
              View Stock Movements
            </Button>
          </>
        }
      >
        {selected ? (
          <div className="space-y-6">
            <BatchDetails record={selected} />
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-foreground">FEFO Preview</h3>
              <FefoPreviewPanel selectedProductId={selected.productId} />
            </section>
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-foreground">Batch Pricing History</h3>
              <PriceHistory selected={selected} />
            </section>
            <section className="space-y-3">
              <h3 className="text-sm font-semibold text-foreground">Stock Movement History</h3>
              <MovementHistory selected={selected} />
            </section>
          </div>
        ) : null}
      </Drawer>

      <Drawer
        open={movementsOpen}
        onOpenChange={setMovementsOpen}
        title="Stock Movement History"
        description="Read-only movement trace for the selected batch."
        className="w-[min(980px,100vw)]"
        footer={<Button variant="secondary" onClick={() => { setMovementsOpen(false); }}>Close</Button>}
      >
        <MovementHistory selected={selected} />
      </Drawer>
    </div>
  );
}

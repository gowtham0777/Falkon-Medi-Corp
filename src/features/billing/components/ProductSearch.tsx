import { Plus, RefreshCw } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { SearchBox } from "@/components/ui/SearchBox";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useBillingProducts } from "@/features/billing/hooks";
import type { BillingProductSearchResult } from "@/features/billing/types";
import { cn } from "@/lib/utils";

interface ProductSearchProps {
  onAddProduct: (product: BillingProductSearchResult) => void;
  disabled?: boolean;
}

function ProductRow({
  product,
  disabled,
  onAdd
}: {
  product: BillingProductSearchResult;
  disabled: boolean;
  onAdd: (product: BillingProductSearchResult) => void;
}) {
  const blocked = product.availableQuantity <= 0 || !product.hasActivePrice;

  return (
    <div
      className={cn(
        "w-full rounded-lg border p-3 text-left transition-colors",
        blocked || disabled ? "cursor-not-allowed border-border bg-card opacity-80" : "border-border bg-card hover:border-primary/50 hover:bg-muted/40"
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-medium text-foreground">{product.name}</div>
          <div className="text-xs text-muted-foreground">
            {product.sku} | {product.manufacturerName ?? "-"} | {product.categoryName ?? "-"} | HSN {product.hsnCode}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={product.stockStatus === "Available" ? "success" : product.stockStatus === "Low stock" ? "warning" : "danger"}>
            {product.stockStatus}
          </StatusBadge>
          {product.nearExpiry ? <StatusBadge tone="warning">Near expiry</StatusBadge> : null}
          {!product.hasActivePrice ? <StatusBadge tone="danger">No active price</StatusBadge> : null}
        </div>
      </div>

      <div className="mt-3 grid gap-2 text-sm text-muted-foreground md:grid-cols-4">
        <div>
          <span className="block text-xs uppercase">Available</span>
          <span className="text-foreground">{product.availableQuantity.toFixed(3)}</span>
        </div>
        <div>
          <span className="block text-xs uppercase">Sale rate</span>
          <span className="text-foreground">{product.currentSaleRate?.toFixed(2) ?? "-"}</span>
        </div>
        <div>
          <span className="block text-xs uppercase">MRP</span>
          <span className="text-foreground">{product.mrp?.toFixed(2) ?? "-"}</span>
        </div>
        <div>
          <span className="block text-xs uppercase">Pack</span>
          <span className="text-foreground">
            {product.unit}
            {product.packSize ? ` / ${product.packSize}` : ""}
          </span>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">
          {blocked ? "Add blocked until stock and active price are available." : "Click to add this product to the draft."}
        </span>
          <Button
          variant="secondary"
          size="sm"
          disabled={blocked || disabled}
          onClick={() => {
            if (!blocked && !disabled) {
              onAdd(product);
            }
          }}
        >
          <Plus className="size-4" aria-hidden="true" />
          Add
        </Button>
      </div>
    </div>
  );
}

export function ProductSearch({ onAddProduct, disabled = false }: ProductSearchProps) {
  const [search, setSearch] = useState("");
  const productQuery = useBillingProducts(search);

  if (productQuery.isPending) {
    return (
      <section className="rounded-2xl border border-border bg-card p-4">
        <LoadingState label="Loading products" />
      </section>
    );
  }

  if (productQuery.error) {
    return (
      <section className="rounded-2xl border border-border bg-card p-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-foreground">Product search</h2>
            <Button variant="secondary" size="sm" onClick={() => { void productQuery.refetch(); }}>
              <RefreshCw className="size-4" aria-hidden="true" />
              Retry
            </Button>
          </div>
          <p className="text-sm text-danger">{productQuery.error.message}</p>
        </div>
      </section>
    );
  }

  const products = Array.isArray(productQuery.data) ? productQuery.data : [];

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Product search</h2>
          <p className="mt-1 text-xs text-muted-foreground">Search active products by name, SKU, HSN, manufacturer, or category.</p>
        </div>
      </div>

      <div className="mt-4 space-y-4">
          <SearchBox
          value={search}
          disabled={disabled}
          onChange={(event) => {
            setSearch(event.target.value);
          }}
          placeholder="Search active products"
          aria-label="Search active products"
        />

        {products.length === 0 ? (
          <EmptyState
            title="No matching active products were found."
            description={search.trim() ? "Try a different search term or create products in the master data workspace." : "No active products are available for this company."}
          />
        ) : (
          <div className="grid gap-3">
            {products.map((product) => (
              <ProductRow
                key={product.id}
                product={product}
                disabled={disabled}
                onAdd={(item) => {
                  if (!disabled) {
                    onAddProduct(item);
                  }
                }}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

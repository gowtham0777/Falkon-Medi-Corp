import { Check, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { useMemo, useState } from "react";

import { useCompany } from "@/app/company/CompanyContext";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { SearchBox } from "@/components/ui/SearchBox";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useBillingCustomers } from "@/features/billing/hooks";
import { getBillingTaxMode, type BillingCustomerSearchResult } from "@/features/billing/types";
import { cn } from "@/lib/utils";

interface CustomerSelectorProps {
  selectedCustomerId: string | null;
  selectedCustomer: BillingCustomerSearchResult | null;
  onSelectCustomer: (customer: BillingCustomerSearchResult | null) => void;
  disabled?: boolean;
}

function CustomerCard({
  customer,
  selected,
  disabled,
  onSelect
}: {
  customer: BillingCustomerSearchResult;
  selected: boolean;
  disabled: boolean;
  onSelect: (customer: BillingCustomerSearchResult) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => {
        if (!disabled) {
          onSelect(customer);
        }
      }}
      disabled={disabled}
      className={cn(
        "w-full rounded-lg border p-3 text-left transition-colors hover:border-primary/50 hover:bg-muted/40 disabled:cursor-not-allowed disabled:opacity-70",
        selected ? "border-primary bg-primary/5" : "border-border bg-card"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="font-medium text-foreground">{customer.name}</div>
          <div className="text-xs text-muted-foreground">
            {customer.code} | GSTIN {customer.gstin ?? "-"} | State {customer.stateCode}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge tone={customer.outstandingBalance > 0 ? "warning" : "success"}>
            {customer.outstandingBalance > 0 ? "Balance due" : "Clear"}
          </StatusBadge>
          {selected ? <Check className="size-4 text-primary" aria-hidden="true" /> : null}
        </div>
      </div>
      <div className="mt-2 text-sm text-muted-foreground">
        <p className="line-clamp-2">{customer.billingAddress}</p>
        <p>{customer.phone ?? "No phone"}</p>
        <p className="mt-1 text-foreground">Outstanding balance: {customer.outstandingBalance.toFixed(2)}</p>
      </div>
    </button>
  );
}

export function CustomerSelector({ selectedCustomerId, selectedCustomer, onSelectCustomer, disabled = false }: CustomerSelectorProps) {
  const { currentCompany } = useCompany();
  const [search, setSearch] = useState("");
  const customerQuery = useBillingCustomers(search);

  const customers = customerQuery.data ?? [];
  const taxMode = useMemo(
    () => getBillingTaxMode(currentCompany?.stateCode ?? null, selectedCustomer?.stateCode ?? null),
    [currentCompany?.stateCode, selectedCustomer?.stateCode]
  );

  if (customerQuery.isPending) {
    return (
      <section className="rounded-2xl border border-border bg-card p-4">
        <LoadingState label="Loading customers" />
      </section>
    );
  }

  if (customerQuery.error) {
    return (
      <section className="rounded-2xl border border-border bg-card p-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-foreground">Customer selector</h2>
            <Button variant="secondary" size="sm" onClick={() => { void customerQuery.refetch(); }}>
              <RefreshCw className="size-4" aria-hidden="true" />
              Retry
            </Button>
          </div>
          <p className="text-sm text-danger">{customerQuery.error.message}</p>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Customer selector</h2>
          <p className="mt-1 text-xs text-muted-foreground">Search active customers by name, code, GSTIN, or phone.</p>
        </div>
        <Button asChild variant="secondary" size="sm">
          <Link to="/customers">Open Customers</Link>
        </Button>
      </div>

      <div className="mt-4 space-y-4">
        <SearchBox
          value={search}
          disabled={disabled}
          onChange={(event) => {
            setSearch(event.target.value);
          }}
          placeholder="Search active customers"
          aria-label="Search active customers"
        />

        {customers.length === 0 ? (
          <EmptyState
            title="Create an active customer before creating a sales invoice."
            description={search.trim() ? "No matching active customers were found." : "No active customers exist for this company yet."}
            action={
              <Button asChild variant="secondary">
                <Link to="/customers">Go to Customers</Link>
              </Button>
            }
          />
        ) : (
          <div className="grid gap-3">
            {customers.map((customer) => (
              <CustomerCard
                key={customer.id}
                customer={customer}
                selected={customer.id === selectedCustomerId}
                disabled={disabled}
                onSelect={(item) => {
                  if (!disabled) {
                    onSelectCustomer(item);
                  }
                }}
              />
            ))}
          </div>
        )}

        {selectedCustomer ? (
          <div className="rounded-xl border border-border bg-muted/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-foreground">{selectedCustomer.name}</h3>
                <p className="text-xs text-muted-foreground">
                  GSTIN {selectedCustomer.gstin ?? "-"} | State {selectedCustomer.stateCode}
                </p>
              </div>
              <StatusBadge tone={taxMode === "intra-state" ? "success" : taxMode === "inter-state" ? "warning" : "neutral"}>
                {taxMode === "unknown" ? "Select customer for tax mode" : taxMode === "intra-state" ? "Intra-state" : "Inter-state"}
              </StatusBadge>
            </div>
            <dl className="mt-4 grid grid-cols-[140px_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Billing address</dt>
              <dd className="whitespace-pre-wrap text-foreground">{selectedCustomer.billingAddress}</dd>
              <dt className="text-muted-foreground">Phone</dt>
              <dd className="text-foreground">{selectedCustomer.phone ?? "-"}</dd>
              <dt className="text-muted-foreground">Outstanding</dt>
              <dd className="text-foreground">{selectedCustomer.outstandingBalance.toFixed(2)}</dd>
            </dl>
          </div>
        ) : null}
      </div>
    </section>
  );
}

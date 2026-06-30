import { BadgeInfo } from "lucide-react";
import { useMemo } from "react";

import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { getBillingHeaderErrors, type BillingFinancialYearRecord, type BillingTaxMode } from "@/features/billing/types";

interface InvoiceHeaderProps {
  companyTradeName: string;
  companyGstin: string;
  invoiceDate: string;
  financialYears: BillingFinancialYearRecord[];
  selectedFinancialYear: BillingFinancialYearRecord | null;
  onInvoiceDateChange: (value: string) => void;
  onFinancialYearChange: (value: string) => void;
  postingKeyMasked: string;
  expectedPrefix: string | null;
  taxMode: BillingTaxMode;
  selectedCustomerName: string | null;
  disabled?: boolean;
}

export function InvoiceHeader({
  companyTradeName,
  companyGstin,
  invoiceDate,
  financialYears,
  selectedFinancialYear,
  onInvoiceDateChange,
  onFinancialYearChange,
  postingKeyMasked,
  expectedPrefix,
  taxMode,
  selectedCustomerName,
  disabled = false
}: InvoiceHeaderProps) {
  const headerErrors = useMemo(() => getBillingHeaderErrors({ invoiceDate, financialYear: selectedFinancialYear }), [invoiceDate, selectedFinancialYear]);

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Invoice information</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Final invoice number is generated when posted.
          </p>
        </div>
        <StatusBadge tone={headerErrors.length ? "warning" : "success"}>{headerErrors.length ? "Needs attention" : "Draft ready"}</StatusBadge>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <FormField label="Invoice date" htmlFor="billing-invoice-date" error={headerErrors[0]}>
          <Input
            id="billing-invoice-date"
            type="date"
            value={invoiceDate}
            disabled={disabled}
            onChange={(event) => {
              onInvoiceDateChange(event.target.value);
            }}
          />
        </FormField>

        <FormField label="Financial year" htmlFor="billing-financial-year" error={selectedFinancialYear?.isClosed ? "The selected financial year is closed." : undefined}>
          <select
            id="billing-financial-year"
            className="erp-focus-ring h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground"
            value={selectedFinancialYear?.yearCode ?? ""}
            disabled={disabled}
            onChange={(event) => {
              onFinancialYearChange(event.target.value);
            }}
          >
            <option value="">Select an open FY</option>
            {financialYears.map((year) => (
              <option key={year.id} value={year.yearCode} disabled={year.isClosed}>
                {year.yearCode}
                {year.isCurrent ? " current" : ""}
                {year.isClosed ? " closed" : ""}
              </option>
            ))}
          </select>
        </FormField>

        <FormField label="Expected prefix" htmlFor="billing-prefix" hint="Final invoice number is generated when posted.">
          <Input id="billing-prefix" value={expectedPrefix ?? "-"} readOnly disabled />
        </FormField>

        <FormField label="Posting key" htmlFor="billing-posting-key" hint="Masked draft identifier only.">
          <Input id="billing-posting-key" value={postingKeyMasked} readOnly disabled />
        </FormField>

        <FormField label="Company" htmlFor="billing-company" hint="Selected company context drives billing scope.">
          <Input id="billing-company" value={`${companyTradeName} | GSTIN ${companyGstin}`} readOnly disabled />
        </FormField>

        <FormField label="Tax mode" htmlFor="billing-tax-mode" hint="Derived from company and customer state codes.">
          <div className="flex h-10 items-center gap-2 rounded-md border border-input bg-card px-3 text-sm text-foreground">
            <BadgeInfo className="size-4 text-muted-foreground" aria-hidden="true" />
            <span>
              {taxMode === "unknown" ? "Select customer" : taxMode === "intra-state" ? "Intra-state" : "Inter-state"}
            </span>
          </div>
        </FormField>

        <FormField label="Selected customer" htmlFor="billing-customer" hint="Customer selection determines billing and tax mode.">
          <Input id="billing-customer" value={selectedCustomerName ?? "No customer selected"} readOnly disabled />
        </FormField>

        <FormField label="Draft status" htmlFor="billing-status" hint="Local draft state only.">
          <Input id="billing-status" value="Draft saved locally" readOnly disabled />
        </FormField>
      </div>
    </section>
  );
}

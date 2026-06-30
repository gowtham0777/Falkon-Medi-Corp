import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import type { SalesHistoryInvoiceFilterValues } from "../types";

interface SalesHistoryFiltersProps {
  value: SalesHistoryInvoiceFilterValues;
  onChange: (value: SalesHistoryInvoiceFilterValues) => void;
  onClear: () => void;
}

export function SalesHistoryFilters({ value, onChange, onClear }: SalesHistoryFiltersProps) {
  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_1fr_1fr_180px_auto]">
      <FormField label="Invoice No." htmlFor="sales-history-invoice-number">
        <Input
          id="sales-history-invoice-number"
          value={value.invoiceNumber}
          onChange={(event) => {
            onChange({ ...value, invoiceNumber: event.target.value });
          }}
          placeholder="Search bill no."
        />
      </FormField>
      <FormField label="Customer" htmlFor="sales-history-customer-name">
        <Input
          id="sales-history-customer-name"
          value={value.customerName}
          onChange={(event) => {
            onChange({ ...value, customerName: event.target.value });
          }}
          placeholder="Search customer"
        />
      </FormField>
      <FormField label="GSTIN" htmlFor="sales-history-customer-gstin">
        <Input
          id="sales-history-customer-gstin"
          value={value.customerGstin}
          onChange={(event) => {
            onChange({ ...value, customerGstin: event.target.value });
          }}
          placeholder="Search GSTIN"
        />
      </FormField>
      <FormField label="Status" htmlFor="sales-history-status">
        <select
          id="sales-history-status"
          className="erp-focus-ring h-10 rounded-md border border-input bg-card px-3 text-sm text-foreground"
          value={value.status}
          onChange={(event) => {
            onChange({ ...value, status: event.target.value as SalesHistoryInvoiceFilterValues["status"] });
          }}
        >
          <option value="all">All</option>
          <option value="posted">Posted</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </FormField>
      <div className="flex items-end">
        <Button type="button" variant="secondary" onClick={onClear} className="w-full">
          Clear Filters
        </Button>
      </div>
    </div>
  );
}

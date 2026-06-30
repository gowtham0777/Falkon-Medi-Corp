import { FormField } from "@/components/ui/FormField";

interface FinancialYearSelectorProps {
  financialYears: { yearCode: string; isCurrent: boolean; isClosed: boolean }[];
  value: string;
  onChange: (value: string) => void;
}

export function FinancialYearSelector({ financialYears, value, onChange }: FinancialYearSelectorProps) {
  return (
    <FormField label="Financial Year" htmlFor="sales-history-financial-year">
      <select
        id="sales-history-financial-year"
        className="erp-focus-ring h-10 rounded-md border border-input bg-card px-3 text-sm text-foreground"
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
        }}
      >
        {financialYears.map((year) => (
          <option key={year.yearCode} value={year.yearCode}>
            {year.yearCode}
            {year.isCurrent ? " current" : ""}
            {year.isClosed ? " closed" : ""}
          </option>
        ))}
      </select>
    </FormField>
  );
}

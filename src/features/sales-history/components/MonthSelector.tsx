import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import type { SalesHistoryMonthSummary } from "../types";

interface MonthSelectorProps {
  months: SalesHistoryMonthSummary[];
  selectedMonthIndex: number | null;
  onSelectMonth: (monthIndex: number) => void;
  formatMoney: (value: number) => string;
}

export function MonthSelector({ months, selectedMonthIndex, onSelectMonth, formatMoney }: MonthSelectorProps) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {months.map((month) => {
        const selected = month.monthIndex === selectedMonthIndex;
        return (
          <Button
            key={`${month.monthName}-${String(month.calendarYear)}`}
            type="button"
            variant={selected ? "primary" : "secondary"}
            className={cn("h-auto min-h-20 flex-col items-start justify-start gap-1 px-3 py-2 text-left", selected ? "shadow-sm" : "")}
            onClick={() => {
              onSelectMonth(month.monthIndex);
            }}
          >
            <span className="text-sm font-semibold leading-5">
              {month.monthName} {String(month.calendarYear)}
            </span>
            <span className="text-xs opacity-90">{month.postedInvoiceCount} Bills</span>
            <span className="text-xs opacity-90">{formatMoney(month.postedNetAmount)}</span>
            {month.cancelledInvoiceCount > 0 ? <span className="text-[11px] opacity-80">{month.cancelledInvoiceCount} cancelled</span> : null}
          </Button>
        );
      })}
    </div>
  );
}

import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type ColumnDef,
  type ColumnFiltersState,
  type SortingState,
  useReactTable
} from "@tanstack/react-table";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { SearchBox } from "@/components/ui/SearchBox";
import { cn } from "@/lib/utils";

interface DataTableProps<TData> {
  data: TData[];
  columns: ColumnDef<TData>[];
  searchPlaceholder?: string;
  emptyMessage?: string;
  className?: string;
  toolbar?: ReactNode;
  searchValue?: string;
  onSearchValueChange?: (value: string) => void;
  loading?: boolean;
  loadingLabel?: string;
  errorMessage?: string | null;
  onRetry?: () => void;
  pageIndex?: number;
  pageCount?: number;
  onPreviousPage?: () => void;
  onNextPage?: () => void;
  canPreviousPage?: boolean;
  canNextPage?: boolean;
  totalLabel?: string;
  getRowId?: (row: TData) => string;
}

export function DataTable<TData>({
  data,
  columns,
  searchPlaceholder = "Search table",
  emptyMessage = "No records found",
  className,
  toolbar,
  searchValue,
  onSearchValueChange,
  loading = false,
  loadingLabel = "Loading records",
  errorMessage = null,
  onRetry,
  pageIndex,
  pageCount,
  onPreviousPage,
  onNextPage,
  canPreviousPage,
  canNextPage,
  totalLabel,
  getRowId: resolveRowId
}: DataTableProps<TData>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [internalGlobalFilter, setInternalGlobalFilter] = useState("");
  const hasControlledSearch = typeof searchValue === "string" && typeof onSearchValueChange === "function";
  const globalFilter = hasControlledSearch ? undefined : internalGlobalFilter;
  const hasExternalPagination = typeof pageIndex === "number" && typeof pageCount === "number";

  const table = useReactTable({
    data,
    columns,
    state: {
      sorting,
      columnFilters,
      globalFilter
    },
    columnResizeMode: "onChange",
    manualPagination: hasExternalPagination,
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onGlobalFilterChange: (value) => {
      if (hasControlledSearch) {
        return;
      }

      const nextValue = String(value);
      setInternalGlobalFilter(nextValue);
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: hasControlledSearch ? undefined : getFilteredRowModel(),
    getPaginationRowModel: hasExternalPagination ? undefined : getPaginationRowModel(),
    getRowId: resolveRowId
  });

  const rows = table.getRowModel().rows;
  const currentPageIndex = pageIndex ?? table.getState().pagination.pageIndex;
  const currentPageCount = pageCount ?? Math.max(table.getPageCount(), 1);
  const currentCanPreviousPage = canPreviousPage ?? table.getCanPreviousPage();
  const currentCanNextPage = canNextPage ?? table.getCanNextPage();
  const displayedSearchValue = hasControlledSearch ? searchValue : internalGlobalFilter;
  const showTable = !loading && !errorMessage;

  return (
    <div className={cn("space-y-4", className)}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <SearchBox
          value={displayedSearchValue}
          onChange={(event) => {
            const nextValue = event.target.value;

            if (hasControlledSearch) {
              onSearchValueChange(nextValue);
              return;
            }

            setInternalGlobalFilter(nextValue);
          }}
          placeholder={searchPlaceholder}
          className="h-10 w-80 rounded-md border border-input bg-card px-3"
        />
        {toolbar ? <div className="flex flex-wrap items-center gap-3">{toolbar}</div> : null}
      </div>

      {loading ? <LoadingState label={loadingLabel} /> : null}

      {errorMessage && !loading ? (
        <EmptyState
          title="Unable to load records"
          description={errorMessage}
          action={
            onRetry ? (
              <Button variant="secondary" onClick={onRetry}>
                Retry
              </Button>
            ) : null
          }
        />
      ) : null}

      {showTable ? (
        <div className="erp-table-shell">
          <div className="max-h-[640px] overflow-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="sticky top-0 z-[1] bg-muted">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => (
                      <th
                        key={header.id}
                        colSpan={header.colSpan}
                        style={{ width: header.getSize() }}
                        className="relative h-11 border-b border-border px-3 text-xs font-semibold uppercase text-muted-foreground"
                      >
                        {header.isPlaceholder ? null : (
                          <button
                            type="button"
                            className="erp-focus-ring rounded-sm text-left"
                            onClick={header.column.getToggleSortingHandler()}
                          >
                            {flexRender(header.column.columnDef.header, header.getContext())}
                          </button>
                        )}
                        <div
                          onMouseDown={header.getResizeHandler()}
                          onTouchStart={header.getResizeHandler()}
                          className="absolute right-0 top-0 h-full w-1 cursor-col-resize select-none touch-none bg-transparent hover:bg-primary"
                        />
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {rows.length ? (
                  rows.map((row) => (
                    <tr key={row.id} className="border-b border-border last:border-b-0 hover:bg-muted/70">
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="h-12 px-3 text-foreground">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={columns.length} className="h-32 text-center text-sm text-muted-foreground">
                      {emptyMessage}
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="sticky bottom-0 bg-card">
                <tr>
                  <td colSpan={columns.length} className="border-t border-border px-3 py-3">
                    <div className="flex items-center justify-between">
                      <div className="space-y-1">
                        <p className="text-sm text-muted-foreground">
                          Page {currentPageIndex + 1} of {currentPageCount}
                        </p>
                        {totalLabel ? <p className="text-xs text-muted-foreground">{totalLabel}</p> : null}
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={
                            onPreviousPage ??
                            (() => {
                              table.previousPage();
                            })
                          }
                          disabled={!currentCanPreviousPage}
                        >
                          <ChevronLeft className="size-4" aria-hidden="true" />
                          Previous
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={
                            onNextPage ??
                            (() => {
                              table.nextPage();
                            })
                          }
                          disabled={!currentCanNextPage}
                        >
                          Next
                          <ChevronRight className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}

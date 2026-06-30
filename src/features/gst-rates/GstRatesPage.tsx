import { zodResolver } from "@hookform/resolvers/zod";
import type { ColumnDef } from "@tanstack/react-table";
import { Eye, Pencil, Plus, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";

import { useCompany } from "@/app/company/CompanyContext";
import { useToast } from "@/app/toast/ToastContext";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Drawer } from "@/components/ui/Drawer";
import { FormField } from "@/components/ui/FormField";
import { Input } from "@/components/ui/Input";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { formatBooleanStatus, formatDateCell, normalizeOptionalText } from "@/features/master-data/formats";
import { MasterDataNav } from "@/features/master-data/MasterDataNav";
import { assertCanEditMasterData, canEditMasterData } from "@/features/master-data/permissions";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { ServiceError } from "@/services/core/errors";
import type { GstRateRecord } from "@/services/gstRates/types";
import { DataTable } from "@/shared/table/DataTable";

import { useCreateGstRate, useGstRates, useSetGstRateActive, useUpdateGstRate } from "./hooks";
import { gstRateFormSchema, type GstRateFormValues } from "./schema";

type DrawerMode = "create" | "edit" | "view";

const PAGE_SIZE = 10;
const selectClassName = "erp-focus-ring h-10 rounded-md border border-input bg-card px-3 text-sm text-foreground";

function toFormValues(record?: GstRateRecord | null): GstRateFormValues {
  return {
    name: record?.name ?? "",
    ratePercent: record?.ratePercent ?? 0,
    cgstPercent: record?.cgstPercent ?? 0,
    sgstPercent: record?.sgstPercent ?? 0,
    igstPercent: record?.igstPercent ?? 0,
    effectiveFrom: record?.effectiveFrom ?? "",
    effectiveTo: record?.effectiveTo ?? ""
  };
}

function toUserFacingError(error: unknown): string {
  if (error instanceof ServiceError) {
    return error.message;
  }

  return "The GST rate could not be saved.";
}

function GstRateDetails({ gstRate }: { gstRate: GstRateRecord }) {
  return (
    <dl className="grid grid-cols-[140px_1fr] gap-x-4 gap-y-3 text-sm">
      <dt className="text-muted-foreground">Label</dt>
      <dd className="font-medium text-foreground">{gstRate.name}</dd>
      <dt className="text-muted-foreground">Total GST</dt>
      <dd>{gstRate.ratePercent}%</dd>
      <dt className="text-muted-foreground">CGST / SGST</dt>
      <dd>
        {gstRate.cgstPercent}% / {gstRate.sgstPercent}%
      </dd>
      <dt className="text-muted-foreground">IGST</dt>
      <dd>{gstRate.igstPercent}%</dd>
      <dt className="text-muted-foreground">Effective period</dt>
      <dd>
        {formatDateCell(gstRate.effectiveFrom)} to {formatDateCell(gstRate.effectiveTo)}
      </dd>
      <dt className="text-muted-foreground">Status</dt>
      <dd>{formatBooleanStatus(gstRate.isActive)}</dd>
    </dl>
  );
}

export function GstRatesPage() {
  const { currentRole } = useCompany();
  const { showToast } = useToast();
  const canEdit = canEditMasterData(currentRole, "gst-rates");
  const [search, setSearch] = useState("");
  const [isActiveFilter, setIsActiveFilter] = useState<"all" | "active" | "inactive">("all");
  const [pageIndex, setPageIndex] = useState(0);
  const [drawerMode, setDrawerMode] = useState<DrawerMode>("create");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedGstRate, setSelectedGstRate] = useState<GstRateRecord | null>(null);
  const [statusTarget, setStatusTarget] = useState<GstRateRecord | null>(null);
  const debouncedSearch = useDebouncedValue(search, 250);

  const query = useGstRates({
    search: debouncedSearch,
    isActive: isActiveFilter === "all" ? undefined : isActiveFilter === "active",
    limit: PAGE_SIZE,
    offset: pageIndex * PAGE_SIZE
  });
  const createMutation = useCreateGstRate();
  const updateMutation = useUpdateGstRate(selectedGstRate?.id ?? null);
  const statusMutation = useSetGstRateActive();
  const form = useForm<GstRateFormValues>({
    resolver: zodResolver(gstRateFormSchema),
    defaultValues: toFormValues()
  });

  useEffect(() => {
    form.reset(toFormValues(selectedGstRate));
  }, [form, selectedGstRate]);

  const rows = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const hasFilters = search.trim().length > 0 || isActiveFilter !== "all";

  const columns = useMemo<ColumnDef<GstRateRecord>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Label",
        cell: ({ row }) => <span className="font-medium text-foreground">{row.original.name}</span>
      },
      {
        accessorKey: "ratePercent",
        header: "GST %",
        cell: ({ row }) => `${String(row.original.ratePercent)}%`
      },
      {
        accessorKey: "cgstPercent",
        header: "CGST %",
        cell: ({ row }) => `${String(row.original.cgstPercent)}%`
      },
      {
        accessorKey: "sgstPercent",
        header: "SGST %",
        cell: ({ row }) => `${String(row.original.sgstPercent)}%`
      },
      {
        accessorKey: "igstPercent",
        header: "IGST %",
        cell: ({ row }) => `${String(row.original.igstPercent)}%`
      },
      {
        id: "period",
        header: "Effective Period",
        cell: ({ row }) => `${formatDateCell(row.original.effectiveFrom)} - ${formatDateCell(row.original.effectiveTo)}`
      },
      {
        accessorKey: "isActive",
        header: "Status",
        cell: ({ row }) => (
          <StatusBadge tone={row.original.isActive ? "success" : "warning"}>
            {formatBooleanStatus(row.original.isActive)}
          </StatusBadge>
        )
      },
      {
        id: "actions",
        header: "Actions",
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSelectedGstRate(row.original);
                setDrawerMode("view");
                setDrawerOpen(true);
              }}
            >
              <Eye className="size-4" aria-hidden="true" />
              View
            </Button>
            {canEdit ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedGstRate(row.original);
                    setDrawerMode("edit");
                    setDrawerOpen(true);
                  }}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  Edit
                </Button>
                <Button variant="ghost" size="sm" onClick={() => { setStatusTarget(row.original); }}>
                  {row.original.isActive ? "Deactivate" : "Activate"}
                </Button>
              </>
            ) : null}
          </div>
        )
      }
    ],
    [canEdit]
  );

  async function handleSubmit(values: GstRateFormValues) {
    try {
      assertCanEditMasterData(currentRole, "gst-rates");

      const payload = {
        name: values.name,
        ratePercent: values.ratePercent,
        cgstPercent: values.cgstPercent,
        sgstPercent: values.sgstPercent,
        igstPercent: values.igstPercent,
        effectiveFrom: values.effectiveFrom,
        effectiveTo: normalizeOptionalText(values.effectiveTo ?? "")
      };

      if (drawerMode === "edit" && selectedGstRate) {
        await updateMutation.mutateAsync(payload);
        showToast({ title: "GST rate updated", tone: "success" });
      } else {
        await createMutation.mutateAsync(payload);
        showToast({ title: "GST rate created", tone: "success" });
      }

      setDrawerOpen(false);
      setSelectedGstRate(null);
      form.reset(toFormValues());
    } catch (error) {
      const message = toUserFacingError(error);
      form.setError("root", { message });
      showToast({ title: "Unable to save GST rate", description: message, tone: "danger" });
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="GST Rates"
        description="Maintain effective-dated GST definitions used by the current company's product master."
        actions={
          canEdit ? (
            <Button
              onClick={() => {
                setSelectedGstRate(null);
                setDrawerMode("create");
                setDrawerOpen(true);
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              Add GST Rate
            </Button>
          ) : null
        }
      />

      <MasterDataNav />

      <DataTable
        data={rows}
        columns={columns}
        getRowId={(row) => row.id}
        searchValue={search}
        onSearchValueChange={(value) => {
          setSearch(value);
          setPageIndex(0);
        }}
        searchPlaceholder="Search GST rates"
        emptyMessage={hasFilters ? "No GST rates match your search." : "No GST rates added yet."}
        loading={query.isPending}
        loadingLabel="Loading GST rates"
        errorMessage={query.error instanceof Error ? query.error.message : null}
        onRetry={() => {
          void query.refetch();
        }}
        pageIndex={pageIndex}
        pageCount={Math.max(Math.ceil(total / PAGE_SIZE), 1)}
        canPreviousPage={pageIndex > 0}
        canNextPage={(pageIndex + 1) * PAGE_SIZE < total}
        onPreviousPage={() => { setPageIndex((current) => Math.max(current - 1, 0)); }}
        onNextPage={() => { setPageIndex((current) => current + 1); }}
        totalLabel={`${String(total)} GST rate${total === 1 ? "" : "s"}`}
        toolbar={
          <>
            <select
              className={selectClassName}
              value={isActiveFilter}
              aria-label="Filter GST rates by status"
              onChange={(event) => {
                setIsActiveFilter(event.target.value as "all" | "active" | "inactive");
                setPageIndex(0);
              }}
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
            {hasFilters ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch("");
                  setIsActiveFilter("all");
                  setPageIndex(0);
                }}
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                Clear
              </Button>
            ) : null}
          </>
        }
      />

      <Drawer
        open={drawerOpen}
        onOpenChange={(open) => {
          setDrawerOpen(open);
          if (!open) {
            setSelectedGstRate(null);
            form.reset(toFormValues());
          }
        }}
        title={drawerMode === "create" ? "Add GST Rate" : drawerMode === "edit" ? "Edit GST Rate" : "GST Rate Details"}
        description={
          drawerMode === "view"
            ? "Review the selected effective-dated GST definition."
            : "Keep historical GST periods intact by creating a new record when rates change."
        }
        footer={
          drawerMode === "view" ? (
            <Button variant="secondary" onClick={() => { setDrawerOpen(false); }}>
              Close
            </Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => { setDrawerOpen(false); }}>
                Cancel
              </Button>
              <Button
                onClick={() => {
                  void form.handleSubmit(handleSubmit)();
                }}
                disabled={createMutation.isPending || updateMutation.isPending}
              >
                {drawerMode === "edit" ? "Save Changes" : "Save"}
              </Button>
            </>
          )
        }
      >
        {drawerMode === "view" && selectedGstRate ? (
          <GstRateDetails gstRate={selectedGstRate} />
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              void form.handleSubmit(handleSubmit)(event);
            }}
          >
            <FormField label="GST rate label" htmlFor="gst-name" error={form.formState.errors.name?.message}>
              <Input id="gst-name" {...form.register("name")} />
            </FormField>
            <div className="grid grid-cols-2 gap-4">
              <FormField label="Total GST %" htmlFor="gst-total" error={form.formState.errors.ratePercent?.message}>
                <Input id="gst-total" type="number" step="0.01" {...form.register("ratePercent")} />
              </FormField>
              <FormField label="IGST %" htmlFor="gst-igst" error={form.formState.errors.igstPercent?.message}>
                <Input id="gst-igst" type="number" step="0.01" {...form.register("igstPercent")} />
              </FormField>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <FormField label="CGST %" htmlFor="gst-cgst" error={form.formState.errors.cgstPercent?.message}>
                <Input id="gst-cgst" type="number" step="0.01" {...form.register("cgstPercent")} />
              </FormField>
              <FormField label="SGST %" htmlFor="gst-sgst" error={form.formState.errors.sgstPercent?.message}>
                <Input id="gst-sgst" type="number" step="0.01" {...form.register("sgstPercent")} />
              </FormField>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <FormField label="Effective from" htmlFor="gst-effective-from" error={form.formState.errors.effectiveFrom?.message}>
                <Input id="gst-effective-from" type="date" {...form.register("effectiveFrom")} />
              </FormField>
              <FormField label="Effective to" htmlFor="gst-effective-to" error={form.formState.errors.effectiveTo?.message}>
                <Input id="gst-effective-to" type="date" {...form.register("effectiveTo")} />
              </FormField>
            </div>
            {form.formState.errors.root?.message ? (
              <p className="text-sm text-danger">{form.formState.errors.root.message}</p>
            ) : null}
          </form>
        )}
      </Drawer>

      <ConfirmDialog
        open={Boolean(statusTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setStatusTarget(null);
          }
        }}
        title={statusTarget?.isActive ? "Deactivate GST rate" : "Activate GST rate"}
        description={
          statusTarget?.isActive
            ? "The GST rate will stay in history but will no longer be offered for new product defaults."
            : "The GST rate will be offered again for new product defaults."
        }
        confirmLabel={statusTarget?.isActive ? "Deactivate" : "Activate"}
        onConfirm={() => {
          if (!statusTarget) {
            return;
          }

          void statusMutation
            .mutateAsync({
              gstRateId: statusTarget.id,
              isActive: !statusTarget.isActive
            })
            .then(() => {
              showToast({
                title: statusTarget.isActive ? "GST rate deactivated" : "GST rate activated",
                tone: "success"
              });
              setStatusTarget(null);
            })
            .catch((error: unknown) => {
              showToast({
                title: "Unable to update GST rate",
                description: toUserFacingError(error),
                tone: "danger"
              });
            });
        }}
      />
    </div>
  );
}

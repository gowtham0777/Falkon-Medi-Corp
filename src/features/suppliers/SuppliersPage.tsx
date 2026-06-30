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
import { Textarea } from "@/components/ui/Textarea";
import { normalizeGstin, normalizeOptionalText } from "@/features/master-data/formats";
import { assertCanEditMasterData, canEditMasterData } from "@/features/master-data/permissions";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { ServiceError } from "@/services/core/errors";
import type { SupplierRecord } from "@/services/suppliers/types";
import { DataTable } from "@/shared/table/DataTable";

import { useCreateSupplier, useSetSupplierStatus, useSuppliers, useUpdateSupplier } from "./hooks";
import { supplierFormSchema, type SupplierFormValues } from "./schema";

type DrawerMode = "create" | "edit" | "view";

const PAGE_SIZE = 10;
const selectClassName = "erp-focus-ring h-10 rounded-md border border-input bg-card px-3 text-sm text-foreground";

function toFormValues(record?: SupplierRecord | null): SupplierFormValues {
  return {
    code: record?.code ?? "",
    name: record?.name ?? "",
    gstin: record?.gstin ?? "",
    stateCode: record?.stateCode ?? "",
    drugLicenseNumber: record?.drugLicenseNumber ?? "",
    address: record?.address ?? "",
    phone: record?.phone ?? "",
    email: record?.email ?? "",
    openingBalance: record?.openingBalance ?? 0,
    status: record?.status ?? "active"
  };
}

function statusTone(status: SupplierRecord["status"]): "success" | "warning" | "danger" {
  if (status === "active") {
    return "success";
  }

  return status === "inactive" ? "warning" : "danger";
}

function toUserFacingError(error: unknown): string {
  if (error instanceof ServiceError) {
    return error.message;
  }

  return "The supplier could not be saved.";
}

function SupplierDetails({ supplier }: { supplier: SupplierRecord }) {
  return (
    <dl className="grid grid-cols-[140px_1fr] gap-x-4 gap-y-3 text-sm">
      <dt className="text-muted-foreground">Supplier</dt>
      <dd className="font-medium text-foreground">{supplier.name}</dd>
      <dt className="text-muted-foreground">Code</dt>
      <dd>{supplier.code}</dd>
      <dt className="text-muted-foreground">GSTIN</dt>
      <dd>{supplier.gstin ?? "-"}</dd>
      <dt className="text-muted-foreground">State code</dt>
      <dd>{supplier.stateCode}</dd>
      <dt className="text-muted-foreground">Phone</dt>
      <dd>{supplier.phone ?? "-"}</dd>
      <dt className="text-muted-foreground">Email</dt>
      <dd>{supplier.email ?? "-"}</dd>
      <dt className="text-muted-foreground">Address</dt>
      <dd className="whitespace-pre-wrap">{supplier.address}</dd>
      <dt className="text-muted-foreground">Opening balance</dt>
      <dd>{supplier.openingBalance}</dd>
      <dt className="text-muted-foreground">Status</dt>
      <dd className="capitalize">{supplier.status.replaceAll("_", " ")}</dd>
    </dl>
  );
}

export function SuppliersPage() {
  const { currentRole } = useCompany();
  const { showToast } = useToast();
  const canEdit = canEditMasterData(currentRole, "suppliers");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | SupplierRecord["status"]>("all");
  const [pageIndex, setPageIndex] = useState(0);
  const [drawerMode, setDrawerMode] = useState<DrawerMode>("create");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedSupplier, setSelectedSupplier] = useState<SupplierRecord | null>(null);
  const [statusTarget, setStatusTarget] = useState<SupplierRecord | null>(null);
  const debouncedSearch = useDebouncedValue(search, 250);

  const query = useSuppliers({
    search: debouncedSearch,
    status: statusFilter === "all" ? undefined : statusFilter,
    limit: PAGE_SIZE,
    offset: pageIndex * PAGE_SIZE
  });
  const createMutation = useCreateSupplier();
  const updateMutation = useUpdateSupplier(selectedSupplier?.id ?? null);
  const statusMutation = useSetSupplierStatus();
  const form = useForm<SupplierFormValues>({
    resolver: zodResolver(supplierFormSchema),
    defaultValues: toFormValues()
  });

  useEffect(() => {
    form.reset(toFormValues(selectedSupplier));
  }, [form, selectedSupplier]);

  const rows = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const hasFilters = search.trim().length > 0 || statusFilter !== "all";

  const columns = useMemo<ColumnDef<SupplierRecord>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Supplier",
        cell: ({ row }) => <span className="font-medium text-foreground">{row.original.name}</span>
      },
      {
        accessorKey: "gstin",
        header: "GSTIN",
        cell: ({ row }) => row.original.gstin ?? "-"
      },
      {
        accessorKey: "phone",
        header: "Phone",
        cell: ({ row }) => row.original.phone ?? "-"
      },
      {
        accessorKey: "stateCode",
        header: "State",
        cell: ({ row }) => row.original.stateCode
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => <StatusBadge tone={statusTone(row.original.status)}>{row.original.status}</StatusBadge>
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
                setSelectedSupplier(row.original);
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
                    setSelectedSupplier(row.original);
                    setDrawerMode("edit");
                    setDrawerOpen(true);
                  }}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  Edit
                </Button>
                <Button variant="ghost" size="sm" onClick={() => { setStatusTarget(row.original); }}>
                  {row.original.status === "active" ? "Deactivate" : "Activate"}
                </Button>
              </>
            ) : null}
          </div>
        )
      }
    ],
    [canEdit]
  );

  async function handleSubmit(values: SupplierFormValues) {
    try {
      assertCanEditMasterData(currentRole, "suppliers");

      const payload = {
        code: values.code,
        name: values.name,
        gstin: normalizeGstin(values.gstin ?? ""),
        stateCode: values.stateCode,
        drugLicenseNumber: normalizeOptionalText(values.drugLicenseNumber ?? ""),
        address: values.address,
        phone: normalizeOptionalText(values.phone ?? ""),
        email: normalizeOptionalText(values.email ?? ""),
        openingBalance: values.openingBalance,
        status: values.status
      };

      if (drawerMode === "edit" && selectedSupplier) {
        await updateMutation.mutateAsync(payload);
        showToast({ title: "Supplier updated", tone: "success" });
      } else {
        await createMutation.mutateAsync(payload);
        showToast({ title: "Supplier created", tone: "success" });
      }

      setDrawerOpen(false);
      setSelectedSupplier(null);
      form.reset(toFormValues());
    } catch (error) {
      const message = toUserFacingError(error);
      form.setError("root", { message });
      showToast({ title: "Unable to save supplier", description: message, tone: "danger" });
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Suppliers"
        description="Manage the current company's supplier master for purchasing and future autocomplete workflows."
        actions={
          canEdit ? (
            <Button
              onClick={() => {
                setSelectedSupplier(null);
                setDrawerMode("create");
                setDrawerOpen(true);
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              Add Supplier
            </Button>
          ) : null
        }
      />

      <DataTable
        data={rows}
        columns={columns}
        getRowId={(row) => row.id}
        searchValue={search}
        onSearchValueChange={(value) => {
          setSearch(value);
          setPageIndex(0);
        }}
        searchPlaceholder="Search suppliers"
        emptyMessage={hasFilters ? "No suppliers match your search." : "No suppliers added yet."}
        loading={query.isPending}
        loadingLabel="Loading suppliers"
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
        totalLabel={`${String(total)} supplier${total === 1 ? "" : "s"}`}
        toolbar={
          <>
            <select
              className={selectClassName}
              value={statusFilter}
              aria-label="Filter suppliers by status"
              onChange={(event) => {
                setStatusFilter(event.target.value as "all" | SupplierRecord["status"]);
                setPageIndex(0);
              }}
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="blocked">Blocked</option>
            </select>
            {hasFilters ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("all");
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
            setSelectedSupplier(null);
            form.reset(toFormValues());
          }
        }}
        title={drawerMode === "create" ? "Add Supplier" : drawerMode === "edit" ? "Edit Supplier" : "Supplier Details"}
        description={
          drawerMode === "view"
            ? "Review the selected supplier record."
            : "Store only the supplier fields already supported by the current schema."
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
        {drawerMode === "view" && selectedSupplier ? (
          <SupplierDetails supplier={selectedSupplier} />
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              void form.handleSubmit(handleSubmit)(event);
            }}
          >
            <div className="grid grid-cols-2 gap-4">
              <FormField label="Supplier code" htmlFor="supplier-code" error={form.formState.errors.code?.message}>
                <Input id="supplier-code" {...form.register("code")} />
              </FormField>
              <FormField label="Supplier name" htmlFor="supplier-name" error={form.formState.errors.name?.message}>
                <Input id="supplier-name" {...form.register("name")} />
              </FormField>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <FormField label="GSTIN" htmlFor="supplier-gstin" error={form.formState.errors.gstin?.message}>
                <Input id="supplier-gstin" {...form.register("gstin")} />
              </FormField>
              <FormField label="State code" htmlFor="supplier-state" error={form.formState.errors.stateCode?.message}>
                <Input id="supplier-state" {...form.register("stateCode")} />
              </FormField>
            </div>
            <FormField
              label="Drug license number"
              htmlFor="supplier-license"
              error={form.formState.errors.drugLicenseNumber?.message}
            >
              <Input id="supplier-license" {...form.register("drugLicenseNumber")} />
            </FormField>
            <FormField label="Address" htmlFor="supplier-address" error={form.formState.errors.address?.message}>
              <Textarea id="supplier-address" {...form.register("address")} />
            </FormField>
            <div className="grid grid-cols-2 gap-4">
              <FormField label="Phone" htmlFor="supplier-phone" error={form.formState.errors.phone?.message}>
                <Input id="supplier-phone" {...form.register("phone")} />
              </FormField>
              <FormField label="Email" htmlFor="supplier-email" error={form.formState.errors.email?.message}>
                <Input id="supplier-email" type="email" {...form.register("email")} />
              </FormField>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <FormField
                label="Opening balance"
                htmlFor="supplier-opening-balance"
                error={form.formState.errors.openingBalance?.message}
              >
                <Input id="supplier-opening-balance" type="number" step="0.01" {...form.register("openingBalance")} />
              </FormField>
              <FormField label="Status" htmlFor="supplier-status" error={form.formState.errors.status?.message}>
                <select id="supplier-status" className={`${selectClassName} w-full`} {...form.register("status")}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="blocked">Blocked</option>
                </select>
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
        title={statusTarget?.status === "active" ? "Deactivate supplier" : "Activate supplier"}
        description={
          statusTarget?.status === "active"
            ? "The supplier will stay in history but will no longer appear as active for future workflows."
            : "The supplier will become active again for future workflows."
        }
        confirmLabel={statusTarget?.status === "active" ? "Deactivate" : "Activate"}
        onConfirm={() => {
          if (!statusTarget) {
            return;
          }

          void statusMutation
            .mutateAsync({
              supplierId: statusTarget.id,
              status: statusTarget.status === "active" ? "inactive" : "active"
            })
            .then(() => {
              showToast({
                title: statusTarget.status === "active" ? "Supplier deactivated" : "Supplier activated",
                tone: "success"
              });
              setStatusTarget(null);
            })
            .catch((error: unknown) => {
              showToast({
                title: "Unable to update supplier",
                description: toUserFacingError(error),
                tone: "danger"
              });
            });
        }}
      />
    </div>
  );
}

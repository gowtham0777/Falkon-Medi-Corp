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
import { formatBooleanStatus, formatDateCell, normalizeGstin, normalizeOptionalText } from "@/features/master-data/formats";
import { MasterDataNav } from "@/features/master-data/MasterDataNav";
import { assertCanEditMasterData, canEditMasterData } from "@/features/master-data/permissions";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { ServiceError } from "@/services/core/errors";
import type { ManufacturerRecord } from "@/services/manufacturers/types";
import { DataTable } from "@/shared/table/DataTable";

import {
  useCreateManufacturer,
  useManufacturers,
  useSetManufacturerActive,
  useUpdateManufacturer
} from "@/features/manufacturers/hooks";
import { manufacturerFormSchema, type ManufacturerFormValues } from "@/features/manufacturers/schema";

type DrawerMode = "create" | "edit" | "view";

const PAGE_SIZE = 10;
const selectClassName = "erp-focus-ring h-10 rounded-md border border-input bg-card px-3 text-sm text-foreground";

function toFormValues(record?: ManufacturerRecord | null): ManufacturerFormValues {
  return {
    name: record?.name ?? "",
    code: record?.code ?? "",
    gstin: record?.gstin ?? "",
    drugLicenseNumber: record?.drugLicenseNumber ?? "",
    address: record?.address ?? "",
    phone: record?.phone ?? "",
    email: record?.email ?? ""
  };
}

function toUserFacingError(error: unknown): string {
  if (error instanceof ServiceError) {
    return error.message;
  }

  return "The manufacturer could not be saved.";
}

function ManufacturerDetails({ manufacturer }: { manufacturer: ManufacturerRecord }) {
  return (
    <dl className="grid grid-cols-[140px_1fr] gap-x-4 gap-y-3 text-sm">
      <dt className="text-muted-foreground">Name</dt>
      <dd className="font-medium text-foreground">{manufacturer.name}</dd>
      <dt className="text-muted-foreground">Code</dt>
      <dd>{manufacturer.code ?? "-"}</dd>
      <dt className="text-muted-foreground">GSTIN</dt>
      <dd>{manufacturer.gstin ?? "-"}</dd>
      <dt className="text-muted-foreground">Drug license</dt>
      <dd>{manufacturer.drugLicenseNumber ?? "-"}</dd>
      <dt className="text-muted-foreground">Phone</dt>
      <dd>{manufacturer.phone ?? "-"}</dd>
      <dt className="text-muted-foreground">Email</dt>
      <dd>{manufacturer.email ?? "-"}</dd>
      <dt className="text-muted-foreground">Address</dt>
      <dd className="whitespace-pre-wrap">{manufacturer.address ?? "-"}</dd>
      <dt className="text-muted-foreground">Status</dt>
      <dd>{formatBooleanStatus(manufacturer.isActive)}</dd>
      <dt className="text-muted-foreground">Updated</dt>
      <dd>{formatDateCell(manufacturer.updatedAt)}</dd>
    </dl>
  );
}

export function ManufacturersPage() {
  const { currentRole } = useCompany();
  const { showToast } = useToast();
  const canEdit = canEditMasterData(currentRole, "manufacturers");
  const [search, setSearch] = useState("");
  const [isActiveFilter, setIsActiveFilter] = useState<"all" | "active" | "inactive">("all");
  const [pageIndex, setPageIndex] = useState(0);
  const [drawerMode, setDrawerMode] = useState<DrawerMode>("create");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedManufacturer, setSelectedManufacturer] = useState<ManufacturerRecord | null>(null);
  const [statusTarget, setStatusTarget] = useState<ManufacturerRecord | null>(null);
  const debouncedSearch = useDebouncedValue(search, 250);

  const query = useManufacturers({
    search: debouncedSearch,
    isActive: isActiveFilter === "all" ? undefined : isActiveFilter === "active",
    limit: PAGE_SIZE,
    offset: pageIndex * PAGE_SIZE
  });
  const createMutation = useCreateManufacturer();
  const updateMutation = useUpdateManufacturer(selectedManufacturer?.id ?? null);
  const statusMutation = useSetManufacturerActive();
  const form = useForm<ManufacturerFormValues>({
    resolver: zodResolver(manufacturerFormSchema),
    defaultValues: toFormValues()
  });

  useEffect(() => {
    form.reset(toFormValues(selectedManufacturer));
  }, [form, selectedManufacturer]);

  const rows = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const hasFilters = search.trim().length > 0 || isActiveFilter !== "all";

  const columns = useMemo<ColumnDef<ManufacturerRecord>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Name",
        cell: ({ row }) => <span className="font-medium text-foreground">{row.original.name}</span>
      },
      {
        accessorKey: "code",
        header: "Code",
        cell: ({ row }) => row.original.code ?? "-"
      },
      {
        accessorKey: "gstin",
        header: "GSTIN",
        cell: ({ row }) => row.original.gstin ?? "-"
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
        accessorKey: "updatedAt",
        header: "Updated",
        cell: ({ row }) => formatDateCell(row.original.updatedAt)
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
                setSelectedManufacturer(row.original);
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
                    setSelectedManufacturer(row.original);
                    setDrawerMode("edit");
                    setDrawerOpen(true);
                  }}
                >
                  <Pencil className="size-4" aria-hidden="true" />
                  Edit
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setStatusTarget(row.original);
                  }}
                >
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

  async function handleSubmit(values: ManufacturerFormValues) {
    try {
      assertCanEditMasterData(currentRole, "manufacturers");

      const payload = {
        name: values.name,
        code: normalizeOptionalText(values.code ?? ""),
        gstin: normalizeGstin(values.gstin ?? ""),
        drugLicenseNumber: normalizeOptionalText(values.drugLicenseNumber ?? ""),
        address: normalizeOptionalText(values.address ?? ""),
        phone: normalizeOptionalText(values.phone ?? ""),
        email: normalizeOptionalText(values.email ?? "")
      };

      if (drawerMode === "edit" && selectedManufacturer) {
        await updateMutation.mutateAsync(payload);
        showToast({ title: "Manufacturer updated", tone: "success" });
      } else {
        await createMutation.mutateAsync(payload);
        showToast({ title: "Manufacturer created", tone: "success" });
      }

      setDrawerOpen(false);
      setSelectedManufacturer(null);
      form.reset(toFormValues());
    } catch (error) {
      const message = toUserFacingError(error);
      form.setError("root", { message });
      showToast({ title: "Unable to save manufacturer", description: message, tone: "danger" });
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Manufacturers"
        description="Manage company-specific manufacturer records for product setup and search."
        actions={
          canEdit ? (
            <Button
              onClick={() => {
                setSelectedManufacturer(null);
                setDrawerMode("create");
                setDrawerOpen(true);
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              Add Manufacturer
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
        searchPlaceholder="Search manufacturers"
        emptyMessage={hasFilters ? "No manufacturers match your search." : "No manufacturers added yet."}
        loading={query.isPending}
        loadingLabel="Loading manufacturers"
        errorMessage={query.error instanceof Error ? query.error.message : null}
        onRetry={() => {
          void query.refetch();
        }}
        pageIndex={pageIndex}
        pageCount={Math.max(Math.ceil(total / PAGE_SIZE), 1)}
        canPreviousPage={pageIndex > 0}
        canNextPage={(pageIndex + 1) * PAGE_SIZE < total}
        onPreviousPage={() => {
          setPageIndex((current) => Math.max(current - 1, 0));
        }}
        onNextPage={() => {
          setPageIndex((current) => current + 1);
        }}
        totalLabel={`${String(total)} manufacturer${total === 1 ? "" : "s"}`}
        toolbar={
          <>
            <select
              className={selectClassName}
              value={isActiveFilter}
              aria-label="Filter manufacturers by status"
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
            setSelectedManufacturer(null);
            form.reset(toFormValues());
          }
        }}
        title={
          drawerMode === "create" ? "Add Manufacturer" : drawerMode === "edit" ? "Edit Manufacturer" : "Manufacturer Details"
        }
        description={
          drawerMode === "view"
            ? "Review the selected manufacturer record."
            : "Store company-specific manufacturer details used by the product catalog."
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
        {drawerMode === "view" && selectedManufacturer ? (
          <ManufacturerDetails manufacturer={selectedManufacturer} />
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              void form.handleSubmit(handleSubmit)(event);
            }}
          >
            <FormField label="Manufacturer name" htmlFor="manufacturer-name" error={form.formState.errors.name?.message}>
              <Input id="manufacturer-name" {...form.register("name")} />
            </FormField>
            <FormField label="Manufacturer code" htmlFor="manufacturer-code" error={form.formState.errors.code?.message}>
              <Input id="manufacturer-code" {...form.register("code")} />
            </FormField>
            <FormField label="GSTIN" htmlFor="manufacturer-gstin" error={form.formState.errors.gstin?.message}>
              <Input id="manufacturer-gstin" {...form.register("gstin")} />
            </FormField>
            <FormField
              label="Drug license number"
              htmlFor="manufacturer-license"
              error={form.formState.errors.drugLicenseNumber?.message}
            >
              <Input id="manufacturer-license" {...form.register("drugLicenseNumber")} />
            </FormField>
            <FormField label="Phone" htmlFor="manufacturer-phone" error={form.formState.errors.phone?.message}>
              <Input id="manufacturer-phone" {...form.register("phone")} />
            </FormField>
            <FormField label="Email" htmlFor="manufacturer-email" error={form.formState.errors.email?.message}>
              <Input id="manufacturer-email" type="email" {...form.register("email")} />
            </FormField>
            <FormField label="Address" htmlFor="manufacturer-address" error={form.formState.errors.address?.message}>
              <Textarea id="manufacturer-address" {...form.register("address")} />
            </FormField>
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
        title={statusTarget?.isActive ? "Deactivate manufacturer" : "Activate manufacturer"}
        description={
          statusTarget?.isActive
            ? "The manufacturer will stay in history but will no longer be available for new product setup."
            : "The manufacturer will be available again for new product setup."
        }
        confirmLabel={statusTarget?.isActive ? "Deactivate" : "Activate"}
        onConfirm={() => {
          if (!statusTarget) {
            return;
          }

          void statusMutation
            .mutateAsync({
              manufacturerId: statusTarget.id,
              isActive: !statusTarget.isActive
            })
            .then(() => {
              showToast({
                title: statusTarget.isActive ? "Manufacturer deactivated" : "Manufacturer activated",
                tone: "success"
              });
              setStatusTarget(null);
            })
            .catch((error: unknown) => {
              showToast({
                title: "Unable to update manufacturer",
                description: toUserFacingError(error),
                tone: "danger"
              });
            });
        }}
      />
    </div>
  );
}

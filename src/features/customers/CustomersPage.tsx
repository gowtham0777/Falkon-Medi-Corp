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
import type { CustomerRecord } from "@/services/customers/types";
import { DataTable } from "@/shared/table/DataTable";

import { useCreateCustomer, useCustomers, useSetCustomerStatus, useUpdateCustomer } from "./hooks";
import { customerFormSchema, type CustomerFormValues } from "./schema";

type DrawerMode = "create" | "edit" | "view";

const PAGE_SIZE = 10;
const selectClassName = "erp-focus-ring h-10 rounded-md border border-input bg-card px-3 text-sm text-foreground";

function toFormValues(record?: CustomerRecord | null): CustomerFormValues {
  return {
    code: record?.code ?? "",
    name: record?.name ?? "",
    gstin: record?.gstin ?? "",
    stateCode: record?.stateCode ?? "",
    drugLicenseNumber: record?.drugLicenseNumber ?? "",
    billingAddress: record?.billingAddress ?? "",
    shippingAddress: record?.shippingAddress ?? "",
    phone: record?.phone ?? "",
    email: record?.email ?? "",
    creditLimit: record?.creditLimit ?? 0,
    openingBalance: record?.openingBalance ?? 0,
    status: record?.status ?? "active"
  };
}

function statusTone(status: CustomerRecord["status"]): "success" | "warning" | "danger" {
  if (status === "active") {
    return "success";
  }

  return status === "inactive" ? "warning" : "danger";
}

function toUserFacingError(error: unknown): string {
  if (error instanceof ServiceError) {
    return error.message;
  }

  return "The customer could not be saved.";
}

function CustomerDetails({ customer }: { customer: CustomerRecord }) {
  return (
    <dl className="grid grid-cols-[140px_1fr] gap-x-4 gap-y-3 text-sm">
      <dt className="text-muted-foreground">Customer</dt>
      <dd className="font-medium text-foreground">{customer.name}</dd>
      <dt className="text-muted-foreground">Code</dt>
      <dd>{customer.code}</dd>
      <dt className="text-muted-foreground">GSTIN</dt>
      <dd>{customer.gstin ?? "-"}</dd>
      <dt className="text-muted-foreground">State code</dt>
      <dd>{customer.stateCode}</dd>
      <dt className="text-muted-foreground">Phone</dt>
      <dd>{customer.phone ?? "-"}</dd>
      <dt className="text-muted-foreground">Email</dt>
      <dd>{customer.email ?? "-"}</dd>
      <dt className="text-muted-foreground">Billing address</dt>
      <dd className="whitespace-pre-wrap">{customer.billingAddress}</dd>
      <dt className="text-muted-foreground">Shipping address</dt>
      <dd className="whitespace-pre-wrap">{customer.shippingAddress ?? "-"}</dd>
      <dt className="text-muted-foreground">Credit limit</dt>
      <dd>{customer.creditLimit}</dd>
      <dt className="text-muted-foreground">Opening balance</dt>
      <dd>{customer.openingBalance}</dd>
      <dt className="text-muted-foreground">Status</dt>
      <dd className="capitalize">{customer.status.replaceAll("_", " ")}</dd>
    </dl>
  );
}

export function CustomersPage() {
  const { currentRole } = useCompany();
  const { showToast } = useToast();
  const canEdit = canEditMasterData(currentRole, "customers");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | CustomerRecord["status"]>("all");
  const [pageIndex, setPageIndex] = useState(0);
  const [drawerMode, setDrawerMode] = useState<DrawerMode>("create");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<CustomerRecord | null>(null);
  const [statusTarget, setStatusTarget] = useState<CustomerRecord | null>(null);
  const debouncedSearch = useDebouncedValue(search, 250);

  const query = useCustomers({
    search: debouncedSearch,
    status: statusFilter === "all" ? undefined : statusFilter,
    limit: PAGE_SIZE,
    offset: pageIndex * PAGE_SIZE
  });
  const createMutation = useCreateCustomer();
  const updateMutation = useUpdateCustomer(selectedCustomer?.id ?? null);
  const statusMutation = useSetCustomerStatus();
  const form = useForm<CustomerFormValues>({
    resolver: zodResolver(customerFormSchema),
    defaultValues: toFormValues()
  });

  useEffect(() => {
    form.reset(toFormValues(selectedCustomer));
  }, [form, selectedCustomer]);

  const rows = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const hasFilters = search.trim().length > 0 || statusFilter !== "all";

  const columns = useMemo<ColumnDef<CustomerRecord>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Customer",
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
                setSelectedCustomer(row.original);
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
                    setSelectedCustomer(row.original);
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

  async function handleSubmit(values: CustomerFormValues) {
    try {
      assertCanEditMasterData(currentRole, "customers");

      const payload = {
        code: values.code,
        name: values.name,
        gstin: normalizeGstin(values.gstin ?? ""),
        stateCode: values.stateCode,
        drugLicenseNumber: normalizeOptionalText(values.drugLicenseNumber ?? ""),
        billingAddress: values.billingAddress,
        shippingAddress: normalizeOptionalText(values.shippingAddress ?? ""),
        phone: normalizeOptionalText(values.phone ?? ""),
        email: normalizeOptionalText(values.email ?? ""),
        creditLimit: values.creditLimit,
        openingBalance: values.openingBalance,
        status: values.status
      };

      if (drawerMode === "edit" && selectedCustomer) {
        await updateMutation.mutateAsync(payload);
        showToast({ title: "Customer updated", tone: "success" });
      } else {
        await createMutation.mutateAsync(payload);
        showToast({ title: "Customer created", tone: "success" });
      }

      setDrawerOpen(false);
      setSelectedCustomer(null);
      form.reset(toFormValues());
    } catch (error) {
      const message = toUserFacingError(error);
      form.setError("root", { message });
      showToast({ title: "Unable to save customer", description: message, tone: "danger" });
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customers"
        description="Manage the current company's customer master without leaving the protected company context."
        actions={
          canEdit ? (
            <Button
              onClick={() => {
                setSelectedCustomer(null);
                setDrawerMode("create");
                setDrawerOpen(true);
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              Add Customer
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
        searchPlaceholder="Search customers"
        emptyMessage={hasFilters ? "No customers match your search." : "No customers added yet."}
        loading={query.isPending}
        loadingLabel="Loading customers"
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
        totalLabel={`${String(total)} customer${total === 1 ? "" : "s"}`}
        toolbar={
          <>
            <select
              className={selectClassName}
              value={statusFilter}
              aria-label="Filter customers by status"
              onChange={(event) => {
                setStatusFilter(event.target.value as "all" | CustomerRecord["status"]);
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
            setSelectedCustomer(null);
            form.reset(toFormValues());
          }
        }}
        title={drawerMode === "create" ? "Add Customer" : drawerMode === "edit" ? "Edit Customer" : "Customer Details"}
        description={
          drawerMode === "view"
            ? "Review the selected customer record."
            : "Store only the customer fields already supported by the current schema."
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
        {drawerMode === "view" && selectedCustomer ? (
          <CustomerDetails customer={selectedCustomer} />
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              void form.handleSubmit(handleSubmit)(event);
            }}
          >
            <div className="grid grid-cols-2 gap-4">
              <FormField label="Customer code" htmlFor="customer-code" error={form.formState.errors.code?.message}>
                <Input id="customer-code" {...form.register("code")} />
              </FormField>
              <FormField label="Customer name" htmlFor="customer-name" error={form.formState.errors.name?.message}>
                <Input id="customer-name" {...form.register("name")} />
              </FormField>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <FormField label="GSTIN" htmlFor="customer-gstin" error={form.formState.errors.gstin?.message}>
                <Input id="customer-gstin" {...form.register("gstin")} />
              </FormField>
              <FormField label="State code" htmlFor="customer-state" error={form.formState.errors.stateCode?.message}>
                <Input id="customer-state" {...form.register("stateCode")} />
              </FormField>
            </div>
            <FormField
              label="Drug license number"
              htmlFor="customer-license"
              error={form.formState.errors.drugLicenseNumber?.message}
            >
              <Input id="customer-license" {...form.register("drugLicenseNumber")} />
            </FormField>
            <FormField
              label="Billing address"
              htmlFor="customer-billing-address"
              error={form.formState.errors.billingAddress?.message}
            >
              <Textarea id="customer-billing-address" {...form.register("billingAddress")} />
            </FormField>
            <FormField
              label="Shipping address"
              htmlFor="customer-shipping-address"
              error={form.formState.errors.shippingAddress?.message}
            >
              <Textarea id="customer-shipping-address" {...form.register("shippingAddress")} />
            </FormField>
            <div className="grid grid-cols-2 gap-4">
              <FormField label="Phone" htmlFor="customer-phone" error={form.formState.errors.phone?.message}>
                <Input id="customer-phone" {...form.register("phone")} />
              </FormField>
              <FormField label="Email" htmlFor="customer-email" error={form.formState.errors.email?.message}>
                <Input id="customer-email" type="email" {...form.register("email")} />
              </FormField>
            </div>
            <div className="grid grid-cols-3 gap-4">
              <FormField label="Credit limit" htmlFor="customer-credit-limit" error={form.formState.errors.creditLimit?.message}>
                <Input id="customer-credit-limit" type="number" step="0.01" {...form.register("creditLimit")} />
              </FormField>
              <FormField
                label="Opening balance"
                htmlFor="customer-opening-balance"
                error={form.formState.errors.openingBalance?.message}
              >
                <Input id="customer-opening-balance" type="number" step="0.01" {...form.register("openingBalance")} />
              </FormField>
              <FormField label="Status" htmlFor="customer-status" error={form.formState.errors.status?.message}>
                <select id="customer-status" className={`${selectClassName} w-full`} {...form.register("status")}>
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
        title={statusTarget?.status === "active" ? "Deactivate customer" : "Activate customer"}
        description={
          statusTarget?.status === "active"
            ? "The customer will stay in history but will no longer appear as active for future workflows."
            : "The customer will become active again for future workflows."
        }
        confirmLabel={statusTarget?.status === "active" ? "Deactivate" : "Activate"}
        onConfirm={() => {
          if (!statusTarget) {
            return;
          }

          void statusMutation
            .mutateAsync({
              customerId: statusTarget.id,
              status: statusTarget.status === "active" ? "inactive" : "active"
            })
            .then(() => {
              showToast({
                title: statusTarget.status === "active" ? "Customer deactivated" : "Customer activated",
                tone: "success"
              });
              setStatusTarget(null);
            })
            .catch((error: unknown) => {
              showToast({
                title: "Unable to update customer",
                description: toUserFacingError(error),
                tone: "danger"
              });
            });
        }}
      />
    </div>
  );
}

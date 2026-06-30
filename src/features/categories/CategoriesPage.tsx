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
import type { CategoryRecord } from "@/services/categories/types";
import { DataTable } from "@/shared/table/DataTable";

import { useCategories, useCategoryHierarchy, useCreateCategory, useSetCategoryActive, useUpdateCategory } from "./hooks";
import { categoryFormSchema, type CategoryFormValues } from "./schema";

type DrawerMode = "create" | "edit" | "view";

const PAGE_SIZE = 10;
const selectClassName = "erp-focus-ring h-10 rounded-md border border-input bg-card px-3 text-sm text-foreground";

function toFormValues(record?: CategoryRecord | null): CategoryFormValues {
  return {
    name: record?.name ?? "",
    code: record?.code ?? "",
    parentId: record?.parentId ?? ""
  };
}

function toUserFacingError(error: unknown): string {
  if (error instanceof ServiceError) {
    return error.message;
  }

  return "The category could not be saved.";
}

function CategoryDetails({ category }: { category: CategoryRecord }) {
  return (
    <dl className="grid grid-cols-[140px_1fr] gap-x-4 gap-y-3 text-sm">
      <dt className="text-muted-foreground">Category</dt>
      <dd className="font-medium text-foreground">{category.name}</dd>
      <dt className="text-muted-foreground">Code</dt>
      <dd>{category.code ?? "-"}</dd>
      <dt className="text-muted-foreground">Parent category</dt>
      <dd>{category.parentName ?? "-"}</dd>
      <dt className="text-muted-foreground">Status</dt>
      <dd>{formatBooleanStatus(category.isActive)}</dd>
      <dt className="text-muted-foreground">Updated</dt>
      <dd>{formatDateCell(category.updatedAt)}</dd>
    </dl>
  );
}

export function CategoriesPage() {
  const { currentRole } = useCompany();
  const { showToast } = useToast();
  const canEdit = canEditMasterData(currentRole, "categories");
  const [search, setSearch] = useState("");
  const [isActiveFilter, setIsActiveFilter] = useState<"all" | "active" | "inactive">("all");
  const [pageIndex, setPageIndex] = useState(0);
  const [drawerMode, setDrawerMode] = useState<DrawerMode>("create");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<CategoryRecord | null>(null);
  const [statusTarget, setStatusTarget] = useState<CategoryRecord | null>(null);
  const debouncedSearch = useDebouncedValue(search, 250);

  const query = useCategories({
    search: debouncedSearch,
    isActive: isActiveFilter === "all" ? undefined : isActiveFilter === "active",
    limit: PAGE_SIZE,
    offset: pageIndex * PAGE_SIZE
  });
  const hierarchyQuery = useCategoryHierarchy();
  const createMutation = useCreateCategory();
  const updateMutation = useUpdateCategory(selectedCategory?.id ?? null);
  const statusMutation = useSetCategoryActive();
  const form = useForm<CategoryFormValues>({
    resolver: zodResolver(categoryFormSchema),
    defaultValues: toFormValues()
  });

  useEffect(() => {
    form.reset(toFormValues(selectedCategory));
  }, [form, selectedCategory]);

  const rows = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const hasFilters = search.trim().length > 0 || isActiveFilter !== "all";
  const hierarchyItems = hierarchyQuery.data ?? [];

  const columns = useMemo<ColumnDef<CategoryRecord>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Category",
        cell: ({ row }) => <span className="font-medium text-foreground">{row.original.name}</span>
      },
      {
        accessorKey: "parentName",
        header: "Parent Category",
        cell: ({ row }) => row.original.parentName ?? "-"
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
                setSelectedCategory(row.original);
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
                    setSelectedCategory(row.original);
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

  async function handleSubmit(values: CategoryFormValues) {
    try {
      assertCanEditMasterData(currentRole, "categories");

      const payload = {
        name: values.name,
        code: normalizeOptionalText(values.code ?? ""),
        parentId: normalizeOptionalText(values.parentId ?? "")
      };

      if (drawerMode === "edit" && selectedCategory) {
        await updateMutation.mutateAsync(payload);
        showToast({ title: "Category updated", tone: "success" });
      } else {
        await createMutation.mutateAsync(payload);
        showToast({ title: "Category created", tone: "success" });
      }

      setDrawerOpen(false);
      setSelectedCategory(null);
      form.reset(toFormValues());
    } catch (error) {
      const message = toUserFacingError(error);
      form.setError("root", { message });
      showToast({ title: "Unable to save category", description: message, tone: "danger" });
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Product Categories"
        description="Maintain category records and simple parent-child hierarchy for the current company."
        actions={
          canEdit ? (
            <Button
              onClick={() => {
                setSelectedCategory(null);
                setDrawerMode("create");
                setDrawerOpen(true);
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              Add Category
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
        searchPlaceholder="Search categories"
        emptyMessage={hasFilters ? "No categories match your search." : "No categories added yet."}
        loading={query.isPending}
        loadingLabel="Loading categories"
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
        totalLabel={`${String(total)} categor${total === 1 ? "y" : "ies"}`}
        toolbar={
          <>
            <select
              className={selectClassName}
              value={isActiveFilter}
              aria-label="Filter categories by status"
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
            setSelectedCategory(null);
            form.reset(toFormValues());
          }
        }}
        title={drawerMode === "create" ? "Add Category" : drawerMode === "edit" ? "Edit Category" : "Category Details"}
        description={
          drawerMode === "view"
            ? "Review the selected category record."
            : "Use a parent category only when the hierarchy is genuinely needed."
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
        {drawerMode === "view" && selectedCategory ? (
          <CategoryDetails category={selectedCategory} />
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              void form.handleSubmit(handleSubmit)(event);
            }}
          >
            <FormField label="Category name" htmlFor="category-name" error={form.formState.errors.name?.message}>
              <Input id="category-name" {...form.register("name")} />
            </FormField>
            <FormField label="Category code" htmlFor="category-code" error={form.formState.errors.code?.message}>
              <Input id="category-code" {...form.register("code")} />
            </FormField>
            <FormField label="Parent category" htmlFor="category-parent" error={form.formState.errors.parentId?.message}>
              <select id="category-parent" className={`${selectClassName} w-full`} {...form.register("parentId")}>
                <option value="">No parent category</option>
                {hierarchyItems
                  .filter((item) => item.id !== selectedCategory?.id)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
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
        title={statusTarget?.isActive ? "Deactivate category" : "Activate category"}
        description={
          statusTarget?.isActive
            ? "The category will stay in history but will no longer be available for new products."
            : "The category will be available again for new products."
        }
        confirmLabel={statusTarget?.isActive ? "Deactivate" : "Activate"}
        onConfirm={() => {
          if (!statusTarget) {
            return;
          }

          void statusMutation
            .mutateAsync({
              categoryId: statusTarget.id,
              isActive: !statusTarget.isActive
            })
            .then(() => {
              showToast({
                title: statusTarget.isActive ? "Category deactivated" : "Category activated",
                tone: "success"
              });
              setStatusTarget(null);
            })
            .catch((error: unknown) => {
              showToast({
                title: "Unable to update category",
                description: toUserFacingError(error),
                tone: "danger"
              });
            });
        }}
      />
    </div>
  );
}

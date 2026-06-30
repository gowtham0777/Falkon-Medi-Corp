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
import { Modal } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { MasterDataNav } from "@/features/master-data/MasterDataNav";
import { assertCanEditMasterData, canEditMasterData } from "@/features/master-data/permissions";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useCategories, useCreateCategory } from "@/features/categories/hooks";
import { useGstRates } from "@/features/gst-rates/hooks";
import { useCreateManufacturer, useManufacturers } from "@/features/manufacturers/hooks";
import { ServiceError } from "@/services/core/errors";
import type { ProductRecord } from "@/services/products/types";
import { DataTable } from "@/shared/table/DataTable";

import { useCreateProduct, useProducts, useSetProductStatus, useUpdateProduct } from "./hooks";
import {
  applyQuickCreatedReference,
  buildQuickCreatePayload,
  duplicateQuickCreateMessage,
  isReferenceListEmpty,
  type ProductReferenceField
} from "./quickCreate";
import { productFormSchema, type ProductFormValues } from "./schema";

type DrawerMode = "create" | "edit" | "view";
type QuickCreateMode = "manufacturer" | "category";

const PAGE_SIZE = 10;
const LOOKUP_LIMIT = 100;
const selectClassName = "erp-focus-ring h-10 rounded-md border border-input bg-card px-3 text-sm text-foreground";

function toFormValues(record?: ProductRecord | null): ProductFormValues {
  return {
    sku: record?.sku ?? "",
    name: record?.name ?? "",
    manufacturerId: record?.manufacturerId ?? "",
    categoryId: record?.categoryId ?? "",
    defaultGstRateId: record?.defaultGstRateId ?? "",
    hsnCode: record?.hsnCode ?? "",
    unit: record?.unit ?? "",
    packSize: record?.packSize ?? "",
    status: record?.status ?? "active"
  };
}

function statusTone(status: ProductRecord["status"]): "success" | "warning" | "danger" {
  if (status === "active") {
    return "success";
  }

  return status === "inactive" ? "warning" : "danger";
}

function toUserFacingError(error: unknown): string {
  if (error instanceof ServiceError) {
    return error.message;
  }

  return "The product could not be saved.";
}

function ProductDetails({ product }: { product: ProductRecord }) {
  return (
    <dl className="grid grid-cols-[140px_1fr] gap-x-4 gap-y-3 text-sm">
      <dt className="text-muted-foreground">Product</dt>
      <dd className="font-medium text-foreground">{product.name}</dd>
      <dt className="text-muted-foreground">SKU</dt>
      <dd>{product.sku}</dd>
      <dt className="text-muted-foreground">Manufacturer</dt>
      <dd>{product.manufacturerName ?? "-"}</dd>
      <dt className="text-muted-foreground">Category</dt>
      <dd>{product.categoryName ?? "-"}</dd>
      <dt className="text-muted-foreground">HSN code</dt>
      <dd>{product.hsnCode}</dd>
      <dt className="text-muted-foreground">GST rate</dt>
      <dd>{String(product.gstPercent)}%</dd>
      <dt className="text-muted-foreground">Unit / pack</dt>
      <dd>
        {product.unit}
        {product.packSize ? ` / ${product.packSize}` : ""}
      </dd>
      <dt className="text-muted-foreground">Batch tracking</dt>
      <dd>{product.requiresBatch ? "Required" : "Optional"}</dd>
      <dt className="text-muted-foreground">Status</dt>
      <dd className="capitalize">{product.status}</dd>
    </dl>
  );
}

export function ProductsPage() {
  const { currentRole } = useCompany();
  const { showToast } = useToast();
  const canEdit = canEditMasterData(currentRole, "products");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | ProductRecord["status"]>("all");
  const [manufacturerFilter, setManufacturerFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [gstFilter, setGstFilter] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const [drawerMode, setDrawerMode] = useState<DrawerMode>("create");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [quickCreateMode, setQuickCreateMode] = useState<QuickCreateMode | null>(null);
  const [quickCreateName, setQuickCreateName] = useState("");
  const [quickCreateCode, setQuickCreateCode] = useState("");
  const [quickCreateError, setQuickCreateError] = useState<string | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<ProductRecord | null>(null);
  const [statusTarget, setStatusTarget] = useState<ProductRecord | null>(null);
  const debouncedSearch = useDebouncedValue(search, 250);

  const query = useProducts({
    search: debouncedSearch,
    manufacturerId: manufacturerFilter || undefined,
    categoryId: categoryFilter || undefined,
    gstRateId: gstFilter || undefined,
    status: statusFilter === "all" ? undefined : statusFilter,
    limit: PAGE_SIZE,
    offset: pageIndex * PAGE_SIZE
  });
  const manufacturerOptions = useManufacturers({ search: "", isActive: true, limit: LOOKUP_LIMIT, offset: 0 });
  const categoryOptions = useCategories({ search: "", isActive: true, limit: LOOKUP_LIMIT, offset: 0 });
  const gstRateOptions = useGstRates({ search: "", isActive: true, limit: LOOKUP_LIMIT, offset: 0 });
  const createMutation = useCreateProduct();
  const updateMutation = useUpdateProduct(selectedProduct?.id ?? null);
  const statusMutation = useSetProductStatus();
  const createManufacturerMutation = useCreateManufacturer();
  const createCategoryMutation = useCreateCategory();
  const form = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: toFormValues()
  });

  useEffect(() => {
    form.reset(toFormValues(selectedProduct));
  }, [form, selectedProduct]);

  const rows = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const manufacturerItems = manufacturerOptions.data?.items ?? [];
  const categoryItems = categoryOptions.data?.items ?? [];
  const gstRateItems = gstRateOptions.data?.items ?? [];
  const hasFilters =
    search.trim().length > 0 ||
    statusFilter !== "all" ||
    manufacturerFilter.length > 0 ||
    categoryFilter.length > 0 ||
    gstFilter.length > 0;

  const columns = useMemo<ColumnDef<ProductRecord>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Product",
        cell: ({ row }) => <span className="font-medium text-foreground">{row.original.name}</span>
      },
      {
        accessorKey: "manufacturerName",
        header: "Manufacturer",
        cell: ({ row }) => row.original.manufacturerName ?? "-"
      },
      {
        accessorKey: "categoryName",
        header: "Category",
        cell: ({ row }) => row.original.categoryName ?? "-"
      },
      {
        accessorKey: "hsnCode",
        header: "HSN Code",
        cell: ({ row }) => row.original.hsnCode
      },
      {
        accessorKey: "gstPercent",
        header: "GST Rate",
        cell: ({ row }) => `${String(row.original.gstPercent)}%`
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
                setSelectedProduct(row.original);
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
                    setSelectedProduct(row.original);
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

  function openQuickCreate(mode: QuickCreateMode) {
    setQuickCreateMode(mode);
    setQuickCreateName("");
    setQuickCreateCode("");
    setQuickCreateError(null);
  }

  async function handleQuickCreate() {
    if (!quickCreateMode) {
      return;
    }

    const name = quickCreateName.trim();

    if (!name) {
      setQuickCreateError(`${quickCreateMode === "manufacturer" ? "Manufacturer" : "Category"} name is required.`);
      return;
    }

    const field: ProductReferenceField = quickCreateMode === "manufacturer" ? "manufacturerId" : "categoryId";
    const productValues = form.getValues();

    try {
      assertCanEditMasterData(currentRole, "products");
      const payload = buildQuickCreatePayload({ name, code: quickCreateCode });
      const created =
        quickCreateMode === "manufacturer"
          ? await createManufacturerMutation.mutateAsync(payload)
          : await createCategoryMutation.mutateAsync(payload);

      const nextValues = applyQuickCreatedReference(productValues, field, created.id);
      form.reset(nextValues, { keepDirty: true, keepTouched: true });
      form.clearErrors(field);
      showToast({
        title: quickCreateMode === "manufacturer" ? "Manufacturer created" : "Category created",
        description: `${created.name} is selected for this product.`,
        tone: "success"
      });
      setQuickCreateMode(null);
      setQuickCreateName("");
      setQuickCreateCode("");
      setQuickCreateError(null);
    } catch (error) {
      const message = duplicateQuickCreateMessage(quickCreateMode, error);
      setQuickCreateError(message);
      showToast({ title: "Unable to create record", description: message, tone: "danger" });
    }
  }

  async function handleSubmit(values: ProductFormValues) {
    try {
      assertCanEditMasterData(currentRole, "products");

      const payload = {
        sku: values.sku,
        name: values.name,
        manufacturerId: values.manufacturerId,
        categoryId: values.categoryId,
        defaultGstRateId: values.defaultGstRateId,
        hsnCode: values.hsnCode,
        unit: values.unit,
        packSize: values.packSize,
        status: values.status
      };

      if (drawerMode === "edit" && selectedProduct) {
        await updateMutation.mutateAsync(payload);
        showToast({ title: "Product updated", tone: "success" });
      } else {
        await createMutation.mutateAsync(payload);
        showToast({ title: "Product created", tone: "success" });
      }

      setDrawerOpen(false);
      setSelectedProduct(null);
      form.reset(toFormValues());
    } catch (error) {
      const message = toUserFacingError(error);
      form.setError("root", { message });
      showToast({ title: "Unable to save product", description: message, tone: "danger" });
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Products"
        description="Maintain the current company's product catalog with company-scoped manufacturers, categories, and GST defaults."
        actions={
          canEdit ? (
            <Button
              onClick={() => {
                setSelectedProduct(null);
                setDrawerMode("create");
                setDrawerOpen(true);
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              Add Product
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
        searchPlaceholder="Search products"
        emptyMessage={hasFilters ? "No products match your search." : "No products added yet."}
        loading={query.isPending}
        loadingLabel="Loading products"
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
        totalLabel={`${String(total)} product${total === 1 ? "" : "s"}`}
        toolbar={
          <>
            <select
              className={selectClassName}
              value={manufacturerFilter}
              aria-label="Filter products by manufacturer"
              onChange={(event) => {
                setManufacturerFilter(event.target.value);
                setPageIndex(0);
              }}
            >
              <option value="">All manufacturers</option>
              {manufacturerItems.map((manufacturer) => (
                <option key={manufacturer.id} value={manufacturer.id}>
                  {manufacturer.name}
                </option>
              ))}
            </select>
            <select
              className={selectClassName}
              value={categoryFilter}
              aria-label="Filter products by category"
              onChange={(event) => {
                setCategoryFilter(event.target.value);
                setPageIndex(0);
              }}
            >
              <option value="">All categories</option>
              {categoryItems.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            <select
              className={selectClassName}
              value={gstFilter}
              aria-label="Filter products by GST rate"
              onChange={(event) => {
                setGstFilter(event.target.value);
                setPageIndex(0);
              }}
            >
              <option value="">All GST rates</option>
              {gstRateItems.map((gstRate) => (
                <option key={gstRate.id} value={gstRate.id}>
                  {gstRate.name}
                </option>
              ))}
            </select>
            <select
              className={selectClassName}
              value={statusFilter}
              aria-label="Filter products by status"
              onChange={(event) => {
                setStatusFilter(event.target.value as "all" | ProductRecord["status"]);
                setPageIndex(0);
              }}
            >
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="discontinued">Discontinued</option>
            </select>
            {hasFilters ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("all");
                  setManufacturerFilter("");
                  setCategoryFilter("");
                  setGstFilter("");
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
            setSelectedProduct(null);
            form.reset(toFormValues());
          }
        }}
        title={drawerMode === "create" ? "Add Product" : drawerMode === "edit" ? "Edit Product" : "Product Details"}
        description={
          drawerMode === "view"
            ? "Review the selected product record."
            : "Products remain batch-required and never store stock, batch, or expiry data."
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
        {drawerMode === "view" && selectedProduct ? (
          <ProductDetails product={selectedProduct} />
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              void form.handleSubmit(handleSubmit)(event);
            }}
          >
            <div className="grid grid-cols-2 gap-4">
              <FormField label="SKU" htmlFor="product-sku" error={form.formState.errors.sku?.message}>
                <Input id="product-sku" {...form.register("sku")} />
              </FormField>
              <FormField label="Product name" htmlFor="product-name" error={form.formState.errors.name?.message}>
                <Input id="product-name" {...form.register("name")} />
              </FormField>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <FormField label="Manufacturer" htmlFor="product-manufacturer" error={form.formState.errors.manufacturerId?.message}>
                <div className="space-y-2">
                  <div className="grid grid-cols-[1fr_auto] gap-2">
                    <select id="product-manufacturer" className={`${selectClassName} w-full`} {...form.register("manufacturerId")}>
                      <option value="">Select manufacturer</option>
                      {manufacturerItems.map((manufacturer) => (
                        <option key={manufacturer.id} value={manufacturer.id}>
                          {manufacturer.name}
                        </option>
                      ))}
                    </select>
                    <Button type="button" variant="secondary" onClick={() => { openQuickCreate("manufacturer"); }}>
                      <Plus className="size-4" aria-hidden="true" />
                      Add manufacturer
                    </Button>
                  </div>
                  {manufacturerOptions.isPending ? <p className="text-xs text-muted-foreground">Loading manufacturers...</p> : null}
                  {isReferenceListEmpty(manufacturerOptions.isPending, manufacturerItems.length) ? (
                    <p className="text-xs text-muted-foreground">No manufacturers found for this company.</p>
                  ) : null}
                  {manufacturerOptions.error instanceof Error ? (
                    <div className="flex items-center gap-2 text-xs text-danger">
                      <span>{manufacturerOptions.error.message}</span>
                      <Button type="button" size="sm" variant="secondary" onClick={() => { void manufacturerOptions.refetch(); }}>
                        Retry
                      </Button>
                    </div>
                  ) : null}
                </div>
              </FormField>
              <FormField label="Category" htmlFor="product-category" error={form.formState.errors.categoryId?.message}>
                <div className="space-y-2">
                  <div className="grid grid-cols-[1fr_auto] gap-2">
                    <select id="product-category" className={`${selectClassName} w-full`} {...form.register("categoryId")}>
                      <option value="">Select category</option>
                      {categoryItems.map((category) => (
                        <option key={category.id} value={category.id}>
                          {category.name}
                        </option>
                      ))}
                    </select>
                    <Button type="button" variant="secondary" onClick={() => { openQuickCreate("category"); }}>
                      <Plus className="size-4" aria-hidden="true" />
                      Add category
                    </Button>
                  </div>
                  {categoryOptions.isPending ? <p className="text-xs text-muted-foreground">Loading categories...</p> : null}
                  {isReferenceListEmpty(categoryOptions.isPending, categoryItems.length) ? (
                    <p className="text-xs text-muted-foreground">No categories found for this company.</p>
                  ) : null}
                  {categoryOptions.error instanceof Error ? (
                    <div className="flex items-center gap-2 text-xs text-danger">
                      <span>{categoryOptions.error.message}</span>
                      <Button type="button" size="sm" variant="secondary" onClick={() => { void categoryOptions.refetch(); }}>
                        Retry
                      </Button>
                    </div>
                  ) : null}
                </div>
              </FormField>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <FormField label="Default GST rate" htmlFor="product-gst-rate" error={form.formState.errors.defaultGstRateId?.message}>
                <div className="space-y-2">
                  <select id="product-gst-rate" className={`${selectClassName} w-full`} {...form.register("defaultGstRateId")}>
                    <option value="">Select GST rate</option>
                    {gstRateItems.map((gstRate) => (
                      <option key={gstRate.id} value={gstRate.id}>
                        {gstRate.name}
                      </option>
                    ))}
                  </select>
                  {gstRateOptions.isPending ? <p className="text-xs text-muted-foreground">Loading GST rates...</p> : null}
                  {isReferenceListEmpty(gstRateOptions.isPending, gstRateItems.length) ? (
                    <p className="text-xs text-muted-foreground">No active GST rates found for this company.</p>
                  ) : null}
                  {gstRateOptions.error instanceof Error ? (
                    <div className="flex items-center gap-2 text-xs text-danger">
                      <span>{gstRateOptions.error.message}</span>
                      <Button type="button" size="sm" variant="secondary" onClick={() => { void gstRateOptions.refetch(); }}>
                        Retry
                      </Button>
                    </div>
                  ) : null}
                </div>
              </FormField>
              <FormField label="HSN code" htmlFor="product-hsn-code" error={form.formState.errors.hsnCode?.message}>
                <Input id="product-hsn-code" {...form.register("hsnCode")} />
              </FormField>
            </div>
            <div className="grid grid-cols-3 gap-4">
              <FormField label="Unit" htmlFor="product-unit" error={form.formState.errors.unit?.message}>
                <Input id="product-unit" {...form.register("unit")} />
              </FormField>
              <FormField label="Pack size" htmlFor="product-pack-size" error={form.formState.errors.packSize?.message}>
                <Input id="product-pack-size" {...form.register("packSize")} />
              </FormField>
              <FormField label="Status" htmlFor="product-status" error={form.formState.errors.status?.message}>
                <select id="product-status" className={`${selectClassName} w-full`} {...form.register("status")}>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="discontinued">Discontinued</option>
                </select>
              </FormField>
            </div>
            <FormField label="Batch tracking" htmlFor="product-batch-tracking">
              <Input id="product-batch-tracking" value="Required" disabled readOnly />
            </FormField>
            {form.formState.errors.root?.message ? (
              <p className="text-sm text-danger">{form.formState.errors.root.message}</p>
            ) : null}
          </form>
        )}
      </Drawer>

      <Modal
        open={Boolean(quickCreateMode)}
        onOpenChange={(open) => {
          if (!open) {
            setQuickCreateMode(null);
            setQuickCreateName("");
            setQuickCreateCode("");
            setQuickCreateError(null);
          }
        }}
        title={quickCreateMode === "manufacturer" ? "Add Manufacturer" : "Add Category"}
        description="Create this record for the selected company and use it on the current product."
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setQuickCreateMode(null);
                setQuickCreateName("");
                setQuickCreateCode("");
                setQuickCreateError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={() => {
                void handleQuickCreate();
              }}
              disabled={createManufacturerMutation.isPending || createCategoryMutation.isPending}
            >
              {createManufacturerMutation.isPending || createCategoryMutation.isPending ? "Creating..." : "Create and Select"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <FormField
            label={quickCreateMode === "manufacturer" ? "Manufacturer name" : "Category name"}
            htmlFor="quick-create-name"
            error={!quickCreateName.trim() && quickCreateError?.includes("required") ? quickCreateError : undefined}
          >
            <Input
              id="quick-create-name"
              value={quickCreateName}
              onChange={(event) => {
                setQuickCreateName(event.target.value);
                setQuickCreateError(null);
              }}
            />
          </FormField>
          <FormField label="Code" htmlFor="quick-create-code">
            <Input
              id="quick-create-code"
              value={quickCreateCode}
              onChange={(event) => {
                setQuickCreateCode(event.target.value);
              }}
            />
          </FormField>
          <FormField label="Status" htmlFor="quick-create-status">
            <Input id="quick-create-status" value="Active" disabled readOnly />
          </FormField>
          {quickCreateError && !quickCreateError.includes("required") ? (
            <p className="text-sm text-danger">{quickCreateError}</p>
          ) : null}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(statusTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setStatusTarget(null);
          }
        }}
        title={statusTarget?.status === "active" ? "Deactivate product" : "Activate product"}
        description={
          statusTarget?.status === "active"
            ? "The product will stay in history but will no longer be treated as active for future workflows."
            : "The product will become active again for future workflows."
        }
        confirmLabel={statusTarget?.status === "active" ? "Deactivate" : "Activate"}
        onConfirm={() => {
          if (!statusTarget) {
            return;
          }

          void statusMutation
            .mutateAsync({
              productId: statusTarget.id,
              status: statusTarget.status === "active" ? "inactive" : "active"
            })
            .then(() => {
              showToast({
                title: statusTarget.status === "active" ? "Product deactivated" : "Product activated",
                tone: "success"
              });
              setStatusTarget(null);
            })
            .catch((error: unknown) => {
              showToast({
                title: "Unable to update product",
                description: toUserFacingError(error),
                tone: "danger"
              });
            });
        }}
      />
    </div>
  );
}

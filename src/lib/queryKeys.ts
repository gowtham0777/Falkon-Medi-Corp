import type { QueryKey } from "@tanstack/react-query";

type QueryFilters = Readonly<Record<string, unknown>>;

export const authKeys = {
  all: ["auth"] as const,
  currentUser: () => [...authKeys.all, "current-user"] as const
};

export const companyKeys = {
  all: ["companies"] as const,
  memberships: (appUserId: string) => [...companyKeys.all, "memberships", appUserId] as const,
  detail: (companyId: string) => ["company", companyId, "detail"] as const
};

export const manufacturerKeys = {
  all: (companyId: string) => ["manufacturers", companyId] as const,
  lists: (companyId: string) => [...manufacturerKeys.all(companyId), "list"] as const,
  list: (companyId: string, filters: QueryFilters = {}) => [...manufacturerKeys.lists(companyId), filters] as const,
  detail: (companyId: string, manufacturerId: string) => [...manufacturerKeys.all(companyId), "detail", manufacturerId] as const,
  lookup: (companyId: string, search: string) => [...manufacturerKeys.all(companyId), "lookup", search] as const
};

export const categoryKeys = {
  all: (companyId: string) => ["categories", companyId] as const,
  lists: (companyId: string) => [...categoryKeys.all(companyId), "list"] as const,
  list: (companyId: string, filters: QueryFilters = {}) => [...categoryKeys.lists(companyId), filters] as const,
  detail: (companyId: string, categoryId: string) => [...categoryKeys.all(companyId), "detail", categoryId] as const,
  lookup: (companyId: string, search: string) => [...categoryKeys.all(companyId), "lookup", search] as const
};

export const gstRateKeys = {
  all: (companyId: string) => ["gst-rates", companyId] as const,
  lists: (companyId: string) => [...gstRateKeys.all(companyId), "list"] as const,
  list: (companyId: string, filters: QueryFilters = {}) => [...gstRateKeys.lists(companyId), filters] as const,
  detail: (companyId: string, gstRateId: string) => [...gstRateKeys.all(companyId), "detail", gstRateId] as const,
  lookup: (companyId: string, search: string) => [...gstRateKeys.all(companyId), "lookup", search] as const
};

export const customerKeys = {
  all: (companyId: string) => ["customers", companyId] as const,
  lists: (companyId: string) => [...customerKeys.all(companyId), "list"] as const,
  list: (companyId: string, filters: QueryFilters = {}) => [...customerKeys.lists(companyId), filters] as const,
  detail: (companyId: string, customerId: string) => [...customerKeys.all(companyId), "detail", customerId] as const,
  lookup: (companyId: string, search: string) => [...customerKeys.all(companyId), "lookup", search] as const
};

export const supplierKeys = {
  all: (companyId: string) => ["suppliers", companyId] as const,
  lists: (companyId: string) => [...supplierKeys.all(companyId), "list"] as const,
  list: (companyId: string, filters: QueryFilters = {}) => [...supplierKeys.lists(companyId), filters] as const,
  detail: (companyId: string, supplierId: string) => [...supplierKeys.all(companyId), "detail", supplierId] as const,
  lookup: (companyId: string, search: string) => [...supplierKeys.all(companyId), "lookup", search] as const
};

export const productKeys = {
  all: (companyId: string) => ["products", companyId] as const,
  lists: (companyId: string) => [...productKeys.all(companyId), "list"] as const,
  list: (companyId: string, filters: QueryFilters = {}) => [...productKeys.lists(companyId), filters] as const,
  detail: (companyId: string, productId: string) => [...productKeys.all(companyId), "detail", productId] as const,
  lookup: (companyId: string, search: string, filters: QueryFilters = {}) =>
    [...productKeys.all(companyId), "lookup", search, filters] as const
};

export const inventoryKeys = {
  all: (companyId: string) => ["inventory", companyId] as const,
  list: (companyId: string, filters: QueryFilters = {}) => [...inventoryKeys.all(companyId), "list", filters] as const,
  current: (companyId: string, filters: QueryFilters = {}) => inventoryKeys.list(companyId, filters),
  batch: (companyId: string, batchId: string) => [...inventoryKeys.all(companyId), "batch", batchId] as const,
  batches: (companyId: string, productId: string) => [...inventoryKeys.all(companyId), "batches", productId] as const,
  productSummary: (companyId: string, filters: QueryFilters = {}) =>
    [...inventoryKeys.all(companyId), "product-summary", filters] as const,
  overview: (companyId: string, filters: QueryFilters = {}) => [...inventoryKeys.all(companyId), "overview", filters] as const,
  fefo: (companyId: string, productId: string) => [...inventoryKeys.all(companyId), "fefo", productId] as const,
  fefoPreview: (companyId: string, productId: string, quantity: number) =>
    [...inventoryKeys.all(companyId), "fefo-preview", productId, quantity] as const,
  expiring: (companyId: string, filters: QueryFilters = {}) => [...inventoryKeys.all(companyId), "expiring", filters] as const,
  movements: (companyId: string, filters: QueryFilters = {}) => [...inventoryKeys.all(companyId), "movements", filters] as const,
  priceHistory: (companyId: string, batchId: string) => [...inventoryKeys.all(companyId), "price-history", batchId] as const,
  reconciliation: (companyId: string) => [...inventoryKeys.all(companyId), "reconciliation"] as const
};

export const purchaseKeys = {
  all: (companyId: string) => ["purchases", companyId] as const,
  lists: (companyId: string) => [...purchaseKeys.all(companyId), "list"] as const,
  list: (companyId: string, filters: QueryFilters = {}) => [...purchaseKeys.lists(companyId), filters] as const,
  detail: (companyId: string, purchaseId: string) => [...purchaseKeys.all(companyId), "detail", purchaseId] as const
};

export const salesKeys = {
  all: (companyId: string) => ["sales", companyId] as const,
  invoices: (companyId: string, filters: QueryFilters = {}) => [...salesKeys.all(companyId), "invoices", filters] as const,
  invoice: (companyId: string, invoiceId: string) => [...salesKeys.all(companyId), "invoice", invoiceId] as const
};

export const salesHistoryKeys = {
  all: (companyId: string) => ["sales-history", companyId] as const,
  financialYears: (companyId: string) => [...salesHistoryKeys.all(companyId), "financial-years"] as const,
  monthSummaries: (companyId: string, financialYear: string) => [...salesHistoryKeys.all(companyId), "month-summaries", financialYear] as const,
  monthlyInvoices: (
    companyId: string,
    financialYear: string,
    startDate: string,
    endDate: string,
    filters: QueryFilters = {}
  ) => [...salesHistoryKeys.all(companyId), "monthly-invoices", financialYear, startDate, endDate, filters] as const,
  monthlyTaxBreakdown: (companyId: string, financialYear: string, startDate: string, endDate: string) =>
    [...salesHistoryKeys.all(companyId), "monthly-tax-breakdown", financialYear, startDate, endDate] as const,
  invoiceDetails: (companyId: string, invoiceId: string) => [...salesHistoryKeys.all(companyId), "invoice-details", invoiceId] as const
};

export const billingKeys = {
  all: (companyId: string) => ["billing", companyId] as const,
  activeCustomers: (companyId: string) => [...billingKeys.all(companyId), "active-customers"] as const,
  customerSearch: (companyId: string, search: string) => [...billingKeys.all(companyId), "customer-search", search] as const,
  customerBalance: (companyId: string, customerId: string) => [...billingKeys.all(companyId), "customer-balance", customerId] as const,
  productSearch: (companyId: string, search: string) => [...billingKeys.all(companyId), "product-search", search] as const,
  productAvailability: (companyId: string, productId: string) => [...billingKeys.all(companyId), "product-availability", productId] as const,
  productBatches: (companyId: string, productId: string, invoiceDate: string) =>
    [...billingKeys.all(companyId), "product-batches", productId, invoiceDate] as const,
  gstRates: (companyId: string, invoiceDate: string) => [...billingKeys.all(companyId), "gst-rates", invoiceDate] as const,
  customerProductPriceHistory: (companyId: string, customerId: string, productId: string) =>
    [...billingKeys.all(companyId), "customer-product-price-history", customerId, productId] as const,
  productSaleHistory: (companyId: string, productId: string) => [...billingKeys.all(companyId), "product-sale-history", productId] as const,
  invoicePreview: (companyId: string, customerId: string, invoiceDate: string, fingerprint: string) =>
    [...billingKeys.all(companyId), "invoice-preview", customerId, invoiceDate, fingerprint] as const,
  financialYears: (companyId: string) => [...billingKeys.all(companyId), "financial-years"] as const,
  invoiceSettings: (companyId: string) => [...billingKeys.all(companyId), "invoice-settings"] as const,
  currentInvoicePrefix: (companyId: string) => [...billingKeys.all(companyId), "current-invoice-prefix"] as const
};

export const reportKeys = {
  all: (companyId: string) => ["reports", companyId] as const,
  list: (companyId: string, filters: QueryFilters = {}) => [...reportKeys.all(companyId), filters] as const
};

export const settingsKeys = {
  all: (companyId: string) => ["settings", companyId] as const,
  invoice: (companyId: string) => [...settingsKeys.all(companyId), "invoice"] as const,
  financialYears: (companyId: string) => [...settingsKeys.all(companyId), "financial-years"] as const
};

const companyScopedPrefixes = new Set([
  "company",
  "manufacturers",
  "categories",
  "gst-rates",
  "customers",
  "suppliers",
  "products",
  "inventory",
  "purchases",
  "sales",
  "billing",
  "sales-history",
  "reports",
  "settings"
]);

export function isCompanyScopedQueryKey(queryKey: QueryKey): boolean {
  const [scope, companyId] = queryKey;

  return typeof scope === "string" && companyScopedPrefixes.has(scope) && typeof companyId === "string" && companyId.length > 0;
}

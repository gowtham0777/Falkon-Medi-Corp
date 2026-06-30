/* eslint-disable @typescript-eslint/no-unnecessary-type-conversion, @typescript-eslint/no-unnecessary-condition, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/prefer-nullish-coalescing */
import { createPostingKey } from "@/services/purchases/validation";

export type BillingTaxMode = "intra-state" | "inter-state" | "unknown";

export interface BillingFinancialYearRecord {
  id: string;
  yearCode: string;
  startsOn: string;
  endsOn: string;
  isCurrent: boolean;
  isClosed: boolean;
}

export interface BillingInvoiceSettingsRecord {
  id: string;
  companyId: string;
  documentType: "sales_invoice";
  defaultPrefix: string;
  defaultPadding: number;
  resetFrequency: "financial_year" | "never";
  isActive: boolean;
}

export interface BillingCustomerSearchResult {
  id: string;
  code: string;
  name: string;
  gstin: string | null;
  stateCode: string;
  billingAddress: string;
  phone: string | null;
  status: string;
  outstandingBalance: number;
}

export interface BillingProductSearchResult {
  id: string;
  sku: string;
  name: string;
  manufacturerId: string | null;
  manufacturerName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  defaultGstRateId: string;
  gstPercent: number;
  hsnCode: string;
  unit: string;
  packSize: string | null;
  requiresBatch: boolean;
  status: string;
  updatedAt: string;
  availableQuantity: number;
  nearestExpiry: string | null;
  currentSaleRate: number | null;
  mrp: number | null;
  hasActivePrice: boolean;
  stockStatus: "Out of stock" | "Low stock" | "Available";
  nearExpiry: boolean;
}

export interface BillingCustomerSnapshot {
  code: string;
  name: string;
  billingAddress: string;
  gstin: string;
  stateCode: string;
  phone: string;
}

export interface BillingDraftItem {
  id?: string;
  rowId: string;
  productId: string;
  batchId: string;
  gstRateId: string;
  descriptionSnapshot: string;
  manufacturerSnapshot: string;
  hsnSnapshot: string;
  packSnapshot: string;
  batchNumber: string;
  expiryDate: string;
  availableQuantity: number;
  quantity: string;
  saleRate: string;
  mrp: string;
  discountAmount: string;
  productName?: string;
  sku?: string;
  hsnCode?: string;
  manufacturerName?: string | null;
  categoryName?: string | null;
  gstPercent?: number;
  unit?: string;
  packSize?: string | null;
  nearestExpiry?: string | null;
  hasActivePrice?: boolean;
  stockStatus?: "Out of stock" | "Low stock" | "Available";
}

export interface BillingDraft {
  companyId: string;
  customerId: string | null;
  customerSnapshot: BillingCustomerSnapshot;
  invoiceDate: string;
  financialYear: string;
  orderNumber: string;
  orderDate: string;
  deliveryChallanNumber: string;
  deliveryChallanDate: string;
  referenceNumber: string;
  postingKey: string;
  items: BillingDraftItem[];
}

export type InvoicePostingState = "idle" | "confirming" | "revalidating" | "posting" | "loading_result" | "success" | "error" | "unknown_result";

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function createEmptyBillingDraft(companyId: string, financialYear = "", invoiceDate = todayIsoDate()): BillingDraft {
  return {
    companyId,
    customerId: null,
    customerSnapshot: {
      code: "",
      name: "",
      billingAddress: "",
      gstin: "",
      stateCode: "",
      phone: ""
    },
    invoiceDate,
    financialYear,
    orderNumber: "",
    orderDate: "",
    deliveryChallanNumber: "",
    deliveryChallanDate: "",
    referenceNumber: "",
    postingKey: createPostingKey(),
    items: []
  };
}

export function buildBillingPreviewFingerprint(draft: BillingDraft | null): string {
  if (!draft) {
    return "no-draft";
  }

  return JSON.stringify({
    companyId: draft.companyId,
    customerId: draft.customerId,
    customerSnapshot: draft.customerSnapshot,
    invoiceDate: draft.invoiceDate,
    financialYear: draft.financialYear,
    orderNumber: draft.orderNumber,
    orderDate: draft.orderDate,
    deliveryChallanNumber: draft.deliveryChallanNumber,
    deliveryChallanDate: draft.deliveryChallanDate,
    referenceNumber: draft.referenceNumber,
    items: draft.items.map((item) => ({
      rowId: item.rowId,
      productId: item.productId,
      batchId: item.batchId,
      gstRateId: item.gstRateId,
      quantity: item.quantity,
      saleRate: item.saleRate,
      discountAmount: item.discountAmount
    }))
  });
}

export function maskPostingKey(postingKey: string): string {
  if (!postingKey) {
    return "-";
  }

  if (postingKey.length <= 8) {
    return `${postingKey.slice(0, 2)}...${postingKey.slice(-2)}`;
  }

  return `${postingKey.slice(0, 4)}...${postingKey.slice(-4)}`;
}

export function getBillingTaxMode(companyStateCode: string | null, customerStateCode: string | null): BillingTaxMode {
  if (!companyStateCode || !customerStateCode) {
    return "unknown";
  }

  return companyStateCode === customerStateCode ? "intra-state" : "inter-state";
}

export function hasBillingDraftChanges(draft: BillingDraft | null): boolean {
  if (!draft) {
    return false;
  }

  const hasMeaningfulItem = draft.items.some((item) =>
    [
      item.productId,
      item.batchId,
      item.gstRateId,
      item.descriptionSnapshot,
      item.manufacturerSnapshot,
      item.hsnSnapshot,
      item.packSnapshot,
      item.batchNumber,
      item.expiryDate,
      item.quantity,
      item.saleRate,
      item.mrp,
      item.discountAmount
    ].some((value) => String(value ?? "").trim().length > 0 && String(value ?? "") !== "0")
  );

  return (
    draft.customerId !== null ||
    Object.values(draft.customerSnapshot).some((value) => value.trim().length > 0) ||
    draft.invoiceDate !== todayIsoDate() ||
    draft.orderNumber.trim().length > 0 ||
    draft.deliveryChallanNumber.trim().length > 0 ||
    draft.referenceNumber.trim().length > 0 ||
    hasMeaningfulItem
  );
}

export function parseBillingNumber(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function isValidQuantityInput(value: string): boolean {
  return /^(?:0|[1-9]\d*)(?:\.\d{1,3})?$/.test(value.trim()) && parseBillingNumber(value) > 0;
}

export function isValidDiscountInput(value: string): boolean {
  return /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value.trim()) && parseBillingNumber(value) >= 0;
}

export function calculateLineGross(quantity: string, saleRate: string): number {
  return roundMoney(parseBillingNumber(quantity) * parseBillingNumber(saleRate));
}

export function calculateBillingLinePreview(item: BillingDraftItem) {
  const quantity = parseBillingNumber(item.quantity);
  const saleRate = parseBillingNumber(item.saleRate);
  const discount = parseBillingNumber(item.discountAmount);
  const subtotal = roundMoney(quantity * saleRate);
  const discountTotal = roundMoney(Math.min(discount, subtotal));
  const taxableTotal = roundMoney(Math.max(subtotal - discountTotal, 0));

  return {
    subtotal,
    discountTotal,
    taxableTotal
  };
}

export function calculateBillingPreviewTotals(items: BillingDraftItem[]) {
  return items.reduce(
    (totals, item) => {
      const preview = calculateBillingLinePreview(item);
      return {
        subtotal: roundMoney(totals.subtotal + preview.subtotal),
        discountTotal: roundMoney(totals.discountTotal + preview.discountTotal),
        taxableTotal: roundMoney(totals.taxableTotal + preview.taxableTotal),
        estimatedTotalBeforeTax: roundMoney(totals.estimatedTotalBeforeTax + preview.taxableTotal)
      };
    },
    { subtotal: 0, discountTotal: 0, taxableTotal: 0, estimatedTotalBeforeTax: 0 }
  );
}

export function upsertBillingDraftItem(draft: BillingDraft, product: BillingProductSearchResult): BillingDraft {
  const existingItem = draft.items.find((item) => item.productId === product.id);
  const nextRow = {
    productName: product.name,
    sku: product.sku,
    hsnCode: product.hsnCode,
    manufacturerName: product.manufacturerName,
    categoryName: product.categoryName,
    gstPercent: product.gstPercent,
    unit: product.unit,
    packSize: product.packSize,
    nearestExpiry: product.nearestExpiry,
    hasActivePrice: product.hasActivePrice,
    stockStatus: product.stockStatus
  };

  if (existingItem) {
    return {
      ...draft,
      items: draft.items.map((item) =>
        item.productId === product.id
          ? {
              ...item,
              ...nextRow,
              availableQuantity: product.availableQuantity,
              saleRate: String(product.currentSaleRate ?? 0),
              mrp: String(product.mrp ?? 0),
              quantity: String(parseBillingNumber(item.quantity) + 1),
              batchId: "",
              batchNumber: "",
              expiryDate: "",
              gstRateId: product.defaultGstRateId
            }
          : item
      )
    };
  }

  return {
    ...draft,
    items: [
      ...draft.items,
      {
        id: crypto.randomUUID(),
        rowId: crypto.randomUUID(),
        productId: product.id,
        batchId: "",
        gstRateId: product.defaultGstRateId,
        descriptionSnapshot: product.name,
        manufacturerSnapshot: product.manufacturerName ?? "",
        hsnSnapshot: product.hsnCode,
        packSnapshot: `${product.unit}${product.packSize ? ` / ${product.packSize}` : ""}`,
        batchNumber: "",
        expiryDate: "",
        availableQuantity: product.availableQuantity,
        quantity: "1",
        saleRate: String(product.currentSaleRate ?? 0),
        mrp: String(product.mrp ?? 0),
        discountAmount: "0",
        ...nextRow
      }
    ]
  };
}

export function updateBillingDraftItem(
  draft: BillingDraft,
  itemId: string,
  patch: Partial<Pick<BillingDraftItem, "quantity" | "discountAmount" | "saleRate" | "descriptionSnapshot" | "manufacturerSnapshot" | "hsnSnapshot" | "packSnapshot">>
): BillingDraft {
  return {
    ...draft,
    items: draft.items.map((item) => (item.rowId === itemId || item.id === itemId ? { ...item, ...patch } : item))
  };
}

export function removeBillingDraftItem(draft: BillingDraft, itemId: string): BillingDraft {
  return {
    ...draft,
    items: draft.items.filter((item) => item.rowId !== itemId && item.id !== itemId)
  };
}

export function clearBillingDraftItems(draft: BillingDraft): BillingDraft {
  return {
    ...draft,
    items: []
  };
}

export function getBillingHeaderErrors(input: {
  invoiceDate: string;
  financialYear: BillingFinancialYearRecord | null;
  today?: string;
}): string[] {
  const errors: string[] = [];
  const today = input.today ?? todayIsoDate();

  if (!input.invoiceDate) {
    errors.push("Invoice date is required.");
  }

  if (!input.financialYear) {
    errors.push("Select an open financial year.");
    return errors;
  }

  if (input.financialYear.isClosed) {
    errors.push("The selected financial year is closed.");
  }

  if (input.invoiceDate && input.invoiceDate > today) {
    errors.push("Invoice date cannot be in the future.");
  }

  if (input.invoiceDate && (input.invoiceDate < input.financialYear.startsOn || input.invoiceDate > input.financialYear.endsOn)) {
    errors.push("Invoice date must be within the selected financial year.");
  }

  return errors;
}

export function getBillingItemErrors(items: BillingDraftItem[]): string[] {
  const errors: string[] = [];

  for (const item of items) {
    const lineLabel = item.descriptionSnapshot || item.productName || item.sku || "Item";

    if (!item.productId) {
      errors.push(`${lineLabel}: select a product.`);
    }

    if (!item.batchId) {
      errors.push(`${lineLabel}: select a batch.`);
    }

    if (!item.gstRateId) {
      errors.push(`${lineLabel}: select a GST rate.`);
    }

    if (!isValidQuantityInput(item.quantity)) {
      errors.push(`${lineLabel}: quantity must be greater than zero and support up to 3 decimal places.`);
    }

    if (!isValidDiscountInput(item.discountAmount)) {
      errors.push(`${lineLabel}: discount cannot be negative.`);
      continue;
    }

    if (parseBillingNumber(item.discountAmount) > calculateLineGross(item.quantity, item.saleRate)) {
      errors.push(`${lineLabel}: discount cannot exceed line value.`);
    }

    if (parseBillingNumber(item.quantity) > item.availableQuantity) {
      errors.push(`${lineLabel}: quantity cannot exceed selected batch stock.`);
    }

    if (item.availableQuantity <= 0) {
      errors.push(`${lineLabel}: this batch is out of stock.`);
    }

    if (parseBillingNumber(item.saleRate) < 0) {
      errors.push(`${lineLabel}: enter a valid selling rate.`);
    }
  }

  return errors;
}

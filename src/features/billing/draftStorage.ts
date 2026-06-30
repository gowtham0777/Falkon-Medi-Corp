import type { BillingDraft, BillingDraftItem } from "@/features/billing/types";

interface StoredBillingDraft {
  version: 2;
  draft: BillingDraft;
}

export interface BillingDraftStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isBillingDraftItem(value: unknown): value is BillingDraftItem {
  if (!value || typeof value !== "object") {
    return false;
  }

  const item = value as BillingDraftItem;
  return (
    isString(item.rowId) &&
    isString(item.productId) &&
    isString(item.batchId) &&
    isString(item.gstRateId) &&
    isString(item.descriptionSnapshot) &&
    isString(item.manufacturerSnapshot) &&
    isString(item.hsnSnapshot) &&
    isString(item.packSnapshot) &&
    isString(item.batchNumber) &&
    isString(item.expiryDate) &&
    typeof item.availableQuantity === "number" &&
    isString(item.quantity) &&
    isString(item.saleRate) &&
    isString(item.mrp) &&
    isString(item.discountAmount) &&
    (item.productName === undefined || isString(item.productName)) &&
    (item.sku === undefined || isString(item.sku))
  );
}

function isBillingDraft(value: unknown): value is BillingDraft {
  if (!value || typeof value !== "object") {
    return false;
  }

  const draft = value as BillingDraft;
  return (
    isString(draft.companyId) &&
    (draft.customerId === null || isString(draft.customerId)) &&
    isString(draft.customerSnapshot.code) &&
    isString(draft.customerSnapshot.name) &&
    isString(draft.customerSnapshot.billingAddress) &&
    isString(draft.customerSnapshot.gstin) &&
    isString(draft.customerSnapshot.stateCode) &&
    isString(draft.customerSnapshot.phone) &&
    isString(draft.invoiceDate) &&
    isString(draft.financialYear) &&
    isString(draft.orderNumber) &&
    isString(draft.orderDate) &&
    isString(draft.deliveryChallanNumber) &&
    isString(draft.deliveryChallanDate) &&
    isString(draft.referenceNumber) &&
    isString(draft.postingKey) &&
    Array.isArray(draft.items) &&
    draft.items.every((item) => isBillingDraftItem(item))
  );
}

export function billingDraftStorageKey(appUserId: string, companyId: string): string {
  return `medical-distribution-erp.billing-draft.v2:${appUserId}:${companyId}`;
}

export function loadBillingDraft(storage: BillingDraftStorage, key: string): BillingDraft | null {
  const raw = storage.getItem(key);
  if (!raw) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") {
      return null;
    }

    const stored = parsed as Partial<StoredBillingDraft>;
    if (stored.version !== 2 || !isBillingDraft(stored.draft)) {
      return null;
    }

    return stored.draft;
  } catch {
    return null;
  }
}

export function saveBillingDraft(storage: BillingDraftStorage, key: string, draft: BillingDraft): void {
  const stored: StoredBillingDraft = { version: 2, draft };
  storage.setItem(key, JSON.stringify(stored));
}

export function clearBillingDraft(storage: BillingDraftStorage, key: string): void {
  storage.removeItem(key);
}

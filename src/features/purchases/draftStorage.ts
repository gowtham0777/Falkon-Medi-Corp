import type { PurchaseDraft } from "./types";

interface StoredPurchaseDraft {
  version: 1;
  draft: PurchaseDraft;
}

export interface PurchaseDraftStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

type PurchaseDraftStorageLike =
  | PurchaseDraftStorage
  | Map<string, string>
  | {
      get(key: string): string | undefined;
      set(key: string, value: string): unknown;
      delete(key: string): unknown;
    };

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isPurchaseDraft(value: unknown): value is PurchaseDraft {
  if (!value || typeof value !== "object") {
    return false;
  }

  const draft = value as {
    companyId?: unknown;
    supplierId?: unknown;
    supplierSnapshot?: unknown;
    supplierInvoiceNumber?: unknown;
    supplierInvoiceDate?: unknown;
    purchaseDate?: unknown;
    financialYear?: unknown;
    referenceNumber?: unknown;
    postingKey?: unknown;
    taxMode?: unknown;
    taxModeSource?: {
      companyStateCode?: unknown;
      supplierStateCode?: unknown;
    } | null;
    rows?: unknown;
    activeRowId?: unknown;
  };
  return (
    isString(draft.companyId) &&
    isString(draft.supplierId) &&
    (() => {
      if (draft.supplierSnapshot === null) {
        return true;
      }

      if (typeof draft.supplierSnapshot !== "object") {
        return false;
      }

      const supplierSnapshot = draft.supplierSnapshot as {
        id?: unknown;
        code?: unknown;
        name?: unknown;
        gstin?: unknown;
        stateCode?: unknown;
        address?: unknown;
        phone?: unknown;
      };

      return (
        isString(supplierSnapshot.id) &&
        isString(supplierSnapshot.code) &&
        isString(supplierSnapshot.name) &&
        isString(supplierSnapshot.gstin) &&
        isString(supplierSnapshot.stateCode) &&
        isString(supplierSnapshot.address) &&
        isString(supplierSnapshot.phone)
      );
    })() &&
    isString(draft.supplierInvoiceNumber) &&
    isString(draft.supplierInvoiceDate) &&
    isString(draft.purchaseDate) &&
    isString(draft.financialYear) &&
    isString(draft.referenceNumber) &&
    isString(draft.postingKey) &&
    isString(draft.taxMode) &&
    draft.taxModeSource !== null &&
    typeof draft.taxModeSource === "object" &&
    (draft.taxModeSource.companyStateCode === null || isString(draft.taxModeSource.companyStateCode)) &&
    (draft.taxModeSource.supplierStateCode === null || isString(draft.taxModeSource.supplierStateCode)) &&
    Array.isArray(draft.rows) &&
    draft.rows.every(
      (row) =>
        typeof row === "object" &&
        row !== null &&
        isString((row as { id?: unknown }).id) &&
        ((row as { batchId?: unknown }).batchId === null || isString((row as { batchId?: unknown }).batchId))
    ) &&
    isString(draft.activeRowId)
  );
}

export function purchaseDraftStorageKey(appUserId: string, companyId: string): string {
  return `medical-distribution-erp.purchase-draft.v1:${appUserId}:${companyId}`;
}

export function loadPurchaseDraft(storage: PurchaseDraftStorage, key: string): PurchaseDraft | null {
  const raw = readStorageValue(storage, key);
  if (!raw) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") {
      return null;
    }

    const stored = parsed as Partial<StoredPurchaseDraft>;
    if (stored.version !== 1 || !isPurchaseDraft(stored.draft)) {
      return null;
    }

    return stored.draft;
  } catch {
    return null;
  }
}

export function savePurchaseDraft(storage: PurchaseDraftStorage, key: string, draft: PurchaseDraft): void {
  const stored: StoredPurchaseDraft = { version: 1, draft };
  writeStorageValue(storage, key, JSON.stringify(stored));
}

export function clearPurchaseDraft(storage: PurchaseDraftStorage, key: string): void {
  deleteStorageValue(storage, key);
}

function readStorageValue(storage: PurchaseDraftStorageLike, key: string): string | null {
  if ("getItem" in storage) {
    return storage.getItem(key);
  }

  if ("get" in storage) {
    return storage.get(key) ?? null;
  }

  return null;
}

function writeStorageValue(storage: PurchaseDraftStorageLike, key: string, value: string): void {
  if ("setItem" in storage) {
    storage.setItem(key, value);
    return;
  }

  if ("set" in storage) {
    storage.set(key, value);
  }
}

function deleteStorageValue(storage: PurchaseDraftStorageLike, key: string): void {
  if ("removeItem" in storage) {
    storage.removeItem(key);
    return;
  }

  if ("delete" in storage) {
    storage.delete(key);
  }
}

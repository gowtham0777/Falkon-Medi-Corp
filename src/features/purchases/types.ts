import type { PurchaseStatus } from "@/services/supabase/database.types";

export interface PurchaseFinancialYearRecord {
  id: string;
  yearCode: string;
  startsOn: string;
  endsOn: string;
  isCurrent: boolean;
  isClosed: boolean;
}

export interface PurchaseSupplierSnapshot {
  id: string;
  code: string;
  name: string;
  gstin: string;
  stateCode: string;
  address: string;
  phone: string;
}

export interface PurchaseProductSnapshot {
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
  status: "active" | "inactive" | "discontinued";
  activeBatchCount?: number;
}

export interface PurchaseGstRateRecord {
  id: string;
  name: string;
  ratePercent: number;
  cgstPercent: number;
  sgstPercent: number;
  igstPercent: number;
}

export interface PurchaseBatchRecord {
  id: string;
  batchNumber: string;
  manufacturingDate: string | null;
  expiryDate: string;
  status: "active" | "blocked" | "expired" | "recalled";
}

export interface PurchaseDraftRow {
  id: string;
  productId: string;
  batchId: string | null;
  productSnapshot: string;
  manufacturerSnapshot: string;
  packSnapshot: string;
  hsnSnapshot: string;
  batchNumber: string;
  manufacturingDate: string;
  expiryDate: string;
  quantity: string;
  freeQuantity: string;
  purchaseRate: string;
  saleRate: string;
  mrp: string;
  discountAmount: string;
  gstRateId: string;
}

export interface PurchaseDraft {
  companyId: string;
  supplierId: string;
  supplierSnapshot: PurchaseSupplierSnapshot | null;
  supplierInvoiceNumber: string;
  supplierInvoiceDate: string;
  purchaseDate: string;
  financialYear: string;
  taxMode: "intra-state" | "inter-state" | "unknown";
  referenceNumber: string;
  postingKey: string;
  taxModeSource: {
    companyStateCode: string | null;
    supplierStateCode: string | null;
  };
  rows: PurchaseDraftRow[];
  activeRowId: string;
}

export type PurchaseWorkspaceTab = "new" | "history";

export interface PurchaseHistoryFilterState {
  supplierInvoiceNumber: string;
  purchaseNumber: string;
  supplierName: string;
  fromDate: string;
  toDate: string;
  status: "all" | PurchaseStatus;
}

export interface PurchasePostingReceipt {
  purchaseId: string;
  purchaseNumber: string;
  supplierInvoiceNumber: string;
  supplierName: string;
  purchaseDate: string;
  itemCount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
}

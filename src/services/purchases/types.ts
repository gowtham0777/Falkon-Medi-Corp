import type { CompanyScopedRequest } from "@/services/core/companyScope";
import type { PurchaseStatus } from "@/services/supabase/database.types";

export interface PurchaseLineInput {
  productId: string;
  batchNumber: string;
  expiryDate: string;
  manufacturingDate?: string | null;
  quantity: number;
  freeQuantity?: number;
  purchaseRate: number;
  saleRate: number;
  mrp: number;
  discountAmount?: number;
  gstRateId: string;
}

export interface IngestPurchaseRequest extends CompanyScopedRequest {
  supplierId: string;
  supplierInvoiceNumber: string;
  supplierInvoiceDate: string;
  financialYear: string;
  items: PurchaseLineInput[];
  createdBy: string;
  postingKey: string;
}

export interface IngestPurchaseResult {
  purchaseId: string;
}

export interface CancelPurchaseRequest extends CompanyScopedRequest {
  purchaseId: string;
  cancelledBy: string;
  cancellationReason: string;
}

export interface CancelPurchaseResult {
  purchaseId: string;
}

export interface PurchaseListFilters extends CompanyScopedRequest {
  search?: string;
  status?: PurchaseStatus;
  supplierId?: string;
  fromDate?: string;
  toDate?: string;
  limit?: number;
  offset?: number;
}

export interface PurchaseListRecord {
  id: string;
  purchaseNumber: string;
  supplierInvoiceNumber: string;
  supplierInvoiceDate: string;
  postingDate: string | null;
  financialYear: string;
  supplierId: string;
  supplierName: string;
  itemCount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
  status: PurchaseStatus;
  createdBy: string | null;
  createdAt: string;
}

export interface PurchaseItemDetail {
  id: string;
  productId: string;
  productName: string;
  manufacturerName: string | null;
  hsnCode: string;
  gstPercent: number;
  batchNumber: string;
  manufacturingDate: string | null;
  expiryDate: string;
  quantity: number;
  freeQuantity: number;
  purchaseRate: number;
  saleRate: number | null;
  mrp: number | null;
  discountAmount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
}

export interface PurchaseTaxBreakdownRecord {
  id: string;
  gstRateId: string;
  gstPercent: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  isReversal: boolean;
}

export interface PurchaseDetailRecord extends PurchaseListRecord {
  companyName: string;
  supplierGstin: string | null;
  supplierStateCode: string;
  supplierAddress: string;
  subtotalAmount: number;
  discountAmount: number;
  roundOffAmount: number;
  postedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  items: PurchaseItemDetail[];
  taxBreakdowns: PurchaseTaxBreakdownRecord[];
}

export interface FinancialYearOption {
  id: string;
  yearCode: string;
  startsOn: string;
  endsOn: string;
  isCurrent: boolean;
  isClosed: boolean;
}

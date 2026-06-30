import type { CompanyScopedRequest } from "@/services/core/companyScope";

export type SalesTaxMode = "intra-state" | "inter-state" | "unknown";
export type SalesLineReadiness = "checking" | "ready" | "insufficient_stock" | "missing_price" | "invalid_gst" | "invalid_quantity" | "invalid_discount" | "error";

export interface SalesInvoiceLineInput {
  productId: string;
  batchId: string;
  quantity: number;
  saleRate: number;
  discountAmount?: number;
  gstRateId: string;
  descriptionSnapshot?: string;
  manufacturerSnapshot?: string;
  hsnSnapshot?: string;
  packSnapshot?: string;
}

export interface SalesBatchOption {
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  availableQuantity: number;
  suggestedSaleRate: number | null;
  mrp: number | null;
}

export interface SalesGstRateOption {
  id: string;
  name: string;
  ratePercent: number;
  cgstPercent: number;
  sgstPercent: number;
  igstPercent: number;
}

export interface CreateSalesInvoiceRequest extends CompanyScopedRequest {
  customerId: string;
  invoiceDate: string;
  financialYear: string;
  items: SalesInvoiceLineInput[];
  createdBy: string;
  postingKey: string;
}

export interface CreateSalesInvoiceResult {
  invoiceId: string;
}

export interface SalesInvoicePostingReceipt {
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  financialYear: string;
  status: "posted" | "draft" | "cancelled";
  customerName: string;
  customerCode: string;
  gstin: string | null;
  stateCode: string;
  billingAddress: string;
  phone: string | null;
  createdAt: string;
  postedAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  subtotalAmount: number;
  discountAmount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  roundOffAmount: number;
  totalAmount: number;
  itemCount: number;
  totalQuantity: number;
  lines: SalesInvoicePostingReceiptLine[];
  taxBreakdowns: SalesInvoicePostingTaxBreakdown[];
}

export interface SalesInvoicePostingReceiptLine {
  lineNumber: number;
  productId: string;
  productName: string;
  sku: string;
  requestedQuantity: number;
  fulfilledQuantity: number;
  gstRateId: string;
  descriptionSnapshot: string;
  manufacturerSnapshot: string;
  hsnSnapshot: string;
  packSnapshot: string;
  batchNumberSnapshot: string;
  expiryDateSnapshot: string;
  saleRateSnapshot: number;
  mrpSnapshot: number;
  gstRatePercentSnapshot: number | null;
  grossAmount: number;
  discountAmount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
  allocations: SalesInvoicePostingReceiptAllocation[];
}

export interface SalesInvoicePostingReceiptAllocation {
  lineNumber: number;
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  quantity: number;
  saleRate: number;
  mrp: number;
  discountAmount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
}

export interface SalesInvoicePostingTaxBreakdown {
  gstRateId: string;
  gstRateName: string | null;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
}

export interface CancelSalesInvoiceRequest extends CompanyScopedRequest {
  invoiceId: string;
  cancelledBy: string;
  cancellationReason: string;
}

export interface CancelSalesInvoiceResult {
  invoiceId: string;
}

export interface SalesPriceHistoryRecord {
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  customerId: string;
  customerName: string;
  productId: string;
  productName: string;
  batchId: string | null;
  batchNumber: string | null;
  quantity: number;
  saleRate: number;
  discountAmount: number;
  totalAmount: number;
}

export interface SalesFefoAllocationPreviewRow {
  rank: number;
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  expiryLabel: string;
  availableQuantity: number;
  allocatedQuantity: number;
  saleRate: number | null;
  mrp: number | null;
  priceEffectiveFrom: string | null;
  priceEffectiveTo: string | null;
  isPriceValid: boolean;
  grossAmount: number;
  discountAmount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
}

export interface SalesLinePreview {
  lineStatus: SalesLineReadiness;
  blockingMessages: string[];
  requestedQuantity: number;
  allocatedQuantity: number;
  remainingQuantity: number;
  subtotal: number;
  discountTotal: number;
  taxableTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  lineTotal: number;
  gstRateId: string | null;
  gstPercent: number | null;
  gstStateMode: SalesTaxMode;
  allocations: SalesFefoAllocationPreviewRow[];
  customerHistory: SalesPriceHistoryRecord[];
  generalHistory: SalesPriceHistoryRecord[];
}

export interface SalesInvoicePreview {
  isReadyForPosting: boolean;
  blockingMessages: string[];
  totalRequestedQuantity: number;
  totalAllocatedQuantity: number;
  subtotal: number;
  discountTotal: number;
  taxableTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  grandTotal: number;
  lines: Record<string, SalesLinePreview>;
}

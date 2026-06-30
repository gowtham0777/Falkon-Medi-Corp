import type { CompanyRow } from "@/services/supabase/database.types";
import type { SalesInvoicePostingReceipt } from "@/services/sales/types";

export interface InvoiceCompanyHeaderViewModel {
  displayName: string;
  legalName: string;
  tradeName: string | null;
  registeredAddress: string;
  gstin: string;
  stateCode: string;
  phone: string | null;
  email: string | null;
  drugLicenseNumbers: string[];
}

export interface InvoiceCustomerHeaderViewModel {
  code: string;
  name: string;
  billingAddress: string;
  gstin: string | null;
  stateCode: string;
  phone: string | null;
}

export interface InvoiceHeaderViewModel {
  invoiceId: string;
  invoiceNumber: string;
  invoiceDate: string;
  invoiceDateDisplay: string;
  financialYear: string;
  orderNumber: string;
  orderDate: string;
  orderDateDisplay: string;
  deliveryChallanNumber: string;
  deliveryChallanDate: string;
  deliveryChallanDateDisplay: string;
  referenceNumber: string;
  postedAt: string | null;
  status: SalesInvoicePostingReceipt["status"];
  cancelledAt: string | null;
  cancellationReason: string | null;
}

export interface InvoiceLineViewModel {
  lineNumber: number;
  manufacturer: string;
  description: string;
  pack: string;
  hsn: string;
  batchNumber: string;
  expiryDate: string;
  expiryDateDisplay: string;
  quantity: number;
  saleRate: number;
  mrp: number | null;
  discountAmount: number;
  gstPercent: number | null;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
}

export interface InvoiceGstSummaryLine {
  gstLabel: string;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
}

export interface InvoiceTotalsViewModel {
  totalItems: number;
  totalQuantity: number;
  goodsValue: number;
  discountAmount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalBeforeRoundOff: number;
  roundOffAmount: number;
  netAmount: number;
  amountInWords: string;
}

export interface InvoiceFooterDetailsViewModel {
  bankName: string | null;
  accountNumber: string | null;
  branch: string | null;
  ifsc: string | null;
  terms: string[];
  jurisdiction: string | null;
}

export interface SalesInvoiceDocumentViewModel {
  company: InvoiceCompanyHeaderViewModel;
  customer: InvoiceCustomerHeaderViewModel;
  header: InvoiceHeaderViewModel;
  lines: InvoiceLineViewModel[];
  totals: InvoiceTotalsViewModel;
  gstSummary: InvoiceGstSummaryLine[];
  footer: InvoiceFooterDetailsViewModel;
}

export type InvoiceCompanySource = Pick<
  CompanyRow,
  "legal_name" | "trade_name" | "registered_address" | "gstin" | "state_code" | "phone" | "email" | "drug_license_number"
>;

export type InvoiceReceiptSource = SalesInvoicePostingReceipt;

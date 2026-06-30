import { getExpiryStatus } from "@/services/inventory/expiry";

import type {
  SalesFefoAllocationPreviewRow,
  SalesInvoicePreview,
  SalesLinePreview,
  SalesLineReadiness,
  SalesPriceHistoryRecord,
  SalesTaxMode
} from "@/services/sales/types";

export interface SalesAllocationPreviewSourceRow {
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  availableQuantity: number;
  allocatedQuantity: number;
  saleRate: number | null;
  mrp: number | null;
  priceEffectiveFrom: string | null;
  priceEffectiveTo: string | null;
  isPriceValid: boolean;
}

export interface SalesGstRatePreview {
  id: string;
  cgstPercent: number;
  sgstPercent: number;
  igstPercent: number;
}

export interface BuildSalesLinePreviewInput {
  lineStatus: SalesLineReadiness;
  blockingMessages: string[];
  requestedQuantity: number;
  discountAmount: number;
  gstRateId: string | null;
  gstPercent: number | null;
  gstRate: SalesGstRatePreview | null;
  gstStateMode: SalesTaxMode;
  invoiceDate: string;
  allocations: SalesAllocationPreviewSourceRow[];
  customerHistory: SalesPriceHistoryRecord[];
  generalHistory: SalesPriceHistoryRecord[];
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function distributeDiscountAcrossAllocations(
  rows: SalesAllocationPreviewSourceRow[],
  discountAmount: number,
  invoiceDate: string
): SalesFefoAllocationPreviewRow[] {
  let remainingDiscount = roundMoney(Math.max(discountAmount, 0));

  return rows.map((row, index) => {
    const grossAmount = roundMoney(row.allocatedQuantity * (row.saleRate ?? 0));
    const discountShare = row.isPriceValid ? roundMoney(Math.min(grossAmount, remainingDiscount)) : 0;
    remainingDiscount = roundMoney(Math.max(remainingDiscount - discountShare, 0));
    const taxableAmount = roundMoney(Math.max(grossAmount - discountShare, 0));

    return {
      rank: index + 1,
      batchId: row.batchId,
      batchNumber: row.batchNumber,
      expiryDate: row.expiryDate,
      expiryLabel: getExpiryStatus(row.expiryDate, invoiceDate),
      availableQuantity: row.availableQuantity,
      allocatedQuantity: row.allocatedQuantity,
      saleRate: row.saleRate,
      mrp: row.mrp,
      priceEffectiveFrom: row.priceEffectiveFrom,
      priceEffectiveTo: row.priceEffectiveTo,
      isPriceValid: row.isPriceValid && row.saleRate !== null && row.mrp !== null,
      grossAmount,
      discountAmount: discountShare,
      taxableAmount,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      totalAmount: taxableAmount
    };
  });
}

function calculateGstAmounts(taxableAmount: number, gstRate: SalesGstRatePreview | null, mode: SalesTaxMode) {
  if (!gstRate) {
    return {
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      totalTaxAmount: 0
    };
  }

  if (mode === "intra-state") {
    const cgstAmount = roundMoney((taxableAmount * gstRate.cgstPercent) / 100);
    const sgstAmount = roundMoney((taxableAmount * gstRate.sgstPercent) / 100);
    return { cgstAmount, sgstAmount, igstAmount: 0, totalTaxAmount: roundMoney(cgstAmount + sgstAmount) };
  }

  if (mode === "inter-state") {
    const igstAmount = roundMoney((taxableAmount * gstRate.igstPercent) / 100);
    return { cgstAmount: 0, sgstAmount: 0, igstAmount, totalTaxAmount: igstAmount };
  }

  return {
    cgstAmount: 0,
    sgstAmount: 0,
    igstAmount: 0,
    totalTaxAmount: 0
  };
}

export function buildSalesLinePreview(input: BuildSalesLinePreviewInput): SalesLinePreview {
  const allocations = distributeDiscountAcrossAllocations(input.allocations, input.discountAmount, input.invoiceDate);
  const subtotal = allocations.reduce((sum, row) => roundMoney(sum + row.grossAmount), 0);
  const discountTotal = allocations.reduce((sum, row) => roundMoney(sum + row.discountAmount), 0);
  const taxableTotal = allocations.reduce((sum, row) => roundMoney(sum + row.taxableAmount), 0);

  const allocationWithTax = allocations.map((row) => {
    const tax = calculateGstAmounts(row.taxableAmount, input.gstRate, input.gstStateMode);
    return {
      ...row,
      cgstAmount: tax.cgstAmount,
      sgstAmount: tax.sgstAmount,
      igstAmount: tax.igstAmount,
      totalAmount: roundMoney(row.taxableAmount + tax.totalTaxAmount)
    };
  });

  const cgstTotal = allocationWithTax.reduce((sum, row) => roundMoney(sum + row.cgstAmount), 0);
  const sgstTotal = allocationWithTax.reduce((sum, row) => roundMoney(sum + row.sgstAmount), 0);
  const igstTotal = allocationWithTax.reduce((sum, row) => roundMoney(sum + row.igstAmount), 0);
  const taxTotal = roundMoney(cgstTotal + sgstTotal + igstTotal);

  return {
    lineStatus: input.lineStatus,
    blockingMessages: input.blockingMessages,
    requestedQuantity: input.requestedQuantity,
    allocatedQuantity: allocationWithTax.reduce((sum, row) => roundMoney(sum + row.allocatedQuantity), 0),
    remainingQuantity: roundMoney(Math.max(input.requestedQuantity - allocationWithTax.reduce((sum, row) => sum + row.allocatedQuantity, 0), 0)),
    subtotal,
    discountTotal,
    taxableTotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    lineTotal: roundMoney(taxableTotal + taxTotal),
    gstRateId: input.gstRateId,
    gstPercent: input.gstPercent,
    gstStateMode: input.gstStateMode,
    allocations: allocationWithTax,
    customerHistory: input.customerHistory,
    generalHistory: input.generalHistory
  };
}

export function buildSalesInvoicePreview(lines: Record<string, SalesLinePreview>): SalesInvoicePreview {
  const lineList = Object.values(lines);

  return {
    isReadyForPosting: lineList.length > 0 && lineList.every((line) => line.lineStatus === "ready" && line.remainingQuantity === 0 && line.blockingMessages.length === 0),
    blockingMessages: [...new Set(lineList.flatMap((line) => line.blockingMessages))],
    totalRequestedQuantity: roundMoney(lineList.reduce((sum, line) => sum + line.requestedQuantity, 0)),
    totalAllocatedQuantity: roundMoney(lineList.reduce((sum, line) => sum + line.allocatedQuantity, 0)),
    subtotal: roundMoney(lineList.reduce((sum, line) => sum + line.subtotal, 0)),
    discountTotal: roundMoney(lineList.reduce((sum, line) => sum + line.discountTotal, 0)),
    taxableTotal: roundMoney(lineList.reduce((sum, line) => sum + line.taxableTotal, 0)),
    cgstTotal: roundMoney(lineList.reduce((sum, line) => sum + line.cgstTotal, 0)),
    sgstTotal: roundMoney(lineList.reduce((sum, line) => sum + line.sgstTotal, 0)),
    igstTotal: roundMoney(lineList.reduce((sum, line) => sum + line.igstTotal, 0)),
    grandTotal: roundMoney(lineList.reduce((sum, line) => sum + line.lineTotal, 0)),
    lines
  };
}

export function previewQuantityTotal(rows: SalesAllocationPreviewSourceRow[]): number {
  return roundMoney(rows.reduce((sum, row) => sum + row.allocatedQuantity, 0));
}

export function previewRequestedTotal(rows: SalesAllocationPreviewSourceRow[]): number {
  return roundMoney(rows.reduce((sum, row) => sum + row.availableQuantity, 0));
}

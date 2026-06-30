/* eslint-disable @typescript-eslint/restrict-template-expressions */
import type { BillingDraftItem } from "@/features/billing/types";
import type { SalesGstRateOption } from "@/services/sales/types";

export interface BillingLineCalculation {
  grossAmount: number;
  discountAmount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
}

export interface BillingGstSummaryRow {
  gstRateId: string;
  gstRateLabel: string;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
}

export interface BillingTotals {
  totalItems: number;
  totalQuantity: number;
  goodsValue: number;
  productDiscount: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalBeforeRoundOff: number;
  roundOff: number;
  netAmount: number;
}

export type BillingTaxMode = "intra-state" | "inter-state" | "unknown";

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundQuantity(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export function parseInvoiceNumberInput(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function isValidQuantity(value: string): boolean {
  return /^(?:0|[1-9]\d*)(?:\.\d{1,3})?$/.test(value.trim()) && parseInvoiceNumberInput(value) > 0;
}

export function isValidDiscount(value: string): boolean {
  return /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value.trim()) && parseInvoiceNumberInput(value) >= 0;
}

function normalizeStateCode(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed.padStart(2, "0") : null;
}

export function getBillingTaxMode(companyStateCode: string | null, customerStateCode: string | null): BillingTaxMode {
  const normalizedCompany = normalizeStateCode(companyStateCode);
  const normalizedCustomer = normalizeStateCode(customerStateCode);

  if (!normalizedCompany || !normalizedCustomer) {
    return "unknown";
  }

  return normalizedCompany === normalizedCustomer ? "intra-state" : "inter-state";
}

export function calculateLineGross(quantity: string, saleRate: string): number {
  return roundMoney(parseInvoiceNumberInput(quantity) * parseInvoiceNumberInput(saleRate));
}

function calculateTaxAmounts(taxableAmount: number, gstRate: SalesGstRateOption | null, taxMode: BillingTaxMode) {
  if (!gstRate || taxableAmount <= 0) {
    return { cgstAmount: 0, sgstAmount: 0, igstAmount: 0, totalTaxAmount: 0 };
  }

  const resolvedTaxMode = taxMode === "unknown"
    ? gstRate.cgstPercent > 0 || gstRate.sgstPercent > 0
      ? "intra-state"
      : "inter-state"
    : taxMode;

  if (resolvedTaxMode === "intra-state") {
    const cgstAmount = roundMoney((taxableAmount * gstRate.cgstPercent) / 100);
    const sgstAmount = roundMoney((taxableAmount * gstRate.sgstPercent) / 100);
    return { cgstAmount, sgstAmount, igstAmount: 0, totalTaxAmount: roundMoney(cgstAmount + sgstAmount) };
  }

  const igstAmount = roundMoney((taxableAmount * gstRate.igstPercent) / 100);
  return { cgstAmount: 0, sgstAmount: 0, igstAmount, totalTaxAmount: igstAmount };
}

export function calculateBillingLine(
  item: BillingDraftItem,
  taxMode: BillingTaxMode,
  gstRate: SalesGstRateOption | null
): BillingLineCalculation {
  const quantity = parseInvoiceNumberInput(item.quantity);
  const rate = parseInvoiceNumberInput(item.saleRate);
  const discountInput = parseInvoiceNumberInput(item.discountAmount);
  const grossAmount = roundMoney(quantity * rate);
  const discountAmount = roundMoney(Math.min(Math.max(discountInput, 0), grossAmount));
  const taxableAmount = roundMoney(Math.max(grossAmount - discountAmount, 0));
  const tax = calculateTaxAmounts(taxableAmount, gstRate, taxMode);

  return {
    grossAmount,
    discountAmount,
    taxableAmount,
    cgstAmount: tax.cgstAmount,
    sgstAmount: tax.sgstAmount,
    igstAmount: tax.igstAmount,
    totalAmount: roundMoney(taxableAmount + tax.totalTaxAmount)
  };
}

export function calculateBillingTotals(
  items: BillingDraftItem[],
  taxMode: BillingTaxMode,
  gstRateLookup: Map<string, SalesGstRateOption>
): BillingTotals {
  let totalQuantity = 0;
  let goodsValue = 0;
  let productDiscount = 0;
  let taxableValue = 0;
  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;

  for (const item of items) {
    const gstRate = gstRateLookup.get(item.gstRateId) ?? null;
    const line = calculateBillingLine(item, taxMode, gstRate);
    totalQuantity = roundQuantity(totalQuantity + parseInvoiceNumberInput(item.quantity));
    goodsValue = roundMoney(goodsValue + line.grossAmount);
    productDiscount = roundMoney(productDiscount + line.discountAmount);
    taxableValue = roundMoney(taxableValue + line.taxableAmount);
    cgstAmount = roundMoney(cgstAmount + line.cgstAmount);
    sgstAmount = roundMoney(sgstAmount + line.sgstAmount);
    igstAmount = roundMoney(igstAmount + line.igstAmount);
  }

  const totalBeforeRoundOff = roundMoney(taxableValue + cgstAmount + sgstAmount + igstAmount);
  const roundedNetAmount = Math.round(totalBeforeRoundOff);
  const roundOff = roundMoney(roundedNetAmount - totalBeforeRoundOff);
  const netAmount = roundMoney(totalBeforeRoundOff + roundOff);

  return {
    totalItems: items.length,
    totalQuantity,
    goodsValue,
    productDiscount,
    taxableValue,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalBeforeRoundOff,
    roundOff,
    netAmount
  };
}

export function buildBillingGstSummary(
  items: BillingDraftItem[],
  taxMode: BillingTaxMode,
  gstRateLookup: Map<string, SalesGstRateOption>
): BillingGstSummaryRow[] {
  const summary = new Map<string, BillingGstSummaryRow>();

  for (const item of items) {
    const gstRate = gstRateLookup.get(item.gstRateId);
    if (!gstRate) {
      continue;
    }

    const key = item.gstRateId;
    const existing = summary.get(key) ?? {
      gstRateId: item.gstRateId,
      gstRateLabel: `${gstRate.ratePercent}%`,
      taxableAmount: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0
    };
    const line = calculateBillingLine(item, taxMode, gstRate);

    existing.taxableAmount = roundMoney(existing.taxableAmount + line.taxableAmount);
    existing.cgstAmount = roundMoney(existing.cgstAmount + line.cgstAmount);
    existing.sgstAmount = roundMoney(existing.sgstAmount + line.sgstAmount);
    existing.igstAmount = roundMoney(existing.igstAmount + line.igstAmount);
    summary.set(key, existing);
  }

  return [...summary.values()].sort((left, right) => Number.parseFloat(left.gstRateLabel) - Number.parseFloat(right.gstRateLabel));
}




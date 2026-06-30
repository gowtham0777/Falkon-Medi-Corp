import type { BillingFinancialYearRecord } from "@/features/billing/types";

export interface SalesHeaderValidationInput {
  invoiceDate: string;
  financialYear: BillingFinancialYearRecord | null;
  today?: string;
}

export interface SalesLineValidationInput {
  quantity: number;
  discountAmount: number;
  requestedQuantity: number;
  allocatedQuantity: number;
  remainingQuantity: number;
  hasActivePrice: boolean;
  hasValidGst: boolean;
  isQuantityValid: boolean;
  isQuantityPrecisionValid: boolean;
  isDiscountValid: boolean;
  isDiscountPrecisionValid: boolean;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function validateSalesHeader(input: SalesHeaderValidationInput): string[] {
  const errors: string[] = [];
  const today = input.today ?? new Date().toISOString().slice(0, 10);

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

export function validateSalesLine(input: SalesLineValidationInput): string[] {
  const errors: string[] = [];

  if (!input.isQuantityValid || !input.isQuantityPrecisionValid || input.quantity <= 0) {
    errors.push("Quantity must be greater than zero and support up to 3 decimal places.");
  }

  if (!input.isDiscountValid || !input.isDiscountPrecisionValid || input.discountAmount < 0) {
    errors.push("Discount cannot be negative.");
  }

  if (!input.hasActivePrice) {
    errors.push("No valid sale price for invoice date.");
  }

  if (!input.hasValidGst) {
    errors.push("GST rate is not valid for the invoice date.");
  }

  if (input.allocatedQuantity < input.requestedQuantity) {
    errors.push("Insufficient stock for the requested quantity.");
  }

  if (input.remainingQuantity > 0) {
    errors.push("Requested quantity could not be fully allocated by FEFO.");
  }

  return errors;
}

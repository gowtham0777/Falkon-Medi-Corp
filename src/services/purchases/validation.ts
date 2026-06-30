export interface PurchaseValidationProduct {
  id: string;
  requiresBatch: boolean;
  status: "active" | "inactive" | "discontinued";
}

export interface PurchaseValidationGstRate {
  id: string;
  ratePercent: number;
}

export interface PurchaseValidationSupplier {
  status: "active" | "inactive" | "blocked";
}

export interface PurchaseValidationLine {
  product: PurchaseValidationProduct | null;
  gstRate: PurchaseValidationGstRate | null;
  batchNumber: string;
  manufacturingDate: string;
  expiryDate: string;
  quantity: number;
  freeQuantity: number;
  purchaseRate: number;
  saleRate: number;
  mrp: number;
  discountAmount: number;
}

export interface PurchaseValidationInput {
  supplier: PurchaseValidationSupplier | null;
  supplierInvoiceNumber: string;
  supplierInvoiceDate: string;
  financialYear: {
    yearCode: string;
    startsOn: string;
    endsOn: string;
    isClosed: boolean;
  } | null;
  lines: PurchaseValidationLine[];
  today?: string;
}

export interface PurchaseLinePreview {
  grossAmount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
}

export interface PurchaseTotalsPreview extends PurchaseLinePreview {
  discountAmount: number;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculatePurchaseLinePreview(
  line: PurchaseValidationLine,
  companyStateCode: string | null,
  supplierStateCode: string | null
): PurchaseLinePreview {
  const grossAmount = roundMoney(line.quantity * line.purchaseRate);
  const taxableAmount = roundMoney(grossAmount - line.discountAmount);
  const gstPercent = line.gstRate?.ratePercent ?? 0;
  const isIntraState = Boolean(companyStateCode && supplierStateCode && companyStateCode === supplierStateCode);
  const cgstAmount = isIntraState ? roundMoney((taxableAmount * gstPercent) / 200) : 0;
  const sgstAmount = isIntraState ? roundMoney((taxableAmount * gstPercent) / 200) : 0;
  const igstAmount = isIntraState ? 0 : roundMoney((taxableAmount * gstPercent) / 100);

  return {
    grossAmount,
    taxableAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalAmount: roundMoney(taxableAmount + cgstAmount + sgstAmount + igstAmount)
  };
}

export function calculatePurchaseTotalsPreview(
  lines: PurchaseValidationLine[],
  companyStateCode: string | null,
  supplierStateCode: string | null
): PurchaseTotalsPreview {
  return lines.reduce<PurchaseTotalsPreview>(
    (totals, line) => {
      const preview = calculatePurchaseLinePreview(line, companyStateCode, supplierStateCode);

      return {
        grossAmount: roundMoney(totals.grossAmount + preview.grossAmount),
        discountAmount: roundMoney(totals.discountAmount + line.discountAmount),
        taxableAmount: roundMoney(totals.taxableAmount + preview.taxableAmount),
        cgstAmount: roundMoney(totals.cgstAmount + preview.cgstAmount),
        sgstAmount: roundMoney(totals.sgstAmount + preview.sgstAmount),
        igstAmount: roundMoney(totals.igstAmount + preview.igstAmount),
        totalAmount: roundMoney(totals.totalAmount + preview.totalAmount)
      };
    },
    { grossAmount: 0, discountAmount: 0, taxableAmount: 0, cgstAmount: 0, sgstAmount: 0, igstAmount: 0, totalAmount: 0 }
  );
}

export function validatePurchaseDraft(input: PurchaseValidationInput): string[] {
  const errors: string[] = [];
  const today = input.today ?? new Date().toISOString().slice(0, 10);

  if (input.supplier?.status !== "active") {
    errors.push("Select an active supplier.");
  }

  if (!input.supplierInvoiceNumber.trim()) {
    errors.push("Supplier invoice number is required.");
  }

  if (!input.supplierInvoiceDate) {
    errors.push("Supplier invoice date is required.");
  }

  if (!input.financialYear) {
    errors.push("Select an open financial year.");
  } else {
    if (input.financialYear.isClosed) {
      errors.push("The selected financial year is closed.");
    }

    if (
      input.supplierInvoiceDate &&
      (input.supplierInvoiceDate < input.financialYear.startsOn || input.supplierInvoiceDate > input.financialYear.endsOn)
    ) {
      errors.push("Supplier invoice date must be within the selected financial year.");
    }
  }

  if (input.lines.length === 0) {
    errors.push("Add at least one purchase item.");
  }

  const productBatchKeys = new Set<string>();

  input.lines.forEach((line, index) => {
    const label = `Line ${String(index + 1)}`;

    if (line.product?.status !== "active") {
      errors.push(`${label}: select an active product.`);
      return;
    }

    if (!line.batchNumber.trim()) {
      errors.push(`${label}: batch number is required.`);
    }

    const duplicateKey = `${line.product.id}:${line.batchNumber.trim().toLocaleUpperCase()}`;
    if (productBatchKeys.has(duplicateKey)) {
      errors.push(`${label}: duplicate product and batch lines are not allowed.`);
    }
    productBatchKeys.add(duplicateKey);

    if (line.quantity <= 0) {
      errors.push(`${label}: quantity must be greater than zero.`);
    }

    if (line.freeQuantity < 0 || line.purchaseRate < 0 || line.saleRate < 0 || line.mrp < 0 || line.discountAmount < 0) {
      errors.push(`${label}: quantities, rates, MRP, and discount cannot be negative.`);
    }

    const grossAmount = roundMoney(line.quantity * line.purchaseRate);
    if (line.discountAmount > grossAmount) {
      errors.push(`${label}: discount cannot exceed gross line amount.`);
    }

    if (line.product.requiresBatch && !line.expiryDate) {
      errors.push(`${label}: expiry date is required.`);
    }

    if (line.expiryDate && line.expiryDate <= today) {
      errors.push(`${label}: expired batches are rejected by default.`);
    }

    if (line.manufacturingDate && line.expiryDate && line.expiryDate <= line.manufacturingDate) {
      errors.push(`${label}: expiry date must be after manufacturing date.`);
    }

    if (!line.gstRate?.id) {
      errors.push(`${label}: select a GST rate.`);
    }
  });

  return errors;
}

export function createPostingKey(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }

  return `${String(Date.now())}-${Math.random().toString(36).slice(2)}`;
}

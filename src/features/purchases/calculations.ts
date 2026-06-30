import type { PurchaseDraft, PurchaseDraftRow, PurchaseGstRateRecord, PurchaseSupplierSnapshot } from "./types";

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function parsePurchaseNumber(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function isValidDecimal3(value: string): boolean {
  return /^(?:0|[1-9]\d*)(?:\.\d{1,3})?$/.test(value.trim());
}

export function isValidMoney(value: string): boolean {
  return /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(value.trim());
}

export function getPurchaseTaxMode(companyStateCode: string | null, supplierStateCode: string | null): "intra-state" | "inter-state" | "unknown" {
  if (!companyStateCode || !supplierStateCode) {
    return "unknown";
  }

  return companyStateCode === supplierStateCode ? "intra-state" : "inter-state";
}

export function calculatePurchaseLinePreview(
  row: PurchaseDraftRow,
  gstRate: PurchaseGstRateRecord | null,
  taxMode: "intra-state" | "inter-state" | "unknown"
) {
  const quantity = parsePurchaseNumber(row.quantity);
  const purchaseRate = parsePurchaseNumber(row.purchaseRate);
  const discountAmount = parsePurchaseNumber(row.discountAmount);
  const gstPercent = gstRate?.ratePercent ?? 0;
  const grossAmount = roundMoney(quantity * purchaseRate);
  const taxableAmount = roundMoney(Math.max(grossAmount - discountAmount, 0));
  const isIntraState = taxMode === "intra-state";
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

export function calculatePurchaseTotals(
  rows: PurchaseDraftRow[],
  gstRates: Map<string, PurchaseGstRateRecord>,
  taxMode: "intra-state" | "inter-state" | "unknown"
) {
  return rows.reduce(
    (totals, row) => {
      const preview = calculatePurchaseLinePreview(row, gstRates.get(row.gstRateId) ?? null, taxMode);
      return {
        itemCount: totals.itemCount + 1,
        quantityTotal: roundMoney(totals.quantityTotal + parsePurchaseNumber(row.quantity)),
        freeQuantityTotal: roundMoney(totals.freeQuantityTotal + parsePurchaseNumber(row.freeQuantity)),
        grossAmount: roundMoney(totals.grossAmount + preview.grossAmount),
        discountAmount: roundMoney(totals.discountAmount + parsePurchaseNumber(row.discountAmount)),
        taxableAmount: roundMoney(totals.taxableAmount + preview.taxableAmount),
        cgstAmount: roundMoney(totals.cgstAmount + preview.cgstAmount),
        sgstAmount: roundMoney(totals.sgstAmount + preview.sgstAmount),
        igstAmount: roundMoney(totals.igstAmount + preview.igstAmount),
        roundOffAmount: 0,
        totalAmount: roundMoney(totals.totalAmount + preview.totalAmount)
      };
    },
    {
      itemCount: 0,
      quantityTotal: 0,
      freeQuantityTotal: 0,
      grossAmount: 0,
      discountAmount: 0,
      taxableAmount: 0,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      roundOffAmount: 0,
      totalAmount: 0
    }
  );
}

export function createPurchaseDraftRow(id: string, defaultGstRateId = ""): PurchaseDraftRow {
  return {
    id,
    productId: "",
    batchId: null,
    productSnapshot: "",
    manufacturerSnapshot: "",
    packSnapshot: "",
    hsnSnapshot: "",
    batchNumber: "",
    manufacturingDate: "",
    expiryDate: "",
    quantity: "",
    freeQuantity: "0",
    purchaseRate: "",
    saleRate: "",
    mrp: "",
    discountAmount: "0",
    gstRateId: defaultGstRateId
  };
}

export function normalizeSupplierSnapshot(snapshot: PurchaseSupplierSnapshot | null): PurchaseSupplierSnapshot | null {
  if (!snapshot) {
    return null;
  }

  return {
    id: snapshot.id,
    code: snapshot.code.trim(),
    name: snapshot.name.trim(),
    gstin: snapshot.gstin.trim(),
    stateCode: snapshot.stateCode.trim(),
    address: snapshot.address.trim(),
    phone: snapshot.phone.trim()
  };
}

export function buildPurchaseIngestRequest(input: {
  draft: PurchaseDraft;
  companyId: string;
  createdBy: string;
  items: {
    productId: string;
    batchNumber: string;
    manufacturingDate: string | null;
    expiryDate: string;
    quantity: number;
    freeQuantity: number;
    purchaseRate: number;
    saleRate: number;
    mrp: number;
    discountAmount: number;
    gstRateId: string;
  }[];
}) {
  return {
    companyId: input.companyId,
    supplierId: input.draft.supplierId,
    supplierInvoiceNumber: input.draft.supplierInvoiceNumber.trim(),
    supplierInvoiceDate: input.draft.supplierInvoiceDate,
    financialYear: input.draft.financialYear,
    postingKey: input.draft.postingKey,
    createdBy: input.createdBy,
    items: input.items
  };
}

export function isBlankPurchaseRow(row: PurchaseDraftRow): boolean {
  return (
    !row.productId &&
    !row.productSnapshot.trim() &&
    !row.manufacturerSnapshot.trim() &&
    !row.packSnapshot.trim() &&
    !row.hsnSnapshot.trim() &&
    !row.batchNumber.trim() &&
    !row.expiryDate.trim() &&
    !row.quantity.trim() &&
    !row.purchaseRate.trim() &&
    !row.saleRate.trim() &&
    !row.mrp.trim() &&
    (!row.discountAmount.trim() || row.discountAmount.trim() === "0") &&
    (!row.freeQuantity.trim() || row.freeQuantity.trim() === "0")
  );
}

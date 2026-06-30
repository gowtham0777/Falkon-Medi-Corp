import { amountToWords } from "@/features/billing/amountInWords";
import type {
  InvoiceCompanySource,
  InvoiceFooterDetailsViewModel,
  InvoiceGstSummaryLine,
  InvoiceLineViewModel,
  InvoiceTotalsViewModel,
  SalesInvoiceDocumentViewModel,
  InvoiceReceiptSource
} from "@/features/invoices/types";

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function formatAmountInWords(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    return amountToWords(0);
  }

  const normalized = roundMoney(amount);
  const rupees = Math.floor(normalized);
  const paise = Math.round((normalized - rupees) * 100);

  if (paise === 0) {
    return amountToWords(rupees);
  }

  const rupeesWords = amountToWords(rupees).replace(/^Rupees\s+/i, "").replace(/\s+Only$/i, "").trim();
  const paiseWords = amountToWords(paise).replace(/^Rupees\s+/i, "").replace(/\s+Only$/i, "").trim();

  if (rupees === 0) {
    return `Rupees Zero and ${paiseWords} Paise Only`;
  }

  return `Rupees ${rupeesWords} and ${paiseWords} Paise Only`;
}

function formatQuantity(quantity: number): number {
  return roundMoney(quantity);
}

function sum(values: number[]): number {
  return roundMoney(values.reduce((total, value) => total + value, 0));
}

function valueOrEmpty(value: string | null | undefined): string {
  return value?.trim() ?? "";
}

function formatDisplayDate(value: string | null | undefined): string {
  const trimmed = valueOrEmpty(value);
  if (!trimmed) {
    return "";
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return trimmed;
  }

  const day = String(parsed.getDate()).padStart(2, "0");
  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const year = String(parsed.getFullYear());
  return `${day}/${month}/${year}`;
}

function formatDisplayExpiry(value: string | null | undefined): string {
  const trimmed = valueOrEmpty(value);
  if (!trimmed) {
    return "";
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return trimmed;
  }

  const month = String(parsed.getMonth() + 1).padStart(2, "0");
  const year = String(parsed.getFullYear()).slice(-2);
  return `${month}/${year}`;
}

function toOptionalList(value: string | null | undefined): string[] {
  const trimmed = valueOrEmpty(value);
  return trimmed ? [trimmed] : [];
}

export interface BuildSalesInvoiceDocumentViewModelInput {
  company: InvoiceCompanySource;
  receipt: InvoiceReceiptSource;
  footer?: Partial<InvoiceFooterDetailsViewModel>;
}

export function buildSalesInvoiceDocumentViewModel({
  company,
  receipt,
  footer
}: BuildSalesInvoiceDocumentViewModelInput): SalesInvoiceDocumentViewModel {
  const companyStateCode = valueOrEmpty(company.state_code);
  const customerStateCode = valueOrEmpty(receipt.stateCode);
  const isInterstateSale = Boolean(companyStateCode && customerStateCode && companyStateCode !== customerStateCode);

  const lines: InvoiceLineViewModel[] = receipt.lines.map((line, index) => {
    const allocation = line.allocations[0] ?? null;
    const gstPercent = line.gstRatePercentSnapshot === null ? null : roundMoney(line.gstRatePercentSnapshot);
    const cgstRate = gstPercent === null ? 0 : isInterstateSale ? 0 : roundMoney(gstPercent / 2);
    const sgstRate = gstPercent === null ? 0 : isInterstateSale ? 0 : roundMoney(gstPercent / 2);
    const igstRate = gstPercent === null ? 0 : isInterstateSale ? roundMoney(gstPercent) : 0;
    const saleRate = Number.isFinite(line.saleRateSnapshot) ? roundMoney(line.saleRateSnapshot) : roundMoney(allocation?.saleRate ?? 0);
    const quantity = formatQuantity(line.fulfilledQuantity || line.requestedQuantity);
    const grossAmount = roundMoney(saleRate * quantity);
    const discountAmount = roundMoney(line.discountAmount);
    const taxableAmount = Number.isFinite(line.taxableAmount) ? roundMoney(line.taxableAmount) : roundMoney(grossAmount - discountAmount);
    const cgstAmount = Number.isFinite(line.cgstAmount) ? roundMoney(line.cgstAmount) : 0;
    const sgstAmount = Number.isFinite(line.sgstAmount) ? roundMoney(line.sgstAmount) : 0;
    const igstAmount = Number.isFinite(line.igstAmount) ? roundMoney(line.igstAmount) : 0;
    const lineTotal = roundMoney(taxableAmount + cgstAmount + sgstAmount + igstAmount);
    return {
      lineNumber: line.lineNumber || index + 1,
      manufacturer: valueOrEmpty(line.manufacturerSnapshot),
      description: valueOrEmpty(line.descriptionSnapshot || line.productName),
      pack: valueOrEmpty(line.packSnapshot),
      hsn: valueOrEmpty(line.hsnSnapshot),
      batchNumber: valueOrEmpty(line.batchNumberSnapshot || allocation?.batchNumber),
      expiryDate: valueOrEmpty(line.expiryDateSnapshot || allocation?.expiryDate),
      expiryDateDisplay: formatDisplayExpiry(line.expiryDateSnapshot || allocation?.expiryDate),
      quantity,
      saleRate,
      mrp: Number.isFinite(line.mrpSnapshot) ? roundMoney(line.mrpSnapshot) : null,
      discountAmount,
      gstPercent,
      cgstRate,
      sgstRate,
      igstRate,
      taxableAmount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      lineTotal
    };
  });

  const gstSummaryByRate = new Map<string, InvoiceGstSummaryLine & { order: number }>();
  receipt.taxBreakdowns.forEach((row, index) => {
    const matchingLine = receipt.lines.find((line) => line.gstRateId === row.gstRateId);
    const gstPercent = matchingLine?.gstRatePercentSnapshot ?? null;
    const gstLabel = gstPercent !== null ? `GST ${String(gstPercent)}%` : row.gstRateName ?? "GST";
    gstSummaryByRate.set(row.gstRateId, {
      order: index,
      gstLabel,
      taxableAmount: roundMoney(row.taxableAmount),
      cgstAmount: roundMoney(row.cgstAmount),
      sgstAmount: roundMoney(row.sgstAmount),
      igstAmount: roundMoney(row.igstAmount)
    });
  });

  const totals: InvoiceTotalsViewModel = {
    totalItems: receipt.itemCount,
    totalQuantity: sum(lines.map((line) => line.quantity)),
    goodsValue: sum(lines.map((line) => roundMoney(line.saleRate * line.quantity))),
    discountAmount: sum(lines.map((line) => line.discountAmount)),
    taxableAmount: sum(lines.map((line) => line.taxableAmount)),
    cgstAmount: sum(lines.map((line) => line.cgstAmount)),
    sgstAmount: sum(lines.map((line) => line.sgstAmount)),
    igstAmount: sum(lines.map((line) => line.igstAmount)),
    totalBeforeRoundOff: sum(lines.map((line) => line.lineTotal)),
    roundOffAmount: roundMoney(receipt.roundOffAmount),
    netAmount: roundMoney(sum(lines.map((line) => line.lineTotal)) + receipt.roundOffAmount),
    amountInWords: formatAmountInWords(sum(lines.map((line) => line.lineTotal)) + receipt.roundOffAmount)
  };

  const companyDisplayName = valueOrEmpty(company.trade_name) || valueOrEmpty(company.legal_name);
  const footerDetails: InvoiceFooterDetailsViewModel = {
    bankName: footer?.bankName ?? null,
    accountNumber: footer?.accountNumber ?? null,
    branch: footer?.branch ?? null,
    ifsc: footer?.ifsc ?? null,
    terms: footer?.terms ?? [],
    jurisdiction: footer?.jurisdiction ?? null
  };

  return {
    company: {
      displayName: companyDisplayName,
      legalName: valueOrEmpty(company.legal_name),
      tradeName: company.trade_name,
      registeredAddress: valueOrEmpty(company.registered_address),
      gstin: valueOrEmpty(company.gstin),
      stateCode: valueOrEmpty(company.state_code),
      phone: company.phone,
      email: company.email,
      drugLicenseNumbers: toOptionalList(company.drug_license_number)
    },
    customer: {
      code: valueOrEmpty(receipt.customerCode),
      name: valueOrEmpty(receipt.customerName),
      billingAddress: valueOrEmpty(receipt.billingAddress),
      gstin: receipt.gstin?.trim() ?? null,
      stateCode: valueOrEmpty(receipt.stateCode),
      phone: receipt.phone?.trim() ?? null
    },
    header: {
      invoiceId: receipt.invoiceId,
      invoiceNumber: receipt.invoiceNumber,
      invoiceDate: receipt.invoiceDate,
      invoiceDateDisplay: formatDisplayDate(receipt.invoiceDate),
      financialYear: receipt.financialYear,
      orderNumber: "",
      orderDate: "",
      orderDateDisplay: "",
      deliveryChallanNumber: "",
      deliveryChallanDate: "",
      deliveryChallanDateDisplay: "",
      referenceNumber: "",
      postedAt: receipt.postedAt,
      status: receipt.status,
      cancelledAt: receipt.cancelledAt,
      cancellationReason: receipt.cancellationReason
    },
    lines,
    totals,
    gstSummary: [...gstSummaryByRate.values()].sort((left, right) => left.order - right.order),
    footer: footerDetails
  };
}

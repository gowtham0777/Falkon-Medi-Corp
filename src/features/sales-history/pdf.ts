import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

import type { CompanyMembership } from "@/services/company/CompanyMembershipService";
import { getMonthRangeLabel } from "./dateRanges";
import { buildRegisterColumnTotals } from "./summary";
import type {
  SalesHistoryGstRateGroup,
  SalesHistoryGstSummaryRecord,
  SalesHistoryMonthRange,
  SalesHistoryRegisterRow
} from "./types";

interface DownloadMonthlyGstSummaryPdfArgs {
  company: CompanyMembership;
  financialYear: string;
  monthRange: SalesHistoryMonthRange;
  registerRows: SalesHistoryRegisterRow[];
  gstRateGroups: SalesHistoryGstRateGroup[];
  gstSummaryRows: SalesHistoryGstSummaryRecord[];
  totals: {
    postedInvoiceCount: number;
    cancelledInvoiceCount: number;
    totalTaxableAmount: number;
    totalCgstAmount: number;
    totalSgstAmount: number;
    totalIgstAmount: number;
    totalTaxAmount: number;
    totalRoundOffAmount: number;
    totalNetAmount: number;
  };
  formatMoney: (value: number) => string;
  formatDate: (value: string) => string;
}

function createRateColumns(gstRateGroups: SalesHistoryGstRateGroup[]) {
  return gstRateGroups.flatMap((group) => [
    { header: `${group.gstRateLabel} Taxable`, key: `${group.gstRateId}-taxable`, gstRateId: group.gstRateId, valueKey: "taxableAmount" as const },
    { header: `${group.gstRateLabel} CGST`, key: `${group.gstRateId}-cgst`, gstRateId: group.gstRateId, valueKey: "cgstAmount" as const },
    { header: `${group.gstRateLabel} SGST`, key: `${group.gstRateId}-sgst`, gstRateId: group.gstRateId, valueKey: "sgstAmount" as const },
    { header: `${group.gstRateLabel} IGST`, key: `${group.gstRateId}-igst`, gstRateId: group.gstRateId, valueKey: "igstAmount" as const }
  ]);
}

function getNextTableStartY(doc: jsPDF, fallback: number): number {
  const typedDoc = doc as jsPDF & { lastAutoTable?: { finalY?: number } };
  return (typedDoc.lastAutoTable?.finalY ?? fallback) + 8;
}

export function downloadMonthlyGstSummaryPdf({
  company,
  financialYear,
  monthRange,
  registerRows,
  gstRateGroups,
  gstSummaryRows,
  totals,
  formatMoney,
  formatDate
}: DownloadMonthlyGstSummaryPdfArgs) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const left = 8;
  const right = 8;
  const contentWidth = pageWidth - left - right;
  const printableMonth = getMonthRangeLabel(monthRange);
  const activeRows = registerRows.filter((row) => row.status === "posted");
  const registerTotals = buildRegisterColumnTotals(activeRows, gstRateGroups);
  const rateColumns = createRateColumns(gstRateGroups);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.text("Monthly GST Summary", left, 12);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`${company.tradeName ?? company.legalName} | Financial Year ${financialYear} | ${printableMonth}`, left, 18);
  doc.text(`Posted ${String(totals.postedInvoiceCount)} | Cancelled ${String(totals.cancelledInvoiceCount)}`, pageWidth - right, 18, { align: "right" });

  const registerHeader = [
    "Bill No.",
    "Bill Date",
    "Customer",
    ...rateColumns.map((column) => column.header),
    "Net Amount"
  ];

  const registerBody = registerRows.map((invoice) => [
    invoice.invoiceNumber,
    formatDate(invoice.invoiceDate),
    invoice.customerName || "-",
    ...rateColumns.map((column) => formatMoney(invoice.gstAmountsByRate[column.gstRateId]?.[column.valueKey] ?? 0)),
    formatMoney(invoice.netAmount)
  ]);

  autoTable(doc, {
    head: [registerHeader],
    body: registerBody,
    startY: 22,
    styles: { font: "helvetica", fontSize: 7, cellPadding: 1.3, overflow: "linebreak", valign: "middle" },
    headStyles: { fillColor: [240, 244, 248], textColor: 30, lineColor: [210, 214, 220], lineWidth: 0.2, fontStyle: "bold" },
    bodyStyles: { textColor: 25, lineColor: [224, 227, 232], lineWidth: 0.2 },
    alternateRowStyles: { fillColor: [252, 252, 253] },
    margin: { left, right },
    tableWidth: contentWidth,
    didParseCell: (hookData) => {
      if (hookData.section === "body" && hookData.column.index >= 3) {
        hookData.cell.styles.halign = "right";
        hookData.cell.styles.font = "helvetica";
      }
      if (hookData.section === "body" && hookData.column.index === 0) {
        hookData.cell.styles.fontStyle = "bold";
      }
    }
  });

  autoTable(doc, {
    head: [["GST Rate", "Taxable Value", "CGST", "SGST", "IGST", "Total Tax"]],
    body: gstSummaryRows.map((row) => [
      row.gstRateLabel,
      formatMoney(row.taxableAmount),
      formatMoney(row.cgstAmount),
      formatMoney(row.sgstAmount),
      formatMoney(row.igstAmount),
      formatMoney(row.totalTaxAmount)
    ]),
    startY: getNextTableStartY(doc, 22),
    styles: { font: "helvetica", fontSize: 8, cellPadding: 1.4, overflow: "linebreak" },
    headStyles: { fillColor: [240, 244, 248], textColor: 30, lineColor: [210, 214, 220], lineWidth: 0.2, fontStyle: "bold" },
    bodyStyles: { textColor: 25, lineColor: [224, 227, 232], lineWidth: 0.2 },
    alternateRowStyles: { fillColor: [252, 252, 253] },
    margin: { left, right }
  });

  autoTable(doc, {
    head: [["Summary", "Value"]],
    body: [
      ["Total taxable sales", formatMoney(totals.totalTaxableAmount)],
      ["Total CGST", formatMoney(totals.totalCgstAmount)],
      ["Total SGST", formatMoney(totals.totalSgstAmount)],
      ["Total IGST", formatMoney(totals.totalIgstAmount)],
      ["Total tax", formatMoney(totals.totalTaxAmount)],
      ["Total round-off", formatMoney(totals.totalRoundOffAmount)],
      ["Total net sales", formatMoney(totals.totalNetAmount)]
    ],
    startY: getNextTableStartY(doc, 22),
    styles: { font: "helvetica", fontSize: 8, cellPadding: 1.4 },
    headStyles: { fillColor: [240, 244, 248], textColor: 30, lineColor: [210, 214, 220], lineWidth: 0.2, fontStyle: "bold" },
    bodyStyles: { textColor: 25, lineColor: [224, 227, 232], lineWidth: 0.2 },
    margin: { left, right },
    tableWidth: 90
  });

  if (registerTotals.length > 0) {
    autoTable(doc, {
      head: [["GST Rate", "Taxable", "CGST", "SGST", "IGST"]],
      body: registerTotals.map((row, index) => [
        gstRateGroups[index]?.gstRateLabel ?? "-",
        formatMoney(row.taxableAmount),
        formatMoney(row.cgstAmount),
        formatMoney(row.sgstAmount),
        formatMoney(row.igstAmount)
      ]),
      startY: getNextTableStartY(doc, 22),
      styles: { font: "helvetica", fontSize: 8, cellPadding: 1.3 },
      headStyles: { fillColor: [240, 244, 248], textColor: 30, lineColor: [210, 214, 220], lineWidth: 0.2, fontStyle: "bold" },
      bodyStyles: { textColor: 25, lineColor: [224, 227, 232], lineWidth: 0.2 },
      margin: { left, right }
    });
  }

  doc.save(`monthly-gst-summary-${financialYear}-${monthRange.monthName.toLowerCase()}.pdf`);
}

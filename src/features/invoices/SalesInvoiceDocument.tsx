import type { SalesInvoiceDocumentViewModel } from "@/features/invoices/types";

interface SalesInvoiceDocumentProps {
  invoice: SalesInvoiceDocumentViewModel;
}

const moneyFormatter = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const quantityFormatter = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 3 });

function formatMoney(value: number): string {
  return moneyFormatter.format(value);
}

function formatQuantity(value: number): string {
  return quantityFormatter.format(value);
}

function formatOptional(value: string | null | undefined): string {
  return value?.trim() ? value.trim() : "-";
}

function formatTaxRate(value: number): string {
  if (!Number.isFinite(value) || value <= 0) {
    return "-";
  }

  return value % 1 === 0 ? `${value.toFixed(0)}%` : `${value.toFixed(1)}%`;
}

function printCellClass(extra = ""): string {
  return `border border-black px-[2px] py-[1.5px] align-top ${extra}`.trim();
}

function printHeaderCellClass(extra = ""): string {
  return `border border-black px-[2px] py-[1.5px] align-middle text-center font-bold ${extra}`.trim();
}

function printAmountClass(extra = ""): string {
  return `border border-black px-[3px] py-[1.5px] text-right whitespace-nowrap tabular-nums ${extra}`.trim();
}

const SUMMARY_GST_RATES = ["0%", "5%", "12%", "18%", "28%"] as const;
const MIN_VISIBLE_ROWS = 17;

function buildDescriptionLines(description: string, pack: string): string[] {
  const lines = [formatOptional(description)];

  if (pack.trim()) {
    lines.push(`Pack: ${pack.trim()}`);
  }

  return lines;
}

export function SalesInvoiceDocument({ invoice }: SalesInvoiceDocumentProps) {
  const fillerRowCount = Math.max(0, MIN_VISIBLE_ROWS - invoice.lines.length);
  const totalGstAmount = invoice.totals.cgstAmount + invoice.totals.sgstAmount + invoice.totals.igstAmount;
  const billingJurisdiction = (() => {
    if (invoice.footer.jurisdiction?.trim()) {
      return invoice.footer.jurisdiction.trim();
    }

    const parts = invoice.customer.billingAddress.split(",");
    const fallback = parts.length ? parts[parts.length - 1]?.trim() ?? "" : "";
    return fallback || null;
  })();

  return (
    <article className="invoice-document relative mx-auto min-h-[287mm] w-full max-w-[210mm] bg-white text-[#111]">
      {invoice.header.status === "cancelled" ? <div className="invoice-watermark">CANCELLED</div> : null}

      <section className="flex min-h-[287mm] flex-col border border-black">
        <header className="border-b border-black px-[4mm] py-[3mm] text-[9px] leading-[1.28]">
          <div className="grid grid-cols-[1.2fr_1fr] gap-4">
            <div>
              <div className="text-[17px] font-black uppercase leading-none tracking-[0.01em]">{invoice.company.displayName}</div>
              <div className="mt-[2mm] whitespace-pre-line">{invoice.company.registeredAddress}</div>
              <div className="mt-[4mm] space-y-[0.6mm]">
                <div>Email: {formatOptional(invoice.company.email)}</div>
                <div>Phone: {formatOptional(invoice.company.phone)}</div>
              </div>
            </div>

            <div className="text-[9px]">
              <div className="text-right text-[11px] font-bold uppercase leading-none">Tax Invoice</div>
              <div className="mt-[10mm] space-y-[1.2mm]">
                <div>{invoice.company.drugLicenseNumbers.length ? invoice.company.drugLicenseNumbers.join(", ") : "-"}</div>
                <div className="grid grid-cols-[26mm_3mm_1fr]">
                  <span>GSTIN</span>
                  <span>:</span>
                  <span>{formatOptional(invoice.company.gstin)}</span>
                </div>
                <div className="grid grid-cols-[26mm_3mm_1fr]">
                  <span>State Code</span>
                  <span>:</span>
                  <span>{formatOptional(invoice.company.stateCode)}</span>
                </div>
              </div>
            </div>
          </div>
        </header>

        <section className="grid grid-cols-[1.1fr_1fr] border-b border-black text-[9px] leading-[1.3]">
          <div className="border-r border-black px-[4mm] py-[3mm]">
            <div className="mb-[1.5mm] font-bold uppercase">Customer</div>
            <div className="grid grid-cols-[26mm_3mm_1fr]">
              <span>Customer Code</span>
              <span>:</span>
              <span className="font-bold">{formatOptional(invoice.customer.code)}</span>
            </div>
            <div className="mt-[1.2mm] font-bold uppercase">{formatOptional(invoice.customer.name)}</div>
            <div className="mt-[1.2mm] whitespace-pre-line font-bold uppercase">{formatOptional(invoice.customer.billingAddress)}</div>
            <div className="mt-[4mm] space-y-[0.8mm]">
              <div className="grid grid-cols-[20mm_3mm_1fr]">
                <span>GSTIN</span>
                <span>:</span>
                <span>{formatOptional(invoice.customer.gstin)}</span>
              </div>
              <div className="grid grid-cols-[20mm_3mm_1fr]">
                <span>State Code</span>
                <span>:</span>
                <span>{formatOptional(invoice.customer.stateCode)}</span>
              </div>
              <div className="grid grid-cols-[20mm_3mm_1fr]">
                <span>Phone</span>
                <span>:</span>
                <span>{formatOptional(invoice.customer.phone)}</span>
              </div>
            </div>
          </div>

          <div className="px-[4mm] py-[3mm]">
            <div className="space-y-[1mm]">
              <div className="grid grid-cols-[24mm_3mm_1fr]">
                <span>Bill No.</span>
                <span>:</span>
                <span className="font-bold">{invoice.header.invoiceNumber}</span>
              </div>
              <div className="grid grid-cols-[24mm_3mm_1fr]">
                <span>Bill Date</span>
                <span>:</span>
                <span className="font-bold">{invoice.header.invoiceDateDisplay}</span>
              </div>
              <div className="grid grid-cols-[24mm_3mm_1fr]">
                <span>Order No.</span>
                <span>:</span>
                <span className="font-bold">{formatOptional(invoice.header.orderNumber)}</span>
              </div>
              <div className="grid grid-cols-[24mm_3mm_1fr]">
                <span>Order Date</span>
                <span>:</span>
                <span className="font-bold">{invoice.header.orderDateDisplay || formatOptional(invoice.header.orderDate)}</span>
              </div>
              <div className="grid grid-cols-[24mm_3mm_1fr]">
                <span>D.T. DC No.</span>
                <span>:</span>
                <span className="font-bold">{formatOptional(invoice.header.deliveryChallanNumber)}</span>
              </div>
              <div className="grid grid-cols-[24mm_3mm_1fr]">
                <span>DC Date</span>
                <span>:</span>
                <span className="font-bold">{invoice.header.deliveryChallanDateDisplay || formatOptional(invoice.header.deliveryChallanDate)}</span>
              </div>
              <div className="grid grid-cols-[24mm_3mm_1fr]">
                <span>Reference No.</span>
                <span>:</span>
                <span className="font-bold">{formatOptional(invoice.header.referenceNumber)}</span>
              </div>
            </div>
          </div>
        </section>

        <section className="border-b border-black">
          <table className="w-full border-collapse table-fixed text-[8.2px] leading-[1.2]">
            <colgroup>
              <col style={{ width: "5%" }} />
              <col style={{ width: "30%" }} />
              <col style={{ width: "8%" }} />
              <col style={{ width: "9%" }} />
              <col style={{ width: "7%" }} />
              <col style={{ width: "5%" }} />
              <col style={{ width: "9%" }} />
              <col style={{ width: "6%" }} />
              <col style={{ width: "6%" }} />
              <col style={{ width: "6%" }} />
              <col style={{ width: "6%" }} />
              <col style={{ width: "6%" }} />
              <col style={{ width: "6%" }} />
              <col style={{ width: "11%" }} />
            </colgroup>
            <thead>
              <tr className="text-[7.8px] uppercase">
                <th rowSpan={2} className={printHeaderCellClass()}>S.No</th>
                <th rowSpan={2} className={printHeaderCellClass()}>Item Description</th>
                <th rowSpan={2} className={printHeaderCellClass()}>HSN Code</th>
                <th rowSpan={2} className={printHeaderCellClass()}>Batch</th>
                <th rowSpan={2} className={printHeaderCellClass()}>Expiry Date</th>
                <th rowSpan={2} className={printHeaderCellClass()}>Qty</th>
                <th rowSpan={2} className={printHeaderCellClass()}>Rate</th>
                <th colSpan={2} className={printHeaderCellClass()}>CGST</th>
                <th colSpan={2} className={printHeaderCellClass()}>SGST</th>
                <th colSpan={2} className={printHeaderCellClass()}>IGST</th>
                <th rowSpan={2} className={printHeaderCellClass()}>Amount</th>
              </tr>
              <tr className="text-[7.4px]">
                <th className={printHeaderCellClass()}>Rate</th>
                <th className={printHeaderCellClass()}>Amt</th>
                <th className={printHeaderCellClass()}>Rate</th>
                <th className={printHeaderCellClass()}>Amt</th>
                <th className={printHeaderCellClass()}>Rate</th>
                <th className={printHeaderCellClass()}>Amt</th>
              </tr>
            </thead>
            <tbody>
              {invoice.lines.map((line) => {
                const descriptionLines = buildDescriptionLines(line.description, line.pack);

                return (
                  <tr key={line.lineNumber} className="align-top">
                    <td className={printCellClass("text-center whitespace-nowrap")}>{line.lineNumber}</td>
                    <td className={printCellClass("whitespace-pre-line break-words")}>{descriptionLines.join("\n")}</td>
                    <td className={printCellClass("text-center whitespace-nowrap")}>{formatOptional(line.hsn)}</td>
                    <td className={printCellClass("text-center break-words")}>{formatOptional(line.batchNumber)}</td>
                    <td className={printCellClass("text-center whitespace-nowrap")}>{formatOptional(line.expiryDateDisplay || line.expiryDate)}</td>
                    <td className={printAmountClass("text-center")}>{formatQuantity(line.quantity)}</td>
                    <td className={printAmountClass("text-[8px]")}>{formatMoney(line.saleRate)}</td>
                    <td className={printAmountClass()}>{formatTaxRate(line.cgstRate)}</td>
                    <td className={printAmountClass()}>{formatMoney(line.cgstAmount)}</td>
                    <td className={printAmountClass()}>{formatTaxRate(line.sgstRate)}</td>
                    <td className={printAmountClass()}>{formatMoney(line.sgstAmount)}</td>
                    <td className={printAmountClass()}>{formatTaxRate(line.igstRate)}</td>
                    <td className={printAmountClass()}>{formatMoney(line.igstAmount)}</td>
                    <td className={printAmountClass("font-medium")}>{formatMoney(line.lineTotal)}</td>
                  </tr>
                );
              })}
              {Array.from({ length: fillerRowCount }, (_, index) => (
                <tr key={`filler-${String(index)}`} className="align-top">
                  <td className={printCellClass()}>&nbsp;</td>
                  <td className={printCellClass()}>&nbsp;</td>
                  <td className={printCellClass()}>&nbsp;</td>
                  <td className={printCellClass()}>&nbsp;</td>
                  <td className={printCellClass()}>&nbsp;</td>
                  <td className={printCellClass()}>&nbsp;</td>
                  <td className={printCellClass()}>&nbsp;</td>
                  <td className={printCellClass()}>&nbsp;</td>
                  <td className={printCellClass()}>&nbsp;</td>
                  <td className={printCellClass()}>&nbsp;</td>
                  <td className={printCellClass()}>&nbsp;</td>
                  <td className={printCellClass()}>&nbsp;</td>
                  <td className={printCellClass()}>&nbsp;</td>
                  <td className={printCellClass()}>&nbsp;</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="grid grid-cols-3 border-b border-black text-[9px] font-bold">
          <div className="border-r border-black px-[4mm] py-[2mm]">Total Items: {invoice.totals.totalItems}</div>
          <div className="border-r border-black px-[4mm] py-[2mm] text-center">Total Qty: {formatQuantity(invoice.totals.totalQuantity)}</div>
          <div className="px-[4mm] py-[2mm] text-right">Goods Value: {formatMoney(invoice.totals.goodsValue)}</div>
        </section>

        <section className="grid grid-cols-[1.15fr_0.85fr] border-b border-black text-[8.8px] leading-[1.15]">
          <div className="border-r border-black p-[3mm]">
            <div className="mb-[2mm] text-center text-[10px] font-bold uppercase">GST Summary</div>
            <table className="w-full border-collapse table-fixed">
              <colgroup>
                <col style={{ width: "17%" }} />
                <col style={{ width: "18%" }} />
                <col style={{ width: "16%" }} />
                <col style={{ width: "16%" }} />
                <col style={{ width: "16%" }} />
                <col style={{ width: "17%" }} />
              </colgroup>
              <thead>
                <tr>
                  <th className={printHeaderCellClass()}>GST %</th>
                  <th className={printHeaderCellClass()}>Taxable</th>
                  <th className={printHeaderCellClass()}>CGST</th>
                  <th className={printHeaderCellClass()}>SGST</th>
                  <th className={printHeaderCellClass()}>IGST</th>
                  <th className={printHeaderCellClass()}>Total Tax</th>
                </tr>
              </thead>
              <tbody>
                {SUMMARY_GST_RATES.map((rateLabel) => {
                  const summaryRow = invoice.gstSummary.find((row) => row.gstLabel.replace(/^GST\s*/i, "") === rateLabel);
                  const totalTax = summaryRow ? summaryRow.cgstAmount + summaryRow.sgstAmount + summaryRow.igstAmount : 0;
                  return (
                    <tr key={rateLabel}>
                      <td className={printCellClass("font-bold")}>@{rateLabel}</td>
                      <td className={printAmountClass()}>{summaryRow ? formatMoney(summaryRow.taxableAmount) : "-"}</td>
                      <td className={printAmountClass()}>{summaryRow ? formatMoney(summaryRow.cgstAmount) : "-"}</td>
                      <td className={printAmountClass()}>{summaryRow ? formatMoney(summaryRow.sgstAmount) : "-"}</td>
                      <td className={printAmountClass()}>{summaryRow ? formatMoney(summaryRow.igstAmount) : "-"}</td>
                      <td className={printAmountClass()}>{summaryRow ? formatMoney(totalTax) : "-"}</td>
                    </tr>
                  );
                })}
                <tr>
                  <td className={printCellClass("font-bold uppercase")}>Total</td>
                  <td className={printAmountClass("font-bold")}>{formatMoney(invoice.totals.taxableAmount)}</td>
                  <td className={printAmountClass("font-bold")}>{formatMoney(invoice.totals.cgstAmount)}</td>
                  <td className={printAmountClass("font-bold")}>{formatMoney(invoice.totals.sgstAmount)}</td>
                  <td className={printAmountClass("font-bold")}>{formatMoney(invoice.totals.igstAmount)}</td>
                  <td className={printAmountClass("font-bold")}>{formatMoney(totalGstAmount)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="p-[3mm]">
            <div className="space-y-[1mm]">
              <div className="grid grid-cols-[1fr_3mm_30mm]">
                <span>Goods Value</span>
                <span>:</span>
                <span className="text-right tabular-nums">{formatMoney(invoice.totals.goodsValue)}</span>
              </div>
              <div className="grid grid-cols-[1fr_3mm_30mm]">
                <span>GST Amount</span>
                <span>:</span>
                <span className="text-right tabular-nums">{formatMoney(totalGstAmount)}</span>
              </div>
              <div className="grid grid-cols-[1fr_3mm_30mm]">
                <span>Product Discount</span>
                <span>:</span>
                <span className="text-right tabular-nums">{formatMoney(invoice.totals.discountAmount)}</span>
              </div>
              <div className="grid grid-cols-[1fr_3mm_30mm]">
                <span>Customer Discount</span>
                <span>:</span>
                <span className="text-right tabular-nums">0.00</span>
              </div>
              <div className="border-t border-dashed border-black pt-[1.2mm]" />
              <div className="grid grid-cols-[1fr_3mm_30mm]">
                <span>Taxable Value</span>
                <span>:</span>
                <span className="text-right tabular-nums">{formatMoney(invoice.totals.taxableAmount)}</span>
              </div>
              <div className="grid grid-cols-[1fr_3mm_30mm]">
                <span>CGST Amount</span>
                <span>:</span>
                <span className="text-right tabular-nums">{formatMoney(invoice.totals.cgstAmount)}</span>
              </div>
              <div className="grid grid-cols-[1fr_3mm_30mm]">
                <span>SGST Amount</span>
                <span>:</span>
                <span className="text-right tabular-nums">{formatMoney(invoice.totals.sgstAmount)}</span>
              </div>
              <div className="grid grid-cols-[1fr_3mm_30mm]">
                <span>IGST Amount</span>
                <span>:</span>
                <span className="text-right tabular-nums">{formatMoney(invoice.totals.igstAmount)}</span>
              </div>
              <div className="border-t border-dashed border-black pt-[1.2mm]" />
              <div className="grid grid-cols-[1fr_3mm_30mm]">
                <span>Total before round-off</span>
                <span>:</span>
                <span className="text-right tabular-nums">{formatMoney(invoice.totals.totalBeforeRoundOff)}</span>
              </div>
              <div className="grid grid-cols-[1fr_3mm_30mm]">
                <span>Round Off</span>
                <span>:</span>
                <span className="text-right tabular-nums">
                  {invoice.totals.roundOffAmount < 0 ? "(-) " : ""}{formatMoney(Math.abs(invoice.totals.roundOffAmount))}
                </span>
              </div>
              <div className="mt-[2mm] grid grid-cols-[1fr_3mm_30mm] text-[11px] font-bold">
                <span>Net Amount</span>
                <span>:</span>
                <span className="text-right tabular-nums">{formatMoney(invoice.totals.netAmount)}</span>
              </div>
            </div>
          </div>
        </section>

        <section className="border-b border-black px-[4mm] py-[2mm] text-[9px]">
          <span>Amount in words: </span>
          <span className="font-bold">{invoice.totals.amountInWords}</span>
        </section>

        <footer className="grid grid-cols-[1fr_1fr_0.9fr] text-[8.8px] leading-[1.3]">
          <div className="border-r border-black px-[4mm] py-[3mm]">
            <div className="mb-[2mm] text-[10px] font-bold uppercase">Bank Details</div>
            <div className="space-y-[0.8mm]">
              <div className="grid grid-cols-[18mm_3mm_1fr]">
                <span>A/C No.</span>
                <span>:</span>
                <span>{formatOptional(invoice.footer.accountNumber)}</span>
              </div>
              <div className="grid grid-cols-[18mm_3mm_1fr]">
                <span>IFSC</span>
                <span>:</span>
                <span>{formatOptional(invoice.footer.ifsc)}</span>
              </div>
              <div className="grid grid-cols-[18mm_3mm_1fr]">
                <span>Bank</span>
                <span>:</span>
                <span>{formatOptional(invoice.footer.bankName)}</span>
              </div>
              <div className="grid grid-cols-[18mm_3mm_1fr]">
                <span>Branch</span>
                <span>:</span>
                <span>{formatOptional(invoice.footer.branch)}</span>
              </div>
            </div>
          </div>

          <div className="border-r border-black px-[4mm] py-[3mm]">
            <div className="mb-[2mm] text-[10px] font-bold uppercase">Declaration</div>
            <div>We declare that this invoice shows the true and correct particulars of the goods described above.</div>
            <div className="mt-[6mm]">Subject to {formatOptional(billingJurisdiction)} Jurisdiction Only</div>
          </div>

          <div className="px-[4mm] py-[3mm]">
            <div className="text-right text-[10px]">For {invoice.company.displayName}</div>
            <div className="pt-[18mm] text-right">
              <div className="border-t border-black pt-[1mm] text-[10px] uppercase">Authorised Signatory</div>
            </div>
          </div>
        </footer>
      </section>
    </article>
  );
}



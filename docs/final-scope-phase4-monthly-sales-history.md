# Final Scope Phase 4: Monthly Sales History and GST Summary

## Reference Image Interpretation

The attached handwritten sheet is treated as a month-wise sales register, not as a visual design reference.

What is preserved:

- Month heading, e.g. `MAY 2026`
- Bill number column
- GST-rate-wise taxable values
- CGST and SGST split columns for intra-state sales
- IGST for inter-state sales
- Totals at the bottom of the month

What is not copied:

- Handwriting
- Paper texture
- Marks, stains, or visual noise
- Any freeform layout quirks from the paper

The digital version is intentionally compact, bordered, and accounting-friendly.

## Page Structure

The `Sales History` page now follows this flow:

1. Select financial year
2. Select month in April-to-March order
3. View invoice list for the month
4. View the monthly GST register and summary totals
5. Open invoice details
6. Print or reprint the authoritative invoice

The page stays compact and avoids dashboards, charts, and oversized cards.

## Financial-Year Logic

Financial years are loaded per company and default in this order:

1. Current open financial year
2. Otherwise the most recent available year

Changing the financial year resets the selected month safely so stale month data from the previous year cannot leak through.

## April-to-March Month Mapping

Each financial year uses the Indian accounting sequence:

- April
- May
- June
- July
- August
- September
- October
- November
- December
- January
- February
- March

Date ranges are built with ISO boundaries:

- Inclusive month start
- Exclusive next-month start

This means January to March are mapped into the next calendar year of the financial year, for example `2026-27` becomes:

- April 2026
- ...
- December 2026
- January 2027
- February 2027
- March 2027

## Monthly Invoice List

The invoice list shows posted and cancelled invoices for the selected month.

Columns:

- Bill No.
- Bill Date
- Customer
- Customer GSTIN
- Taxable Value
- CGST
- SGST
- IGST
- Round Off
- Net Amount
- Status
- Actions

Filters:

- Invoice number
- Customer name
- Customer GSTIN
- Status

Status filter options:

- All
- Posted
- Cancelled

Draft invoices stay out of the list.

## GST Register Structure

The monthly GST register is a month-wise accounting table inspired by the handwritten sheet.

It is built dynamically from the GST rates actually used in the selected month.

For each rate group, the register shows:

- Taxable
- CGST
- SGST
- IGST

The table uses horizontal scrolling when the month contains many rates.

Bill No. remains sticky on the left so the row identity is always visible.

## Multiple GST Rates

An invoice can contain multiple GST rates.

That invoice is split across the relevant rate columns using authoritative invoice tax breakdown rows, not by guessing a single slab for the whole invoice.

Example:

- Invoice 0045
- 5% taxable: `₹1,000`
- 18% taxable: `₹2,000`

## Cancelled Invoice Treatment

Cancelled invoices remain visible for audit purposes.

They show:

- Invoice number
- Date
- Customer
- Original amounts
- Status `Cancelled`
- View
- Reprint

Cancelled invoices are excluded from active totals:

- Excluded from posted monthly taxable sales
- Excluded from posted GST totals
- Excluded from posted net sales

They are counted separately as cancelled invoices.

## Invoice Details

The invoice details drawer uses authoritative posted invoice data and snapshots.

It shows:

- Header summary
- Customer snapshot
- Billing address
- Posted date
- Cancellation date and reason when cancelled
- Item lines with manufacturer, description, pack, HSN, batch, expiry, quantity, sale rate, discount, GST rate, tax splits, and line amount
- Totals
- Amount in words

## Reprint Integration

`Print/Reprint` opens the existing Phase 3 print route:

- `/sales/invoices/:invoiceId/print`

The sales-history page never prints from the month register rows.

Cancelled invoices use the existing cancelled watermark in the print view.

## Query Strategy

The read model is company scoped and uses bounded monthly or yearly queries.

Methods added in `SalesHistoryService`:

- `listFinancialYears(companyId)`
- `getMonthSummaries({ companyId, financialYear })`
- `listMonthlyInvoices({ companyId, financialYear, startDate, endDate, filters })`
- `getMonthlyTaxBreakdown({ companyId, financialYear, startDate, endDate })`
- `getInvoiceDetails({ companyId, invoiceId })`

The page does not call Supabase directly.

## Optional CSV Export

The page includes a simple CSV export that does not add any dependency.

It exports the selected month’s invoice list and can include GST-rate-wise columns where practical.

## Remaining Limitations

- The register is intentionally simple and does not become a full accounting dashboard.
- No charts, ledgers, returns, or payment workflows were added.
- The page depends on authoritative invoice snapshots and tax breakdown data already present in the database.
- Company-wide linting still has unrelated legacy issues outside the Phase 4 surface, but the Phase 4 files themselves pass targeted linting.

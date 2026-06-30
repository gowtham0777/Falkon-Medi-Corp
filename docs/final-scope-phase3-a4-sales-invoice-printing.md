# Final Scope Phase 3: A4 Sales Invoice Printing

## Why the earlier layout was rejected

The first generated invoice was technically complete but visually too modern. It had card-like spacing, oversized headings, a short item table, and the totals were pulled into a separate block that did not resemble the client's paper invoice.

This refinement switches to a cleaner modern-invoice layout with narrow typography, thin borders, fixed column widths, a more spacious item grid, and totals positioned much closer to the reference invoice.

## Reference Mapping

The attached client invoice was used as a structural guide. The implemented print layout preserves the same business grouping:

- Company header with trade/legal name, address, email, phone, GSTIN, state code, and licence details when available
- Customer and invoice header block with customer code, name, address, GSTIN, state code, phone, bill number, bill date, order, DC, and reference fields
- Large ruled item table with description, pack, HSN, batch, expiry, quantity, rate, split GST rate columns, tax amounts, and line total
- Bottom GST summary and invoice totals shown side by side
- Amount in words row directly below totals
- Bank details, terms, jurisdiction, and authorised signatory footer

## Typography

The invoice document now uses a narrow compact stack:

- `Arial Narrow`
- `Liberation Sans Narrow`
- `Nimbus Sans Narrow`
- `Arial`
- `Helvetica`
- `sans-serif`

Print sizing is intentionally compact:

- normal text: about 9px
- labels: about 8px to 9px
- company name: about 16px bold
- invoice title: about 11px bold
- table headers: about 7.8px bold uppercase
- net amount: about 11px bold
- line height: about 1.1 to 1.15

## A4 Page Setup

Print CSS is defined in `src/features/invoices/print.css`.

Current page rules:

- `@page { size: A4 portrait; margin: 5mm; }`
- no shadows
- no rounded corners
- no card panels
- no sidebar or app shell in print output
- repeated table headers where the browser supports them
- row break avoidance for item lines

## Invoice View Model

The reusable print view model lives in:

- `src/features/invoices/invoiceViewModel.ts`

It converts authoritative posted data into a print-ready shape with:

- company header details
- customer snapshot details
- display-formatted invoice dates
- display-formatted expiry dates
- item rows with split CGST, SGST, and IGST rate cells
- GST-rate summary
- totals
- amount in words
- footer details

The print document reads the posted receipt only. It does not use billing draft storage.

## Product Table Structure

The final invoice table uses these columns:

- S.No
- Item Description
- Pack
- HSN Code
- Batch
- Exp Date
- Qty
- Rate
- CGST Rate
- CGST Amt
- SGST Rate
- SGST Amt
- IGST Rate
- IGST Amt
- Amount

Column widths are fixed with `colgroup` so the amount column remains fully visible and the description column gets the most space.

## Ruled Table Body

A minimum number of blank filler rows is rendered when the invoice has only a few items. This keeps the table looking like a full ruled sheet instead of collapsing into a short modern block.

The filler rows preserve the column lines so the empty invoice space still looks intentional.

## GST Summary And Totals

The bottom band is split into two sections:

- left: GST summary by rate
- right: invoice totals

The totals block shows:

- goods value
- GST
- product discount
- customer discount
- taxable value
- CGST
- SGST
- IGST
- round off
- net amount

## Amount In Words

The amount-in-words row is rendered directly under the totals band and uses the reusable helper from Phase 2. It is derived from the authoritative final net amount.

## Footer Structure

The footer keeps the invoice layout compact:

- left side: bank name, account number, IFSC, branch, jurisdiction, and terms
- right side: company signatory area with moderate space

Optional company settings that are still missing from the current schema are rendered safely as `-` or omitted.

## Missing Optional Settings

The current schema does not yet provide persisted values for:

- bank name
- account number
- branch
- IFSC
- payment terms
- jurisdiction
- persisted order number/date
- persisted delivery challan number/date
- persisted reference number

The template keeps the labels in place so the layout still matches the client invoice, but it does not hardcode client-specific values.

## Cancelled Invoice Behavior

Cancelled invoices remain printable. The document shows a readable `CANCELLED` watermark and uses the posted cancellation data when available.

## Billing Success Integration

The billing success modal now links to the authoritative print route after posting. The document is printed from the posted invoice data, not from the editable draft.

## Manual Verification Checklist

- open a posted invoice
- confirm the company header and customer snapshot render correctly
- verify the bill number, bill date, and optional header fields
- confirm the item table keeps the amount column visible
- confirm the GST summary and totals sit together at the bottom
- verify amount in words appears below totals
- print in A4 portrait at 100 percent scale
- confirm no sidebar, buttons, or app shell appear on the printed page
- confirm cancelled invoices show the watermark
- confirm one-item invoices still retain a large ruled table area

## Deferred To Phase 4

- sales history UI and reprint discovery from history
- cancellation UI
- persisted optional company settings UI for footer data
- any new invoice-header persistence beyond the existing snapshot fields

# Final Scope Phase 2: Minimal Fast Invoice-Style Billing Editor

## Reference Image Interpretation

The reference invoice was used as a structure guide, not a visual style source. The editor now keeps the invoice-shaped layout, dense spacing, line-item table, customer block, totals block, and GST summary while removing paper texture, handwriting, faded marks, and other non-digital noise.

## Invoice Editor Structure

The `/billing` route now opens a compact invoice canvas with:

- Company header
- Customer and invoice header
- Searchable customer selector
- Editable invoice snapshots
- Product-driven invoice rows
- Batch dropdown per row
- GST-rate dropdown per row
- Footer GST summary
- Footer totals and amount in words

The page is still a billing workspace, but it now feels like editing the final invoice directly.

## Customer Autocomplete

Customer search is company-scoped and active-customer only. It searches by:

- Name
- Code
- GSTIN
- Phone

The selected customer fills invoice snapshot fields for the current bill only. Those snapshot fields remain editable and do not update the customer master.

## Product and Manufacturer Differentiation

Product search is company-scoped and returns distinct products by product ID, even when names are similar. Products from different manufacturers remain separate results. Search coverage includes:

- Product name
- SKU
- Manufacturer
- HSN
- Category

## Batch Dropdown

Each row shows only valid batches for the selected product, company, and invoice date. The dropdown excludes inactive, expired, and zero-stock batches. The selected batch is the exact batch sent to posting and shown on the invoice snapshot.

## Editable Selling Rate

The user-entered sale rate is preserved in the draft and sent to the backend. Batch pricing is only used as a suggestion. The editor does not overwrite an edited rate unless the user explicitly changes the product or batch.

## GST Selector

GST is selected from active configured GST-rate records valid on the invoice date. The editor does not allow arbitrary free-text GST percentages.

Tax mode is derived from company and customer state codes:

- Same state: CGST and SGST split the GST rate, IGST is zero
- Interstate: IGST uses the full GST rate, CGST and SGST are zero

## Calculations

The editor recalculates immediately when the user changes quantity, rate, discount, GST, customer state, or invoice date.

Line math:

- Gross = Quantity x Rate
- Taxable = Gross - Discount
- GST = Taxable x GST rate
- Line total = Taxable + GST

Totals are preview values only. The database stays authoritative on post.

## Amount in Words and Round-Off

The footer shows:

- Total items
- Total quantity
- Goods value
- Product discount
- Taxable value
- CGST
- SGST
- IGST
- Total before round-off
- Round-off
- Net amount
- Amount in words

Amount in words is generated from the displayed net amount and is reusable for Phase 3 printing.

## Keyboard Workflow

Implemented shortcuts:

- `F2` focuses customer search
- `F4` focuses the current product row
- `Ctrl+S` saves the local draft
- `Ctrl+Enter` opens posting confirmation when the invoice is ready

The customer and product selectors also support arrow-key navigation, Enter selection, and Escape to close.

## Draft Persistence

Drafts remain scoped to the app user and company. The draft keeps:

- Customer snapshot
- Invoice date
- Financial year
- Order and challan fields
- Posting key
- Item rows

Incompatible older drafts are safely discarded.

## Posting Payload

The posting layer now maps each complete row to:

```json
{
  "product_id": "string",
  "batch_id": "string",
  "quantity": 1,
  "sale_rate": 0,
  "discount_amount": 0,
  "gst_rate_id": "string",
  "description_snapshot": "string",
  "manufacturer_snapshot": "string",
  "hsn_snapshot": "string",
  "pack_snapshot": "string"
}
```

Empty rows are excluded. The editor reuses the existing seven-argument RPC contract and does not write directly to finance tables.

## Deferred To Phase 3 and Phase 4

Deferred from this phase:

- Final A4 print CSS
- Invoice print template
- Monthly sales history
- Sales history implementation

## Notes

Purchases remain unchanged and visible. The sidebar has been reduced to the client-facing operational areas, with Sales History present as a placeholder route for later phases.

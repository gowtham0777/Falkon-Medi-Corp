# Final Scope Phase 5: Purchase Cleanup

## Workflow

The purchase workspace is now a compact invoice-style editor:

1. Select supplier.
2. Enter supplier invoice details.
3. Add one or more purchase lines.
4. Pick product, batch, expiry, quantities, rates, and GST rate.
5. Post the purchase through the existing transactional RPC.

The main purchase page now keeps two internal views:

- `New Purchase`
- `Purchase History`

## Supplier Autocomplete

Supplier lookup is company-scoped and active-only.

Search matches:

- supplier name
- supplier code
- GSTIN
- phone

The dropdown shows:

- supplier name
- supplier code
- GSTIN
- state code
- address summary
- phone

On selection, the draft auto-fills the supplier snapshot fields without changing the supplier master.

## Product Search

Product lookup is company-scoped and active-only.

The product dropdown shows:

- product name
- manufacturer
- pack
- HSN
- GST
- active batch count

Products with the same name but different manufacturers remain distinct because selection uses the product ID.

## Batch Receiving

Each purchase line can either:

- create a new batch during posting, or
- select an existing matching batch as a snapshot reference

Batch entry keeps the line editable, but the backend still decides the final authoritative batch write through the purchase RPC.

Rules preserved in the UI:

- batch number is required
- expiry is required for batch-tracked products
- expiry must be a future date
- quantity must be positive
- free quantity must not be negative
- rates and discount must not be negative

## Quantity, Rates, and GST

The line editor supports:

- quantity to 3 decimal places
- free quantity to 3 decimal places
- purchase rate
- selling rate
- MRP
- discount
- GST rate

Preview math is frontend-only:

- `Gross = Quantity x Purchase Rate`
- `Taxable = Gross - Discount`
- `CGST/SGST` for same-state purchases
- `IGST` for interstate purchases

The authoritative totals still come from the database after posting.

## Posting Architecture

The purchase flow still uses the existing transactional RPC only.

The client posts:

- company ID
- supplier ID
- supplier invoice number
- supplier invoice date
- financial year
- created-by user ID
- posting key
- purchase line items

The purchase line payload now also carries `gstRateId` so the UI and transaction remain aligned.

The client does not directly write:

- purchases
- purchase items
- batches
- batch prices
- stock balances
- stock movements
- supplier ledger rows

## Draft and Posting Key Behavior

Drafts are stored locally by:

- authenticated app user ID
- selected company ID

The draft keeps a stable posting key until the user clears or successfully posts the draft.

Draft handling preserves:

- refresh restoration
- company switch isolation
- malformed-draft rejection
- clear-on-success behavior
- failed-post retry behavior

## Purchase History

Purchase history is compact and company-scoped.

It shows:

- purchase number
- supplier invoice number
- supplier
- invoice date
- taxable value
- CGST
- SGST
- IGST
- total
- status

The details drawer shows the supplier, lines, batch, expiry, quantities, rates, GST, and totals without exposing internal IDs.

## Inventory and Billing Integration

Successful purchase posting invalidates the current company’s:

- purchase caches
- inventory caches
- product caches
- billing caches

That keeps new batches visible in Billing without logout or a hard refresh.

Billing continues to use the existing batch selector and sales posting flow unchanged.

## Deferred Features

Still deferred for later phases:

- payments
- ledgers
- returns
- dashboards
- analytics
- FEFO UI changes
- purchase printing

## Manual Test Checklist

1. Open `Purchases`.
2. Start a new purchase.
3. Select an active supplier.
4. Add a product and verify the manufacturer, pack, HSN, and GST snapshots fill in.
5. Enter a new batch number and a future expiry date.
6. Add quantity, free quantity, purchase rate, selling rate, MRP, discount, and GST rate.
7. Save the draft with `Ctrl+S`.
8. Reload the page and confirm the draft restores.
9. Post the purchase with `Ctrl+Enter`.
10. Confirm the success receipt shows the generated purchase number and totals.
11. Open Billing and verify the new batch is available.
12. Open Inventory and confirm the batch stock increased.

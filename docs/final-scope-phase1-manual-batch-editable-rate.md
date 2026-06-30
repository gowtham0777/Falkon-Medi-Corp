# Final Scope Phase 1: Manual Batch, Editable Selling Rate, and Invoice Snapshots

Date: 2026-06-27

## Scope

This phase updates the sales posting backend for the final client scope.

- Purchases remain in place and are not redesigned.
- Sales posting no longer allocates FEFO batches during invoice posting.
- Billing must submit an explicit batch, submitted sale rate, and selected GST rate per line.
- The current billing UI is not rebuilt in this phase.
- The existing browser posting action is temporarily disabled with:
  `Billing editor upgrade required before posting.`

## Old sales contract

`create_sales_invoice_transaction(p_company_id, p_customer_id, p_invoice_date, p_financial_year, p_items, p_created_by, p_posting_key) returns uuid`

Old `p_items` payload:

```ts
{
  product_id: string;
  quantity: number;
  discount_amount?: number;
}
```

Old behavior:

- backend selected FEFO batches with `select_fefo_batches(...)`
- backend resolved `sale_rate` from `batch_prices`
- backend resolved GST from the product default GST rate
- frontend could not choose the final batch
- frontend could not submit the final billing rate

## New sales contract

The RPC signature stays seven arguments with mandatory `p_posting_key` and no defaults:

`create_sales_invoice_transaction(p_company_id, p_customer_id, p_invoice_date, p_financial_year, p_items, p_created_by, p_posting_key) returns uuid`

New `p_items` payload:

```ts
{
  product_id: string;
  batch_id: string;
  quantity: number;
  sale_rate: number;
  discount_amount?: number;
  gst_rate_id: string;
  description_snapshot?: string;
  manufacturer_snapshot?: string;
  hsn_snapshot?: string;
  pack_snapshot?: string;
}
```

## Manual batch validation

Posting now validates the submitted `batch_id` instead of calling FEFO allocation.

- `batch_id` is required.
- The batch must exist.
- The batch must belong to the selected company.
- The batch must belong to the selected product.
- The batch must be `active`.
- The batch must not be expired on `p_invoice_date`.
- The selected batch must have enough stock in `stock_balances`.
- Quantity must be greater than zero and support up to 3 decimal places.
- Duplicate use of the same product/batch pair across separate lines is rejected and must be consolidated intentionally.
- The selected batch is used exactly for:
  - `sales_invoice_items.batch_id`
  - `stock_movements.batch_id`
  - stock reduction
  - batch snapshot fields

`fefo_available_batches` and FEFO helpers remain available for inventory reads, but they no longer control posting.

## Editable selling rate

- `sale_rate` is required per line.
- The submitted rate is rounded to the existing `numeric(14,4)` sale-rate precision.
- The submitted rate must be `>= 0`.
- The posted invoice does not derive the final rate from `batch_prices`.
- `batch_prices.sale_rate` remains suggestion-only for future UI work.

Authoritative totals now calculate from the submitted rate:

- gross amount
- taxable amount
- CGST/SGST/IGST
- line total
- invoice totals
- customer ledger debit

Business rule note:

- No existing rule preventing `sale_rate > MRP` was found in the audited backend.
- This phase does not invent or enforce that rule.
- Zero sale rate remains allowed because the stored constraint is non-negative, not strictly positive.

## GST selection

- `gst_rate_id` is required per line.
- The selected GST rate must belong to the posting company.
- The GST rate must be active.
- The GST rate must be effective on the invoice date.
- The invoice stores the GST percentage snapshot used for posting.

Tax mode stays database-authoritative:

- same-state: CGST + SGST, IGST = 0
- interstate: IGST, CGST = 0, SGST = 0

## Snapshot fields

### Added invoice-level customer snapshots on `sales_invoices`

- `customer_code_snapshot`
- `customer_name_snapshot`
- `customer_billing_address_snapshot`
- `customer_gstin_snapshot`
- `customer_state_code_snapshot`
- `customer_phone_snapshot`

Reason:

- prior receipt reads joined live customer master data, which risked historical invoice drift

### Added line snapshots on `sales_invoice_lines`

- `description_snapshot`
- `manufacturer_snapshot`
- `hsn_snapshot`
- `pack_snapshot`
- `batch_number_snapshot`
- `expiry_date_snapshot`
- `sale_rate_snapshot`
- `mrp_snapshot`
- `gst_rate_percent_snapshot`

### Added item snapshots on `sales_invoice_items`

- `description_snapshot`
- `manufacturer_snapshot`
- `hsn_snapshot`
- `pack_snapshot`
- `batch_number_snapshot`
- `expiry_date_snapshot`
- `gst_rate_percent_snapshot`

Existing immutable fields already covered:

- quantity
- sale rate on `sales_invoice_items.sale_rate`
- MRP on `sales_invoice_items.mrp`
- discount
- taxable amount
- CGST
- SGST
- IGST
- line total

## Header-field audit

Current schema already supports:

- invoice number
- invoice date
- financial year
- round-off amount

Not added in this phase:

- order number
- order date
- delivery challan number
- delivery challan date
- reference number
- customer discount header field
- amount-in-words storage

Reason:

- these are not required for the Phase 1 posting contract and can be added intentionally during print/header work later

## Transaction lifecycle

Posting remains one atomic transaction:

`validate -> replay check -> generate UUID -> generate invoice number -> insert draft header -> insert lines -> validate selected batches -> lock affected stock rows -> insert item rows -> insert sales_out movements -> aggregate totals -> insert tax breakdowns -> final draft-to-posted update -> insert customer ledger -> return invoice UUID`

Safety preserved:

- `SECURITY DEFINER`
- `search_path = public`
- one intended seven-argument overload
- `pronargdefaults = 0`
- idempotent replay by `(company_id, posting_key)`
- company advisory lock for numbering
- product advisory locks before stock mutation
- negative stock protection through stock integrity trigger
- no post-posted mutation path
- rollback on failure

## Cancellation compatibility

`cancel_sales_invoice_transaction(...)` remains compatible because it still:

- reads the originally posted `sales_invoice_items`
- returns stock to the exact original selected batch
- inserts `sales_return` movements for those same batch IDs
- inserts reversing customer-ledger credit
- inserts reversal tax breakdown rows
- transitions invoice status from `posted` to `cancelled`

## Purchase regression status

No purchase RPC signatures were changed.

- purchase posting flow stays on `ingest_purchase_transaction(...)`
- purchase numbering is unchanged
- purchase-created batches and prices still feed inventory and future billing suggestions
- supplier ledger flow is untouched

## Frontend status for Phase 2

Phase 2 must rebuild the billing editor to:

- choose a batch explicitly
- choose a GST rate explicitly
- allow editing `sale_rate`
- stop showing FEFO allocation as the billing authority
- submit the new payload shape

Until then:

- the current posting action is intentionally blocked
- the app still builds
- the old payload cannot post a live invoice through the browser flow

## Permissions

`create_sales_invoice_transaction(...)`

- `PUBLIC`: revoked
- `anon`: revoked
- `authenticated`: execute granted
- `service_role`: execute granted

`cancel_sales_invoice_transaction(...)`

- `PUBLIC`: revoked
- `anon`: revoked
- `authenticated`: execute granted
- `service_role`: execute granted

## Manual test plan

1. Run `npx supabase db push --dry-run`.
2. Apply the linked migration with `npx supabase db push --linked`.
3. Verify only one seven-argument `create_sales_invoice_transaction(...)` overload exists and `pronargdefaults = 0`.
4. Verify the function definition no longer references `select_fefo_batches(...)`.
5. Verify invoice posting now requires `batch_id`, `sale_rate`, and `gst_rate_id`.
6. Verify a selected batch from another company is rejected.
7. Verify a selected batch for a different product is rejected.
8. Verify expired, inactive, zero-stock, and insufficient-stock batches are rejected.
9. Verify a submitted sale rate different from `batch_prices.sale_rate` is stored and used in totals.
10. Verify same-state invoices split CGST/SGST and interstate invoices use IGST only.
11. Verify posted invoices read snapshot customer/line values even if customer, product, manufacturer, batch, or GST masters change later.
12. Verify cancellation restores stock to the original selected batch.
13. Verify purchase posting still works unchanged.

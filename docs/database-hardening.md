# Phase 2.7 Database Hardening

Phase 2.5 keeps the Phase 2 schema compatible and adds production safeguards around financial writes, inventory concurrency, role scope, pricing integrity, and traceability.

## Migrations

- [`202606250004_database_hardening.sql`](../supabase/migrations/202606250004_database_hardening.sql): enum preparation for role and document-type values that must be committed before use.
- [`202606250005_database_hardening.sql`](../supabase/migrations/202606250005_database_hardening.sql): Phase 2.5 and Phase 2.6 hardening tables, triggers, RLS policy changes, RPC replacements, cancellation flow, idempotency, and reconciliation views.
- [`202606250006_phase2_7_final_patch.sql`](../supabase/migrations/202606250006_phase2_7_final_patch.sql): Phase 2.7 final database patch with mandatory posting keys, purchase cancellation, and cancellation-aware reconciliation.

## Write Boundary

Normal authenticated users cannot directly write financial and inventory ledger tables:

- `sales_invoices`
- `sales_invoice_lines`
- `sales_invoice_items`
- `sales_invoice_tax_breakdowns`
- `purchases`
- `purchase_items`
- `purchase_tax_breakdowns`
- `stock_movements`
- `customer_ledger_entries`
- `supplier_ledger_entries`
- `payments`

Writes happen through approved security-definer RPCs. Each RPC calls `assert_company_role(...)` before changing data.

Posting RPCs require a `posting_key` for retry protection. Repeating the same key for the same company returns the original posted document instead of creating a duplicate.

All posting RPCs validate that the target financial year exists, is open, and contains the document date.

Business role mapping:

- Owner: `owner`
- Manager: `manager`
- Billing: `billing_operator`
- Purchase: `purchase_operator`
- Accountant: `accountant`
- Viewer: `viewer`

The existing `admin` role is preserved for backward compatibility and has owner-like operational privileges.

## Inventory Concurrency

`stock_movements` remains the immutable audit source of truth. `stock_balances` is a transactionally maintained cache keyed by `(company_id, product_id, batch_id)`.

The `stock_movements_assert_integrity` trigger:

- validates company/product/batch consistency
- requires source document, source line, user, timestamp, and reason for new movements
- applies negative stock movements with an atomic conditional `update`
- rejects any movement that would make batch stock negative
- upserts positive stock movements into `stock_balances`

This keeps stock correct under concurrent billing, because the balance row is locked by the update/upsert inside the same transaction as the movement insert.

## Cancellation And Immutability

Posted invoices, purchases, stock movements, tax breakdowns, ledger entries, and payments are immutable.

Sales invoice cancellation is handled inside one transaction by `cancel_sales_invoice_transaction(...)`, which:

- restores stock with compensating `sales_return` movements
- reverses the customer ledger impact
- writes inverse GST breakdown rows
- marks the invoice as `cancelled`

Purchase cancellation is handled inside one transaction by `cancel_purchase_transaction(...)`, which:

- restores stock with compensating `purchase_return` movements
- reverses the supplier ledger impact
- writes inverse GST breakdown rows
- marks the purchase as `cancelled`

Corrections for posted records must continue through cancellation, returns, or adjustments rather than direct update/delete.

## Invoice Lines

`sales_invoice_lines` is the parent commercial line. It stores requested quantity, fulfilled quantity, rate, discount, taxable amount, GST amounts, and total amount.

`sales_invoice_items` is now the batch-allocation child table. A single parent line can allocate across many batches for FEFO. Discounts are applied once on the parent line; child rows record allocation quantities and batch rates.

## Batch Pricing

`batch_prices_one_active_price_idx` guarantees only one open-ended active price row per batch.

`batch_prices_no_overlap` prevents overlapping effective windows for the same company and batch.

Purchase ingestion closes the prior active price before inserting a new active price.

## Batch Integrity

Batch identity fields are immutable after creation:

- product
- batch number
- manufacturing date
- expiry date

Product manufacturer changes are also blocked after creation so historic batch/manufacturer reporting remains stable.

## Performance Notes

FEFO and stock reports now read from `stock_balances`, avoiding repeated aggregation over all historical stock movements.

Useful access paths:

- `stock_balances_company_product_qty_idx` supports product stock lookups and positive-stock filtering.
- `stock_balances_company_batch_idx` supports batch trace and reconciliation.
- existing invoice, purchase, ledger, and movement indexes remain the reporting paths for historical reports.

Periodic reconciliation should compare `stock_balances.quantity_on_hand` to `sum(stock_movements.quantity_delta)` grouped by company, product, and batch.

## Reconciliation Views

The hardening migration adds read-only reconciliation views for:

- stock balances vs stock movements
- invoice headers vs invoice lines
- GST breakdown totals vs taxable line totals

These are intended for monitoring, audit checks, and future repair tooling.

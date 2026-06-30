# Phase 5 Inventory Read Workflows

## Route

`/inventory` renders the read-only inventory workspace.

## Read Models Used

- `current_inventory` for current batch stock visibility.
- `stock_balances` through `current_inventory` as the transactionally maintained stock cache.
- `stock_movements` for movement history and audit trace.
- `fefo_available_batches` for normal FEFO availability.
- `stock_balance_reconciliation` for balance-vs-movement mismatch checks.
- `product_catalog`, `batches`, `batch_prices`, `manufacturers`, `product_categories`, and `gst_rates` only for display enrichment.

## Stock Source Of Truth

Products do not store stock. Batches identify stock, but are not the source of truth. `stock_movements` remains the audit source of truth, while `stock_balances`/`current_inventory` is used as the supported current-stock read path.

## FEFO Behavior

FEFO is read-only. Available batches are ordered by earliest expiry date and then batch number. Zero-stock, expired, blocked, recalled, and inactive batches are excluded by the supported FEFO view/service logic. The first valid row is marked recommended, but no allocation, invoice row, or stock mutation is created in this phase.

## Expiry Behavior

Expiry status is calculated centrally from date-only values:

- Expired: expiry date before today.
- Expiring Soon: expiry date from today through the selected threshold.
- Valid: outside the selected threshold.

The UI does not mutate batch status when dates pass.

## Filters

Batch-wise inventory supports product/batch search, batch status, expiry, stock, manufacturer, and category filters. Low-stock filtering uses the UI threshold `10` because the current schema does not expose a persistent product threshold.

Product-wise stock aggregates through the service layer from the current inventory read model rather than from the visible paginated batch table.

## Permissions

Inventory read access is available to company roles allowed into the app. Reconciliation is shown only for:

- owner
- admin
- manager
- accountant

No Add, Edit, Delete, Save, or Adjust Stock actions are exposed on the inventory page.

## Query Keys

All inventory keys include `companyId`:

- `inventoryKeys.all(companyId)`
- `inventoryKeys.list(companyId, filters)`
- `inventoryKeys.batch(companyId, batchId)`
- `inventoryKeys.productSummary(companyId, filters)`
- `inventoryKeys.fefo(companyId, productId)`
- `inventoryKeys.expiring(companyId, filters)`
- `inventoryKeys.movements(companyId, filters)`
- `inventoryKeys.reconciliation(companyId)`

Hooks are disabled until company context exists.

## Reconciliation Behavior

The reconciliation section reads `stock_balance_reconciliation`. When no mismatches are returned, the UI displays "Inventory is reconciled." When mismatches exist, it displays "Inventory mismatch detected. Review before billing." No repair logic or stock-balance mutation is implemented.

## Known Live Supabase Verification Requirements

Local tests verify query keys, FEFO ordering/exclusion helpers, expiry boundaries, movement signs, and role visibility. Real stock quantities, RLS behavior, FEFO view filtering, reconciliation view accuracy, and joined read projections still require verification against a running Supabase/PostgreSQL database with representative company data.

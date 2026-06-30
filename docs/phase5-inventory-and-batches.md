# Phase 5 Inventory And Batch Management

Phase 5 implements the real `/inventory` workspace for read-only inventory visibility, batch traceability, expiry review, and FEFO preview. It does not add purchase posting, billing, reports, dashboard widgets, or direct stock mutation.

## Architecture

The React page uses company context from `CompanyProvider`, TanStack Query, and the authenticated Supabase browser client. Large page components do not call Supabase directly. Inventory reads are isolated in `InventoryReadService`, with helper logic in `src/services/inventory/expiry.ts` and `src/services/inventory/logic.ts`.

The page reuses the existing ERP shell, `PageHeader`, `DataTable`, `Drawer`, `Input`, `Button`, `StatusBadge`, loading, empty, retry, and toast patterns.

## Data Sources

Inventory reads use the existing schema and service layer:

- `product_catalog` for active product count and product display fields.
- `current_inventory` for current batch stock visibility.
- `stock_balances` indirectly through `current_inventory`.
- `batches` for batch identity, expiry, manufacturing date, and status.
- `batch_prices` for current prices and batch pricing history.
- `stock_movements` for read-only movement history.
- `fefo_available_batches` for FEFO availability.
- `select_fefo_batches` RPC for FEFO allocation preview.
- `stock_balance_reconciliation` for admin/manager/accountant reconciliation checks.

No frontend code inserts, updates, or deletes rows in `stock_movements`, `stock_balances`, `current_inventory`, posted purchase records, or posted sales records.

## FEFO Flow

The FEFO preview accepts a product and requested quantity. `InventoryReadService.previewFefoAllocation()` first calls `select_fefo_batches`, which applies database-side FEFO allocation and rejects invalid or insufficient requests. When the RPC reports insufficient stock, the service uses the existing `fefo_available_batches` read model to display the currently available FEFO rows and the remaining unfulfilled quantity.

Expired, blocked, recalled, and zero-stock batches are excluded from valid FEFO allocations by the database view/RPC path.

## Company Scoping

Every inventory query includes the selected company ID from `CompanyProvider`. Query hooks stay disabled until a company is selected. The page never trusts a company ID from route parameters.

Inventory query keys are company-scoped:

- `inventoryKeys.overview(companyId, filters)`
- `inventoryKeys.list(companyId, filters)`
- `inventoryKeys.productSummary(companyId, filters)`
- `inventoryKeys.batch(companyId, batchId)`
- `inventoryKeys.fefo(companyId, productId)`
- `inventoryKeys.fefoPreview(companyId, productId, quantity)`
- `inventoryKeys.priceHistory(companyId, batchId)`
- `inventoryKeys.movements(companyId, filters)`
- `inventoryKeys.reconciliation(companyId)`

Company switching uses the existing company-scoped query removal path, so previous-company inventory data is removed with the rest of the company cache.

## Expiry Classification

Expiry is classified from date-only values:

- Expired: expiry date before today.
- Expiring within 30 days: today through day 30.
- Expiring within 60 days: day 31 through day 60.
- Expiring within 90 days: day 61 through day 90.
- Safe: later than 90 days.

The UI displays quick views for all inventory, low stock, expiring soon, expired, and out of stock. It does not mutate batch status as dates pass.

## Stock Status

Stock status is derived from current available quantity:

- Out of stock: quantity is `0` or lower.
- Low stock: quantity is greater than `0` and less than or equal to the UI threshold `10`.
- Available: quantity is greater than the low-stock threshold.

Stock value is displayed as current quantity multiplied by the current purchase rate when a rate is available.

## Loading And Errors

The inventory page includes skeleton summary cards, table loading states, empty inventory copy, no-results copy, retry actions, invalid company handling, and recoverable query-error toasts. Hooks are disabled when company/session context is not ready, preventing infinite loading loops.

## RLS Assumptions

All reads use the authenticated Supabase browser client and rely on existing RLS policies such as `can_access_company(company_id)`. The frontend only supplies the selected company ID; Supabase remains responsible for enforcing membership and row visibility.

## Manual Live Verification

Use the hosted Supabase project and an authenticated test user with access to the seeded company:

1. Sign in and confirm `/inventory` loads after company selection.
2. Verify summary cards reflect the selected company only.
3. Search by product name and batch number.
4. Apply manufacturer, category, stock, expiry, and quick-view filters.
5. Confirm expired batches are marked and are absent from FEFO preview allocations.
6. Preview FEFO for a product with sufficient stock.
7. Preview FEFO for a product with insufficient stock and confirm remaining unfulfilled quantity is shown.
8. Open a batch drawer and verify product details, pricing history, and movement history.
9. Switch companies and confirm previous-company inventory rows disappear.
10. Sign out and confirm inventory data is no longer visible.

If inventory is empty, keep the empty state. Do not insert fake stock directly into protected inventory tables.

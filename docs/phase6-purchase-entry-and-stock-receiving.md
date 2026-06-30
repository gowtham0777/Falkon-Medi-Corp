# Phase 6 Purchase Entry And Stock Receiving

Phase 6 implements the real `/purchases` workspace for supplier purchase posting, batch receiving, purchase history, details, and safe cancellation. It does not add sales billing, reports, dashboard analytics, payments, purchase returns, draft tables, or direct frontend stock mutation.

## Audit Summary

The existing database already contains the required purchase-posting capability:

- `purchases` stores posted/cancelled purchase headers with company, supplier, invoice, financial year, totals, status, creator, and `posting_key`.
- `purchase_items` stores received product/batch lines with quantity, free quantity, GST, taxable value, and totals.
- `suppliers`, `product_catalog`, `batches`, `batch_prices`, `stock_movements`, `stock_balances`, `financial_years`, and `invoice_settings` already support the receiving flow.
- `purchase_tax_breakdowns` stores purchase GST totals, including reversal rows after cancellation.
- `ingest_purchase_transaction` is the authoritative posting RPC.
- `cancel_purchase_transaction` is the authoritative cancellation/reversal RPC.
- RLS select policies scope reads with `can_access_company(company_id)`.
- RPC execute grants are available to `authenticated`; write policies on protected transaction tables were removed/restricted by the hardening migrations.

No database migration was needed.

## RPC Payload Contract

`ingest_purchase_transaction` expects:

```ts
{
  p_company_id: string;
  p_supplier_id: string;
  p_supplier_invoice_number: string;
  p_supplier_invoice_date: string;
  p_financial_year: string;
  p_created_by: string;
  p_posting_key: string;
  p_items: Array<{
    product_id: string;
    batch_number: string;
    manufacturing_date: string | null;
    expiry_date: string;
    quantity: number;
    free_quantity: number;
    purchase_rate: number;
    sale_rate: number;
    mrp: number;
    discount_amount: number;
  }>;
}
```

The RPC returns the purchase ID. If the same company/posting key was already posted, it returns the existing purchase ID as an idempotent replay.

## Architecture

The React route uses `CompanyProvider`, `AuthProvider`, TanStack Query, and the authenticated Supabase browser client. Supabase access is isolated in:

- `PurchaseReadService` for purchase list/details, company state, and financial years.
- `PurchasePostingService`, which reuses `PurchaseService` and only calls `ingest_purchase_transaction` and `cancel_purchase_transaction`.
- `src/features/purchases/hooks.ts` for query/mutation wiring and cache invalidation.
- `src/services/purchases/validation.ts` for local form validation and GST previews.

The UI reuses the existing ERP shell, `PageHeader`, `DataTable`, `Drawer`, `Input`, `Textarea`, `Button`, `StatusBadge`, retry, empty, and toast patterns.

## Posting Key And Idempotency

The purchase form generates one stable posting key when a new draft opens. The same key is reused for retries of the same submission attempt. The submit button is disabled while posting to prevent accidental double submission.

The database remains authoritative: an existing posting key is treated as a successful idempotent replay because the RPC returns the existing purchase ID.

## Batch And Stock Receiving Flow

After successful `ingest_purchase_transaction`, database logic:

- Creates or reuses the product batch.
- Rejects conflicting immutable batch identity values.
- Closes the previous active batch price and inserts the new purchase/sale/MRP price.
- Inserts purchase items.
- Writes `purchase_in` stock movements for received plus free quantity.
- Updates `stock_balances` through protected stock movement logic.
- Aggregates purchase tax breakdowns.
- Writes supplier ledger entries.

The frontend never inserts, updates, or deletes `purchases`, `purchase_items`, `batches`, `batch_prices`, `stock_movements`, `stock_balances`, or purchase tax rows.

## GST Preview

The UI previews GST from company state and supplier state:

- Same state: CGST and SGST split the product GST rate equally; IGST is zero.
- Different state: IGST uses the product GST rate; CGST and SGST are zero.

Preview totals are advisory only. Final totals come from the RPC and database transaction.

## Financial-Year Validation

The form loads financial years for the selected company and defaults to the current open year. It rejects closed financial years and supplier invoice dates outside the selected financial-year date range.

## Company Scoping And Security

Every query and mutation uses the selected company from `CompanyProvider` and the authenticated app user from `AuthProvider`. Query hooks are disabled until company context exists. Company-scoped query keys are used for purchase list/detail data.

On company switch while the purchase drawer is open, the local draft is cleared and cannot be submitted under the new company.

## Cancellation Flow

Posted purchases can be cancelled by permitted operational roles through `cancel_purchase_transaction`. The UI requires a cancellation reason and never deletes purchase, batch, item, stock, or tax rows.

After cancellation, purchase and inventory queries are invalidated. Reversal stock movements are visible through inventory movement history.

## Cache Invalidation

Successful posting invalidates:

- Purchase queries
- Inventory queries
- Product queries/stock summaries

Successful cancellation invalidates:

- Purchase queries
- Inventory queries

## Known Limitations

- There is no database-backed draft table; the form is local React state.
- Notes and posting date are not sent because the current RPC/schema does not support them.
- Full GST invoice printing is not implemented.
- Cancellation can still fail if protected database stock rules reject reversal after stock has been consumed.

## Manual Live Verification

Do not automatically post to the hosted database. To verify manually:

1. Sign in through the website.
2. Create or verify one active supplier.
3. Create or verify one active product with GST rate.
4. Open `/purchases`.
5. Enter one clearly marked TEST purchase with a unique supplier invoice number.
6. Add a non-expired batch and valid rates.
7. Post the purchase through the UI.
8. Verify purchase details and totals.
9. Open `/inventory`.
10. Verify the batch, quantity, prices, stock value, FEFO availability, and movement history.
11. Refresh the browser and verify persistence.
12. Cancel the purchase only if cancellation testing is safe.
13. Verify reversal stock movement and inventory quantity.

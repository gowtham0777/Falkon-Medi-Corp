# Phase 7A Sales Billing Backend Audit

## Status update

This audit captured the backend blockers that were present on 2026-06-26.

- The blocker remediation work was implemented separately in `supabase/migrations/202606250013_fix_sales_backend_blockers.sql`.
- Follow-up implementation and verification details are documented in `docs/phase7a1-sales-backend-fixes.md`.
- This audit remains useful as the original blocker record; it is not the post-fix status document.

## Audit scope

This audit is read-only.

- No migrations were changed.
- No RPCs, tables, triggers, policies, grants, or schema objects were altered.
- No live sales invoice was posted.
- Hosted verification used `supabase db query --linked` against the linked Supabase project.

Date audited: 2026-06-26

## Database objects inspected

Local migrations and generated types:

- `supabase/migrations/202606250001_medical_distribution_schema.sql`
- `supabase/migrations/202606250003_phase2_normalization.sql`
- `supabase/migrations/202606250005_database_hardening.sql`
- `supabase/migrations/202606250006_phase2_7_final_patch.sql`
- `supabase/migrations/202606250007_remove_legacy_rpc_overloads.sql`
- `supabase/migrations/202606250009_fix_transaction_id_lookup.sql`
- `supabase/migrations/202606250010_fix_rpc_ambiguous_references.sql`
- `supabase/migrations/202606250012_fix_posted_mutation_flow.sql`
- `src/services/supabase/database.types.ts`

Hosted read-only inspection:

- `supabase/diagnostics/phase7a_sales_remote_audit.sql`
- direct linked queries for `create_sales_invoice_transaction(...)`
- direct linked queries for `cancel_sales_invoice_transaction(...)`

Objects inspected:

- `sales_invoices`
- `sales_invoice_lines`
- `sales_invoice_items`
- `sales_invoice_tax_breakdowns`
- `customers`
- `products`
- `manufacturers`
- `product_categories` as the actual category table
- `gst_rates`
- `batches`
- `batch_prices`
- `stock_movements`
- `stock_balances`
- `current_inventory`
- `fefo_available_batches`
- `customer_ledger_entries`
- `financial_years`
- `invoice_settings`
- `invoice_number_sequences`

## Exact sales RPC contract

Hosted deployed signature:

- Function: `public.create_sales_invoice_transaction`
- Parameters: `p_company_id uuid, p_customer_id uuid, p_invoice_date date, p_financial_year text, p_items jsonb, p_created_by uuid, p_posting_key text`
- Return type: `uuid`
- `SECURITY DEFINER`: yes
- `search_path`: `public`
- Default argument count: `0`
- Overload count: `1`
- Execute privileges: `authenticated`, `service_role`, and owner `postgres`
- Explicitly not executable by `anon`

Important contract note:

- `p_posting_key` has no default and is required in the function signature.
- The function body does **not** reject `null` or blank posting keys. So the signature is mandatory, but backend idempotency still depends on caller discipline.

## Exact `p_items` structure

Confirmed from the hosted deployed function body:

```ts
{
  p_company_id: string;
  p_customer_id: string;
  p_invoice_date: string;
  p_financial_year: string;
  p_items: Array<{
    product_id: string;
    quantity: number;
    discount_amount?: number;
  }>;
  p_created_by: string;
  p_posting_key: string;
}
```

Required item fields:

- `product_id`
- `quantity`

Optional item fields:

- `discount_amount`, defaulted with `coalesce(..., 0)`

Validation confirmed in RPC:

- `p_items` must be a non-empty JSON array.
- `quantity` must be `> 0`.
- `discount_amount` is rounded to 2 decimals.
- `discount_amount` may not exceed the effective gross amount across FEFO allocations.
- Product must exist in the same company and be `active`.
- Customer must exist in the same company.
- Product GST rate must be active and effective on `p_invoice_date`.
- Financial year must exist, be open, and contain `p_invoice_date`.

Validation missing in RPC:

- No backend check that `discount_amount >= 0`.
- No backend check that customer status is `active`.
- No backend check that `p_posting_key` is non-null and non-blank.

## Posting lifecycle

Required safe lifecycle was:

`validate -> replay check -> generate UUID -> generate document number -> insert draft header -> insert parent lines -> FEFO allocation -> insert child items -> sales_out movements -> authoritative totals -> tax breakdowns -> final draft-to-posted update -> customer ledger -> return UUID`

Hosted deployed lifecycle is:

`validate -> replay check -> generate UUID -> generate document number -> insert header as posted -> insert parent lines -> FEFO allocation -> insert child items -> sales_out movements -> update parent lines -> update invoice totals/posted_at -> insert tax breakdowns -> insert customer ledger -> return UUID`

Status: **unsafe / blocked**

Why blocked:

- The hosted sales RPC inserts `sales_invoices.status = 'posted'` immediately.
- The hosted immutability trigger `prevent_posted_financial_mutation()` forbids later updates to posted `sales_invoices` except transition to `cancelled`.
- The same hosted RPC then tries to update the posted invoice totals and `posted_at`.
- That means the current hosted RPC definition is structurally incompatible with the hosted immutability trigger.

Conclusion:

- Phase 7B is blocked until sales posting follows the same draft-to-posted pattern already applied to purchases in `202606250012_fix_posted_mutation_flow.sql`.

## Posting-key behavior

Confirmed:

- Replay lookup uses a separate `existing_invoice_id` variable.
- Replay lookup is scoped by `company_id` and `posting_key`.
- New invoice UUID is generated independently and checked for null before insert.
- The hosted function uses qualified/clean variable naming and includes `#variable_conflict use_column`.
- Hosted overload count is `1`.
- Unique index exists on `(company_id, posting_key)` where `posting_key is not null`.

Remaining blocker:

- The hosted function does not reject `null` posting keys.
- Repeated calls with `null` can bypass replay logic and bypass the partial unique index.

## FEFO behavior

Confirmed from hosted definitions:

- Final allocation happens inside the RPC by calling `select_fefo_batches(...)`.
- Frontend batch choice cannot override final allocation.
- FEFO order is earliest `expiry_date`, then `batch_number`.
- Requested quantity can span multiple batches.
- Insufficient stock raises an exception.
- `fefo_available_batches` excludes:
  - zero-stock batches
  - non-`active` batches
  - expired batches
- `fefo_available_batches` does **not** exclude batches without an active price.
- `select_fefo_batches(...)` also does **not** exclude batches without an active price.
- The sales RPC rejects an allocated batch if no active batch price exists.

Batch status / expiry behavior:

- Excludes `blocked`, `expired`, and `recalled` indirectly because only `status = 'active'` is eligible.
- Excludes expired batches with `expiry_date >= current_date`.

## Concurrency protection

Confirmed locking strategy:

- Company-level advisory lock before numbering: `pg_advisory_xact_lock(hashtext(company_id || ':sales_invoice'))`
- Product-level advisory lock per requested product before FEFO allocation: `pg_advisory_xact_lock(hashtext(company_id || ':' || product_id))`
- `next_document_number(...)` uses `FOR UPDATE` on the sequence row.
- `assert_stock_movement_integrity()` updates `stock_balances` atomically and rejects negative stock.
- `stock_movements_direction_chk` also enforces sign direction by movement type.

Assessment:

- Overselling protection is present.
- Negative stock is rejected at the trigger level.
- Same-product concurrent invoices are serialized by advisory lock plus stock-balance update logic.
- FEFO selection itself does not take row locks on candidate batches; safety relies on advisory product locks and final stock trigger enforcement.

Concurrency status: **safe enough**

## Pricing behavior

Hosted RPC price source:

- Uses batch-level pricing from `batch_prices`
- Chooses latest active row by `effective_from desc`
- Filters by `effective_from <= now()` and `effective_to is null or effective_to > now()`
- Uses RPC-selected backend price, not frontend-provided price
- Does not use customer historical price

Important limitation:

- Price selection is based on `now()`, not `p_invoice_date`.
- Backdated invoices can therefore pick today's active price instead of the invoice-date price.

Batch price availability:

- Batch without active price is rejected.
- MRP is required because the selected price row must return both `sale_rate` and `mrp`.

Read-path readiness without schema changes:

- Current batch sale rate: yes, from `batch_prices`
- MRP: yes, from `batch_prices`
- Last general sale rate: yes, by reading recent `sales_invoice_items`
- Last customer sale rate: yes, by joining `sales_invoices` to `sales_invoice_items`
- Recent customer-specific sale rates: yes
- Prior invoice date and quantity: yes

Pricing status: **not safe for backdated billing**

## GST behavior

Confirmed in hosted RPC:

- Loads company `state_code`
- Loads customer `state_code` scoped by company
- Validates customer belongs to company
- Loads product default GST rate
- Validates GST rate is active and effective on invoice date
- Uses intra-state `CGST + SGST`
- Uses inter-state `IGST`
- Sets unused tax components to zero
- Calculates tax from authoritative backend batch sale prices

Rounding precision:

- `gross_amount`: explicit `round(..., 2)`
- `discount_amount`: explicit `round(..., 2)`
- `taxable_amount`: effectively 2 decimals, but not separately rounded after subtraction
- `CGST`: explicit `round(..., 2)`
- `SGST`: explicit `round(..., 2)`
- `IGST`: explicit `round(..., 2)`
- `total_amount`: effectively 2 decimals as sum of rounded components
- Aggregated totals: explicit `round(sum(...), 2)`

GST status: **ready**

## Numbering status

Hosted company verified:

- GSTIN: `33ABCDE1234F1Z5`
- Financial year: `2026-27`
- `invoice_settings.document_type = 'sales_invoice'`
- Prefix: `INV/2026-27/`
- Padding: `5`
- `invoice_number_sequences.next_number = 1`
- Sequence uniqueness: `(company_id, document_type, financial_year)`
- Invoice uniqueness: `(company_id, financial_year, invoice_number)`

`next_document_number(...)` behavior:

- Reads sequence row `FOR UPDATE`
- Builds `prefix || lpad(next_number, padding, '0')`
- Increments `next_number` after generation

Expected next invoice number if posted successfully:

- `INV/2026-27/00001`

Numbering status: **ready**

## Customer-data readiness

Available now:

- name
- code
- GSTIN
- state code
- billing address
- shipping address
- phone
- email
- status
- opening balance
- credit limit
- derived outstanding balance through `CustomerService.getCustomerBalance()`

Confirmed:

- Active-customer filtering exists in service layer
- Company scoping exists in RLS and service queries
- Customer ledger reads are company scoped

Limitation:

- Backend sales RPC does not enforce `customers.status = 'active'`

## Product-data readiness

Available now:

- product name
- SKU
- manufacturer
- category
- HSN
- GST rate
- unit
- pack size
- batch tracking
- active status
- current available quantity
- nearest expiry via FEFO/current inventory reads
- sale rate via active `batch_prices`
- MRP via active `batch_prices`

Unavailable / missing:

- barcode is not present in current schema

Search and stock display readiness:

- `product_catalog` supports fast product lookup without schema changes
- `current_inventory`, `fefo_available_batches`, and `batch_prices` support stock and sale-rate reads without schema changes

## Sales cancellation status

Authoritative cancellation RPC exists:

- Function: `public.cancel_sales_invoice_transaction`
- Args: `p_company_id uuid, p_invoice_id uuid, p_cancelled_by uuid, p_cancellation_reason text`
- Return type: `uuid`
- Status transition: `posted -> cancelled`
- Cancellation reason: required
- Cancellation timestamp: `cancelled_at = now()`
- Stock reversal: yes, inserts `sales_return` stock movements
- Tax reversal: yes, inserts reversal rows into `sales_invoice_tax_breakdowns`
- Customer-ledger reversal: yes, inserts a reversing credit entry
- Idempotency: no dedicated replay key; repeat call is blocked because only `posted` invoices may be cancelled
- Restriction when stock later changes: none; the RPC does not check downstream stock history before restocking

Critical security issue:

- Hosted execute privileges currently include `PUBLIC` and `anon`.

## Printing readiness

Company fields available:

- legal name
- trade name
- registered address
- GSTIN
- state code

Customer fields available:

- name
- billing address
- shipping address
- GSTIN
- state code
- phone

Invoice fields available:

- invoice number
- invoice date
- financial year
- status
- created date
- posted date
- cancellation information

Invoice field missing for printing:

- creator name is not directly stored on `sales_invoices`; only `created_by` UUID is stored and would require join to `app_users`

Item fields available:

- product name
- SKU
- HSN
- batch number
- expiry date
- quantity
- sale rate
- MRP
- discount
- taxable amount
- GST amount components
- line total

Tax-summary fields available:

- GST rate
- taxable amount
- CGST
- SGST
- IGST

Optional gap:

- no dedicated print utility layer exists in `src`

## Frontend and service reuse

Reusable now:

- `SalesService` for create/cancel/read operations
- `CustomerService`
- `ProductService`
- `BatchService`
- `InventoryService`
- `InventoryReadService`
- `InvoiceNumberService`
- company context and auth context
- query key helpers
- error mapping helpers
- generated database types
- `DataTable`
- `Drawer`
- `Modal`
- `SearchBox`
- `StatusBadge`
- `LoadingState`
- `EmptyState`
- toast system
- `ConfirmDialog`

Current `/billing` behavior:

- `/billing` exists only as a placeholder route
- `src/features/billing/index.ts` exports nothing
- router sends `/billing` to `PlaceholderPage`

Missing or weak read/posting support:

- no `BillingPage`
- no dedicated sales read service separate from `SalesService`
- no dedicated billing print utility
- no dedicated GST utility
- no dedicated decimal/money utility shared with sales

Logic to avoid duplicating:

- FEFO preview and stock lookup already exist in `InventoryReadService`
- customer lookup already exists in `CustomerService`
- product lookup already exists in `ProductService`
- posting-key creation and purchase preview logic should be abstracted, not recopied from purchases

Unsafe typing found:

- `mapSalesToResponse(invoice: any)` in `src/api/controllers/sales.ts`

Additional service-layer limitation:

- `src/api/schemas/sales.ts` forces `quantity` to integer, while the database accepts `numeric(14,3)`

## Security findings

Safe findings:

- Browser client only reads `VITE_SUPABASE_ANON_KEY` or `VITE_SUPABASE_PUBLISHABLE_KEY`
- No service-role key is required in browser config
- Sales reads are RLS-protected by company access checks
- Customer and product reads are company scoped
- Posted invoices are immutable under the hosted trigger model
- Direct deletes on financial tables are blocked by triggers
- Stock movement integrity is protected by trigger logic
- Stock balances are maintained through trigger-controlled writes, not normal app writes
- `create_sales_invoice_transaction` execute is limited to `authenticated` and `service_role`
- API controllers do not return Supabase access tokens

Critical security findings:

1. Hosted `cancel_sales_invoice_transaction` is executable by `PUBLIC` and `anon`.
2. Express API auth middleware is placeholder-only and trusts `X-User-ID` instead of verifying Supabase JWTs. If these routes are exposed, identity can be spoofed.

Important security nuance:

- Financial tables still have broad SQL grants to `anon` and `authenticated`, but write access is blocked by RLS because the deployed financial tables only expose `SELECT` policies. Protection is working, but it is policy-based rather than least-privilege grant-based.

## Critical blockers

1. Hosted sales RPC still inserts invoice header as `posted` before totals are finalized, while hosted immutability trigger forbids later posted-header mutation.
2. Hosted sales RPC does not enforce non-null/non-blank `p_posting_key`, so idempotency can be bypassed with `null`.
3. Hosted pricing uses `now()` instead of `p_invoice_date`, making backdated invoice pricing historically unsafe.
4. Hosted `cancel_sales_invoice_transaction` is executable by `PUBLIC` and `anon`.
5. Express API auth middleware is not production-safe if API routes are deployed.

## Non-critical limitations

1. Sales RPC does not enforce active-customer status.
2. Sales RPC does not reject negative `discount_amount` at the database layer.
3. FEFO views/functions do not filter out unpriced batches; sales posting rejects them only after allocation selection.
4. No dedicated billing print utility exists yet.
5. No shared GST/decimal utility exists for sales calculations.
6. `src/api/schemas/sales.ts` restricts quantity to integer even though DB supports `numeric(14,3)`.
7. `src/api/controllers/sales.ts` still uses `any`.
8. Barcode is not present in schema, so barcode-driven billing search is not available without future schema work.

## Recommendation for Phase 7B

Recommendation: **BLOCKED BEFORE PHASE 7B**

Reason:

- The hosted sales posting lifecycle is not aligned with hosted immutability rules.
- Hosted posting-key enforcement is incomplete.
- Hosted cancellation execute permissions are too broad.
- If the Express API surface will be used, auth is not production-safe.

Phase 7B should not begin until those blockers are fixed and re-audited.

# Medical Distribution ERP - Database Architecture

Phase 2 delivers PostgreSQL/Supabase database architecture only. It intentionally does not include frontend code, Supabase client code, authentication UI, or ERP workflow implementation.

## Table List

| Table | Purpose |
| --- | --- |
| `companies` | Legal company/GST registration boundary. Every operational record is scoped to a company. |
| `app_users` | Application user profile structure, with optional future `auth.users` link through `auth_user_id`. |
| `company_users` | Many-to-many company membership and role mapping for multi-company access. |
| `financial_years` | Company-scoped accounting years with close/current status. |
| `invoice_settings` | Company-scoped numbering defaults per document type. |
| `product_categories` | Company-scoped product taxonomy. |
| `manufacturers` | Company-scoped manufacturer master, normalized out of products. |
| `gst_rates` | Company-scoped GST slabs with CGST/SGST/IGST split and effective dates. |
| `products` | Sellable product master. Products require batches by constraint. |
| `customers` | Customer party master, GST/state aware. |
| `suppliers` | Supplier party master, GST/state aware. |
| `batches` | Product batch identity with independent expiry and status. |
| `batch_prices` | Batch-specific purchase rate, sale rate, MRP, and effective window. |
| `invoice_number_sequences` | Company + document type + financial year numbering control. |
| `purchases` | Purchase document header. Financial records are cancelled, never hard deleted. |
| `purchase_items` | Purchase lines, always tied to product + batch + GST rate. |
| `purchase_tax_breakdowns` | Purchase GST aggregation by GST slab. |
| `sales_invoices` | Sales invoice header with GST totals and audit status. |
| `sales_invoice_items` | Sales invoice lines, always tied to product + batch + GST rate. |
| `sales_invoice_tax_breakdowns` | Sales GST aggregation by GST slab. |
| `stock_movements` | Inventory event ledger. Current stock is derived from this table only. |
| `payments` | Future-ready party payment records for customer/supplier settlement. |
| `customer_ledger_entries` | Ledger-ready customer debits and credits. |
| `supplier_ledger_entries` | Ledger-ready supplier debits and credits. |
| `current_inventory` | View that sums `stock_movements` by company/product/batch. |
| `fefo_available_batches` | View that lists positive, active, non-expired batches in FEFO order. |
| `product_catalog` | View joining products to category, manufacturer, and GST metadata. |

## ER Diagram

```mermaid
erDiagram
  companies ||--o{ company_users : grants_access
  app_users ||--o{ company_users : belongs_to
  companies ||--o{ financial_years : owns
  companies ||--o{ invoice_settings : owns
  financial_years ||--o{ invoice_number_sequences : scopes
  invoice_settings ||--o{ invoice_number_sequences : configures

  companies ||--o{ product_categories : owns
  product_categories ||--o{ product_categories : parent
  companies ||--o{ manufacturers : owns
  companies ||--o{ gst_rates : owns
  product_categories ||--o{ products : classifies
  manufacturers ||--o{ products : makes
  gst_rates ||--o{ products : default_tax
  products ||--o{ batches : has
  batches ||--o{ batch_prices : priced_by

  companies ||--o{ customers : owns
  companies ||--o{ suppliers : owns
  suppliers ||--o{ purchases : issues
  purchases ||--o{ purchase_items : contains
  products ||--o{ purchase_items : purchased
  batches ||--o{ purchase_items : received_as
  gst_rates ||--o{ purchase_items : taxed_by

  customers ||--o{ sales_invoices : receives
  sales_invoices ||--o{ sales_invoice_items : contains
  products ||--o{ sales_invoice_items : sold
  batches ||--o{ sales_invoice_items : consumed_from
  gst_rates ||--o{ sales_invoice_items : taxed_by

  products ||--o{ stock_movements : moves
  batches ||--o{ stock_movements : moves
  customers ||--o{ customer_ledger_entries : ledger
  suppliers ||--o{ supplier_ledger_entries : ledger
  customers ||--o{ payments : settles
  suppliers ||--o{ payments : settles
```

## Columns, Keys, Constraints

The executable schema is in:

- [`supabase/migrations/202606250001_medical_distribution_schema.sql`](../supabase/migrations/202606250001_medical_distribution_schema.sql): base normalized ERP schema, RLS, views, triggers, and numbering function.
- [`supabase/migrations/202606250002_service_layer_rpcs.sql`](../supabase/migrations/202606250002_service_layer_rpcs.sql): transactional RPCs for FEFO sales and purchase ingestion.
- [`supabase/migrations/202606250003_phase2_normalization.sql`](../supabase/migrations/202606250003_phase2_normalization.sql): final Phase 2 normalization for manufacturers, financial years, invoice settings, and product catalog view.
- [`supabase/migrations/202606250004_database_hardening.sql`](../supabase/migrations/202606250004_database_hardening.sql): enum preparation for hardened roles and document traceability.
- [`supabase/migrations/202606250005_database_hardening.sql`](../supabase/migrations/202606250005_database_hardening.sql): Phase 2.5 and Phase 2.6 hardening for RPC-only financial writes, stock balances, parent sales lines, price-window constraints, immutable batch identity, cancellation, idempotency, and role-based RLS.
- [`supabase/migrations/202606250006_phase2_7_final_patch.sql`](../supabase/migrations/202606250006_phase2_7_final_patch.sql): Phase 2.7 final database patch for mandatory posting keys, purchase cancellation, and cancellation-aware reconciliation.
- [`docs/database-hardening.md`](./database-hardening.md): Phase 2.5 hardening contract, constraint explanations, and performance notes.

Together, these define all columns, data types, primary keys, foreign keys, check constraints, unique constraints, indexes, triggers, views, functions, and RLS policies.

Important structural choices:

- All primary keys are `uuid default gen_random_uuid()`.
- All tables include `created_at` and `updated_at`.
- Operational tables carry `company_id`.
- Manufacturers are normalized into `manufacturers`; products reference `manufacturer_id`.
- Financial years are normalized into `financial_years`; documents and numbering sequences reference `(company_id, year_code)`.
- Invoice defaults live in `invoice_settings`; consumed number state lives in `invoice_number_sequences`.
- Financial tables use statuses such as `draft`, `posted`, and `cancelled`; they have delete-prevention triggers.
- Financial and inventory ledger tables are writable only through approved security-definer RPCs after Phase 2.5.
- `sales_invoice_lines` stores requested invoice lines; `sales_invoice_items` stores FEFO batch allocation children.
- `stock_balances` is a transactionally maintained stock cache; `stock_movements` remains the audit source of truth.
- `products.requires_batch` is constrained to `true`, so products cannot be sold without batch tracking.
- `batches` are unique per `company_id + product_id + batch_number`.
- `manufacturers` are unique per `company_id + name` and optional `company_id + code`.
- Invoice numbers are unique per `company_id + financial_year + invoice_number`.
- Purchase numbers are unique per `company_id + financial_year + purchase_number`.
- Supplier invoice numbers are unique per `company_id + supplier_id + supplier_invoice_number`.

## Enum Definitions

Defined enums:

- `app_user_status`: `invited`, `active`, `suspended`, `inactive`
- `company_user_role`: `owner`, `admin`, `manager`, `billing_operator`, `inventory_operator`, `accountant`, `viewer`
- `party_status`: `active`, `inactive`, `blocked`
- `product_status`: `active`, `inactive`, `discontinued`
- `batch_status`: `active`, `blocked`, `expired`, `recalled`
- `stock_movement_type`: `opening_stock`, `purchase_in`, `sales_out`, `sales_return`, `purchase_return`, `adjustment_in`, `adjustment_out`
- `purchase_status`: `draft`, `posted`, `cancelled`
- `invoice_status`: `draft`, `posted`, `cancelled`
- `payment_status`: `draft`, `posted`, `cancelled`, `failed`
- `payment_direction`: `inbound`, `outbound`
- `payment_mode`: `cash`, `bank_transfer`, `upi`, `cheque`, `card`, `adjustment`
- `ledger_entry_type`: `invoice`, `purchase`, `payment`, `return`, `adjustment`, `opening_balance`
- `ledger_party_type`: `customer`, `supplier`
- `document_type`: `sales_invoice`, `purchase`, `sales_return`, `purchase_return`
- `numbering_document_type`: `sales_invoice`, `purchase`, `sales_return`, `purchase_return`, `payment`

## Performance Indexes

The schema adds indexes for high-volume reads:

- Company membership lookup: `company_users_user_id_idx`, `company_users_company_role_idx`
- Product search and classification: `products_company_name_idx`, `products_company_hsn_idx`
- Party search: `customers_company_name_idx`, `suppliers_company_name_idx`
- FEFO and batch lookup: `batches_company_product_expiry_idx`, `batches_company_batch_number_idx`
- Document lists: `sales_invoices_company_customer_date_idx`, `purchases_company_supplier_date_idx`
- Status dashboards: `sales_invoices_company_status_idx`, `purchases_company_status_idx`
- Batch stock tracing: `stock_movements_company_product_batch_idx`, `stock_movements_fefo_idx`
- Balance lookups and FEFO: `stock_balances_company_product_qty_idx`, `stock_balances_company_batch_idx`
- Audit/source tracing: `stock_movements_source_idx`
- Ledger statements: `customer_ledger_company_customer_date_idx`, `supplier_ledger_company_supplier_date_idx`

These indexes are shaped for daily ERP screens: invoice lists, customer/supplier history, batch availability, expiry picking, stock cards, and ledger statements. For 1M+ invoices, partitioning sales and stock movement tables by company or financial year can be added later without changing the logical model.

## FEFO Implementation

FEFO is not stored as a mutable flag. It is derived using:

```sql
select *
from fefo_available_batches
where company_id = :company_id
  and product_id = :product_id
order by expiry_date asc, batch_number asc;
```

The `fefo_available_batches` view only returns batches with positive stock, `active` status, and `expiry_date >= current_date`. Sales allocation should consume from this ordered result. If the operator manually chooses a later batch, the application should require an override reason and still insert normal `sales_out` movements.

## Stock Calculation

Inventory is never updated directly. `stock_movements` remains the audit source of truth. Phase 2.5 adds `stock_balances`, a transactionally maintained cache updated by the `stock_movements_assert_integrity` trigger.

Current stock can be reconciled from the movement ledger:

```sql
select
  company_id,
  product_id,
  batch_id,
  sum(quantity_delta) as quantity_on_hand
from stock_movements
group by company_id, product_id, batch_id;
```

After hardening, `current_inventory` reads from `stock_balances` for performance. Reconciliation should compare `stock_balances.quantity_on_hand` to the aggregate of `stock_movements.quantity_delta`.

Positive movement types:

- `opening_stock`
- `purchase_in`
- `sales_return`
- `adjustment_in`

Negative movement types:

- `sales_out`
- `purchase_return`
- `adjustment_out`

The `stock_movements_direction_chk` constraint enforces the sign. The hardened `stock_movements_assert_integrity` trigger atomically updates `stock_balances` and rejects negative stock under concurrent transactions.

Every new stock movement must include source document type, source document ID, source line ID, created user, timestamp, and reason.

## GST Calculation Notes

GST rates are stored as company-scoped effective slabs:

- Intra-state sale: use `cgst_percent + sgst_percent`
- Inter-state sale: use `igst_percent`
- `cgst_percent + sgst_percent` must equal `rate_percent`
- `igst_percent` must equal `rate_percent`

Line-level calculation should be rounded consistently:

```text
gross = quantity * rate
taxable = gross - discount
cgst = taxable * cgst_percent / 100
sgst = taxable * sgst_percent / 100
igst = taxable * igst_percent / 100
line_total = taxable + cgst + sgst + igst
```

Header tax totals should be calculated from line totals and stored in:

- `sales_invoice_tax_breakdowns`
- `purchase_tax_breakdowns`

The breakdown tables make GST return reporting simpler and avoid recalculating historical tax from mutable product defaults.

## Invoice Numbering

`invoice_number_sequences` scopes numbering by:

- `company_id`
- `document_type`
- `financial_year`

`invoice_settings` stores the default prefix and padding per company/document type. `financial_years` stores the fiscal calendar and closed/current flags. The mutable sequence table references both so generated numbers are tied to an explicit fiscal period and numbering policy.

`next_document_number(company_id, document_type, financial_year)` locks the sequence row with `for update`, returns the prefixed padded number, then increments `next_number`. This prevents duplicate invoice numbers under concurrent billing.

## RLS Policies

RLS is enabled on every table. Policies use `can_access_company(company_id)`, which checks:

- `app_users.auth_user_id = auth.uid()`
- user status is `active`
- matching row exists in `company_users`

Because auth is not implemented yet, `auth_user_id` is nullable. When Supabase Auth is introduced, linking `app_users.auth_user_id` to `auth.users.id` will activate the policies without reshaping the schema.

Phase 2.5 replaces broad financial write policies with least-privilege role policies. Financial write tables such as invoices, invoice items, purchases, purchase items, stock movements, tax breakdowns, and ledgers have no direct client write policy; approved RPCs perform role checks and write transactionally.

Role intent:

- owners/admins/managers can administer master data and operational settings
- billing operators can create sales through approved RPCs
- purchase operators can ingest purchases through approved RPCs
- accountants can manage GST/financial-year/numbering settings
- viewers are read-only

## Seed Data

Minimal seed data is in [`supabase/seed/001_minimal_seed.sql`](../supabase/seed/001_minimal_seed.sql). It creates:

- one company
- one admin profile and membership
- common GST rates
- one product category
- one product
- one customer
- one supplier
- one batch with pricing
- financial-year numbering sequences
- one opening stock movement

## Future-Proofing Notes

- Keep stock movement rows immutable after posting. Corrections should be adjustment movements.
- Add table partitioning for `sales_invoices`, `sales_invoice_items`, `stock_movements`, and ledger tables when volume grows.
- Add materialized inventory snapshots only if live stock aggregation becomes too slow; the source of truth should remain `stock_movements`.
- Add document posting functions later so invoices, stock movements, tax breakdowns, and ledger entries are committed atomically.
- Add role-specific RLS after authentication and permission design are finalized.
- Add audit tables or event triggers for before/after values on master-data changes.
- Add return documents as first-class tables when sales return and purchase return workflows are designed.
- Add warehouse/location tables if the distributor stores stock across multiple physical locations.
- Add drug regulatory fields only when the compliance reporting scope is confirmed.

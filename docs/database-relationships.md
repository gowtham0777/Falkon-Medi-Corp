# Database Relationship Documentation

This document describes the production relational model after all Phase 2 and Phase 2.5 migrations are applied.

## Tenant Boundary

`companies.id` is the tenant boundary. Every operational table has `company_id`, and cross-table foreign keys include `company_id` where rows must belong to the same company. RLS policies call `can_access_company(company_id)`.

## Master Data

- `manufacturers.company_id -> companies.id`
- `product_categories.company_id -> companies.id`
- `product_categories.parent_id + company_id -> product_categories.id + company_id`
- `gst_rates.company_id -> companies.id`
- `products.company_id -> companies.id`
- `products.category_id + company_id -> product_categories.id + company_id`
- `products.manufacturer_id + company_id -> manufacturers.id + company_id`
- `products.default_gst_rate_id + company_id -> gst_rates.id + company_id`

Products do not store inventory. Products do not store manufacturer text. Product catalog reads use `product_catalog`.

## Batch And Inventory

- `batches.product_id + company_id -> products.id + company_id`
- `batch_prices.batch_id + company_id -> batches.id + company_id`
- `stock_movements.product_id + company_id -> products.id + company_id`
- `stock_movements.batch_id + company_id -> batches.id + company_id`
- `stock_balances.product_id + company_id -> products.id + company_id`
- `stock_balances.batch_id + company_id -> batches.id + company_id`
- `stock_balances.last_movement_id -> stock_movements.id`

`stock_movements` is the audit source of truth. `stock_balances` is a transactionally maintained cache updated by the stock movement trigger. `current_inventory` reads from `stock_balances`; reconciliation compares cached quantity to `sum(stock_movements.quantity_delta)`.

`fefo_available_batches` filters positive-stock balances to active, non-expired batches ordered by expiry date and batch number.

## Purchases

- `purchases.supplier_id + company_id -> suppliers.id + company_id`
- `purchases.company_id + financial_year -> financial_years.company_id + financial_years.year_code`
- `purchase_items.purchase_id + company_id -> purchases.id + company_id`
- `purchase_items.product_id + company_id -> products.id + company_id`
- `purchase_items.batch_id + company_id -> batches.id + company_id`
- `purchase_items.gst_rate_id + company_id -> gst_rates.id + company_id`

Purchase posting creates purchase items, batch prices, stock movements, tax breakdowns, and supplier ledger entries transactionally.

## Sales

- `sales_invoices.customer_id + company_id -> customers.id + company_id`
- `sales_invoices.company_id + financial_year -> financial_years.company_id + financial_years.year_code`
- `sales_invoice_items.sales_invoice_id + company_id -> sales_invoices.id + company_id`
- `sales_invoice_lines.sales_invoice_id + company_id -> sales_invoices.id + company_id`
- `sales_invoice_items.sales_invoice_line_id + company_id -> sales_invoice_lines.id + company_id`
- `sales_invoice_items.product_id + company_id -> products.id + company_id`
- `sales_invoice_items.batch_id + company_id -> batches.id + company_id`
- `sales_invoice_items.gst_rate_id + company_id -> gst_rates.id + company_id`

`sales_invoice_lines` stores the requested commercial invoice line and applies discount/tax once. `sales_invoice_items` stores batch-level FEFO allocation children. Sales posting consumes inventory through `stock_movements`.

## Financial Write Boundary

Invoices, invoice items, purchases, purchase items, stock movements, tax breakdowns, ledgers, and payments are not writable directly by normal authenticated clients after Phase 2.5. Approved security-definer RPCs perform role checks, write related rows transactionally, and create required stock movement traceability.

## Numbering

- `invoice_settings.company_id -> companies.id`
- `invoice_number_sequences.company_id + document_type -> invoice_settings.company_id + invoice_settings.document_type`
- `invoice_number_sequences.company_id + financial_year -> financial_years.company_id + financial_years.year_code`

Invoice, purchase, return, and payment numbers are unique per company, document type, and financial year.

## Ledger And Payments

- `customer_ledger_entries.customer_id + company_id -> customers.id + company_id`
- `supplier_ledger_entries.supplier_id + company_id -> suppliers.id + company_id`
- `payments.customer_id + company_id -> customers.id + company_id`
- `payments.supplier_id + company_id -> suppliers.id + company_id`
- `payments.company_id + financial_year -> financial_years.company_id + financial_years.year_code`

Outstanding balances are derived from opening balance plus immutable ledger entries. They are not maintained as mutable totals on customer or supplier records.

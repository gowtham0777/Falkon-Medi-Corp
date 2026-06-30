# Purchase Posting Diagnostic Guide

Use this guide to run the read-only purchase-posting diagnostic in Supabase and export the results for review.

## What the script does

- Reads deployed function bodies, trigger definitions, table metadata, sequence rows, and related purchase records.
- Uses `SELECT` statements only.
- Does not post, cancel, insert, update, or delete anything.
- Masks posting keys in the purchase output.

## Run It In Supabase

1. Open your Supabase project.
2. Go to the SQL Editor.
3. Open `supabase/diagnostics/purchase_posting_diagnostic.sql`.
4. Paste the full file contents into a new query tab.
5. Run the query.

Because the file contains multiple `SELECT` statements, Supabase will return several result grids in sequence. That is expected.

## What To Look For

- The deployed bodies for:
  - `ingest_purchase_transaction(uuid,uuid,text,date,text,jsonb,uuid,text)`
  - `create_sales_invoice_transaction(uuid,uuid,date,text,jsonb,uuid,text)`
  - `cancel_purchase_transaction(uuid,uuid,uuid,text)`
- Trigger definitions and trigger-function bodies for:
  - `purchases`
  - `purchase_items`
  - `stock_movements`
  - `batches`
  - `batch_prices`
  - `purchase_tax_breakdowns`
  - `supplier_ledger_entries`
- The exact function that contains:
  - `Posted financial records are immutable. Use cancellation or reversal workflows.`
- Purchase table metadata, allowed status values, invoice-number sequence rows, and purchase records for:
  - `TEST-PUR-001`
  - `TEST-PUR-002`

## Export The Results

You can export each result grid after the query runs:

1. Use the export/download control in the result panel for the grid you want.
2. Download CSV or copy the rows, depending on what you need for sharing.
3. Repeat for any other result grids you want to preserve.

If you need a single file, export the most relevant grids and combine them outside Supabase.

## Notes

- The script is diagnostic-only, so it is safe to run without changing data.
- If a section returns no rows, that usually means the deployed object or matching record is missing, renamed, or in a different schema than expected.

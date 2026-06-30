-- Phase 2.7 integration tests
-- Run against a Supabase/PostgreSQL database with the Phase 2 + Phase 2.5 + Phase 2.7 migrations applied.
-- The script uses a single transaction and rolls back at the end.

begin;

select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000101', true);
select set_config('request.jwt.claim.role', 'authenticated', true);

update app_users
set auth_user_id = '00000000-0000-4000-8000-000000000101'
where id = '00000000-0000-4000-8000-000000000101';

do $$
declare
  v_invoice_id uuid;
  v_purchase_id uuid;
  v_dup_invoice_id uuid;
  v_dup_purchase_id uuid;
  v_batch_a uuid := '00000000-0000-4000-8000-000000000702';
  v_batch_b uuid := '00000000-0000-4000-8000-000000000703';
  v_purchase_batch uuid := '00000000-0000-4000-8000-000000000704';
begin
  insert into batches (
    id, company_id, product_id, batch_number, manufacturing_date, expiry_date
  ) values (
    v_batch_a,
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000401',
    'FEFO-A',
    '2026-01-01',
    '2027-01-01'
  );

  insert into batches (
    id, company_id, product_id, batch_number, manufacturing_date, expiry_date
  ) values (
    v_batch_b,
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000401',
    'FEFO-B',
    '2026-02-01',
    '2028-01-01'
  );

  insert into batch_prices (company_id, batch_id, purchase_rate, sale_rate, mrp)
  values
    ('00000000-0000-4000-8000-000000000001', v_batch_a, 12.5000, 15.0000, 18.0000),
    ('00000000-0000-4000-8000-000000000001', v_batch_b, 13.0000, 16.0000, 19.0000);

  insert into stock_movements (
    id, company_id, product_id, batch_id, movement_type, quantity_delta, unit_cost,
    source_document_type, source_document_id, source_document_item_id, created_by, reason
  ) values
    (
      gen_random_uuid(),
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000401',
      v_batch_a,
      'opening_stock',
      100.000,
      12.5000,
      'opening_stock',
      '00000000-0000-4000-8000-000000000001',
      v_batch_a,
      '00000000-0000-4000-8000-000000000101',
      'FEFO test stock A'
    ),
    (
      gen_random_uuid(),
      '00000000-0000-4000-8000-000000000001',
      '00000000-0000-4000-8000-000000000401',
      v_batch_b,
      'opening_stock',
      50.000,
      13.0000,
      'opening_stock',
      '00000000-0000-4000-8000-000000000001',
      v_batch_b,
      '00000000-0000-4000-8000-000000000101',
      'FEFO test stock B'
    );

  v_invoice_id := create_sales_invoice_transaction(
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000501',
    '2026-06-25',
    '2026-27',
    jsonb_build_array(jsonb_build_object(
      'product_id', '00000000-0000-4000-8000-000000000401',
      'quantity', 120,
      'discount_amount', 0
    )),
    '00000000-0000-4000-8000-000000000101',
    'fefo-split-001'
  );

  if (select count(*) from sales_invoice_items where sales_invoice_id = v_invoice_id) <> 2 then
    raise exception 'FEFO split test failed.';
  end if;

  perform cancel_sales_invoice_transaction(
    '00000000-0000-4000-8000-000000000001',
    v_invoice_id,
    '00000000-0000-4000-8000-000000000101',
    'Test cancellation'
  );

  if (select status from sales_invoices where id = v_invoice_id) <> 'cancelled' then
    raise exception 'Sales cancellation test failed.';
  end if;

  if exists (
    select 1
    from stock_balance_reconciliation
    where company_id = '00000000-0000-4000-8000-000000000001'
      and batch_id in (v_batch_a, v_batch_b)
      and quantity_delta <> 0
  ) then
    raise exception 'Stock reconciliation test failed after sales cancellation.';
  end if;

  if exists (
    select 1
    from sales_invoice_reconciliation
    where sales_invoice_id = v_invoice_id
      and (
        subtotal_delta <> 0
        or discount_delta <> 0
        or taxable_delta <> 0
        or total_delta <> 0
      )
  ) then
    raise exception 'Sales reconciliation test failed after cancellation.';
  end if;

  if exists (
    select 1
    from sales_gst_reconciliation
    where sales_invoice_id = v_invoice_id
      and (taxable_delta <> 0 or cgst_delta <> 0 or sgst_delta <> 0 or igst_delta <> 0)
  ) then
    raise exception 'Sales GST reconciliation test failed after cancellation.';
  end if;

  v_dup_invoice_id := create_sales_invoice_transaction(
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000501',
    '2026-06-25',
    '2026-27',
    jsonb_build_array(jsonb_build_object(
      'product_id', '00000000-0000-4000-8000-000000000401',
      'quantity', 5,
      'discount_amount', 0
    )),
    '00000000-0000-4000-8000-000000000101',
    'duplicate-key-001'
  );

  if v_dup_invoice_id is null then
    raise exception 'Duplicate invoice posting_key test failed.';
  end if;

  if create_sales_invoice_transaction(
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000501',
    '2026-06-25',
    '2026-27',
    jsonb_build_array(jsonb_build_object(
      'product_id', '00000000-0000-4000-8000-000000000401',
      'quantity', 5,
      'discount_amount', 0
    )),
    '00000000-0000-4000-8000-000000000101',
    'duplicate-key-001'
  ) <> v_dup_invoice_id then
    raise exception 'Duplicate invoice posting_key should return the existing invoice.';
  end if;

  insert into batches (
    id, company_id, product_id, batch_number, manufacturing_date, expiry_date
  ) values (
    v_purchase_batch,
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000401',
    'PUR-TEST-001',
    '2026-01-01',
    '2028-12-31'
  );

  v_purchase_id := ingest_purchase_transaction(
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000601',
    'SUP-INV-TEST-001',
    '2026-06-25',
    '2026-27',
    jsonb_build_array(jsonb_build_object(
      'product_id', '00000000-0000-4000-8000-000000000401',
      'batch_number', 'PUR-TEST-001',
      'manufacturing_date', '2026-01-01',
      'expiry_date', '2028-12-31',
      'quantity', 40,
      'free_quantity', 0,
      'purchase_rate', 12.5,
      'sale_rate', 15.0,
      'mrp', 18.0,
      'discount_amount', 0
    )),
    '00000000-0000-4000-8000-000000000101',
    'purchase-key-001'
  );

  if create_sales_invoice_transaction(
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000501',
    '2026-06-25',
    '2026-27',
    jsonb_build_array(jsonb_build_object(
      'product_id', '00000000-0000-4000-8000-000000000401',
      'quantity', 5,
      'discount_amount', 0
    )),
    '00000000-0000-4000-8000-000000000101',
    'duplicate-key-001'
  ) <> v_dup_invoice_id then
    raise exception 'Duplicate invoice posting_key should remain stable.';
  end if;

  if ingest_purchase_transaction(
    '00000000-0000-4000-8000-000000000001',
    '00000000-0000-4000-8000-000000000601',
    'SUP-INV-TEST-001',
    '2026-06-25',
    '2026-27',
    jsonb_build_array(jsonb_build_object(
      'product_id', '00000000-0000-4000-8000-000000000401',
      'batch_number', 'PUR-TEST-001',
      'manufacturing_date', '2026-01-01',
      'expiry_date', '2028-12-31',
      'quantity', 40,
      'free_quantity', 0,
      'purchase_rate', 12.5,
      'sale_rate', 15.0,
      'mrp', 18.0,
      'discount_amount', 0
    )),
    '00000000-0000-4000-8000-000000000101',
    'purchase-key-001'
  ) <> v_purchase_id then
    raise exception 'Duplicate purchase posting_key should return the existing purchase.';
  end if;

  perform cancel_purchase_transaction(
    '00000000-0000-4000-8000-000000000001',
    v_purchase_id,
    '00000000-0000-4000-8000-000000000101',
    'Test purchase cancellation'
  );

  if (select status from purchases where id = v_purchase_id) <> 'cancelled' then
    raise exception 'Purchase cancellation test failed.';
  end if;

  if exists (
    select 1
    from stock_balance_reconciliation
    where company_id = '00000000-0000-4000-8000-000000000001'
      and batch_id = v_purchase_batch
      and quantity_delta <> 0
  ) then
    raise exception 'Stock reconciliation test failed after purchase cancellation.';
  end if;

  if exists (
    select 1
    from purchase_reconciliation
    where purchase_id = v_purchase_id
      and (subtotal_delta <> 0 or discount_delta <> 0 or taxable_delta <> 0 or total_delta <> 0)
  ) then
    raise exception 'Purchase reconciliation test failed after cancellation.';
  end if;

  if exists (
    select 1
    from purchase_gst_reconciliation
    where purchase_id = v_purchase_id
      and (taxable_delta <> 0 or cgst_delta <> 0 or sgst_delta <> 0 or igst_delta <> 0)
  ) then
    raise exception 'Purchase GST reconciliation test failed after cancellation.';
  end if;
end;
$$;

rollback;

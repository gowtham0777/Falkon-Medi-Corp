with
target_company as (
  select id, gstin
  from companies
  where gstin = '33ABCDE1234F1Z5'
),
purchase_rpc as (
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'schema_name', n.nspname,
        'function_name', p.proname,
        'identity_arguments', pg_get_function_identity_arguments(p.oid),
        'function_definition', pg_get_functiondef(p.oid)
      )
      order by p.proname
    ),
    '[]'::jsonb
  ) as data
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where p.oid = to_regprocedure('public.ingest_purchase_transaction(uuid, uuid, text, date, text, jsonb, uuid, text)')
    and p.prokind = 'f'
),
sales_rpc as (
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'schema_name', n.nspname,
        'function_name', p.proname,
        'identity_arguments', pg_get_function_identity_arguments(p.oid),
        'function_definition', pg_get_functiondef(p.oid)
      )
      order by p.proname
    ),
    '[]'::jsonb
  ) as data
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where p.oid = to_regprocedure('public.create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text)')
    and p.prokind = 'f'
),
cancel_purchase_rpc as (
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'schema_name', n.nspname,
        'function_name', p.proname,
        'identity_arguments', pg_get_function_identity_arguments(p.oid),
        'function_definition', pg_get_functiondef(p.oid)
      )
      order by p.proname
    ),
    '[]'::jsonb
  ) as data
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where p.oid = to_regprocedure('public.cancel_purchase_transaction(uuid, uuid, uuid, text)')
    and p.prokind = 'f'
),
rpc_permissions as (
  select coalesce(
    jsonb_agg(
      to_jsonb(rp)
      order by rp.routine_name, rp.grantee, rp.privilege_type
    ),
    '[]'::jsonb
  ) as data
  from (
    select
      routine_schema,
      routine_name,
      specific_name,
      grantee,
      privilege_type,
      is_grantable
    from information_schema.routine_privileges
    where routine_schema = 'public'
      and routine_name in (
        'ingest_purchase_transaction',
        'create_sales_invoice_transaction',
        'cancel_purchase_transaction'
      )
      and privilege_type = 'EXECUTE'
  ) rp
),
purchase_columns as (
  select coalesce(
    jsonb_agg(to_jsonb(c) order by c.ordinal_position),
    '[]'::jsonb
  ) as data
  from (
    select
      ordinal_position,
      column_name,
      data_type,
      udt_name,
      is_nullable,
      column_default
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'purchases'
    order by ordinal_position
  ) c
),
purchase_item_columns as (
  select coalesce(
    jsonb_agg(to_jsonb(c) order by c.ordinal_position),
    '[]'::jsonb
  ) as data
  from (
    select
      ordinal_position,
      column_name,
      data_type,
      udt_name,
      is_nullable,
      column_default
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'purchase_items'
    order by ordinal_position
  ) c
),
purchase_constraints as (
  select coalesce(
    jsonb_agg(to_jsonb(c) order by c.constraint_name),
    '[]'::jsonb
  ) as data
  from (
    select
      con.conname as constraint_name,
      con.contype as constraint_type,
      pg_get_constraintdef(con.oid, true) as constraint_definition
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace n on n.oid = rel.relnamespace
    where n.nspname = 'public'
      and rel.relname = 'purchases'
    order by con.conname
  ) c
),
purchase_status_values as (
  select coalesce(
    jsonb_agg(to_jsonb(s) order by s.enumsortorder),
    '[]'::jsonb
  ) as data
  from (
    select
      t.typname as enum_name,
      e.enumsortorder,
      e.enumlabel as allowed_value
    from pg_type t
    join pg_enum e on e.enumtypid = t.oid
    where t.typname = 'purchase_status'
    order by e.enumsortorder
  ) s
),
trigger_rows as (
  select
    c.relname as table_name,
    t.tgname as trigger_name,
    pg_get_triggerdef(t.oid, true) as trigger_definition,
    p.oid as trigger_function_oid
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace cn on cn.oid = c.relnamespace
  join pg_proc p on p.oid = t.tgfoid
    and p.prokind = 'f'
  where cn.nspname = 'public'
    and c.relname in (
      'purchases',
      'purchase_items',
      'stock_movements',
      'batches',
      'batch_prices',
      'purchase_tax_breakdowns',
      'supplier_ledger_entries'
    )
    and not t.tgisinternal
),
triggers as (
  select coalesce(
    jsonb_agg(
      to_jsonb(tr)
      order by tr.table_name, tr.trigger_name
    ),
    '[]'::jsonb
  ) as data
  from trigger_rows tr
),
trigger_functions as (
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'schema_name', n.nspname,
        'function_name', p.proname,
        'identity_arguments', pg_get_function_identity_arguments(p.oid),
        'function_definition', pg_get_functiondef(p.oid)
      )
      order by p.proname
    ),
    '[]'::jsonb
  ) as data
  from (
    select distinct trigger_function_oid
    from trigger_rows
  ) tr
  join pg_proc p on p.oid = tr.trigger_function_oid
  join pg_namespace n on n.oid = p.pronamespace
  where p.prokind = 'f'
),
immutability_trigger as (
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'schema_name', n.nspname,
        'function_name', p.proname,
        'identity_arguments', pg_get_function_identity_arguments(p.oid),
        'function_definition', pg_get_functiondef(p.oid)
      )
      order by p.proname
    ),
    '[]'::jsonb
  ) as data
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where p.oid = to_regprocedure('public.prevent_posted_financial_mutation()')
    and p.prokind = 'f'
),
document_sequences as (
  select coalesce(
    jsonb_agg(to_jsonb(s) order by s.document_type),
    '[]'::jsonb
  ) as data
  from (
    select
      c.gstin as company_gstin,
      c.id as company_id,
      seq.id as sequence_id,
      seq.company_id,
      seq.document_type,
      seq.financial_year,
      seq.prefix,
      seq.next_number,
      seq.padding,
      seq.created_at,
      seq.updated_at
    from invoice_number_sequences seq
    join target_company c on c.id = seq.company_id
    where seq.financial_year = '2026-27'
    order by seq.document_type
  ) s
),
test_purchase_rows as (
  select
    p.id,
    p.company_id,
    p.supplier_id,
    p.purchase_number,
    p.supplier_invoice_number,
    p.supplier_invoice_date,
    p.financial_year,
    p.status,
    p.subtotal_amount,
    p.discount_amount,
    p.taxable_amount,
    p.cgst_amount,
    p.sgst_amount,
    p.igst_amount,
    p.round_off_amount,
    p.total_amount,
    p.posted_at,
    p.cancelled_at,
    p.cancellation_reason,
    p.created_by,
    p.created_at,
    p.updated_at,
    case
      when p.posting_key is null then null
      when length(p.posting_key) <= 8 then repeat('*', length(p.posting_key))
      else left(p.posting_key, 4) || repeat('*', greatest(length(p.posting_key) - 8, 3)) || right(p.posting_key, 4)
    end as posting_key_masked
  from purchases p
  where p.supplier_invoice_number in ('TEST-PUR-001', 'TEST-PUR-002')
),
test_purchases as (
  select coalesce(
    jsonb_agg(to_jsonb(tpr) order by tpr.supplier_invoice_number, tpr.created_at),
    '[]'::jsonb
  ) as data
  from test_purchase_rows tpr
),
test_purchase_items as (
  select coalesce(
    jsonb_agg(to_jsonb(pi) order by pi.purchase_id, pi.line_number),
    '[]'::jsonb
  ) as data
  from purchase_items pi
  where pi.purchase_id in (select id from test_purchase_rows)
),
test_batches as (
  select coalesce(
    jsonb_agg(to_jsonb(b) order by b.product_id, b.batch_number),
    '[]'::jsonb
  ) as data
  from batches b
  where b.id in (select batch_id from purchase_items where purchase_id in (select id from test_purchase_rows))
),
test_batch_prices as (
  select coalesce(
    jsonb_agg(to_jsonb(bp) order by bp.batch_id, bp.effective_from),
    '[]'::jsonb
  ) as data
  from batch_prices bp
  where bp.batch_id in (select batch_id from purchase_items where purchase_id in (select id from test_purchase_rows))
),
test_stock_movements as (
  select coalesce(
    jsonb_agg(to_jsonb(sm) order by sm.source_document_id, sm.movement_date, sm.created_at),
    '[]'::jsonb
  ) as data
  from stock_movements sm
  where sm.source_document_type = 'purchase'
    and sm.source_document_id in (select id from test_purchase_rows)
),
test_stock_balances as (
  select coalesce(
    jsonb_agg(to_jsonb(sb) order by sb.company_id, sb.product_id, sb.batch_id),
    '[]'::jsonb
  ) as data
  from stock_balances sb
  where exists (
    select 1
    from purchase_items pi
    join test_purchase_rows tpr on tpr.id = pi.purchase_id
    where pi.company_id = sb.company_id
      and pi.product_id = sb.product_id
      and pi.batch_id = sb.batch_id
  )
),
test_tax_breakdowns as (
  select coalesce(
    jsonb_agg(to_jsonb(ptb) order by ptb.purchase_id, ptb.gst_rate_id, ptb.created_at),
    '[]'::jsonb
  ) as data
  from purchase_tax_breakdowns ptb
  where ptb.purchase_id in (select id from test_purchase_rows)
),
test_supplier_ledger as (
  select coalesce(
    jsonb_agg(to_jsonb(sle) order by sle.source_document_id, sle.created_at),
    '[]'::jsonb
  ) as data
  from supplier_ledger_entries sle
  where sle.source_document_type = 'purchase'
    and sle.source_document_id in (select id from test_purchase_rows)
),
applied_migrations as (
  select coalesce(
    jsonb_agg(to_jsonb(sm) order by sm.version),
    '[]'::jsonb
  ) as data
  from supabase_migrations.schema_migrations sm
)
select jsonb_build_object(
  'purchase_rpc', (select data from purchase_rpc),
  'sales_rpc', (select data from sales_rpc),
  'cancel_purchase_rpc', (select data from cancel_purchase_rpc),
  'rpc_permissions', (select data from rpc_permissions),
  'purchase_columns', (select data from purchase_columns),
  'purchase_item_columns', (select data from purchase_item_columns),
  'purchase_constraints', (select data from purchase_constraints),
  'purchase_status_values', (select data from purchase_status_values),
  'triggers', (select data from triggers),
  'trigger_functions', (select data from trigger_functions),
  'immutability_trigger', (select data from immutability_trigger),
  'document_sequences', (select data from document_sequences),
  'test_purchases', (select data from test_purchases),
  'test_purchase_items', (select data from test_purchase_items),
  'test_batches', (select data from test_batches),
  'test_batch_prices', (select data from test_batch_prices),
  'test_stock_movements', (select data from test_stock_movements),
  'test_stock_balances', (select data from test_stock_balances),
  'test_tax_breakdowns', (select data from test_tax_breakdowns),
  'test_supplier_ledger', (select data from test_supplier_ledger),
  'applied_migrations', (select data from applied_migrations)
) as purchase_posting_diagnostic;

with
target_objects as (
  select unnest(array[
    'sales_invoices',
    'sales_invoice_lines',
    'sales_invoice_items',
    'sales_invoice_tax_breakdowns',
    'customers',
    'products',
    'manufacturers',
    'categories',
    'gst_rates',
    'batches',
    'batch_prices',
    'stock_movements',
    'stock_balances',
    'current_inventory',
    'fefo_available_batches',
    'customer_ledger_entries',
    'financial_years',
    'invoice_settings',
    'invoice_number_sequences'
  ]) as object_name
),
target_tables as (
  select unnest(array[
    'sales_invoices',
    'sales_invoice_lines',
    'sales_invoice_items',
    'sales_invoice_tax_breakdowns',
    'customers',
    'products',
    'manufacturers',
    'categories',
    'gst_rates',
    'batches',
    'batch_prices',
    'stock_movements',
    'stock_balances',
    'customer_ledger_entries',
    'financial_years',
    'invoice_settings',
    'invoice_number_sequences'
  ]) as table_name
),
sales_rpc as (
  select
    p.oid,
    n.nspname as schema_name,
    p.proname as function_name,
    p.pronargs,
    p.pronargdefaults,
    p.prosecdef,
    p.proconfig,
    pg_get_function_identity_arguments(p.oid) as identity_arguments,
    pg_get_function_arguments(p.oid) as full_arguments,
    pg_get_function_result(p.oid) as return_type,
    pg_get_functiondef(p.oid) as function_definition
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'create_sales_invoice_transaction'
),
sales_rpc_overloads as (
  select count(*) as overload_count
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'create_sales_invoice_transaction'
),
sales_rpc_permissions as (
  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'grantee', rp.grantee,
          'privilege_type', rp.privilege_type,
          'is_grantable', rp.is_grantable
        )
        order by rp.grantee, rp.privilege_type
      ),
      '[]'::jsonb
    ) as data
  from information_schema.routine_privileges rp
  where rp.routine_schema = 'public'
    and rp.routine_name = 'create_sales_invoice_transaction'
),
sales_rpc_roles as (
  select jsonb_build_object(
    'anon', has_function_privilege('anon', 'public.create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text)', 'EXECUTE'),
    'authenticated', has_function_privilege('authenticated', 'public.create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text)', 'EXECUTE'),
    'service_role', has_function_privilege('service_role', 'public.create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text)', 'EXECUTE')
  ) as data
),
object_columns as (
  select
    c.table_name,
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'ordinal_position', c.ordinal_position,
          'column_name', c.column_name,
          'data_type', c.data_type,
          'udt_name', c.udt_name,
          'is_nullable', c.is_nullable,
          'column_default', c.column_default
        )
        order by c.ordinal_position
      ),
      '[]'::jsonb
    ) as data
  from information_schema.columns c
  join target_tables t on t.table_name = c.table_name
  where c.table_schema = 'public'
  group by c.table_name
),
object_constraints as (
  select
    rel.relname as table_name,
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'constraint_name', con.conname,
          'constraint_type', con.contype,
          'definition', pg_get_constraintdef(con.oid, true)
        )
        order by con.conname
      ),
      '[]'::jsonb
    ) as data
  from pg_constraint con
  join pg_class rel on rel.oid = con.conrelid
  join pg_namespace n on n.oid = rel.relnamespace
  join target_tables t on t.table_name = rel.relname
  where n.nspname = 'public'
  group by rel.relname
),
object_indexes as (
  select
    i.tablename as table_name,
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'index_name', i.indexname,
          'index_definition', i.indexdef
        )
        order by i.indexname
      ),
      '[]'::jsonb
    ) as data
  from pg_indexes i
  join target_tables t on t.table_name = i.tablename
  where i.schemaname = 'public'
  group by i.tablename
),
object_policies as (
  select
    p.tablename as table_name,
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'policy_name', p.policyname,
          'cmd', p.cmd,
          'roles', p.roles,
          'qual', p.qual,
          'with_check', p.with_check
        )
        order by p.policyname
      ),
      '[]'::jsonb
    ) as data
  from pg_policies p
  join target_tables t on t.table_name = p.tablename
  where p.schemaname = 'public'
  group by p.tablename
),
object_triggers as (
  select
    c.relname as table_name,
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'trigger_name', t.tgname,
          'trigger_definition', pg_get_triggerdef(t.oid, true),
          'trigger_function_name', p.proname,
          'trigger_function_arguments', pg_get_function_identity_arguments(p.oid)
        )
        order by t.tgname
      ),
      '[]'::jsonb
    ) as data
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
  join pg_proc p on p.oid = t.tgfoid
  join target_tables tt on tt.table_name = c.relname
  where n.nspname = 'public'
    and not t.tgisinternal
  group by c.relname
),
object_grants as (
  select
    g.table_name,
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'grantee', g.grantee,
          'privilege_type', g.privilege_type,
          'is_grantable', g.is_grantable
        )
        order by g.grantee, g.privilege_type
      ),
      '[]'::jsonb
    ) as data
  from information_schema.role_table_grants g
  join target_tables t on t.table_name = g.table_name
  where g.table_schema = 'public'
  group by g.table_name
),
view_definitions as (
  select
    v.viewname as object_name,
    pg_get_viewdef(format('%I.%I', v.schemaname, v.viewname)::regclass, true) as definition
  from pg_views v
  join target_objects o on o.object_name = v.viewname
  where v.schemaname = 'public'
),
trigger_functions as (
  select coalesce(
    jsonb_agg(
      distinct jsonb_build_object(
        'function_name', p.proname,
        'identity_arguments', pg_get_function_identity_arguments(p.oid),
        'function_definition', pg_get_functiondef(p.oid)
      )
    ),
    '[]'::jsonb
  ) as data
  from pg_trigger t
  join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace
  join pg_proc p on p.oid = t.tgfoid
  join target_tables tt on tt.table_name = c.relname
  where n.nspname = 'public'
    and not t.tgisinternal
),
named_functions as (
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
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
  where n.nspname = 'public'
    and p.proname in (
      'select_fefo_batches',
      'prevent_posted_financial_mutation',
      'assert_stock_movement_integrity',
      'cancel_sales_invoice_transaction',
      'next_document_number'
    )
),
company_target as (
  select id, gstin
  from companies
  where gstin = '33ABCDE1234F1Z5'
),
document_sequence_audit as (
  select jsonb_build_object(
    'company', (
      select to_jsonb(ct)
      from company_target ct
    ),
    'invoice_setting', (
      select to_jsonb(s)
      from invoice_settings s
      join company_target ct on ct.id = s.company_id
      where s.document_type = 'sales_invoice'
    ),
    'sequence', (
      select to_jsonb(seq)
      from invoice_number_sequences seq
      join company_target ct on ct.id = seq.company_id
      where seq.document_type = 'sales_invoice'
        and seq.financial_year = '2026-27'
    )
  ) as data
),
financial_year_audit as (
  select coalesce(
    jsonb_agg(to_jsonb(fy) order by fy.year_code),
    '[]'::jsonb
  ) as data
  from financial_years fy
  join company_target ct on ct.id = fy.company_id
  where fy.year_code = '2026-27'
),
rls_flags as (
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'table_name', c.relname,
        'rls_enabled', c.relrowsecurity,
        'rls_forced', c.relforcerowsecurity
      )
      order by c.relname
    ),
    '[]'::jsonb
  ) as data
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  join target_tables t on t.table_name = c.relname
  where n.nspname = 'public'
)
select jsonb_build_object(
  'sales_rpc_overload_count', (select overload_count from sales_rpc_overloads),
  'sales_rpc', (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'schema_name', schema_name,
          'function_name', function_name,
          'identity_arguments', identity_arguments,
          'full_arguments', full_arguments,
          'return_type', return_type,
          'security_definer', prosecdef,
          'search_path', proconfig,
          'default_arg_count', pronargdefaults,
          'function_definition', function_definition
        )
      ),
      '[]'::jsonb
    )
    from sales_rpc
  ),
  'sales_rpc_permissions', (select data from sales_rpc_permissions),
  'sales_rpc_role_execute', (select data from sales_rpc_roles),
  'columns', (
    select coalesce(
      jsonb_object_agg(table_name, data),
      '{}'::jsonb
    )
    from object_columns
  ),
  'constraints', (
    select coalesce(
      jsonb_object_agg(table_name, data),
      '{}'::jsonb
    )
    from object_constraints
  ),
  'indexes', (
    select coalesce(
      jsonb_object_agg(table_name, data),
      '{}'::jsonb
    )
    from object_indexes
  ),
  'policies', (
    select coalesce(
      jsonb_object_agg(table_name, data),
      '{}'::jsonb
    )
    from object_policies
  ),
  'triggers', (
    select coalesce(
      jsonb_object_agg(table_name, data),
      '{}'::jsonb
    )
    from object_triggers
  ),
  'table_grants', (
    select coalesce(
      jsonb_object_agg(table_name, data),
      '{}'::jsonb
    )
    from object_grants
  ),
  'view_definitions', (
    select coalesce(
      jsonb_object_agg(object_name, definition),
      '{}'::jsonb
    )
    from view_definitions
  ),
  'named_functions', (select data from named_functions),
  'trigger_functions', (select data from trigger_functions),
  'document_sequence_audit', (select data from document_sequence_audit),
  'financial_year_audit', (select data from financial_year_audit),
  'rls_flags', (select data from rls_flags)
) as phase7a_sales_remote_audit;

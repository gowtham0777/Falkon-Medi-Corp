begin;

do $$
declare
  v_fn_oid oid;
  v_fn_def text;
  v_overload_count integer;
  v_default_count integer;
begin
  select p.oid, pg_get_functiondef(p.oid), count(*) over ()
  into v_fn_oid, v_fn_def, v_overload_count
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'create_sales_invoice_transaction'
    and pg_get_function_identity_arguments(p.oid) = 'p_company_id uuid, p_customer_id uuid, p_invoice_date date, p_financial_year text, p_items jsonb, p_created_by uuid, p_posting_key text'
  limit 1;

  if v_fn_oid is null then
    raise exception 'create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text) not found';
  end if;

  if v_overload_count <> 1 then
    raise exception 'Expected exactly one create_sales_invoice_transaction overload, found %', v_overload_count;
  end if;

  select coalesce(pronargdefaults, 0)
  into v_default_count
  from pg_proc
  where oid = v_fn_oid;

  if v_default_count <> 0 then
    raise exception 'Expected zero default arguments, found %', v_default_count;
  end if;

  if position('select_fefo_batches' in v_fn_def) > 0 then
    raise exception 'FEFO allocation call is still present in create_sales_invoice_transaction';
  end if;

  if position('Batch selection is required for each invoice line.' in v_fn_def) = 0 then
    raise exception 'Manual batch validation missing';
  end if;

  if position('Sale rate is required for each invoice line.' in v_fn_def) = 0 then
    raise exception 'Submitted sale rate validation missing';
  end if;

  if position('GST rate is required for each invoice line.' in v_fn_def) = 0 then
    raise exception 'Submitted GST rate validation missing';
  end if;

  if position('Selected batch belongs to another company.' in v_fn_def) = 0 then
    raise exception 'Cross-company batch validation missing';
  end if;

  if position('Selected batch does not belong to the selected product.' in v_fn_def) = 0 then
    raise exception 'Batch/product validation missing';
  end if;

  if position('Selected batch is expired for the invoice date.' in v_fn_def) = 0 then
    raise exception 'Expired batch validation missing';
  end if;

  if position('Selected GST rate is not effective on the invoice date.' in v_fn_def) = 0 then
    raise exception 'GST effective-date validation missing';
  end if;

  if position('v_requested_quantity * v_submitted_sale_rate' in v_fn_def) = 0 then
    raise exception 'Submitted sale rate is not used in totals';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'sales_invoices'
      and column_name = 'customer_name_snapshot'
  ) then
    raise exception 'sales_invoices.customer_name_snapshot is missing';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'sales_invoice_lines'
      and column_name = 'description_snapshot'
  ) then
    raise exception 'sales_invoice_lines.description_snapshot is missing';
  end if;

  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'sales_invoice_items'
      and column_name = 'batch_number_snapshot'
  ) then
    raise exception 'sales_invoice_items.batch_number_snapshot is missing';
  end if;

  if has_function_privilege('public', 'public.create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text)', 'execute') then
    raise exception 'PUBLIC still has EXECUTE on create_sales_invoice_transaction';
  end if;

  if has_function_privilege('anon', 'public.create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text)', 'execute') then
    raise exception 'anon still has EXECUTE on create_sales_invoice_transaction';
  end if;

  if not has_function_privilege('authenticated', 'public.create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text)', 'execute') then
    raise exception 'authenticated is missing EXECUTE on create_sales_invoice_transaction';
  end if;
end;
$$;

rollback;

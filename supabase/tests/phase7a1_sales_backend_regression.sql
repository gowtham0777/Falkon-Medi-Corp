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

  if position('Posting key is required.' in v_fn_def) = 0 then
    raise exception 'Posting key validation missing from create_sales_invoice_transaction';
  end if;

  if position($sql$'draft',$sql$ in v_fn_def) = 0 then
    raise exception 'Sales invoice header is not inserted as draft';
  end if;

  if position($sql$status = 'posted'$sql$ in v_fn_def) = 0 then
    raise exception 'Final posted status update missing from create_sales_invoice_transaction';
  end if;

  if position($sql$and si.status = 'draft'$sql$ in v_fn_def) = 0 then
    raise exception 'Draft-to-posted finalization guard missing from create_sales_invoice_transaction';
  end if;

  if position('Customer must be active for sales invoice posting.' in v_fn_def) = 0 then
    raise exception 'Active-customer validation missing from create_sales_invoice_transaction';
  end if;

  if position('Discount amount cannot be negative.' in v_fn_def) = 0 then
    raise exception 'Negative-discount validation missing from create_sales_invoice_transaction';
  end if;

  if position('bp.effective_from < v_invoice_window_end' in v_fn_def) = 0
    or position('bp.effective_to is null or bp.effective_to > v_invoice_window_start' in v_fn_def) = 0 then
    raise exception 'Invoice-date price window logic missing from create_sales_invoice_transaction';
  end if;

  if has_function_privilege('public', 'public.cancel_sales_invoice_transaction(uuid, uuid, uuid, text)', 'execute') then
    raise exception 'PUBLIC still has EXECUTE on cancel_sales_invoice_transaction';
  end if;

  if has_function_privilege('anon', 'public.cancel_sales_invoice_transaction(uuid, uuid, uuid, text)', 'execute') then
    raise exception 'anon still has EXECUTE on cancel_sales_invoice_transaction';
  end if;

  if not has_function_privilege('authenticated', 'public.cancel_sales_invoice_transaction(uuid, uuid, uuid, text)', 'execute') then
    raise exception 'authenticated is missing EXECUTE on cancel_sales_invoice_transaction';
  end if;

  if not has_function_privilege('service_role', 'public.cancel_sales_invoice_transaction(uuid, uuid, uuid, text)', 'execute') then
    raise exception 'service_role is missing EXECUTE on cancel_sales_invoice_transaction';
  end if;
end;
$$;

rollback;

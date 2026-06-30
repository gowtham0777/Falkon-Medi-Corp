begin;

create or replace function ingest_purchase_transaction(
  p_company_id uuid,
  p_supplier_id uuid,
  p_supplier_invoice_number text,
  p_supplier_invoice_date date,
  p_financial_year text,
  p_items jsonb,
  p_created_by uuid,
  p_posting_key text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  purchase_id uuid := gen_random_uuid();
  purchase_item_id uuid;
  generated_purchase_number text;
  item jsonb;
  line_number integer := 1;
  product_id uuid;
  v_batch_id uuid;
  v_batch_price_id uuid;
  v_stock_movement_id uuid;
  v_supplier_ledger_entry_id uuid;
  gst_rate_id uuid;
  quantity numeric(14,3);
  free_quantity numeric(14,3);
  purchase_rate numeric(14,4);
  sale_rate numeric(14,4);
  mrp numeric(14,4);
  discount_amount numeric(14,2);
  taxable_amount numeric(14,2);
  cgst_amount numeric(14,2);
  sgst_amount numeric(14,2);
  igst_amount numeric(14,2);
  line_total numeric(14,2);
  company_state char(2);
  supplier_state char(2);
  gst_row record;
begin
  perform assert_company_role(
    p_company_id,
    p_created_by,
    array['owner','admin','manager','purchase_operator']::company_user_role[]
  );

  if nullif(btrim(coalesce(p_posting_key, '')), '') is null then
    raise exception 'Posting key is required.';
  end if;

  perform assert_open_financial_year(p_company_id, p_financial_year, p_supplier_invoice_date);

  select id
  into purchase_id
  from purchases
  where company_id = p_company_id
    and posting_key = p_posting_key;

  if purchase_id is not null then
    return purchase_id;
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Purchase must contain at least one item.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_company_id::text || ':purchase'));
  generated_purchase_number := next_document_number(p_company_id, 'purchase', p_financial_year);

  select state_code into company_state from companies where id = p_company_id;
  select state_code into supplier_state from suppliers where id = p_supplier_id and company_id = p_company_id;

  if company_state is null or supplier_state is null then
    raise exception 'Invalid company/supplier for purchase.';
  end if;

  insert into purchases (
    id,
    company_id,
    supplier_id,
    purchase_number,
    supplier_invoice_number,
    supplier_invoice_date,
    financial_year,
    status,
    created_by,
    posting_key
  ) values (
    purchase_id,
    p_company_id,
    p_supplier_id,
    generated_purchase_number,
    p_supplier_invoice_number,
    p_supplier_invoice_date,
    p_financial_year,
    'posted',
    p_created_by,
    p_posting_key
  );

  for item in select * from jsonb_array_elements(p_items)
  loop
    product_id := (item ->> 'product_id')::uuid;
    quantity := (item ->> 'quantity')::numeric;
    free_quantity := coalesce((item ->> 'free_quantity')::numeric, 0);
    purchase_rate := (item ->> 'purchase_rate')::numeric;
    sale_rate := (item ->> 'sale_rate')::numeric;
    mrp := (item ->> 'mrp')::numeric;
    discount_amount := round(coalesce((item ->> 'discount_amount')::numeric, 0), 2);

    if quantity <= 0 or free_quantity < 0 then
      raise exception 'Purchase quantity must be positive and free quantity cannot be negative.';
    end if;

    select default_gst_rate_id
    into gst_rate_id
    from products
    where id = product_id
      and company_id = p_company_id
      and status = 'active';

    if gst_rate_id is null then
      raise exception 'Invalid or inactive product %.', product_id;
    end if;

    select *
    into gst_row
    from gst_rates
    where id = gst_rate_id
      and company_id = p_company_id
      and is_active = true
      and effective_from <= p_supplier_invoice_date
      and (effective_to is null or effective_to >= p_supplier_invoice_date)
    order by effective_from desc
    limit 1;

    if gst_row.id is null then
      raise exception 'No active GST rate found for product %.', product_id;
    end if;

    v_batch_id := gen_random_uuid();

    insert into batches (
      id,
      company_id,
      product_id,
      batch_number,
      manufacturing_date,
      expiry_date
    ) values (
      v_batch_id,
      p_company_id,
      product_id,
      item ->> 'batch_number',
      nullif(item ->> 'manufacturing_date', '')::date,
      (item ->> 'expiry_date')::date
    )
    on conflict (company_id, product_id, batch_number)
    do update set updated_at = batches.updated_at
    where batches.manufacturing_date is not distinct from excluded.manufacturing_date
      and batches.expiry_date = excluded.expiry_date
    returning id into v_batch_id;

    if v_batch_id is null then
      raise exception 'Existing batch % has immutable identity values that do not match this purchase.', item ->> 'batch_number';
    end if;

    update batch_prices
    set effective_to = now()
    where company_id = p_company_id
      and batch_id = v_batch_id
      and effective_to is null;

    v_batch_price_id := gen_random_uuid();
    insert into batch_prices (
      id,
      company_id,
      batch_id,
      purchase_rate,
      sale_rate,
      mrp
    ) values (
      v_batch_price_id,
      p_company_id,
      v_batch_id,
      purchase_rate,
      sale_rate,
      mrp
    );

    taxable_amount := round((quantity * purchase_rate) - discount_amount, 2);

    if taxable_amount < 0 then
      raise exception 'Discount cannot exceed purchase line gross amount.';
    end if;

    if company_state = supplier_state then
      cgst_amount := round(taxable_amount * gst_row.cgst_percent / 100, 2);
      sgst_amount := round(taxable_amount * gst_row.sgst_percent / 100, 2);
      igst_amount := 0;
    else
      cgst_amount := 0;
      sgst_amount := 0;
      igst_amount := round(taxable_amount * gst_row.igst_percent / 100, 2);
    end if;

    line_total := taxable_amount + cgst_amount + sgst_amount + igst_amount;

    purchase_item_id := gen_random_uuid();
    insert into purchase_items (
      id,
      company_id,
      purchase_id,
      product_id,
      batch_id,
      gst_rate_id,
      line_number,
      quantity,
      free_quantity,
      purchase_rate,
      discount_amount,
      taxable_amount,
      cgst_amount,
      sgst_amount,
      igst_amount,
      total_amount
    ) values (
      purchase_item_id,
      p_company_id,
      purchase_id,
      product_id,
      v_batch_id,
      gst_rate_id,
      line_number,
      quantity,
      free_quantity,
      purchase_rate,
      discount_amount,
      taxable_amount,
      cgst_amount,
      sgst_amount,
      igst_amount,
      line_total
    )
    returning id into purchase_item_id;

    v_stock_movement_id := gen_random_uuid();
    insert into stock_movements (
      id,
      company_id,
      product_id,
      batch_id,
      movement_type,
      quantity_delta,
      unit_cost,
      source_document_type,
      source_document_id,
      source_document_item_id,
      reason,
      created_by
    ) values (
      v_stock_movement_id,
      p_company_id,
      product_id,
      v_batch_id,
      'purchase_in',
      quantity + free_quantity,
      purchase_rate,
      'purchase',
      purchase_id,
      purchase_item_id,
      'Purchase ingestion',
      p_created_by
    );

    line_number := line_number + 1;
  end loop;

  update purchases p
  set
    subtotal_amount = totals.subtotal_amount,
    discount_amount = totals.discount_amount,
    taxable_amount = totals.taxable_amount,
    cgst_amount = totals.cgst_amount,
    sgst_amount = totals.sgst_amount,
    igst_amount = totals.igst_amount,
    total_amount = totals.total_amount,
    posted_at = now()
  from (
    select
      purchase_id,
      round(sum(quantity * purchase_rate), 2) as subtotal_amount,
      round(sum(discount_amount), 2) as discount_amount,
      round(sum(taxable_amount), 2) as taxable_amount,
      round(sum(cgst_amount), 2) as cgst_amount,
      round(sum(sgst_amount), 2) as sgst_amount,
      round(sum(igst_amount), 2) as igst_amount,
      round(sum(total_amount), 2) as total_amount
    from purchase_items
    where purchase_id = ingest_purchase_transaction.purchase_id
    group by purchase_id
  ) totals
  where p.id = totals.purchase_id;

  insert into purchase_tax_breakdowns (
    id,
    company_id,
    purchase_id,
    gst_rate_id,
    taxable_amount,
    cgst_amount,
    sgst_amount,
    igst_amount,
    is_reversal
  )
  select
    gen_random_uuid(),
    company_id,
    purchase_id,
    gst_rate_id,
    round(sum(taxable_amount), 2),
    round(sum(cgst_amount), 2),
    round(sum(sgst_amount), 2),
    round(sum(igst_amount), 2),
    false
  from purchase_items
  where purchase_id = ingest_purchase_transaction.purchase_id
  group by company_id, purchase_id, gst_rate_id;

  v_supplier_ledger_entry_id := gen_random_uuid();
  insert into supplier_ledger_entries (
    id,
    company_id,
    supplier_id,
    entry_date,
    entry_type,
    source_document_type,
    source_document_id,
    debit_amount,
    credit_amount,
    description
  )
  select
    v_supplier_ledger_entry_id,
    company_id,
    supplier_id,
    supplier_invoice_date,
    'purchase',
    'purchase',
    id,
    0,
    total_amount,
    'Purchase ' || purchase_number
  from purchases
  where id = purchase_id;

  return purchase_id;
end;
$$;

revoke all on function public.ingest_purchase_transaction(uuid, uuid, text, date, text, jsonb, uuid, text) from public;
revoke all on function public.ingest_purchase_transaction(uuid, uuid, text, date, text, jsonb, uuid, text) from anon;
grant execute on function public.ingest_purchase_transaction(uuid, uuid, text, date, text, jsonb, uuid, text) to authenticated;
grant execute on function public.ingest_purchase_transaction(uuid, uuid, text, date, text, jsonb, uuid, text) to service_role;

create or replace function cancel_purchase_transaction(
  p_company_id uuid,
  p_purchase_id uuid,
  p_cancelled_by uuid,
  p_cancellation_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  purchase_row purchases%rowtype;
  v_supplier_ledger_entry_id uuid;
begin
  perform assert_company_role(
    p_company_id,
    p_cancelled_by,
    array['owner','admin','manager','purchase_operator']::company_user_role[]
  );

  if nullif(btrim(coalesce(p_cancellation_reason, '')), '') is null then
    raise exception 'Cancellation reason is required.';
  end if;

  select *
  into purchase_row
  from purchases
  where id = p_purchase_id
    and company_id = p_company_id
  for update;

  if purchase_row.id is null then
    raise exception 'Purchase % not found for this company.', p_purchase_id;
  end if;

  if purchase_row.status <> 'posted' then
    raise exception 'Only posted purchases can be cancelled.';
  end if;

  insert into stock_movements (
    id,
    company_id,
    product_id,
    batch_id,
    movement_type,
    quantity_delta,
    unit_cost,
    source_document_type,
    source_document_id,
    source_document_item_id,
    reason,
    created_by
  )
  select
    gen_random_uuid(),
    pi.company_id,
    pi.product_id,
    pi.batch_id,
    'purchase_return',
    (pi.quantity + pi.free_quantity) * -1,
    pi.purchase_rate,
    'purchase',
    pi.purchase_id,
    pi.id,
    'Purchase cancellation: ' || p_cancellation_reason,
    p_cancelled_by
  from purchase_items pi
  where pi.purchase_id = p_purchase_id
    and pi.company_id = p_company_id;

  v_supplier_ledger_entry_id := gen_random_uuid();
  insert into supplier_ledger_entries (
    id,
    company_id,
    supplier_id,
    entry_date,
    entry_type,
    source_document_type,
    source_document_id,
    debit_amount,
    credit_amount,
    description
  )
  select
    v_supplier_ledger_entry_id,
    company_id,
    supplier_id,
    current_date,
    'return',
    'purchase',
    id,
    total_amount,
    0,
    'Purchase cancellation: ' || p_cancellation_reason
  from purchases
  where id = p_purchase_id
    and company_id = p_company_id;

  insert into purchase_tax_breakdowns (
    id,
    company_id,
    purchase_id,
    gst_rate_id,
    taxable_amount,
    cgst_amount,
    sgst_amount,
    igst_amount,
    is_reversal
  )
  select
    gen_random_uuid(),
    company_id,
    purchase_id,
    gst_rate_id,
    -taxable_amount,
    -cgst_amount,
    -sgst_amount,
    -igst_amount,
    true
  from purchase_tax_breakdowns
  where purchase_id = p_purchase_id
    and company_id = p_company_id;

  update purchases
  set
    status = 'cancelled',
    cancelled_at = now(),
    cancellation_reason = p_cancellation_reason,
    updated_at = now()
  where id = p_purchase_id
    and company_id = p_company_id;

  return p_purchase_id;
end;
$$;

revoke all on function public.cancel_purchase_transaction(uuid, uuid, uuid, text) from public;
revoke all on function public.cancel_purchase_transaction(uuid, uuid, uuid, text) from anon;
grant execute on function public.cancel_purchase_transaction(uuid, uuid, uuid, text) to authenticated;
grant execute on function public.cancel_purchase_transaction(uuid, uuid, uuid, text) to service_role;

commit;

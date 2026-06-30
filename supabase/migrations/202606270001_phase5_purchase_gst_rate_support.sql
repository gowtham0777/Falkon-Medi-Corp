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
  v_purchase_id uuid := gen_random_uuid();
  v_existing_purchase_id uuid;
  v_purchase_item_id uuid;
  v_generated_purchase_number text;
  item jsonb;
  v_line_number integer := 1;
  v_product_id uuid;
  v_batch_id uuid;
  v_gst_rate_id uuid;
  v_requested_gst_rate_id uuid;
  v_quantity numeric(14,3);
  v_free_quantity numeric(14,3);
  v_purchase_rate numeric(14,4);
  v_sale_rate numeric(14,4);
  v_mrp numeric(14,4);
  v_discount_amount numeric(14,2);
  v_taxable_amount numeric(14,2);
  v_cgst_amount numeric(14,2);
  v_sgst_amount numeric(14,2);
  v_igst_amount numeric(14,2);
  v_line_total numeric(14,2);
  v_company_state char(2);
  v_supplier_state char(2);
  v_gst_row record;
  v_supplier_ledger_entry_id uuid;
begin
  perform assert_company_role(
    p_company_id,
    p_created_by,
    array['owner','admin','manager','purchase_operator']::company_user_role[]
  );

  perform assert_open_financial_year(p_company_id, p_financial_year, p_supplier_invoice_date);

  select p.id
  into v_existing_purchase_id
  from purchases p
  where p.company_id = p_company_id
    and p.posting_key = p_posting_key;

  if v_existing_purchase_id is not null then
    return v_existing_purchase_id;
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Purchase must contain at least one item.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_company_id::text || ':purchase'));
  v_generated_purchase_number := next_document_number(p_company_id, 'purchase', p_financial_year);

  select c.state_code
  into v_company_state
  from companies c
  where c.id = p_company_id;

  select s.state_code
  into v_supplier_state
  from suppliers s
  where s.id = p_supplier_id
    and s.company_id = p_company_id;

  if v_company_state is null or v_supplier_state is null then
    raise exception 'Invalid company/supplier for purchase.';
  end if;

  if v_purchase_id is null then
    raise exception 'Purchase transaction ID generation failed.';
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
    v_purchase_id,
    p_company_id,
    p_supplier_id,
    v_generated_purchase_number,
    p_supplier_invoice_number,
    p_supplier_invoice_date,
    p_financial_year,
    'draft',
    p_created_by,
    p_posting_key
  );

  for item in select * from jsonb_array_elements(p_items)
  loop
    v_product_id := (item ->> 'product_id')::uuid;
    v_requested_gst_rate_id := nullif(item ->> 'gst_rate_id', '')::uuid;
    v_quantity := (item ->> 'quantity')::numeric;
    v_free_quantity := coalesce((item ->> 'free_quantity')::numeric, 0);
    v_purchase_rate := (item ->> 'purchase_rate')::numeric;
    v_sale_rate := (item ->> 'sale_rate')::numeric;
    v_mrp := (item ->> 'mrp')::numeric;
    v_discount_amount := round(coalesce((item ->> 'discount_amount')::numeric, 0), 2);

    if v_quantity <= 0 or v_free_quantity < 0 then
      raise exception 'Purchase quantity must be positive and free quantity cannot be negative.';
    end if;

    select p.default_gst_rate_id
    into v_gst_rate_id
    from products p
    where p.id = v_product_id
      and p.company_id = p_company_id
      and p.status = 'active';

    if v_gst_rate_id is null then
      raise exception 'Invalid or inactive product %.', v_product_id;
    end if;

    select gr.*
    into v_gst_row
    from gst_rates gr
    where gr.id = coalesce(v_requested_gst_rate_id, v_gst_rate_id)
      and gr.company_id = p_company_id
      and gr.is_active = true
      and gr.effective_from <= p_supplier_invoice_date
      and (gr.effective_to is null or gr.effective_to >= p_supplier_invoice_date)
    order by gr.effective_from desc
    limit 1;

    if v_gst_row.id is null then
      raise exception 'No active GST rate found for product %.', v_product_id;
    end if;

    v_gst_rate_id := v_gst_row.id;

    insert into batches (
      company_id,
      product_id,
      batch_number,
      manufacturing_date,
      expiry_date
    ) values (
      p_company_id,
      v_product_id,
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

    update batch_prices bp
    set effective_to = now()
    where bp.company_id = p_company_id
      and bp.batch_id = v_batch_id
      and bp.effective_to is null;

    insert into batch_prices (
      company_id,
      batch_id,
      purchase_rate,
      sale_rate,
      mrp
    ) values (
      p_company_id,
      v_batch_id,
      v_purchase_rate,
      v_sale_rate,
      v_mrp
    );

    v_taxable_amount := round((v_quantity * v_purchase_rate) - v_discount_amount, 2);

    if v_taxable_amount < 0 then
      raise exception 'Discount cannot exceed purchase line gross amount.';
    end if;

    if v_company_state = v_supplier_state then
      v_cgst_amount := round(v_taxable_amount * v_gst_row.cgst_percent / 100, 2);
      v_sgst_amount := round(v_taxable_amount * v_gst_row.sgst_percent / 100, 2);
      v_igst_amount := 0;
    else
      v_cgst_amount := 0;
      v_sgst_amount := 0;
      v_igst_amount := round(v_taxable_amount * v_gst_row.igst_percent / 100, 2);
    end if;

    v_line_total := v_taxable_amount + v_cgst_amount + v_sgst_amount + v_igst_amount;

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
      gen_random_uuid(),
      p_company_id,
      v_purchase_id,
      v_product_id,
      v_batch_id,
      v_gst_rate_id,
      v_line_number,
      v_quantity,
      v_free_quantity,
      v_purchase_rate,
      v_discount_amount,
      v_taxable_amount,
      v_cgst_amount,
      v_sgst_amount,
      v_igst_amount,
      v_line_total
    )
    returning id into v_purchase_item_id;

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
      gen_random_uuid(),
      p_company_id,
      v_product_id,
      v_batch_id,
      'purchase_in',
      v_quantity + v_free_quantity,
      v_purchase_rate,
      'purchase',
      v_purchase_id,
      v_purchase_item_id,
      'Purchase ingestion',
      p_created_by
    );

    v_line_number := v_line_number + 1;
  end loop;

  update purchases p
  set
    status = 'posted',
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
      pi.purchase_id,
      round(sum(pi.quantity * pi.purchase_rate), 2) as subtotal_amount,
      round(sum(pi.discount_amount), 2) as discount_amount,
      round(sum(pi.taxable_amount), 2) as taxable_amount,
      round(sum(pi.cgst_amount), 2) as cgst_amount,
      round(sum(pi.sgst_amount), 2) as sgst_amount,
      round(sum(pi.igst_amount), 2) as igst_amount,
      round(sum(pi.total_amount), 2) as total_amount
    from purchase_items pi
    where pi.purchase_id = v_purchase_id
    group by pi.purchase_id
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
    pi.company_id,
    pi.purchase_id,
    pi.gst_rate_id,
    round(sum(pi.taxable_amount), 2),
    round(sum(pi.cgst_amount), 2),
    round(sum(pi.sgst_amount), 2),
    round(sum(pi.igst_amount), 2),
    false
  from purchase_items pi
  where pi.purchase_id = v_purchase_id
  group by pi.company_id, pi.purchase_id, pi.gst_rate_id;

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
    p.company_id,
    p.supplier_id,
    p.supplier_invoice_date,
    'purchase',
    'purchase',
    p.id,
    0,
    p.total_amount,
    'Purchase ' || p.purchase_number
  from purchases p
  where p.id = v_purchase_id;

  return v_purchase_id;
end;
$$;

revoke all on function public.ingest_purchase_transaction(uuid, uuid, text, date, text, jsonb, uuid, text) from public;
revoke all on function public.ingest_purchase_transaction(uuid, uuid, text, date, text, jsonb, uuid, text) from anon;
grant execute on function public.ingest_purchase_transaction(uuid, uuid, text, date, text, jsonb, uuid, text) to authenticated;
grant execute on function public.ingest_purchase_transaction(uuid, uuid, text, date, text, jsonb, uuid, text) to service_role;

commit;

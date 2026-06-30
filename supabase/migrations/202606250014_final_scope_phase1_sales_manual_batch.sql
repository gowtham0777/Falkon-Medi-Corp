begin;

alter table sales_invoices
  add column if not exists customer_code_snapshot text,
  add column if not exists customer_name_snapshot text,
  add column if not exists customer_billing_address_snapshot text,
  add column if not exists customer_gstin_snapshot varchar(15),
  add column if not exists customer_state_code_snapshot char(2),
  add column if not exists customer_phone_snapshot text;

alter table sales_invoice_lines
  add column if not exists description_snapshot text,
  add column if not exists manufacturer_snapshot text,
  add column if not exists hsn_snapshot text,
  add column if not exists pack_snapshot text,
  add column if not exists batch_number_snapshot text,
  add column if not exists expiry_date_snapshot date,
  add column if not exists sale_rate_snapshot numeric(14,4),
  add column if not exists mrp_snapshot numeric(14,4),
  add column if not exists gst_rate_percent_snapshot numeric(5,2);

alter table sales_invoice_items
  add column if not exists description_snapshot text,
  add column if not exists manufacturer_snapshot text,
  add column if not exists hsn_snapshot text,
  add column if not exists pack_snapshot text,
  add column if not exists batch_number_snapshot text,
  add column if not exists expiry_date_snapshot date,
  add column if not exists gst_rate_percent_snapshot numeric(5,2);

drop function if exists public.create_sales_invoice_transaction(
  uuid,
  uuid,
  date,
  text,
  jsonb,
  uuid
);

create or replace function public.create_sales_invoice_transaction(
  p_company_id uuid,
  p_customer_id uuid,
  p_invoice_date date,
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
#variable_conflict use_column
declare
  v_invoice_id uuid := gen_random_uuid();
  v_existing_invoice_id uuid;
  v_generated_invoice_number text;
  v_company_state char(2);
  v_customer_row record;
  v_item jsonb;
  v_product_row record;
  v_batch_row record;
  v_gst_row record;
  v_parent_line_id uuid;
  v_child_item_id uuid;
  v_line_number integer := 1;
  v_requested_quantity numeric(14,3);
  v_requested_discount numeric(14,2);
  v_submitted_sale_rate numeric(14,4);
  v_line_gross_amount numeric(14,2);
  v_taxable_amount numeric(14,2);
  v_cgst_amount numeric(14,2);
  v_sgst_amount numeric(14,2);
  v_igst_amount numeric(14,2);
  v_line_total numeric(14,2);
  v_updated_invoice_count integer;
  v_batch_usage_key text;
  v_batch_usage_keys text[] := array[]::text[];
  v_batch_quantity_on_hand numeric(14,3);
  v_mrp_snapshot numeric(14,4);
begin
  perform assert_company_role(
    p_company_id,
    p_created_by,
    array['owner','admin','manager','billing_operator']::company_user_role[]
  );

  if nullif(btrim(coalesce(p_posting_key, '')), '') is null then
    raise exception 'Posting key is required.';
  end if;

  perform assert_open_financial_year(p_company_id, p_financial_year, p_invoice_date);

  select si.id
  into v_existing_invoice_id
  from sales_invoices si
  where si.company_id = p_company_id
    and si.posting_key = p_posting_key;

  if v_existing_invoice_id is not null then
    return v_existing_invoice_id;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Sales invoice must contain at least one item.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_company_id::text || ':sales_invoice'));
  v_generated_invoice_number := next_document_number(p_company_id, 'sales_invoice', p_financial_year);

  select c.state_code
  into v_company_state
  from companies c
  where c.id = p_company_id;

  select
    cu.code,
    cu.name,
    cu.billing_address,
    cu.gstin,
    cu.state_code,
    cu.phone,
    cu.status
  into v_customer_row
  from customers cu
  where cu.id = p_customer_id
    and cu.company_id = p_company_id;

  if v_company_state is null then
    raise exception 'Invalid company for sales invoice.';
  end if;

  if v_customer_row.name is null then
    raise exception 'Invalid company/customer for sales invoice.';
  end if;

  if v_customer_row.status <> 'active' then
    raise exception 'Customer must be active for sales invoice posting.';
  end if;

  if nullif(btrim(coalesce(v_customer_row.state_code::text, '')), '') is null then
    raise exception 'Customer state code is required for sales invoice posting.';
  end if;

  if v_invoice_id is null then
    raise exception 'Sales invoice transaction ID generation failed.';
  end if;

  insert into sales_invoices (
    id,
    company_id,
    customer_id,
    invoice_number,
    invoice_date,
    financial_year,
    status,
    created_by,
    posting_key,
    customer_code_snapshot,
    customer_name_snapshot,
    customer_billing_address_snapshot,
    customer_gstin_snapshot,
    customer_state_code_snapshot,
    customer_phone_snapshot
  ) values (
    v_invoice_id,
    p_company_id,
    p_customer_id,
    v_generated_invoice_number,
    p_invoice_date,
    p_financial_year,
    'draft',
    p_created_by,
    p_posting_key,
    v_customer_row.code,
    v_customer_row.name,
    v_customer_row.billing_address,
    v_customer_row.gstin,
    v_customer_row.state_code,
    v_customer_row.phone
  );

  for v_item in
    select *
    from jsonb_array_elements(p_items)
  loop
    if nullif(btrim(coalesce(v_item ->> 'batch_id', '')), '') is null then
      raise exception 'Batch selection is required for each invoice line.';
    end if;

    if nullif(btrim(coalesce(v_item ->> 'sale_rate', '')), '') is null then
      raise exception 'Sale rate is required for each invoice line.';
    end if;

    if nullif(btrim(coalesce(v_item ->> 'gst_rate_id', '')), '') is null then
      raise exception 'GST rate is required for each invoice line.';
    end if;

    v_requested_quantity := (v_item ->> 'quantity')::numeric;
    v_requested_discount := round(coalesce((v_item ->> 'discount_amount')::numeric, 0), 2);
    v_submitted_sale_rate := round((v_item ->> 'sale_rate')::numeric, 4);

    if v_requested_quantity <= 0 then
      raise exception 'Sales quantity must be greater than zero.';
    end if;

    if round(v_requested_quantity, 3) <> v_requested_quantity then
      raise exception 'Sales quantity must support up to 3 decimal places.';
    end if;

    if v_requested_discount < 0 then
      raise exception 'Discount amount cannot be negative.';
    end if;

    if v_submitted_sale_rate < 0 then
      raise exception 'Sale rate must be zero or greater.';
    end if;

    select
      p.id,
      p.name,
      p.hsn_code,
      p.pack_size,
      p.unit,
      p.status,
      m.name as manufacturer_name
    into v_product_row
    from products p
    left join manufacturers m
      on m.id = p.manufacturer_id
     and m.company_id = p.company_id
    where p.id = (v_item ->> 'product_id')::uuid
      and p.company_id = p_company_id
      and p.status = 'active';

    if v_product_row.id is null then
      raise exception 'Invalid or inactive product %.', v_item ->> 'product_id';
    end if;

    perform pg_advisory_xact_lock(hashtext(p_company_id::text || ':' || v_product_row.id::text));

    v_batch_usage_key := v_product_row.id::text || ':' || (v_item ->> 'batch_id');
    if v_batch_usage_key = any(v_batch_usage_keys) then
      raise exception 'Selected batch is duplicated across invoice lines. Consolidate the quantity into one line.';
    end if;
    v_batch_usage_keys := array_append(v_batch_usage_keys, v_batch_usage_key);

    select
      b.id,
      b.company_id,
      b.product_id,
      b.batch_number,
      b.expiry_date,
      b.status
    into v_batch_row
    from batches b
    where b.id = (v_item ->> 'batch_id')::uuid
    for update;

    if v_batch_row.id is null then
      raise exception 'Selected batch was not found.';
    end if;

    if v_batch_row.company_id <> p_company_id then
      raise exception 'Selected batch belongs to another company.';
    end if;

    if v_batch_row.product_id <> v_product_row.id then
      raise exception 'Selected batch does not belong to the selected product.';
    end if;

    if v_batch_row.status <> 'active' then
      raise exception 'Selected batch is inactive.';
    end if;

    if v_batch_row.expiry_date < p_invoice_date then
      raise exception 'Selected batch is expired for the invoice date.';
    end if;

    select
      gr.id,
      gr.company_id,
      gr.rate_percent,
      gr.cgst_percent,
      gr.sgst_percent,
      gr.igst_percent,
      gr.is_active,
      gr.effective_from,
      gr.effective_to
    into v_gst_row
    from gst_rates gr
    where gr.id = (v_item ->> 'gst_rate_id')::uuid
    for update;

    if v_gst_row.id is null then
      raise exception 'Selected GST rate was not found.';
    end if;

    if v_gst_row.company_id <> p_company_id then
      raise exception 'Selected GST rate belongs to another company.';
    end if;

    if v_gst_row.is_active <> true then
      raise exception 'Selected GST rate is inactive.';
    end if;

    if v_gst_row.effective_from > p_invoice_date
      or (v_gst_row.effective_to is not null and v_gst_row.effective_to < p_invoice_date) then
      raise exception 'Selected GST rate is not effective on the invoice date.';
    end if;

    select sb.quantity_on_hand
    into v_batch_quantity_on_hand
    from stock_balances sb
    where sb.company_id = p_company_id
      and sb.product_id = v_product_row.id
      and sb.batch_id = v_batch_row.id
    for update;

    if coalesce(v_batch_quantity_on_hand, 0) < v_requested_quantity then
      raise exception 'Insufficient stock for the selected batch.';
    end if;

    v_line_gross_amount := round(v_requested_quantity * v_submitted_sale_rate, 2);
    if v_requested_discount > v_line_gross_amount then
      raise exception 'Discount cannot exceed line gross amount.';
    end if;

    v_taxable_amount := round(v_line_gross_amount - v_requested_discount, 2);

    if v_company_state = v_customer_row.state_code then
      v_cgst_amount := round(v_taxable_amount * v_gst_row.cgst_percent / 100, 2);
      v_sgst_amount := round(v_taxable_amount * v_gst_row.sgst_percent / 100, 2);
      v_igst_amount := 0;
    else
      v_cgst_amount := 0;
      v_sgst_amount := 0;
      v_igst_amount := round(v_taxable_amount * v_gst_row.igst_percent / 100, 2);
    end if;

    v_line_total := round(v_taxable_amount + v_cgst_amount + v_sgst_amount + v_igst_amount, 2);

    select coalesce((
      select bp.mrp
      from batch_prices bp
      where bp.company_id = p_company_id
        and bp.batch_id = v_batch_row.id
        and bp.effective_from < (p_invoice_date + 1)::timestamptz
        and (bp.effective_to is null or bp.effective_to > p_invoice_date::timestamptz)
      order by bp.effective_from desc
      limit 1
    ), 0)
    into v_mrp_snapshot;

    insert into sales_invoice_lines (
      company_id,
      sales_invoice_id,
      product_id,
      gst_rate_id,
      line_number,
      requested_quantity,
      fulfilled_quantity,
      gross_amount,
      discount_amount,
      taxable_amount,
      cgst_amount,
      sgst_amount,
      igst_amount,
      total_amount,
      description_snapshot,
      manufacturer_snapshot,
      hsn_snapshot,
      pack_snapshot,
      batch_number_snapshot,
      expiry_date_snapshot,
      sale_rate_snapshot,
      mrp_snapshot,
      gst_rate_percent_snapshot
    ) values (
      p_company_id,
      v_invoice_id,
      v_product_row.id,
      v_gst_row.id,
      v_line_number,
      v_requested_quantity,
      v_requested_quantity,
      v_line_gross_amount,
      v_requested_discount,
      v_taxable_amount,
      v_cgst_amount,
      v_sgst_amount,
      v_igst_amount,
      v_line_total,
      coalesce(nullif(btrim(v_item ->> 'description_snapshot'), ''), v_product_row.name),
      coalesce(nullif(btrim(v_item ->> 'manufacturer_snapshot'), ''), v_product_row.manufacturer_name),
      coalesce(nullif(btrim(v_item ->> 'hsn_snapshot'), ''), v_product_row.hsn_code),
      coalesce(
        nullif(btrim(v_item ->> 'pack_snapshot'), ''),
        nullif(
          btrim(
            concat_ws(' / ', nullif(v_product_row.unit, ''), nullif(v_product_row.pack_size, ''))
          ),
          ''
        )
      ),
      v_batch_row.batch_number,
      v_batch_row.expiry_date,
      v_submitted_sale_rate,
      v_mrp_snapshot,
      v_gst_row.rate_percent
    )
    returning id into v_parent_line_id;

    insert into sales_invoice_items (
      company_id,
      sales_invoice_id,
      sales_invoice_line_id,
      product_id,
      batch_id,
      gst_rate_id,
      line_number,
      quantity,
      sale_rate,
      mrp,
      discount_amount,
      taxable_amount,
      cgst_amount,
      sgst_amount,
      igst_amount,
      total_amount,
      description_snapshot,
      manufacturer_snapshot,
      hsn_snapshot,
      pack_snapshot,
      batch_number_snapshot,
      expiry_date_snapshot,
      gst_rate_percent_snapshot
    ) values (
      p_company_id,
      v_invoice_id,
      v_parent_line_id,
      v_product_row.id,
      v_batch_row.id,
      v_gst_row.id,
      v_line_number,
      v_requested_quantity,
      v_submitted_sale_rate,
      v_mrp_snapshot,
      v_requested_discount,
      v_taxable_amount,
      v_cgst_amount,
      v_sgst_amount,
      v_igst_amount,
      v_line_total,
      coalesce(nullif(btrim(v_item ->> 'description_snapshot'), ''), v_product_row.name),
      coalesce(nullif(btrim(v_item ->> 'manufacturer_snapshot'), ''), v_product_row.manufacturer_name),
      coalesce(nullif(btrim(v_item ->> 'hsn_snapshot'), ''), v_product_row.hsn_code),
      coalesce(
        nullif(btrim(v_item ->> 'pack_snapshot'), ''),
        nullif(
          btrim(
            concat_ws(' / ', nullif(v_product_row.unit, ''), nullif(v_product_row.pack_size, ''))
          ),
          ''
        )
      ),
      v_batch_row.batch_number,
      v_batch_row.expiry_date,
      v_gst_row.rate_percent
    )
    returning id into v_child_item_id;

    insert into stock_movements (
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
      p_company_id,
      v_product_row.id,
      v_batch_row.id,
      'sales_out',
      v_requested_quantity * -1,
      null,
      'sales_invoice',
      v_invoice_id,
      v_child_item_id,
      'Sales invoice selected batch',
      p_created_by
    );

    v_line_number := v_line_number + 1;
  end loop;

  insert into sales_invoice_tax_breakdowns (
    company_id,
    sales_invoice_id,
    gst_rate_id,
    taxable_amount,
    cgst_amount,
    sgst_amount,
    igst_amount,
    is_reversal
  )
  select
    sil.company_id,
    sil.sales_invoice_id,
    sil.gst_rate_id,
    round(sum(sil.taxable_amount), 2),
    round(sum(sil.cgst_amount), 2),
    round(sum(sil.sgst_amount), 2),
    round(sum(sil.igst_amount), 2),
    false
  from sales_invoice_lines sil
  where sil.sales_invoice_id = v_invoice_id
  group by sil.company_id, sil.sales_invoice_id, sil.gst_rate_id;

  update sales_invoices si
  set
    subtotal_amount = totals.subtotal_amount,
    discount_amount = totals.discount_amount,
    taxable_amount = totals.taxable_amount,
    cgst_amount = totals.cgst_amount,
    sgst_amount = totals.sgst_amount,
    igst_amount = totals.igst_amount,
    total_amount = totals.total_amount,
    status = 'posted',
    posted_at = now()
  from (
    select
      sil.sales_invoice_id,
      round(sum(sil.gross_amount), 2) as subtotal_amount,
      round(sum(sil.discount_amount), 2) as discount_amount,
      round(sum(sil.taxable_amount), 2) as taxable_amount,
      round(sum(sil.cgst_amount), 2) as cgst_amount,
      round(sum(sil.sgst_amount), 2) as sgst_amount,
      round(sum(sil.igst_amount), 2) as igst_amount,
      round(sum(sil.total_amount), 2) as total_amount
    from sales_invoice_lines sil
    where sil.sales_invoice_id = v_invoice_id
    group by sil.sales_invoice_id
  ) totals
  where si.id = totals.sales_invoice_id
    and si.status = 'draft';

  get diagnostics v_updated_invoice_count = row_count;

  if v_updated_invoice_count <> 1 then
    raise exception 'Sales invoice posting finalization failed for invoice %.', v_invoice_id;
  end if;

  insert into customer_ledger_entries (
    company_id,
    customer_id,
    entry_date,
    entry_type,
    source_document_type,
    source_document_id,
    debit_amount,
    credit_amount,
    description
  )
  select
    si.company_id,
    si.customer_id,
    si.invoice_date,
    'invoice',
    'sales_invoice',
    si.id,
    si.total_amount,
    0,
    'Sales invoice ' || si.invoice_number
  from sales_invoices si
  where si.id = v_invoice_id
    and si.status = 'posted';

  return v_invoice_id;
end;
$$;

revoke all on function public.create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text) from public;
revoke all on function public.create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text) from anon;
grant execute on function public.create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text) to authenticated;
grant execute on function public.create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text) to service_role;

revoke all on function public.cancel_sales_invoice_transaction(uuid, uuid, uuid, text) from public;
revoke all on function public.cancel_sales_invoice_transaction(uuid, uuid, uuid, text) from anon;
grant execute on function public.cancel_sales_invoice_transaction(uuid, uuid, uuid, text) to authenticated;
grant execute on function public.cancel_sales_invoice_transaction(uuid, uuid, uuid, text) to service_role;

commit;

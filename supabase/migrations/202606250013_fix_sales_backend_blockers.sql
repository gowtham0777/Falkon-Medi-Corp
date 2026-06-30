begin;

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
  v_customer_state char(2);
  v_customer_status party_status;
  v_item jsonb;
  v_allocation record;
  v_product_row record;
  v_price_row record;
  v_gst_row record;
  v_parent_line_id uuid;
  v_child_item_id uuid;
  v_line_number integer := 1;
  v_allocation_line_number integer := 1;
  v_requested_quantity numeric(14,3);
  v_gross_amount numeric(14,2);
  v_line_gross_amount numeric(14,2);
  v_requested_discount numeric(14,2);
  v_remaining_discount numeric(14,2);
  v_allocation_discount numeric(14,2);
  v_taxable_amount numeric(14,2);
  v_cgst_amount numeric(14,2);
  v_sgst_amount numeric(14,2);
  v_igst_amount numeric(14,2);
  v_line_total numeric(14,2);
  v_line_taxable_total numeric(14,2);
  v_line_cgst_total numeric(14,2);
  v_line_sgst_total numeric(14,2);
  v_line_igst_total numeric(14,2);
  v_line_total_amount numeric(14,2);
  v_fulfilled_total numeric(14,3);
  v_invoice_window_start timestamptz := p_invoice_date::timestamptz;
  v_invoice_window_end timestamptz := (p_invoice_date + 1)::timestamptz;
  v_updated_invoice_count integer;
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

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Sales invoice must contain at least one item.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_company_id::text || ':sales_invoice'));
  v_generated_invoice_number := next_document_number(p_company_id, 'sales_invoice', p_financial_year);

  select c.state_code
  into v_company_state
  from companies c
  where c.id = p_company_id;

  select cu.state_code, cu.status
  into v_customer_state, v_customer_status
  from customers cu
  where cu.id = p_customer_id
    and cu.company_id = p_company_id;

  if v_company_state is null then
    raise exception 'Invalid company for sales invoice.';
  end if;

  if v_customer_state is null then
    raise exception 'Invalid company/customer for sales invoice.';
  end if;

  if v_customer_status <> 'active' then
    raise exception 'Customer must be active for sales invoice posting.';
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
    posting_key
  ) values (
    v_invoice_id,
    p_company_id,
    p_customer_id,
    v_generated_invoice_number,
    p_invoice_date,
    p_financial_year,
    'draft',
    p_created_by,
    p_posting_key
  );

  for v_item in
    select *
    from jsonb_array_elements(p_items)
  loop
    v_requested_quantity := (v_item ->> 'quantity')::numeric;
    v_requested_discount := round(coalesce((v_item ->> 'discount_amount')::numeric, 0), 2);
    v_remaining_discount := v_requested_discount;
    v_line_gross_amount := 0;
    v_line_taxable_total := 0;
    v_line_cgst_total := 0;
    v_line_sgst_total := 0;
    v_line_igst_total := 0;
    v_line_total_amount := 0;
    v_fulfilled_total := 0;

    if v_requested_quantity <= 0 then
      raise exception 'Sales quantity must be greater than zero.';
    end if;

    if v_requested_discount < 0 then
      raise exception 'Discount amount cannot be negative.';
    end if;

    select p.id, p.default_gst_rate_id
    into v_product_row
    from products p
    where p.id = (v_item ->> 'product_id')::uuid
      and p.company_id = p_company_id
      and p.status = 'active';

    if v_product_row.id is null then
      raise exception 'Invalid or inactive product %.', v_item ->> 'product_id';
    end if;

    perform pg_advisory_xact_lock(hashtext(p_company_id::text || ':' || v_product_row.id::text));

    select gr.*
    into v_gst_row
    from gst_rates gr
    where gr.id = v_product_row.default_gst_rate_id
      and gr.company_id = p_company_id
      and gr.is_active = true
      and gr.effective_from <= p_invoice_date
      and (gr.effective_to is null or gr.effective_to >= p_invoice_date)
    order by gr.effective_from desc
    limit 1;

    if v_gst_row.id is null then
      raise exception 'No active GST rate found for product %.', v_product_row.id;
    end if;

    insert into sales_invoice_lines (
      company_id,
      sales_invoice_id,
      product_id,
      gst_rate_id,
      line_number,
      requested_quantity,
      discount_amount
    ) values (
      p_company_id,
      v_invoice_id,
      v_product_row.id,
      v_gst_row.id,
      v_line_number,
      v_requested_quantity,
      v_requested_discount
    )
    returning id into v_parent_line_id;

    for v_allocation in
      select *
      from select_fefo_batches(p_company_id, v_product_row.id, v_requested_quantity)
    loop
      select bp.sale_rate, bp.mrp
      into v_price_row
      from batch_prices bp
      where bp.company_id = p_company_id
        and bp.batch_id = v_allocation.batch_id
        and bp.effective_from < v_invoice_window_end
        and (bp.effective_to is null or bp.effective_to > v_invoice_window_start)
      order by bp.effective_from desc
      limit 1;

      if v_price_row.sale_rate is null then
        raise exception 'No active price found for batch % on invoice date %.', v_allocation.batch_id, p_invoice_date;
      end if;

      v_gross_amount := round(v_allocation.allocated_quantity * v_price_row.sale_rate, 2);
      v_allocation_discount := least(v_remaining_discount, v_gross_amount);
      v_remaining_discount := v_remaining_discount - v_allocation_discount;
      v_taxable_amount := v_gross_amount - v_allocation_discount;

      if v_taxable_amount < 0 then
        raise exception 'Discount cannot exceed line gross amount.';
      end if;

      if v_company_state = v_customer_state then
        v_cgst_amount := round(v_taxable_amount * v_gst_row.cgst_percent / 100, 2);
        v_sgst_amount := round(v_taxable_amount * v_gst_row.sgst_percent / 100, 2);
        v_igst_amount := 0;
      else
        v_cgst_amount := 0;
        v_sgst_amount := 0;
        v_igst_amount := round(v_taxable_amount * v_gst_row.igst_percent / 100, 2);
      end if;

      v_line_total := v_taxable_amount + v_cgst_amount + v_sgst_amount + v_igst_amount;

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
        total_amount
      ) values (
        p_company_id,
        v_invoice_id,
        v_parent_line_id,
        v_product_row.id,
        v_allocation.batch_id,
        v_gst_row.id,
        v_allocation_line_number,
        v_allocation.allocated_quantity,
        v_price_row.sale_rate,
        v_price_row.mrp,
        v_allocation_discount,
        v_taxable_amount,
        v_cgst_amount,
        v_sgst_amount,
        v_igst_amount,
        v_line_total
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
        v_allocation.batch_id,
        'sales_out',
        v_allocation.allocated_quantity * -1,
        null,
        'sales_invoice',
        v_invoice_id,
        v_child_item_id,
        'Sales invoice FEFO allocation',
        p_created_by
      );

      v_line_gross_amount := v_line_gross_amount + v_gross_amount;
      v_line_taxable_total := v_line_taxable_total + v_taxable_amount;
      v_line_cgst_total := v_line_cgst_total + v_cgst_amount;
      v_line_sgst_total := v_line_sgst_total + v_sgst_amount;
      v_line_igst_total := v_line_igst_total + v_igst_amount;
      v_line_total_amount := v_line_total_amount + v_line_total;
      v_fulfilled_total := v_fulfilled_total + v_allocation.allocated_quantity;
      v_allocation_line_number := v_allocation_line_number + 1;
    end loop;

    if v_remaining_discount > 0 then
      raise exception 'Discount cannot exceed line gross amount.';
    end if;

    update sales_invoice_lines sil
    set
      fulfilled_quantity = v_fulfilled_total,
      gross_amount = v_line_gross_amount,
      taxable_amount = v_line_taxable_total,
      cgst_amount = v_line_cgst_total,
      sgst_amount = v_line_sgst_total,
      igst_amount = v_line_igst_total,
      total_amount = v_line_total_amount
    where sil.id = v_parent_line_id;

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

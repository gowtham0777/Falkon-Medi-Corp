-- Phase 2.7 final database patch.
-- Makes posting keys mandatory, adds purchase cancellation, and makes reconciliation views cancellation-aware.

begin;

drop function if exists public.create_sales_invoice_transaction(
  uuid,
  uuid,
  date,
  text,
  jsonb,
  uuid,
  text
);

create or replace function create_sales_invoice_transaction(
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
declare
  invoice_id uuid := gen_random_uuid();
  generated_invoice_number text;
  company_state char(2);
  customer_state char(2);
  item jsonb;
  allocation record;
  product_row record;
  price_row record;
  gst_row record;
  parent_line_id uuid;
  child_item_id uuid;
  line_number integer := 1;
  allocation_line_number integer := 1;
  requested_quantity numeric(14,3);
  gross_amount numeric(14,2);
  line_gross_amount numeric(14,2);
  requested_discount numeric(14,2);
  remaining_discount numeric(14,2);
  allocation_discount numeric(14,2);
  taxable_amount numeric(14,2);
  cgst_amount numeric(14,2);
  sgst_amount numeric(14,2);
  igst_amount numeric(14,2);
  line_total numeric(14,2);
  line_taxable_total numeric(14,2);
  line_cgst_total numeric(14,2);
  line_sgst_total numeric(14,2);
  line_igst_total numeric(14,2);
  line_total_amount numeric(14,2);
  fulfilled_total numeric(14,3);
begin
  perform assert_company_role(
    p_company_id,
    p_created_by,
    array['owner','admin','manager','billing_operator']::company_user_role[]
  );

  perform assert_open_financial_year(p_company_id, p_financial_year, p_invoice_date);

  select id
  into invoice_id
  from sales_invoices
  where company_id = p_company_id
    and posting_key = p_posting_key;

  if invoice_id is not null then
    return invoice_id;
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Sales invoice must contain at least one item.';
  end if;

  perform pg_advisory_xact_lock(hashtext(p_company_id::text || ':sales_invoice'));
  generated_invoice_number := next_document_number(p_company_id, 'sales_invoice', p_financial_year);

  select state_code into company_state from companies where id = p_company_id;
  select state_code into customer_state from customers where id = p_customer_id and company_id = p_company_id;

  if company_state is null or customer_state is null then
    raise exception 'Invalid company/customer for sales invoice.';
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
    invoice_id,
    p_company_id,
    p_customer_id,
    generated_invoice_number,
    p_invoice_date,
    p_financial_year,
    'posted',
    p_created_by,
    p_posting_key
  );

  for item in select * from jsonb_array_elements(p_items)
  loop
    requested_quantity := ((item ->> 'quantity')::numeric);
    requested_discount := round(coalesce((item ->> 'discount_amount')::numeric, 0), 2);
    remaining_discount := requested_discount;
    line_gross_amount := 0;
    line_taxable_total := 0;
    line_cgst_total := 0;
    line_sgst_total := 0;
    line_igst_total := 0;
    line_total_amount := 0;
    fulfilled_total := 0;

    if requested_quantity <= 0 then
      raise exception 'Sales quantity must be greater than zero.';
    end if;

    perform pg_advisory_xact_lock(hashtext(p_company_id::text || ':' || (item ->> 'product_id')));

    select p.id, p.default_gst_rate_id
    into product_row
    from products p
    where p.id = (item ->> 'product_id')::uuid
      and p.company_id = p_company_id
      and p.status = 'active';

    if product_row.id is null then
      raise exception 'Invalid or inactive product %.', item ->> 'product_id';
    end if;

    select *
    into gst_row
    from gst_rates
    where id = product_row.default_gst_rate_id
      and company_id = p_company_id
      and is_active = true
      and effective_from <= p_invoice_date
      and (effective_to is null or effective_to >= p_invoice_date)
    order by effective_from desc
    limit 1;

    if gst_row.id is null then
      raise exception 'No active GST rate found for product %.', product_row.id;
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
      invoice_id,
      product_row.id,
      gst_row.id,
      line_number,
      requested_quantity,
      requested_discount
    )
    returning id into parent_line_id;

    for allocation in select * from select_fefo_batches(p_company_id, product_row.id, requested_quantity)
    loop
      select bp.sale_rate, bp.mrp
      into price_row
      from batch_prices bp
      where bp.company_id = p_company_id
        and bp.batch_id = allocation.batch_id
        and bp.effective_from <= now()
        and (bp.effective_to is null or bp.effective_to > now())
      order by bp.effective_from desc
      limit 1;

      if price_row.sale_rate is null then
        raise exception 'No active price found for batch %.', allocation.batch_id;
      end if;

      gross_amount := round(allocation.allocated_quantity * price_row.sale_rate, 2);
      allocation_discount := least(remaining_discount, gross_amount);
      remaining_discount := remaining_discount - allocation_discount;
      taxable_amount := gross_amount - allocation_discount;

      if taxable_amount < 0 then
        raise exception 'Discount cannot exceed line gross amount.';
      end if;

      if company_state = customer_state then
        cgst_amount := round(taxable_amount * gst_row.cgst_percent / 100, 2);
        sgst_amount := round(taxable_amount * gst_row.sgst_percent / 100, 2);
        igst_amount := 0;
      else
        cgst_amount := 0;
        sgst_amount := 0;
        igst_amount := round(taxable_amount * gst_row.igst_percent / 100, 2);
      end if;

      line_total := taxable_amount + cgst_amount + sgst_amount + igst_amount;

      insert into sales_invoice_items (
        company_id,
        sales_invoice_id,
        sales_invoice_line_id,
        product_id,
        batch_id,
        gst_rate_id,
        allocation_line_number,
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
        invoice_id,
        parent_line_id,
        product_row.id,
        allocation.batch_id,
        gst_row.id,
        allocation_line_number,
        allocation.allocated_quantity,
        price_row.sale_rate,
        price_row.mrp,
        allocation_discount,
        taxable_amount,
        cgst_amount,
        sgst_amount,
        igst_amount,
        line_total
      )
      returning id into child_item_id;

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
        product_row.id,
        allocation.batch_id,
        'sales_out',
        allocation.allocated_quantity * -1,
        null,
        'sales_invoice',
        invoice_id,
        child_item_id,
        'Sales invoice FEFO allocation',
        p_created_by
      );

      line_gross_amount := line_gross_amount + gross_amount;
      line_taxable_total := line_taxable_total + taxable_amount;
      line_cgst_total := line_cgst_total + cgst_amount;
      line_sgst_total := line_sgst_total + sgst_amount;
      line_igst_total := line_igst_total + igst_amount;
      line_total_amount := line_total_amount + line_total;
      fulfilled_total := fulfilled_total + allocation.allocated_quantity;
      allocation_line_number := allocation_line_number + 1;
    end loop;

    if remaining_discount > 0 then
      raise exception 'Discount cannot exceed line gross amount.';
    end if;

    update sales_invoice_lines
    set
      fulfilled_quantity = fulfilled_total,
      gross_amount = line_gross_amount,
      taxable_amount = line_taxable_total,
      cgst_amount = line_cgst_total,
      sgst_amount = line_sgst_total,
      igst_amount = line_igst_total,
      total_amount = line_total_amount
    where id = parent_line_id;

    line_number := line_number + 1;
  end loop;

  update sales_invoices si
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
      sales_invoice_id,
      round(sum(gross_amount), 2) as subtotal_amount,
      round(sum(discount_amount), 2) as discount_amount,
      round(sum(taxable_amount), 2) as taxable_amount,
      round(sum(cgst_amount), 2) as cgst_amount,
      round(sum(sgst_amount), 2) as sgst_amount,
      round(sum(igst_amount), 2) as igst_amount,
      round(sum(total_amount), 2) as total_amount
    from sales_invoice_lines
    where sales_invoice_id = invoice_id
    group by sales_invoice_id
  ) totals
  where si.id = totals.sales_invoice_id;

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
    company_id,
    sales_invoice_id,
    gst_rate_id,
    round(sum(taxable_amount), 2),
    round(sum(cgst_amount), 2),
    round(sum(sgst_amount), 2),
    round(sum(igst_amount), 2),
    false
  from sales_invoice_lines
  where sales_invoice_id = invoice_id
  group by company_id, sales_invoice_id, gst_rate_id;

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
    company_id,
    customer_id,
    invoice_date,
    'invoice',
    'sales_invoice',
    id,
    total_amount,
    0,
    'Sales invoice ' || invoice_number
  from sales_invoices
  where id = invoice_id;

  return invoice_id;
end;
$$;

revoke all on function public.create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text) from public;
revoke all on function public.create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text) from anon;
grant execute on function public.create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text) to authenticated;
grant execute on function public.create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text) to service_role;

drop function if exists public.ingest_purchase_transaction(
  uuid,
  uuid,
  text,
  date,
  text,
  jsonb,
  uuid,
  text
);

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

    insert into batches (
      company_id,
      product_id,
      batch_number,
      manufacturing_date,
      expiry_date
    ) values (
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

    insert into batch_prices (
      company_id,
      batch_id,
      purchase_rate,
      sale_rate,
      mrp
    ) values (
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

    insert into purchase_items (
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

  insert into supplier_ledger_entries (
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

  insert into supplier_ledger_entries (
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

create or replace view sales_invoice_reconciliation
with (security_invoker = true) as
select
  si.company_id,
  si.id as sales_invoice_id,
  si.invoice_number,
  si.invoice_date,
  si.status,
  case when si.status = 'cancelled' then 0 else round(si.subtotal_amount - coalesce(lines.line_subtotal, 0), 2) end as subtotal_delta,
  case when si.status = 'cancelled' then 0 else round(si.discount_amount - coalesce(lines.line_discount, 0), 2) end as discount_delta,
  case when si.status = 'cancelled' then 0 else round(si.taxable_amount - coalesce(lines.line_taxable, 0), 2) end as taxable_delta,
  case when si.status = 'cancelled' then 0 else round(si.cgst_amount - coalesce(lines.line_cgst, 0), 2) end as cgst_delta,
  case when si.status = 'cancelled' then 0 else round(si.sgst_amount - coalesce(lines.line_sgst, 0), 2) end as sgst_delta,
  case when si.status = 'cancelled' then 0 else round(si.igst_amount - coalesce(lines.line_igst, 0), 2) end as igst_delta,
  case when si.status = 'cancelled' then 0 else round(si.total_amount - coalesce(lines.line_total, 0), 2) end as total_delta
from sales_invoices si
left join (
  select
    sales_invoice_id,
    round(sum(gross_amount), 2) as line_subtotal,
    round(sum(discount_amount), 2) as line_discount,
    round(sum(taxable_amount), 2) as line_taxable,
    round(sum(cgst_amount), 2) as line_cgst,
    round(sum(sgst_amount), 2) as line_sgst,
    round(sum(igst_amount), 2) as line_igst,
    round(sum(total_amount), 2) as line_total
  from sales_invoice_lines
  group by sales_invoice_id
) lines on lines.sales_invoice_id = si.id;

create or replace view purchase_reconciliation
with (security_invoker = true) as
select
  p.company_id,
  p.id as purchase_id,
  p.purchase_number,
  p.supplier_invoice_date,
  p.status,
  case when p.status = 'cancelled' then 0 else round(p.subtotal_amount - coalesce(lines.line_subtotal, 0), 2) end as subtotal_delta,
  case when p.status = 'cancelled' then 0 else round(p.discount_amount - coalesce(lines.line_discount, 0), 2) end as discount_delta,
  case when p.status = 'cancelled' then 0 else round(p.taxable_amount - coalesce(lines.line_taxable, 0), 2) end as taxable_delta,
  case when p.status = 'cancelled' then 0 else round(p.cgst_amount - coalesce(lines.line_cgst, 0), 2) end as cgst_delta,
  case when p.status = 'cancelled' then 0 else round(p.sgst_amount - coalesce(lines.line_sgst, 0), 2) end as sgst_delta,
  case when p.status = 'cancelled' then 0 else round(p.igst_amount - coalesce(lines.line_igst, 0), 2) end as igst_delta,
  case when p.status = 'cancelled' then 0 else round(p.total_amount - coalesce(lines.line_total, 0), 2) end as total_delta
from purchases p
left join (
  select
    purchase_id,
    round(sum(quantity * purchase_rate), 2) as line_subtotal,
    round(sum(discount_amount), 2) as line_discount,
    round(sum(taxable_amount), 2) as line_taxable,
    round(sum(cgst_amount), 2) as line_cgst,
    round(sum(sgst_amount), 2) as line_sgst,
    round(sum(igst_amount), 2) as line_igst,
    round(sum(total_amount), 2) as line_total
  from purchase_items
  group by purchase_id
) lines on lines.purchase_id = p.id;

create or replace view sales_gst_reconciliation
with (security_invoker = true) as
select
  si.company_id,
  si.id as sales_invoice_id,
  si.invoice_number,
  tb.gst_rate_id,
  case when si.status = 'cancelled' then 0 else round(coalesce(tb.taxable_amount, 0) - coalesce(lines.taxable_amount, 0), 2) end as taxable_delta,
  case when si.status = 'cancelled' then 0 else round(coalesce(tb.cgst_amount, 0) - coalesce(lines.cgst_amount, 0), 2) end as cgst_delta,
  case when si.status = 'cancelled' then 0 else round(coalesce(tb.sgst_amount, 0) - coalesce(lines.sgst_amount, 0), 2) end as sgst_delta,
  case when si.status = 'cancelled' then 0 else round(coalesce(tb.igst_amount, 0) - coalesce(lines.igst_amount, 0), 2) end as igst_delta
from sales_invoices si
join (
  select
    sales_invoice_id,
    gst_rate_id,
    sum(taxable_amount) as taxable_amount,
    sum(cgst_amount) as cgst_amount,
    sum(sgst_amount) as sgst_amount,
    sum(igst_amount) as igst_amount
  from sales_invoice_tax_breakdowns
  group by sales_invoice_id, gst_rate_id
) tb on tb.sales_invoice_id = si.id
left join (
  select
    sales_invoice_id,
    gst_rate_id,
    sum(taxable_amount) as taxable_amount,
    sum(cgst_amount) as cgst_amount,
    sum(sgst_amount) as sgst_amount,
    sum(igst_amount) as igst_amount
  from sales_invoice_lines
  group by sales_invoice_id, gst_rate_id
) lines on lines.sales_invoice_id = tb.sales_invoice_id
  and lines.gst_rate_id = tb.gst_rate_id;

create or replace view purchase_gst_reconciliation
with (security_invoker = true) as
select
  p.company_id,
  p.id as purchase_id,
  p.purchase_number,
  tb.gst_rate_id,
  case when p.status = 'cancelled' then 0 else round(coalesce(tb.taxable_amount, 0) - coalesce(lines.taxable_amount, 0), 2) end as taxable_delta,
  case when p.status = 'cancelled' then 0 else round(coalesce(tb.cgst_amount, 0) - coalesce(lines.cgst_amount, 0), 2) end as cgst_delta,
  case when p.status = 'cancelled' then 0 else round(coalesce(tb.sgst_amount, 0) - coalesce(lines.sgst_amount, 0), 2) end as sgst_delta,
  case when p.status = 'cancelled' then 0 else round(coalesce(tb.igst_amount, 0) - coalesce(lines.igst_amount, 0), 2) end as igst_delta
from purchases p
join (
  select
    purchase_id,
    gst_rate_id,
    sum(taxable_amount) as taxable_amount,
    sum(cgst_amount) as cgst_amount,
    sum(sgst_amount) as sgst_amount,
    sum(igst_amount) as igst_amount
  from purchase_tax_breakdowns
  group by purchase_id, gst_rate_id
) tb on tb.purchase_id = p.id
left join (
  select
    purchase_id,
    gst_rate_id,
    sum(taxable_amount) as taxable_amount,
    sum(cgst_amount) as cgst_amount,
    sum(sgst_amount) as sgst_amount,
    sum(igst_amount) as igst_amount
  from purchase_items
  group by purchase_id, gst_rate_id
) lines on lines.purchase_id = tb.purchase_id
  and lines.gst_rate_id = tb.gst_rate_id;

create or replace view stock_balance_reconciliation
with (security_invoker = true) as
select
  sb.company_id,
  sb.product_id,
  sb.batch_id,
  sb.quantity_on_hand as balance_quantity,
  coalesce(m.movement_quantity, 0) as movement_quantity,
  round(sb.quantity_on_hand - coalesce(m.movement_quantity, 0), 3) as quantity_delta
from stock_balances sb
left join (
  select
    company_id,
    product_id,
    batch_id,
    sum(quantity_delta) as movement_quantity
  from stock_movements
  group by company_id, product_id, batch_id
) m on m.company_id = sb.company_id
  and m.product_id = sb.product_id
  and m.batch_id = sb.batch_id;

commit;

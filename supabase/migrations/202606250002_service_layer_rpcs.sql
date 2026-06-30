-- Phase 3 service-layer RPCs.
-- These functions keep multi-table financial writes transactional and RLS-compatible.

begin;

create or replace function select_fefo_batches(
  p_company_id uuid,
  p_product_id uuid,
  p_required_quantity numeric
)
returns table (
  batch_id uuid,
  batch_number text,
  expiry_date date,
  available_quantity numeric,
  allocated_quantity numeric
)
language plpgsql
security invoker
as $$
declare
  remaining_quantity numeric(14,3) := p_required_quantity;
  batch_row record;
begin
  if p_required_quantity <= 0 then
    raise exception 'Required quantity must be greater than zero.';
  end if;

  for batch_row in
    select
      b.id,
      b.batch_number,
      b.expiry_date,
      coalesce(sum(sm.quantity_delta), 0) as quantity_on_hand
    from batches b
    left join stock_movements sm on sm.batch_id = b.id
    where b.company_id = p_company_id
      and b.product_id = p_product_id
      and b.status = 'active'
      and b.expiry_date >= current_date
    group by b.id, b.batch_number, b.expiry_date
    having coalesce(sum(sm.quantity_delta), 0) > 0
    order by b.expiry_date asc, b.batch_number asc
  loop
    exit when remaining_quantity <= 0;

    batch_id := batch_row.id;
    batch_number := batch_row.batch_number;
    expiry_date := batch_row.expiry_date;
    available_quantity := batch_row.quantity_on_hand;
    allocated_quantity := least(batch_row.quantity_on_hand, remaining_quantity);
    remaining_quantity := remaining_quantity - allocated_quantity;
    return next;
  end loop;

  if remaining_quantity > 0 then
    raise exception 'Insufficient stock for product %. Short by %.', p_product_id, remaining_quantity;
  end if;
end;
$$;

create or replace function create_sales_invoice_transaction(
  p_company_id uuid,
  p_customer_id uuid,
  p_invoice_date date,
  p_financial_year text,
  p_items jsonb,
  p_created_by uuid default null
)
returns uuid
language plpgsql
security invoker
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
  line_number integer := 1;
  requested_quantity numeric(14,3);
  gross_amount numeric(14,2);
  line_discount numeric(14,2);
  taxable_amount numeric(14,2);
  cgst_amount numeric(14,2);
  sgst_amount numeric(14,2);
  igst_amount numeric(14,2);
  line_total numeric(14,2);
begin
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
    created_by
  ) values (
    invoice_id,
    p_company_id,
    p_customer_id,
    generated_invoice_number,
    p_invoice_date,
    p_financial_year,
    'posted',
    p_created_by
  );

  for item in select * from jsonb_array_elements(p_items)
  loop
    requested_quantity := ((item ->> 'quantity')::numeric);

    if requested_quantity <= 0 then
      raise exception 'Sales quantity must be greater than zero.';
    end if;

    select p.id, p.default_gst_rate_id
    into product_row
    from products p
    where p.id = (item ->> 'product_id')::uuid
      and p.company_id = p_company_id
      and p.status = 'active';

    if product_row.id is null then
      raise exception 'Invalid or inactive product %.', item ->> 'product_id';
    end if;

    perform pg_advisory_xact_lock(hashtext(p_company_id::text || ':' || product_row.id::text));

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
      line_discount := round(coalesce((item ->> 'discount_amount')::numeric, 0), 2);
      taxable_amount := gross_amount - line_discount;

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
        invoice_id,
        product_row.id,
        allocation.batch_id,
        gst_row.id,
        line_number,
        allocation.allocated_quantity,
        price_row.sale_rate,
        price_row.mrp,
        line_discount,
        taxable_amount,
        cgst_amount,
        sgst_amount,
        igst_amount,
        line_total
      );

      insert into stock_movements (
        company_id,
        product_id,
        batch_id,
        movement_type,
        quantity_delta,
        unit_cost,
        source_document_type,
        source_document_id,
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
        'Sales invoice FEFO allocation',
        p_created_by
      );

      line_number := line_number + 1;
    end loop;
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
      round(sum(quantity * sale_rate), 2) as subtotal_amount,
      round(sum(discount_amount), 2) as discount_amount,
      round(sum(taxable_amount), 2) as taxable_amount,
      round(sum(cgst_amount), 2) as cgst_amount,
      round(sum(sgst_amount), 2) as sgst_amount,
      round(sum(igst_amount), 2) as igst_amount,
      round(sum(total_amount), 2) as total_amount
    from sales_invoice_items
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
    igst_amount
  )
  select
    company_id,
    sales_invoice_id,
    gst_rate_id,
    round(sum(taxable_amount), 2),
    round(sum(cgst_amount), 2),
    round(sum(sgst_amount), 2),
    round(sum(igst_amount), 2)
  from sales_invoice_items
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

create or replace function ingest_purchase_transaction(
  p_company_id uuid,
  p_supplier_id uuid,
  p_supplier_invoice_number text,
  p_supplier_invoice_date date,
  p_financial_year text,
  p_items jsonb,
  p_created_by uuid default null
)
returns uuid
language plpgsql
security invoker
as $$
declare
  purchase_id uuid := gen_random_uuid();
  generated_purchase_number text;
  item jsonb;
  line_number integer := 1;
  product_id uuid;
  batch_id uuid;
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
    created_by
  ) values (
    purchase_id,
    p_company_id,
    p_supplier_id,
    generated_purchase_number,
    p_supplier_invoice_number,
    p_supplier_invoice_date,
    p_financial_year,
    'posted',
    p_created_by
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
    do update set expiry_date = excluded.expiry_date
    returning id into batch_id;

    insert into batch_prices (
      company_id,
      batch_id,
      purchase_rate,
      sale_rate,
      mrp
    ) values (
      p_company_id,
      batch_id,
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
      line_total
    );

    insert into stock_movements (
      company_id,
      product_id,
      batch_id,
      movement_type,
      quantity_delta,
      unit_cost,
      source_document_type,
      source_document_id,
      reason,
      created_by
    ) values (
      p_company_id,
      product_id,
      batch_id,
      'purchase_in',
      quantity + free_quantity,
      purchase_rate,
      'purchase',
      purchase_id,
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
    igst_amount
  )
  select
    company_id,
    purchase_id,
    gst_rate_id,
    round(sum(taxable_amount), 2),
    round(sum(cgst_amount), 2),
    round(sum(sgst_amount), 2),
    round(sum(igst_amount), 2)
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

commit;

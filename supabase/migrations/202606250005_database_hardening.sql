-- Phase 2.5 database hardening.
-- Locks financial write paths, adds transaction-safe stock balances, parent invoice lines,
-- batch/price integrity, least-privilege RLS, and hardened RPC replacements.

begin;

create extension if not exists btree_gist;

create or replace function has_company_role(
  target_company_id uuid,
  allowed_roles company_user_role[]
)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from company_users cu
    join app_users au on au.id = cu.user_id
    where cu.company_id = target_company_id
      and au.auth_user_id = auth.uid()
      and au.status = 'active'
      and cu.role = any(allowed_roles)
  );
$$;

create or replace function assert_company_role(
  target_company_id uuid,
  actor_app_user_id uuid,
  allowed_roles company_user_role[]
)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if actor_app_user_id is null then
    raise exception 'created_by is required for audited database writes.';
  end if;

  if not exists (
    select 1
    from company_users cu
    join app_users au on au.id = cu.user_id
    where cu.company_id = target_company_id
      and au.id = actor_app_user_id
      and au.auth_user_id = auth.uid()
      and au.status = 'active'
      and cu.role = any(allowed_roles)
  ) then
    raise exception 'User is not authorized for this company operation.';
  end if;
end;
$$;

create table stock_balances (
  company_id uuid not null,
  product_id uuid not null,
  batch_id uuid not null,
  quantity_on_hand numeric(14,3) not null default 0,
  last_movement_id uuid,
  last_movement_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (company_id, product_id, batch_id),
  constraint stock_balances_qty_chk check (quantity_on_hand >= 0),
  constraint stock_balances_product_company_fk
    foreign key (product_id, company_id) references products(id, company_id),
  constraint stock_balances_batch_company_fk
    foreign key (batch_id, company_id) references batches(id, company_id),
  constraint stock_balances_last_movement_fk
    foreign key (last_movement_id) references stock_movements(id) deferrable initially deferred
);

do $$
begin
  if exists (
    select 1
    from stock_movements
    group by company_id, product_id, batch_id
    having sum(quantity_delta) < 0
  ) then
    raise exception 'Cannot create stock_balances: existing stock movement history contains negative batch stock.';
  end if;
end;
$$;

insert into stock_balances (
  company_id,
  product_id,
  batch_id,
  quantity_on_hand,
  last_movement_at
)
select
  company_id,
  product_id,
  batch_id,
  sum(quantity_delta),
  max(movement_date)
from stock_movements
group by company_id, product_id, batch_id
having sum(quantity_delta) >= 0;

create index stock_balances_company_product_qty_idx
  on stock_balances(company_id, product_id, quantity_on_hand)
  where quantity_on_hand > 0;

create index stock_balances_company_batch_idx
  on stock_balances(company_id, batch_id);

create trigger stock_balances_set_updated_at
  before update on stock_balances
  for each row execute function set_updated_at();

alter table stock_balances enable row level security;

create policy stock_balances_company_select
  on stock_balances for select
  using (can_access_company(company_id));

drop view if exists fefo_available_batches;
drop view if exists current_inventory;

create view current_inventory
with (security_invoker = true) as
select
  company_id,
  product_id,
  batch_id,
  quantity_on_hand,
  last_movement_at
from stock_balances;

create view fefo_available_batches
with (security_invoker = true) as
select
  sb.company_id,
  sb.product_id,
  sb.batch_id,
  b.batch_number,
  b.expiry_date,
  sb.quantity_on_hand
from stock_balances sb
join batches b on b.id = sb.batch_id and b.company_id = sb.company_id
where sb.quantity_on_hand > 0
  and b.status = 'active'
  and b.expiry_date >= current_date
order by b.expiry_date asc, b.batch_number asc;

create table sales_invoice_lines (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  sales_invoice_id uuid not null references sales_invoices(id),
  product_id uuid not null references products(id),
  gst_rate_id uuid not null references gst_rates(id),
  line_number integer not null,
  requested_quantity numeric(14,3) not null,
  fulfilled_quantity numeric(14,3) not null default 0,
  gross_amount numeric(14,2) not null default 0,
  discount_amount numeric(14,2) not null default 0,
  taxable_amount numeric(14,2) not null default 0,
  cgst_amount numeric(14,2) not null default 0,
  sgst_amount numeric(14,2) not null default 0,
  igst_amount numeric(14,2) not null default 0,
  total_amount numeric(14,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sales_invoice_lines_qty_chk check (requested_quantity > 0 and fulfilled_quantity >= 0),
  constraint sales_invoice_lines_amount_chk check (
    gross_amount >= 0 and discount_amount >= 0 and taxable_amount >= 0
    and cgst_amount >= 0 and sgst_amount >= 0 and igst_amount >= 0 and total_amount >= 0
  ),
  unique (sales_invoice_id, line_number)
);

alter table sales_invoice_lines
  add constraint sales_invoice_lines_id_company_unique unique (id, company_id),
  add constraint sales_invoice_lines_invoice_company_fk
    foreign key (sales_invoice_id, company_id) references sales_invoices(id, company_id),
  add constraint sales_invoice_lines_product_company_fk
    foreign key (product_id, company_id) references products(id, company_id),
  add constraint sales_invoice_lines_gst_rate_company_fk
    foreign key (gst_rate_id, company_id) references gst_rates(id, company_id);

alter table sales_invoices
  add column if not exists posting_key text;

alter table purchases
  add column if not exists posting_key text;

create unique index if not exists sales_invoices_company_posting_key_idx
  on sales_invoices(company_id, posting_key)
  where posting_key is not null;

create unique index if not exists purchases_company_posting_key_idx
  on purchases(company_id, posting_key)
  where posting_key is not null;

alter table sales_invoice_items
  add column sales_invoice_line_id uuid,
  add constraint sales_invoice_items_parent_line_company_fk
    foreign key (sales_invoice_line_id, company_id) references sales_invoice_lines(id, company_id);

alter table sales_invoice_tax_breakdowns
  add column if not exists is_reversal boolean not null default false;

alter table purchase_tax_breakdowns
  add column if not exists is_reversal boolean not null default false;

alter table sales_invoice_tax_breakdowns
  drop constraint if exists sales_invoice_tax_breakdowns_sales_invoice_id_gst_rate_id_key,
  add constraint sales_invoice_tax_breakdowns_invoice_gst_reversal_unique unique (sales_invoice_id, gst_rate_id, is_reversal);

alter table purchase_tax_breakdowns
  drop constraint if exists purchase_tax_breakdowns_purchase_id_gst_rate_id_key,
  add constraint purchase_tax_breakdowns_purchase_gst_reversal_unique unique (purchase_id, gst_rate_id, is_reversal);

create index sales_invoice_lines_invoice_idx on sales_invoice_lines(sales_invoice_id);
create index sales_invoice_lines_product_idx on sales_invoice_lines(company_id, product_id);
create index sales_invoice_items_parent_line_idx on sales_invoice_items(sales_invoice_line_id);

create trigger sales_invoice_lines_set_updated_at
  before update on sales_invoice_lines
  for each row execute function set_updated_at();

create trigger sales_invoice_lines_prevent_delete
  before delete on sales_invoice_lines
  for each row execute function prevent_financial_delete();

alter table sales_invoice_lines enable row level security;

create policy sales_invoice_lines_company_select
  on sales_invoice_lines for select
  using (can_access_company(company_id));

create unique index batch_prices_one_active_price_idx
  on batch_prices(company_id, batch_id)
  where effective_to is null;

alter table batch_prices
  add constraint batch_prices_no_overlap
  exclude using gist (
    company_id with =,
    batch_id with =,
    tstzrange(effective_from, coalesce(effective_to, 'infinity'::timestamptz), '[)') with &&
  );

create or replace function prevent_batch_identity_update()
returns trigger
language plpgsql
as $$
begin
  if old.product_id is distinct from new.product_id
    or old.batch_number is distinct from new.batch_number
    or old.manufacturing_date is distinct from new.manufacturing_date
    or old.expiry_date is distinct from new.expiry_date then
    raise exception 'Batch identity fields are immutable after creation.';
  end if;

  return new;
end;
$$;

create or replace function prevent_product_manufacturer_update()
returns trigger
language plpgsql
as $$
begin
  if old.manufacturer_id is distinct from new.manufacturer_id then
    raise exception 'Product manufacturer is immutable after creation.';
  end if;

  return new;
end;
$$;

create or replace function prevent_posted_financial_mutation()
returns trigger
language plpgsql
as $$
begin
  if tg_table_name in (
    'purchase_items',
    'sales_invoice_items',
    'sales_invoice_tax_breakdowns',
    'purchase_tax_breakdowns',
    'stock_movements',
    'customer_ledger_entries',
    'supplier_ledger_entries',
    'payments'
  ) then
    raise exception 'Posted financial records are immutable. Use cancellation or reversal workflows.';
  end if;

  if tg_op = 'DELETE' then
    if old.status = 'posted' then
      raise exception 'Posted financial records are immutable. Use cancellation or reversal workflows.';
    end if;
    return old;
  end if;

  if old.status = 'posted' then
    if new.status is distinct from 'cancelled'
      or new.company_id is distinct from old.company_id
      or new.created_by is distinct from old.created_by then
      raise exception 'Posted financial records are immutable. Use cancellation or reversal workflows.';
    end if;
  end if;

  return new;
end;
$$;

create or replace function assert_open_financial_year(
  target_company_id uuid,
  target_financial_year text,
  target_document_date date
)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  year_row record;
begin
  select *
  into year_row
  from financial_years
  where company_id = target_company_id
    and year_code = target_financial_year;

  if year_row.id is null then
    raise exception 'Financial year % does not exist for this company.', target_financial_year;
  end if;

  if year_row.is_closed then
    raise exception 'Financial year % is closed.', target_financial_year;
  end if;

  if target_document_date < year_row.starts_on or target_document_date > year_row.ends_on then
    raise exception 'Document date must fall within financial year %.', target_financial_year;
  end if;
end;
$$;

create trigger batches_prevent_identity_update
  before update on batches
  for each row execute function prevent_batch_identity_update();

create trigger products_prevent_manufacturer_update
  before update on products
  for each row execute function prevent_product_manufacturer_update();

create trigger purchases_prevent_posted_mutation
  before update or delete on purchases
  for each row execute function prevent_posted_financial_mutation();

create trigger purchase_items_prevent_posted_mutation
  before update or delete on purchase_items
  for each row execute function prevent_posted_financial_mutation();

create trigger sales_invoices_prevent_posted_mutation
  before update or delete on sales_invoices
  for each row execute function prevent_posted_financial_mutation();

create trigger sales_invoice_items_prevent_posted_mutation
  before update or delete on sales_invoice_items
  for each row execute function prevent_posted_financial_mutation();

create trigger sales_invoice_tax_breakdowns_prevent_posted_mutation
  before update or delete on sales_invoice_tax_breakdowns
  for each row execute function prevent_posted_financial_mutation();

create trigger purchase_tax_breakdowns_prevent_posted_mutation
  before update or delete on purchase_tax_breakdowns
  for each row execute function prevent_posted_financial_mutation();

create trigger stock_movements_prevent_posted_mutation
  before update or delete on stock_movements
  for each row execute function prevent_posted_financial_mutation();

create trigger customer_ledger_entries_prevent_posted_mutation
  before update or delete on customer_ledger_entries
  for each row execute function prevent_posted_financial_mutation();

create trigger supplier_ledger_entries_prevent_posted_mutation
  before update or delete on supplier_ledger_entries
  for each row execute function prevent_posted_financial_mutation();

create trigger payments_prevent_posted_mutation
  before update or delete on payments
  for each row execute function prevent_posted_financial_mutation();

create or replace function assert_stock_movement_integrity()
returns trigger
language plpgsql
as $$
declare
  batch_company uuid;
  batch_product uuid;
  updated_quantity numeric(14,3);
begin
  select company_id, product_id
  into batch_company, batch_product
  from batches
  where id = new.batch_id
  for share;

  if batch_company is null then
    raise exception 'Batch % does not exist.', new.batch_id;
  end if;

  if batch_company is distinct from new.company_id or batch_product is distinct from new.product_id then
    raise exception 'Batch must belong to the same company and product as the stock movement.';
  end if;

  if new.source_document_type is null
    or new.source_document_id is null
    or new.source_document_item_id is null
    or new.created_by is null
    or nullif(btrim(coalesce(new.reason, '')), '') is null then
    raise exception 'Stock movement requires source document, source line, user, timestamp, and reason.';
  end if;

  if new.quantity_delta < 0 then
    update stock_balances
    set
      quantity_on_hand = quantity_on_hand + new.quantity_delta,
      last_movement_id = new.id,
      last_movement_at = new.movement_date
    where company_id = new.company_id
      and product_id = new.product_id
      and batch_id = new.batch_id
      and quantity_on_hand + new.quantity_delta >= 0
    returning quantity_on_hand into updated_quantity;

    if updated_quantity is null then
      raise exception 'Insufficient stock for batch %. Requested movement %.', new.batch_id, new.quantity_delta;
    end if;
  else
    insert into stock_balances (
      company_id,
      product_id,
      batch_id,
      quantity_on_hand,
      last_movement_id,
      last_movement_at
    ) values (
      new.company_id,
      new.product_id,
      new.batch_id,
      new.quantity_delta,
      new.id,
      new.movement_date
    )
    on conflict (company_id, product_id, batch_id)
    do update set
      quantity_on_hand = stock_balances.quantity_on_hand + excluded.quantity_on_hand,
      last_movement_id = excluded.last_movement_id,
      last_movement_at = excluded.last_movement_at
    returning quantity_on_hand into updated_quantity;
  end if;

  return new;
end;
$$;

drop trigger if exists stock_movements_assert_integrity on stock_movements;
create trigger stock_movements_assert_integrity
  before insert on stock_movements
  for each row execute function assert_stock_movement_integrity();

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
      sb.quantity_on_hand
    from stock_balances sb
    join batches b on b.id = sb.batch_id and b.company_id = sb.company_id
    where sb.company_id = p_company_id
      and sb.product_id = p_product_id
      and sb.quantity_on_hand > 0
      and b.status = 'active'
      and b.expiry_date >= current_date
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
  p_created_by uuid default null,
  p_posting_key text default null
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

  if p_posting_key is not null then
    select id
    into invoice_id
    from sales_invoices
    where company_id = p_company_id
      and posting_key = p_posting_key;

    if invoice_id is not null then
      return invoice_id;
    end if;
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

create or replace function ingest_purchase_transaction(
  p_company_id uuid,
  p_supplier_id uuid,
  p_supplier_invoice_number text,
  p_supplier_invoice_date date,
  p_financial_year text,
  p_items jsonb,
  p_created_by uuid default null,
  p_posting_key text default null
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

  if p_posting_key is not null then
    select id
    into purchase_id
    from purchases
    where company_id = p_company_id
      and posting_key = p_posting_key;

    if purchase_id is not null then
      return purchase_id;
    end if;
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

drop policy if exists purchases_company_write on purchases;
drop policy if exists purchase_items_company_write on purchase_items;
drop policy if exists sales_invoices_company_write on sales_invoices;
drop policy if exists sales_invoice_items_company_write on sales_invoice_items;
drop policy if exists sales_tax_company_write on sales_invoice_tax_breakdowns;
drop policy if exists purchase_tax_company_write on purchase_tax_breakdowns;
drop policy if exists stock_movements_company_write on stock_movements;
drop policy if exists customer_ledger_company_write on customer_ledger_entries;
drop policy if exists supplier_ledger_company_write on supplier_ledger_entries;
drop policy if exists payments_company_write on payments;

drop policy if exists product_categories_company_write on product_categories;
drop policy if exists gst_rates_company_write on gst_rates;
drop policy if exists products_company_write on products;
drop policy if exists customers_company_write on customers;
drop policy if exists suppliers_company_write on suppliers;
drop policy if exists batches_company_write on batches;
drop policy if exists batch_prices_company_write on batch_prices;
drop policy if exists invoice_sequences_company_write on invoice_number_sequences;
drop policy if exists manufacturers_company_write on manufacturers;
drop policy if exists financial_years_company_write on financial_years;
drop policy if exists invoice_settings_company_write on invoice_settings;

create policy product_categories_manager_insert on product_categories
  for insert with check (has_company_role(company_id, array['owner','admin','manager']::company_user_role[]));
create policy product_categories_manager_update on product_categories
  for update using (has_company_role(company_id, array['owner','admin','manager']::company_user_role[]))
  with check (has_company_role(company_id, array['owner','admin','manager']::company_user_role[]));

create policy gst_rates_manager_insert on gst_rates
  for insert with check (has_company_role(company_id, array['owner','admin','manager','accountant']::company_user_role[]));
create policy gst_rates_manager_update on gst_rates
  for update using (has_company_role(company_id, array['owner','admin','manager','accountant']::company_user_role[]))
  with check (has_company_role(company_id, array['owner','admin','manager','accountant']::company_user_role[]));

create policy products_manager_insert on products
  for insert with check (has_company_role(company_id, array['owner','admin','manager']::company_user_role[]));
create policy products_manager_update on products
  for update using (has_company_role(company_id, array['owner','admin','manager']::company_user_role[]))
  with check (has_company_role(company_id, array['owner','admin','manager']::company_user_role[]));

create policy customers_billing_insert on customers
  for insert with check (has_company_role(company_id, array['owner','admin','manager','billing_operator','accountant']::company_user_role[]));
create policy customers_billing_update on customers
  for update using (has_company_role(company_id, array['owner','admin','manager','billing_operator','accountant']::company_user_role[]))
  with check (has_company_role(company_id, array['owner','admin','manager','billing_operator','accountant']::company_user_role[]));

create policy suppliers_purchase_insert on suppliers
  for insert with check (has_company_role(company_id, array['owner','admin','manager','purchase_operator','accountant']::company_user_role[]));
create policy suppliers_purchase_update on suppliers
  for update using (has_company_role(company_id, array['owner','admin','manager','purchase_operator','accountant']::company_user_role[]))
  with check (has_company_role(company_id, array['owner','admin','manager','purchase_operator','accountant']::company_user_role[]));

create policy batches_purchase_insert on batches
  for insert with check (has_company_role(company_id, array['owner','admin','manager','purchase_operator']::company_user_role[]));
create policy batches_purchase_update on batches
  for update using (has_company_role(company_id, array['owner','admin','manager','purchase_operator']::company_user_role[]))
  with check (has_company_role(company_id, array['owner','admin','manager','purchase_operator']::company_user_role[]));

create policy batch_prices_purchase_insert on batch_prices
  for insert with check (has_company_role(company_id, array['owner','admin','manager','purchase_operator']::company_user_role[]));
create policy batch_prices_purchase_update on batch_prices
  for update using (has_company_role(company_id, array['owner','admin','manager','purchase_operator']::company_user_role[]))
  with check (has_company_role(company_id, array['owner','admin','manager','purchase_operator']::company_user_role[]));

create policy invoice_sequences_manager_insert on invoice_number_sequences
  for insert with check (has_company_role(company_id, array['owner','admin','manager','accountant']::company_user_role[]));
create policy invoice_sequences_manager_update on invoice_number_sequences
  for update using (has_company_role(company_id, array['owner','admin','manager','accountant']::company_user_role[]))
  with check (has_company_role(company_id, array['owner','admin','manager','accountant']::company_user_role[]));

create policy manufacturers_manager_insert on manufacturers
  for insert with check (has_company_role(company_id, array['owner','admin','manager']::company_user_role[]));
create policy manufacturers_manager_update on manufacturers
  for update using (has_company_role(company_id, array['owner','admin','manager']::company_user_role[]))
  with check (has_company_role(company_id, array['owner','admin','manager']::company_user_role[]));

create policy financial_years_accountant_insert on financial_years
  for insert with check (has_company_role(company_id, array['owner','admin','manager','accountant']::company_user_role[]));
create policy financial_years_accountant_update on financial_years
  for update using (has_company_role(company_id, array['owner','admin','manager','accountant']::company_user_role[]))
  with check (has_company_role(company_id, array['owner','admin','manager','accountant']::company_user_role[]));

create policy invoice_settings_accountant_insert on invoice_settings
  for insert with check (has_company_role(company_id, array['owner','admin','manager','accountant']::company_user_role[]));
create policy invoice_settings_accountant_update on invoice_settings
  for update using (has_company_role(company_id, array['owner','admin','manager','accountant']::company_user_role[]))
  with check (has_company_role(company_id, array['owner','admin','manager','accountant']::company_user_role[]));

comment on table stock_balances is 'Transactionally maintained stock cache. stock_movements remains the audit source of truth.';
comment on table sales_invoice_lines is 'Parent requested invoice lines. sales_invoice_items are FEFO batch allocation children.';
comment on constraint batch_prices_no_overlap on batch_prices is 'Prevents overlapping price windows per company/batch.';
comment on index batch_prices_one_active_price_idx is 'Guarantees at most one active price per company/batch.';

create or replace function cancel_sales_invoice_transaction(
  p_company_id uuid,
  p_invoice_id uuid,
  p_cancelled_by uuid,
  p_cancellation_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  invoice_row sales_invoices%rowtype;
begin
  perform assert_company_role(
    p_company_id,
    p_cancelled_by,
    array['owner','admin','manager','billing_operator']::company_user_role[]
  );

  if nullif(btrim(coalesce(p_cancellation_reason, '')), '') is null then
    raise exception 'Cancellation reason is required.';
  end if;

  select *
  into invoice_row
  from sales_invoices
  where id = p_invoice_id
    and company_id = p_company_id
  for update;

  if invoice_row.id is null then
    raise exception 'Invoice % not found for this company.', p_invoice_id;
  end if;

  if invoice_row.status <> 'posted' then
    raise exception 'Only posted invoices can be cancelled.';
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
    si.company_id,
    sii.product_id,
    sii.batch_id,
    'sales_return',
    sii.quantity,
    null,
    'sales_invoice',
    si.id,
    sii.id,
    'Invoice cancellation: ' || p_cancellation_reason,
    p_cancelled_by
  from sales_invoices si
  join sales_invoice_items sii on sii.sales_invoice_id = si.id
  where si.id = p_invoice_id
    and si.company_id = p_company_id;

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
    current_date,
    'return',
    'sales_invoice',
    id,
    0,
    total_amount,
    'Invoice cancellation: ' || p_cancellation_reason
  from sales_invoices
  where id = p_invoice_id
    and company_id = p_company_id;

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
    -taxable_amount,
    -cgst_amount,
    -sgst_amount,
    -igst_amount,
    true
  from sales_invoice_tax_breakdowns
  where sales_invoice_id = p_invoice_id
    and company_id = p_company_id;

  update sales_invoices
  set
    status = 'cancelled',
    cancelled_at = now(),
    cancellation_reason = p_cancellation_reason,
    updated_at = now()
  where id = p_invoice_id
    and company_id = p_company_id;

  return p_invoice_id;
end;
$$;

create or replace view sales_invoice_reconciliation
with (security_invoker = true) as
select
  si.company_id,
  si.id as sales_invoice_id,
  si.invoice_number,
  si.invoice_date,
  si.status,
  round(si.subtotal_amount - coalesce(lines.line_subtotal, 0), 2) as subtotal_delta,
  round(si.discount_amount - coalesce(lines.line_discount, 0), 2) as discount_delta,
  round(si.taxable_amount - coalesce(lines.line_taxable, 0), 2) as taxable_delta,
  round(si.cgst_amount - coalesce(lines.line_cgst, 0), 2) as cgst_delta,
  round(si.sgst_amount - coalesce(lines.line_sgst, 0), 2) as sgst_delta,
  round(si.igst_amount - coalesce(lines.line_igst, 0), 2) as igst_delta,
  round(si.total_amount - coalesce(lines.line_total, 0), 2) as total_delta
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
  round(p.subtotal_amount - coalesce(lines.line_subtotal, 0), 2) as subtotal_delta,
  round(p.discount_amount - coalesce(lines.line_discount, 0), 2) as discount_delta,
  round(p.taxable_amount - coalesce(lines.line_taxable, 0), 2) as taxable_delta,
  round(p.cgst_amount - coalesce(lines.line_cgst, 0), 2) as cgst_delta,
  round(p.sgst_amount - coalesce(lines.line_sgst, 0), 2) as sgst_delta,
  round(p.igst_amount - coalesce(lines.line_igst, 0), 2) as igst_delta,
  round(p.total_amount - coalesce(lines.line_total, 0), 2) as total_delta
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
  round(coalesce(tb.taxable_amount, 0) - coalesce(lines.taxable_amount, 0), 2) as taxable_delta,
  round(coalesce(tb.cgst_amount, 0) - coalesce(lines.cgst_amount, 0), 2) as cgst_delta,
  round(coalesce(tb.sgst_amount, 0) - coalesce(lines.sgst_amount, 0), 2) as sgst_delta,
  round(coalesce(tb.igst_amount, 0) - coalesce(lines.igst_amount, 0), 2) as igst_delta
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
  round(coalesce(tb.taxable_amount, 0) - coalesce(lines.taxable_amount, 0), 2) as taxable_delta,
  round(coalesce(tb.cgst_amount, 0) - coalesce(lines.cgst_amount, 0), 2) as cgst_delta,
  round(coalesce(tb.sgst_amount, 0) - coalesce(lines.sgst_amount, 0), 2) as sgst_delta,
  round(coalesce(tb.igst_amount, 0) - coalesce(lines.igst_amount, 0), 2) as igst_delta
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

commit;

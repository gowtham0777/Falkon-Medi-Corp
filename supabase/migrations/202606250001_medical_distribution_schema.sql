-- Medical Distribution ERP - Phase 2 database architecture
-- PostgreSQL + Supabase compatible. No frontend, auth UI, or client code.

begin;

create extension if not exists pgcrypto;
create extension if not exists citext;

create type app_user_status as enum ('invited', 'active', 'suspended', 'inactive');
create type company_user_role as enum ('owner', 'admin', 'manager', 'billing_operator', 'inventory_operator', 'accountant', 'viewer');
create type party_status as enum ('active', 'inactive', 'blocked');
create type product_status as enum ('active', 'inactive', 'discontinued');
create type batch_status as enum ('active', 'blocked', 'expired', 'recalled');
create type stock_movement_type as enum (
  'opening_stock',
  'purchase_in',
  'sales_out',
  'sales_return',
  'purchase_return',
  'adjustment_in',
  'adjustment_out'
);
create type purchase_status as enum ('draft', 'posted', 'cancelled');
create type invoice_status as enum ('draft', 'posted', 'cancelled');
create type payment_status as enum ('draft', 'posted', 'cancelled', 'failed');
create type payment_direction as enum ('inbound', 'outbound');
create type payment_mode as enum ('cash', 'bank_transfer', 'upi', 'cheque', 'card', 'adjustment');
create type ledger_entry_type as enum ('invoice', 'purchase', 'payment', 'return', 'adjustment', 'opening_balance');
create type ledger_party_type as enum ('customer', 'supplier');
create type document_type as enum ('sales_invoice', 'purchase', 'sales_return', 'purchase_return');
create type numbering_document_type as enum ('sales_invoice', 'purchase', 'sales_return', 'purchase_return', 'payment');

create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function prevent_delete()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Hard delete is not allowed for %. Use status/cancellation records instead.', tg_table_name;
end;
$$;

create table companies (
  id uuid primary key default gen_random_uuid(),
  legal_name text not null,
  trade_name text,
  gstin varchar(15) not null,
  state_code char(2) not null,
  pan varchar(10),
  drug_license_number text,
  registered_address text not null,
  phone text,
  email text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint companies_gstin_format_chk check (gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  constraint companies_state_code_chk check (state_code ~ '^[0-9]{2}$')
);

create table app_users (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique,
  full_name text not null,
  email citext not null unique,
  phone text,
  status app_user_status not null default 'invited',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table company_users (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  user_id uuid not null references app_users(id),
  role company_user_role not null,
  is_default_company boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, user_id)
);

create table product_categories (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  parent_id uuid references product_categories(id),
  name text not null,
  code text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, name),
  unique (company_id, code)
);

create table gst_rates (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  name text not null,
  rate_percent numeric(5,2) not null,
  cgst_percent numeric(5,2) not null,
  sgst_percent numeric(5,2) not null,
  igst_percent numeric(5,2) not null,
  effective_from date not null,
  effective_to date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint gst_rates_percent_chk check (
    rate_percent >= 0
    and cgst_percent >= 0
    and sgst_percent >= 0
    and igst_percent >= 0
    and round(cgst_percent + sgst_percent, 2) = rate_percent
    and igst_percent = rate_percent
  ),
  constraint gst_rates_effective_range_chk check (effective_to is null or effective_to >= effective_from),
  unique (company_id, rate_percent, effective_from)
);

create table products (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  category_id uuid references product_categories(id),
  default_gst_rate_id uuid not null references gst_rates(id),
  sku text not null,
  name text not null,
  manufacturer text,
  hsn_code text not null,
  unit text not null default 'strip',
  pack_size text,
  requires_batch boolean not null default true,
  status product_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_hsn_code_chk check (hsn_code ~ '^[0-9]{4,8}$'),
  constraint products_requires_batch_chk check (requires_batch = true),
  unique (company_id, sku),
  unique (company_id, name, manufacturer)
);

create table customers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  code text not null,
  name text not null,
  gstin varchar(15),
  state_code char(2) not null,
  drug_license_number text,
  billing_address text not null,
  shipping_address text,
  phone text,
  email text,
  credit_limit numeric(14,2) not null default 0,
  opening_balance numeric(14,2) not null default 0,
  status party_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_state_code_chk check (state_code ~ '^[0-9]{2}$'),
  constraint customers_credit_limit_chk check (credit_limit >= 0),
  unique (company_id, code),
  unique (company_id, gstin)
);

create table suppliers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  code text not null,
  name text not null,
  gstin varchar(15),
  state_code char(2) not null,
  drug_license_number text,
  address text not null,
  phone text,
  email text,
  opening_balance numeric(14,2) not null default 0,
  status party_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint suppliers_state_code_chk check (state_code ~ '^[0-9]{2}$'),
  unique (company_id, code),
  unique (company_id, gstin)
);

create table batches (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  product_id uuid not null references products(id),
  batch_number text not null,
  manufacturing_date date,
  expiry_date date not null,
  status batch_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint batches_expiry_chk check (manufacturing_date is null or expiry_date > manufacturing_date),
  unique (company_id, product_id, batch_number)
);

create table batch_prices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  batch_id uuid not null references batches(id),
  purchase_rate numeric(14,4) not null,
  sale_rate numeric(14,4) not null,
  mrp numeric(14,4) not null,
  effective_from timestamptz not null default now(),
  effective_to timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint batch_prices_amount_chk check (purchase_rate >= 0 and sale_rate >= 0 and mrp >= 0),
  constraint batch_prices_effective_range_chk check (effective_to is null or effective_to > effective_from),
  unique (company_id, batch_id, effective_from)
);

create table invoice_number_sequences (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  document_type numbering_document_type not null,
  financial_year text not null,
  prefix text not null,
  next_number bigint not null default 1,
  padding smallint not null default 5,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint invoice_number_sequences_fy_chk check (financial_year ~ '^[0-9]{4}-[0-9]{2}$'),
  constraint invoice_number_sequences_next_number_chk check (next_number > 0),
  constraint invoice_number_sequences_padding_chk check (padding between 1 and 12),
  unique (company_id, document_type, financial_year)
);

create table purchases (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  supplier_id uuid not null references suppliers(id),
  purchase_number text not null,
  supplier_invoice_number text not null,
  supplier_invoice_date date not null,
  financial_year text not null,
  status purchase_status not null default 'draft',
  subtotal_amount numeric(14,2) not null default 0,
  discount_amount numeric(14,2) not null default 0,
  taxable_amount numeric(14,2) not null default 0,
  cgst_amount numeric(14,2) not null default 0,
  sgst_amount numeric(14,2) not null default 0,
  igst_amount numeric(14,2) not null default 0,
  round_off_amount numeric(14,2) not null default 0,
  total_amount numeric(14,2) not null default 0,
  posted_at timestamptz,
  cancelled_at timestamptz,
  cancellation_reason text,
  created_by uuid references app_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint purchases_amount_chk check (
    subtotal_amount >= 0 and discount_amount >= 0 and taxable_amount >= 0
    and cgst_amount >= 0 and sgst_amount >= 0 and igst_amount >= 0 and total_amount >= 0
  ),
  unique (company_id, financial_year, purchase_number),
  unique (company_id, supplier_id, supplier_invoice_number)
);

create table purchase_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  purchase_id uuid not null references purchases(id),
  product_id uuid not null references products(id),
  batch_id uuid not null references batches(id),
  gst_rate_id uuid not null references gst_rates(id),
  line_number integer not null,
  quantity numeric(14,3) not null,
  free_quantity numeric(14,3) not null default 0,
  purchase_rate numeric(14,4) not null,
  discount_amount numeric(14,2) not null default 0,
  taxable_amount numeric(14,2) not null,
  cgst_amount numeric(14,2) not null default 0,
  sgst_amount numeric(14,2) not null default 0,
  igst_amount numeric(14,2) not null default 0,
  total_amount numeric(14,2) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint purchase_items_qty_chk check (quantity > 0 and free_quantity >= 0),
  constraint purchase_items_amount_chk check (
    purchase_rate >= 0 and discount_amount >= 0 and taxable_amount >= 0
    and cgst_amount >= 0 and sgst_amount >= 0 and igst_amount >= 0 and total_amount >= 0
  ),
  unique (purchase_id, line_number)
);

create table sales_invoices (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  customer_id uuid not null references customers(id),
  invoice_number text not null,
  invoice_date date not null default current_date,
  financial_year text not null,
  status invoice_status not null default 'draft',
  subtotal_amount numeric(14,2) not null default 0,
  discount_amount numeric(14,2) not null default 0,
  taxable_amount numeric(14,2) not null default 0,
  cgst_amount numeric(14,2) not null default 0,
  sgst_amount numeric(14,2) not null default 0,
  igst_amount numeric(14,2) not null default 0,
  round_off_amount numeric(14,2) not null default 0,
  total_amount numeric(14,2) not null default 0,
  posted_at timestamptz,
  cancelled_at timestamptz,
  cancellation_reason text,
  created_by uuid references app_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sales_invoices_amount_chk check (
    subtotal_amount >= 0 and discount_amount >= 0 and taxable_amount >= 0
    and cgst_amount >= 0 and sgst_amount >= 0 and igst_amount >= 0 and total_amount >= 0
  ),
  unique (company_id, financial_year, invoice_number)
);

create table sales_invoice_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  sales_invoice_id uuid not null references sales_invoices(id),
  product_id uuid not null references products(id),
  batch_id uuid not null references batches(id),
  gst_rate_id uuid not null references gst_rates(id),
  line_number integer not null,
  quantity numeric(14,3) not null,
  sale_rate numeric(14,4) not null,
  mrp numeric(14,4) not null,
  discount_amount numeric(14,2) not null default 0,
  taxable_amount numeric(14,2) not null,
  cgst_amount numeric(14,2) not null default 0,
  sgst_amount numeric(14,2) not null default 0,
  igst_amount numeric(14,2) not null default 0,
  total_amount numeric(14,2) not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint sales_invoice_items_qty_chk check (quantity > 0),
  constraint sales_invoice_items_amount_chk check (
    sale_rate >= 0 and mrp >= 0 and discount_amount >= 0 and taxable_amount >= 0
    and cgst_amount >= 0 and sgst_amount >= 0 and igst_amount >= 0 and total_amount >= 0
  ),
  unique (sales_invoice_id, line_number)
);

create table sales_invoice_tax_breakdowns (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  sales_invoice_id uuid not null references sales_invoices(id),
  gst_rate_id uuid not null references gst_rates(id),
  taxable_amount numeric(14,2) not null,
  cgst_amount numeric(14,2) not null default 0,
  sgst_amount numeric(14,2) not null default 0,
  igst_amount numeric(14,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (sales_invoice_id, gst_rate_id)
);

create table purchase_tax_breakdowns (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  purchase_id uuid not null references purchases(id),
  gst_rate_id uuid not null references gst_rates(id),
  taxable_amount numeric(14,2) not null,
  cgst_amount numeric(14,2) not null default 0,
  sgst_amount numeric(14,2) not null default 0,
  igst_amount numeric(14,2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (purchase_id, gst_rate_id)
);

create table stock_movements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  product_id uuid not null references products(id),
  batch_id uuid not null references batches(id),
  movement_type stock_movement_type not null,
  movement_date timestamptz not null default now(),
  quantity_delta numeric(14,3) not null,
  unit_cost numeric(14,4),
  source_document_type document_type,
  source_document_id uuid,
  source_document_item_id uuid,
  reason text,
  created_by uuid references app_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint stock_movements_qty_chk check (quantity_delta <> 0),
  constraint stock_movements_cost_chk check (unit_cost is null or unit_cost >= 0),
  constraint stock_movements_direction_chk check (
    (movement_type in ('opening_stock', 'purchase_in', 'sales_return', 'adjustment_in') and quantity_delta > 0)
    or (movement_type in ('sales_out', 'purchase_return', 'adjustment_out') and quantity_delta < 0)
  )
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  party_type ledger_party_type not null,
  customer_id uuid references customers(id),
  supplier_id uuid references suppliers(id),
  payment_number text not null,
  financial_year text not null,
  payment_date date not null default current_date,
  direction payment_direction not null,
  mode payment_mode not null,
  status payment_status not null default 'draft',
  amount numeric(14,2) not null,
  reference_number text,
  notes text,
  posted_at timestamptz,
  cancelled_at timestamptz,
  created_by uuid references app_users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payments_party_chk check (
    (party_type = 'customer' and customer_id is not null and supplier_id is null)
    or (party_type = 'supplier' and supplier_id is not null and customer_id is null)
  ),
  constraint payments_amount_chk check (amount > 0),
  unique (company_id, financial_year, payment_number)
);

create table customer_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  customer_id uuid not null references customers(id),
  entry_date date not null,
  entry_type ledger_entry_type not null,
  source_document_type document_type,
  source_document_id uuid,
  debit_amount numeric(14,2) not null default 0,
  credit_amount numeric(14,2) not null default 0,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customer_ledger_amount_chk check (
    debit_amount >= 0 and credit_amount >= 0 and (debit_amount > 0 or credit_amount > 0)
  )
);

create table supplier_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  supplier_id uuid not null references suppliers(id),
  entry_date date not null,
  entry_type ledger_entry_type not null,
  source_document_type document_type,
  source_document_id uuid,
  debit_amount numeric(14,2) not null default 0,
  credit_amount numeric(14,2) not null default 0,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint supplier_ledger_amount_chk check (
    debit_amount >= 0 and credit_amount >= 0 and (debit_amount > 0 or credit_amount > 0)
  )
);

create view current_inventory
with (security_invoker = true) as
select
  company_id,
  product_id,
  batch_id,
  sum(quantity_delta) as quantity_on_hand,
  max(movement_date) as last_movement_at
from stock_movements
group by company_id, product_id, batch_id;

create view fefo_available_batches
with (security_invoker = true) as
select
  ci.company_id,
  ci.product_id,
  ci.batch_id,
  b.batch_number,
  b.expiry_date,
  ci.quantity_on_hand
from current_inventory ci
join batches b on b.id = ci.batch_id
where ci.quantity_on_hand > 0
  and b.status = 'active'
  and b.expiry_date >= current_date
order by b.expiry_date asc, b.batch_number asc;

alter table product_categories add constraint product_categories_id_company_unique unique (id, company_id);
alter table gst_rates add constraint gst_rates_id_company_unique unique (id, company_id);
alter table products add constraint products_id_company_unique unique (id, company_id);
alter table customers add constraint customers_id_company_unique unique (id, company_id);
alter table suppliers add constraint suppliers_id_company_unique unique (id, company_id);
alter table batches add constraint batches_id_company_unique unique (id, company_id);
alter table purchases add constraint purchases_id_company_unique unique (id, company_id);
alter table purchase_items add constraint purchase_items_id_company_unique unique (id, company_id);
alter table sales_invoices add constraint sales_invoices_id_company_unique unique (id, company_id);
alter table sales_invoice_items add constraint sales_invoice_items_id_company_unique unique (id, company_id);
alter table payments add constraint payments_id_company_unique unique (id, company_id);

alter table product_categories
  add constraint product_categories_parent_company_fk
  foreign key (parent_id, company_id) references product_categories(id, company_id);

alter table products
  add constraint products_category_company_fk
  foreign key (category_id, company_id) references product_categories(id, company_id),
  add constraint products_gst_rate_company_fk
  foreign key (default_gst_rate_id, company_id) references gst_rates(id, company_id);

alter table batches
  add constraint batches_product_company_fk
  foreign key (product_id, company_id) references products(id, company_id);

alter table batch_prices
  add constraint batch_prices_batch_company_fk
  foreign key (batch_id, company_id) references batches(id, company_id);

alter table purchases
  add constraint purchases_supplier_company_fk
  foreign key (supplier_id, company_id) references suppliers(id, company_id);

alter table purchase_items
  add constraint purchase_items_purchase_company_fk
  foreign key (purchase_id, company_id) references purchases(id, company_id),
  add constraint purchase_items_product_company_fk
  foreign key (product_id, company_id) references products(id, company_id),
  add constraint purchase_items_batch_company_fk
  foreign key (batch_id, company_id) references batches(id, company_id),
  add constraint purchase_items_gst_rate_company_fk
  foreign key (gst_rate_id, company_id) references gst_rates(id, company_id);

alter table sales_invoices
  add constraint sales_invoices_customer_company_fk
  foreign key (customer_id, company_id) references customers(id, company_id);

alter table sales_invoice_items
  add constraint sales_invoice_items_invoice_company_fk
  foreign key (sales_invoice_id, company_id) references sales_invoices(id, company_id),
  add constraint sales_invoice_items_product_company_fk
  foreign key (product_id, company_id) references products(id, company_id),
  add constraint sales_invoice_items_batch_company_fk
  foreign key (batch_id, company_id) references batches(id, company_id),
  add constraint sales_invoice_items_gst_rate_company_fk
  foreign key (gst_rate_id, company_id) references gst_rates(id, company_id);

alter table sales_invoice_tax_breakdowns
  add constraint sales_tax_invoice_company_fk
  foreign key (sales_invoice_id, company_id) references sales_invoices(id, company_id),
  add constraint sales_tax_gst_rate_company_fk
  foreign key (gst_rate_id, company_id) references gst_rates(id, company_id);

alter table purchase_tax_breakdowns
  add constraint purchase_tax_purchase_company_fk
  foreign key (purchase_id, company_id) references purchases(id, company_id),
  add constraint purchase_tax_gst_rate_company_fk
  foreign key (gst_rate_id, company_id) references gst_rates(id, company_id);

alter table stock_movements
  add constraint stock_movements_product_company_fk
  foreign key (product_id, company_id) references products(id, company_id),
  add constraint stock_movements_batch_company_fk
  foreign key (batch_id, company_id) references batches(id, company_id);

alter table payments
  add constraint payments_customer_company_fk
  foreign key (customer_id, company_id) references customers(id, company_id),
  add constraint payments_supplier_company_fk
  foreign key (supplier_id, company_id) references suppliers(id, company_id);

alter table customer_ledger_entries
  add constraint customer_ledger_customer_company_fk
  foreign key (customer_id, company_id) references customers(id, company_id);

alter table supplier_ledger_entries
  add constraint supplier_ledger_supplier_company_fk
  foreign key (supplier_id, company_id) references suppliers(id, company_id);

create or replace function can_access_company(target_company_id uuid)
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
  );
$$;

create or replace function next_document_number(
  target_company_id uuid,
  target_document_type numbering_document_type,
  target_financial_year text
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  sequence_row invoice_number_sequences%rowtype;
  generated_number text;
begin
  select *
  into sequence_row
  from invoice_number_sequences
  where company_id = target_company_id
    and document_type = target_document_type
    and financial_year = target_financial_year
  for update;

  if not found then
    raise exception 'Missing document sequence for company %, type %, FY %',
      target_company_id, target_document_type, target_financial_year;
  end if;

  generated_number := sequence_row.prefix || lpad(sequence_row.next_number::text, sequence_row.padding, '0');

  update invoice_number_sequences
  set next_number = next_number + 1
  where id = sequence_row.id;

  return generated_number;
end;
$$;

create or replace function assert_stock_movement_integrity()
returns trigger
language plpgsql
as $$
declare
  existing_stock numeric(14,3);
  batch_company uuid;
  batch_product uuid;
begin
  select company_id, product_id
  into batch_company, batch_product
  from batches
  where id = new.batch_id;

  if batch_company is distinct from new.company_id or batch_product is distinct from new.product_id then
    raise exception 'Batch must belong to the same company and product as the stock movement.';
  end if;

  if new.quantity_delta < 0 then
    select coalesce(sum(quantity_delta), 0)
    into existing_stock
    from stock_movements
    where company_id = new.company_id
      and product_id = new.product_id
      and batch_id = new.batch_id;

    if existing_stock + new.quantity_delta < 0 then
      raise exception 'Insufficient stock for batch %. Available %, requested %',
        new.batch_id, existing_stock, abs(new.quantity_delta);
    end if;
  end if;

  return new;
end;
$$;

create or replace function assert_line_item_batch_integrity()
returns trigger
language plpgsql
as $$
declare
  batch_company uuid;
  batch_product uuid;
begin
  select company_id, product_id
  into batch_company, batch_product
  from batches
  where id = new.batch_id;

  if batch_company is distinct from new.company_id or batch_product is distinct from new.product_id then
    raise exception 'Line item batch must belong to the selected product and company.';
  end if;

  return new;
end;
$$;

create or replace function prevent_financial_delete()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Financial records are immutable for audit. Use cancellation/status records instead.';
end;
$$;

create trigger companies_set_updated_at before update on companies for each row execute function set_updated_at();
create trigger app_users_set_updated_at before update on app_users for each row execute function set_updated_at();
create trigger company_users_set_updated_at before update on company_users for each row execute function set_updated_at();
create trigger product_categories_set_updated_at before update on product_categories for each row execute function set_updated_at();
create trigger gst_rates_set_updated_at before update on gst_rates for each row execute function set_updated_at();
create trigger products_set_updated_at before update on products for each row execute function set_updated_at();
create trigger customers_set_updated_at before update on customers for each row execute function set_updated_at();
create trigger suppliers_set_updated_at before update on suppliers for each row execute function set_updated_at();
create trigger batches_set_updated_at before update on batches for each row execute function set_updated_at();
create trigger batch_prices_set_updated_at before update on batch_prices for each row execute function set_updated_at();
create trigger invoice_number_sequences_set_updated_at before update on invoice_number_sequences for each row execute function set_updated_at();
create trigger purchases_set_updated_at before update on purchases for each row execute function set_updated_at();
create trigger purchase_items_set_updated_at before update on purchase_items for each row execute function set_updated_at();
create trigger sales_invoices_set_updated_at before update on sales_invoices for each row execute function set_updated_at();
create trigger sales_invoice_items_set_updated_at before update on sales_invoice_items for each row execute function set_updated_at();
create trigger sales_invoice_tax_breakdowns_set_updated_at before update on sales_invoice_tax_breakdowns for each row execute function set_updated_at();
create trigger purchase_tax_breakdowns_set_updated_at before update on purchase_tax_breakdowns for each row execute function set_updated_at();
create trigger stock_movements_set_updated_at before update on stock_movements for each row execute function set_updated_at();
create trigger payments_set_updated_at before update on payments for each row execute function set_updated_at();
create trigger customer_ledger_entries_set_updated_at before update on customer_ledger_entries for each row execute function set_updated_at();
create trigger supplier_ledger_entries_set_updated_at before update on supplier_ledger_entries for each row execute function set_updated_at();

create trigger stock_movements_assert_integrity before insert on stock_movements for each row execute function assert_stock_movement_integrity();
create trigger purchase_items_assert_batch before insert or update on purchase_items for each row execute function assert_line_item_batch_integrity();
create trigger sales_invoice_items_assert_batch before insert or update on sales_invoice_items for each row execute function assert_line_item_batch_integrity();

create trigger purchases_prevent_delete before delete on purchases for each row execute function prevent_financial_delete();
create trigger purchase_items_prevent_delete before delete on purchase_items for each row execute function prevent_financial_delete();
create trigger sales_invoices_prevent_delete before delete on sales_invoices for each row execute function prevent_financial_delete();
create trigger sales_invoice_items_prevent_delete before delete on sales_invoice_items for each row execute function prevent_financial_delete();
create trigger stock_movements_prevent_delete before delete on stock_movements for each row execute function prevent_financial_delete();
create trigger payments_prevent_delete before delete on payments for each row execute function prevent_financial_delete();
create trigger customer_ledger_prevent_delete before delete on customer_ledger_entries for each row execute function prevent_financial_delete();
create trigger supplier_ledger_prevent_delete before delete on supplier_ledger_entries for each row execute function prevent_financial_delete();

create index company_users_user_id_idx on company_users(user_id);
create index company_users_company_role_idx on company_users(company_id, role);
create index product_categories_company_parent_idx on product_categories(company_id, parent_id);
create index products_company_name_idx on products(company_id, name);
create index products_company_hsn_idx on products(company_id, hsn_code);
create index customers_company_name_idx on customers(company_id, name);
create index customers_company_status_idx on customers(company_id, status);
create index suppliers_company_name_idx on suppliers(company_id, name);
create index suppliers_company_status_idx on suppliers(company_id, status);
create index batches_company_product_expiry_idx on batches(company_id, product_id, expiry_date, status);
create index batches_company_batch_number_idx on batches(company_id, batch_number);
create index batch_prices_batch_effective_idx on batch_prices(batch_id, effective_from desc);
create index purchases_company_supplier_date_idx on purchases(company_id, supplier_id, supplier_invoice_date desc);
create index purchases_company_status_idx on purchases(company_id, status);
create index purchase_items_purchase_idx on purchase_items(purchase_id);
create index purchase_items_batch_idx on purchase_items(company_id, batch_id);
create index sales_invoices_company_customer_date_idx on sales_invoices(company_id, customer_id, invoice_date desc);
create index sales_invoices_company_status_idx on sales_invoices(company_id, status);
create index sales_invoice_items_invoice_idx on sales_invoice_items(sales_invoice_id);
create index sales_invoice_items_batch_idx on sales_invoice_items(company_id, batch_id);
create index stock_movements_company_product_batch_idx on stock_movements(company_id, product_id, batch_id);
create index stock_movements_company_date_idx on stock_movements(company_id, movement_date desc);
create index stock_movements_source_idx on stock_movements(source_document_type, source_document_id);
create index stock_movements_fefo_idx on stock_movements(company_id, product_id, batch_id, movement_date);
create index payments_company_party_idx on payments(company_id, party_type, customer_id, supplier_id);
create index payments_company_status_date_idx on payments(company_id, status, payment_date desc);
create index customer_ledger_company_customer_date_idx on customer_ledger_entries(company_id, customer_id, entry_date desc);
create index supplier_ledger_company_supplier_date_idx on supplier_ledger_entries(company_id, supplier_id, entry_date desc);
create index sales_tax_invoice_idx on sales_invoice_tax_breakdowns(sales_invoice_id);
create index purchase_tax_purchase_idx on purchase_tax_breakdowns(purchase_id);

alter table companies enable row level security;
alter table app_users enable row level security;
alter table company_users enable row level security;
alter table product_categories enable row level security;
alter table gst_rates enable row level security;
alter table products enable row level security;
alter table customers enable row level security;
alter table suppliers enable row level security;
alter table batches enable row level security;
alter table batch_prices enable row level security;
alter table invoice_number_sequences enable row level security;
alter table purchases enable row level security;
alter table purchase_items enable row level security;
alter table sales_invoices enable row level security;
alter table sales_invoice_items enable row level security;
alter table sales_invoice_tax_breakdowns enable row level security;
alter table purchase_tax_breakdowns enable row level security;
alter table stock_movements enable row level security;
alter table payments enable row level security;
alter table customer_ledger_entries enable row level security;
alter table supplier_ledger_entries enable row level security;

create policy companies_member_select on companies for select using (can_access_company(id));
create policy app_users_self_select on app_users for select using (auth_user_id = auth.uid());
create policy company_users_member_select on company_users for select using (can_access_company(company_id));

create policy product_categories_company_select on product_categories for select using (can_access_company(company_id));
create policy gst_rates_company_select on gst_rates for select using (can_access_company(company_id));
create policy products_company_select on products for select using (can_access_company(company_id));
create policy customers_company_select on customers for select using (can_access_company(company_id));
create policy suppliers_company_select on suppliers for select using (can_access_company(company_id));
create policy batches_company_select on batches for select using (can_access_company(company_id));
create policy batch_prices_company_select on batch_prices for select using (can_access_company(company_id));
create policy invoice_sequences_company_select on invoice_number_sequences for select using (can_access_company(company_id));
create policy purchases_company_select on purchases for select using (can_access_company(company_id));
create policy purchase_items_company_select on purchase_items for select using (can_access_company(company_id));
create policy sales_invoices_company_select on sales_invoices for select using (can_access_company(company_id));
create policy sales_invoice_items_company_select on sales_invoice_items for select using (can_access_company(company_id));
create policy sales_tax_company_select on sales_invoice_tax_breakdowns for select using (can_access_company(company_id));
create policy purchase_tax_company_select on purchase_tax_breakdowns for select using (can_access_company(company_id));
create policy stock_movements_company_select on stock_movements for select using (can_access_company(company_id));
create policy payments_company_select on payments for select using (can_access_company(company_id));
create policy customer_ledger_company_select on customer_ledger_entries for select using (can_access_company(company_id));
create policy supplier_ledger_company_select on supplier_ledger_entries for select using (can_access_company(company_id));

create policy product_categories_company_write on product_categories for all using (can_access_company(company_id)) with check (can_access_company(company_id));
create policy gst_rates_company_write on gst_rates for all using (can_access_company(company_id)) with check (can_access_company(company_id));
create policy products_company_write on products for all using (can_access_company(company_id)) with check (can_access_company(company_id));
create policy customers_company_write on customers for all using (can_access_company(company_id)) with check (can_access_company(company_id));
create policy suppliers_company_write on suppliers for all using (can_access_company(company_id)) with check (can_access_company(company_id));
create policy batches_company_write on batches for all using (can_access_company(company_id)) with check (can_access_company(company_id));
create policy batch_prices_company_write on batch_prices for all using (can_access_company(company_id)) with check (can_access_company(company_id));
create policy invoice_sequences_company_write on invoice_number_sequences for all using (can_access_company(company_id)) with check (can_access_company(company_id));
create policy purchases_company_write on purchases for all using (can_access_company(company_id)) with check (can_access_company(company_id));
create policy purchase_items_company_write on purchase_items for all using (can_access_company(company_id)) with check (can_access_company(company_id));
create policy sales_invoices_company_write on sales_invoices for all using (can_access_company(company_id)) with check (can_access_company(company_id));
create policy sales_invoice_items_company_write on sales_invoice_items for all using (can_access_company(company_id)) with check (can_access_company(company_id));
create policy sales_tax_company_write on sales_invoice_tax_breakdowns for all using (can_access_company(company_id)) with check (can_access_company(company_id));
create policy purchase_tax_company_write on purchase_tax_breakdowns for all using (can_access_company(company_id)) with check (can_access_company(company_id));
create policy stock_movements_company_write on stock_movements for all using (can_access_company(company_id)) with check (can_access_company(company_id));
create policy payments_company_write on payments for all using (can_access_company(company_id)) with check (can_access_company(company_id));
create policy customer_ledger_company_write on customer_ledger_entries for all using (can_access_company(company_id)) with check (can_access_company(company_id));
create policy supplier_ledger_company_write on supplier_ledger_entries for all using (can_access_company(company_id)) with check (can_access_company(company_id));

commit;

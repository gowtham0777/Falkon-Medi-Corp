-- Phase 2 normalization completion.
-- Adds first-class manufacturers, financial years, and invoice settings.
-- After this migration, product manufacturer data is normalized by FK.

begin;

create table manufacturers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  name text not null,
  code text,
  gstin varchar(15),
  drug_license_number text,
  address text,
  phone text,
  email text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint manufacturers_gstin_format_chk check (
    gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'
  ),
  unique (company_id, name),
  unique (company_id, code)
);

insert into manufacturers (company_id, name)
select distinct company_id, manufacturer
from products
where manufacturer is not null and btrim(manufacturer) <> ''
on conflict (company_id, name) do nothing;

alter table manufacturers
  add constraint manufacturers_id_company_unique unique (id, company_id);

alter table products
  add column manufacturer_id uuid;

update products p
set manufacturer_id = m.id
from manufacturers m
where m.company_id = p.company_id
  and m.name = p.manufacturer;

alter table products
  add constraint products_manufacturer_company_fk
  foreign key (manufacturer_id, company_id) references manufacturers(id, company_id);

alter table products
  drop constraint if exists products_company_id_name_manufacturer_key,
  add constraint products_company_name_manufacturer_unique unique (company_id, name, manufacturer_id);

alter table products
  drop column manufacturer;

create table financial_years (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  year_code text not null,
  starts_on date not null,
  ends_on date not null,
  is_current boolean not null default false,
  is_closed boolean not null default false,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint financial_years_code_chk check (year_code ~ '^[0-9]{4}-[0-9]{2}$'),
  constraint financial_years_range_chk check (ends_on > starts_on),
  constraint financial_years_closed_chk check (
    (is_closed = false and closed_at is null)
    or (is_closed = true and closed_at is not null)
  ),
  unique (company_id, year_code),
  unique (company_id, starts_on),
  unique (company_id, ends_on)
);

create unique index financial_years_one_current_idx
  on financial_years(company_id)
  where is_current = true;

insert into financial_years (company_id, year_code, starts_on, ends_on, is_current)
select
  company_id,
  financial_year,
  make_date(split_part(financial_year, '-', 1)::int, 4, 1),
  make_date(split_part(financial_year, '-', 1)::int + 1, 3, 31),
  financial_year = max(financial_year) over (partition by company_id)
from (
  select distinct company_id, financial_year
  from invoice_number_sequences
) distinct_years
on conflict (company_id, year_code) do nothing;

create table invoice_settings (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id),
  document_type numbering_document_type not null,
  default_prefix text not null,
  default_padding smallint not null default 5,
  reset_frequency text not null default 'financial_year',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint invoice_settings_padding_chk check (default_padding between 1 and 12),
  constraint invoice_settings_reset_frequency_chk check (reset_frequency in ('financial_year', 'never')),
  unique (company_id, document_type)
);

insert into invoice_settings (company_id, document_type, default_prefix, default_padding)
select distinct on (company_id, document_type)
  company_id,
  document_type,
  prefix,
  padding
from invoice_number_sequences
order by company_id, document_type, financial_year desc
on conflict (company_id, document_type) do nothing;

alter table invoice_number_sequences
  add constraint invoice_number_sequences_financial_year_fk
  foreign key (company_id, financial_year) references financial_years(company_id, year_code),
  add constraint invoice_number_sequences_settings_fk
  foreign key (company_id, document_type) references invoice_settings(company_id, document_type);

alter table purchases
  add constraint purchases_financial_year_fk
  foreign key (company_id, financial_year) references financial_years(company_id, year_code);

alter table sales_invoices
  add constraint sales_invoices_financial_year_fk
  foreign key (company_id, financial_year) references financial_years(company_id, year_code);

alter table payments
  add constraint payments_financial_year_fk
  foreign key (company_id, financial_year) references financial_years(company_id, year_code);

create trigger manufacturers_set_updated_at before update on manufacturers for each row execute function set_updated_at();
create trigger financial_years_set_updated_at before update on financial_years for each row execute function set_updated_at();
create trigger invoice_settings_set_updated_at before update on invoice_settings for each row execute function set_updated_at();

create trigger manufacturers_prevent_delete before delete on manufacturers for each row execute function prevent_delete();
create trigger financial_years_prevent_delete before delete on financial_years for each row execute function prevent_delete();

create index manufacturers_company_name_idx on manufacturers(company_id, name);
create index products_company_manufacturer_idx on products(company_id, manufacturer_id);
create index financial_years_company_dates_idx on financial_years(company_id, starts_on, ends_on);
create index invoice_settings_company_type_idx on invoice_settings(company_id, document_type);

alter table manufacturers enable row level security;
alter table financial_years enable row level security;
alter table invoice_settings enable row level security;

create policy manufacturers_company_select on manufacturers for select using (can_access_company(company_id));
create policy manufacturers_company_write on manufacturers for all using (can_access_company(company_id)) with check (can_access_company(company_id));

create policy financial_years_company_select on financial_years for select using (can_access_company(company_id));
create policy financial_years_company_write on financial_years for all using (can_access_company(company_id)) with check (can_access_company(company_id));

create policy invoice_settings_company_select on invoice_settings for select using (can_access_company(company_id));
create policy invoice_settings_company_write on invoice_settings for all using (can_access_company(company_id)) with check (can_access_company(company_id));

drop view if exists product_catalog;
create view product_catalog
with (security_invoker = true) as
select
  p.id,
  p.company_id,
  p.category_id,
  pc.name as category_name,
  p.manufacturer_id,
  m.name as manufacturer_name,
  p.default_gst_rate_id,
  gr.rate_percent as gst_percent,
  p.sku,
  p.name,
  p.hsn_code,
  p.unit,
  p.pack_size,
  p.requires_batch,
  p.status,
  p.created_at,
  p.updated_at
from products p
left join product_categories pc on pc.id = p.category_id and pc.company_id = p.company_id
left join manufacturers m on m.id = p.manufacturer_id and m.company_id = p.company_id
join gst_rates gr on gr.id = p.default_gst_rate_id and gr.company_id = p.company_id;

commit;

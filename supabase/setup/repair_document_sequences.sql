-- One-time repair for missing document numbering sequences in the hosted TEST company.
-- Safe to rerun: inserts only missing rows and never resets existing counters.

begin;

do $$
declare
  v_company_id uuid;
begin
  select id
  into v_company_id
  from companies
  where gstin = '33ABCDE1234F1Z5';

  if v_company_id is null then
    raise exception 'TEST company with GSTIN 33ABCDE1234F1Z5 was not found.';
  end if;

  if not exists (
    select 1
    from financial_years
    where company_id = v_company_id
      and year_code = '2026-27'
  ) then
    raise exception 'Financial year 2026-27 does not exist for TEST company %.', v_company_id;
  end if;

  insert into invoice_number_sequences (
    company_id,
    document_type,
    financial_year,
    prefix,
    next_number,
    padding
  )
  select
    v_company_id,
    doc.document_type,
    '2026-27',
    settings.default_prefix,
    1::bigint,
    settings.default_padding
  from (
    values
      ('sales_invoice'::numbering_document_type),
      ('purchase'::numbering_document_type),
      ('sales_return'::numbering_document_type),
      ('purchase_return'::numbering_document_type),
      ('payment'::numbering_document_type)
  ) as doc(document_type)
  join invoice_settings settings
    on settings.company_id = v_company_id
   and settings.document_type = doc.document_type
  where not exists (
    select 1
    from invoice_number_sequences seq
    where seq.company_id = v_company_id
      and seq.document_type = doc.document_type
      and seq.financial_year = '2026-27'
  )
  on conflict (company_id, document_type, financial_year) do nothing;

  raise notice 'Sequence rows for TEST company % and FY 2026-27:', v_company_id;
  raise notice '%', (
    select json_agg(row_to_json(seq) order by seq.document_type)
    from invoice_number_sequences seq
    where seq.company_id = v_company_id
      and seq.financial_year = '2026-27'
  );
end $$;

commit;

select
  company_id,
  document_type,
  financial_year,
  prefix,
  next_number,
  padding,
  created_at,
  updated_at
from invoice_number_sequences
where company_id = (
  select id
  from companies
  where gstin = '33ABCDE1234F1Z5'
)
  and financial_year = '2026-27'
order by document_type;

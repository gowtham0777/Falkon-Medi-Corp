-- One-time initial admin setup for a hosted Supabase project.
-- Replace every <<PLACEHOLDER>> value before running this script in Supabase SQL Editor.
-- This script does not create Auth users, passwords, service-role credentials,
-- customers, suppliers, products, batches, or opening stock.

begin;

do $$
declare
  -- REQUIRED PLACEHOLDERS
  v_auth_user_uuid_text text := '5928ccf3-afa6-4a9d-a956-3df748386822';
  v_admin_email text := 'gowtham26aditya@gmail.com';
  v_company_legal_name text := 'TEST RK Pharma Private Limited';
  v_company_trade_name text := 'TEST RK Pharma';
  v_company_gstin text := '33ABCDE1234F1Z5';
  v_company_state_code text := '33';
  v_company_address text := 'Test Address, Chennai, Tamil Nadu';
  v_financial_year_code text := '2026-27';
  v_financial_year_start_date_text text := '2026-04-01';
  v_financial_year_end_date_text text := '2027-03-31';

  v_auth_user_uuid uuid;
  v_auth_email text;
  v_company_id uuid;
  v_app_user_id uuid;
  v_existing_auth_user_id uuid;
  v_company_match_count integer;
  v_current_financial_year text;
  v_financial_year_start_date date;
  v_financial_year_end_date date;
begin
  -- Reject unreplaced or blank placeholders.
  if v_auth_user_uuid_text ~ '^<<.*>>$'
    or v_admin_email ~ '^<<.*>>$'
    or v_company_legal_name ~ '^<<.*>>$'
    or v_company_trade_name ~ '^<<.*>>$'
    or v_company_gstin ~ '^<<.*>>$'
    or v_company_state_code ~ '^<<.*>>$'
    or v_company_address ~ '^<<.*>>$'
    or v_financial_year_code ~ '^<<.*>>$'
    or v_financial_year_start_date_text ~ '^<<.*>>$'
    or v_financial_year_end_date_text ~ '^<<.*>>$'
  then
    raise exception 'Replace all <<PLACEHOLDER>> values before running this setup script.';
  end if;

  if btrim(v_auth_user_uuid_text) = ''
    or btrim(v_admin_email) = ''
    or btrim(v_company_legal_name) = ''
    or btrim(v_company_gstin) = ''
    or btrim(v_company_state_code) = ''
    or btrim(v_company_address) = ''
    or btrim(v_financial_year_code) = ''
    or btrim(v_financial_year_start_date_text) = ''
    or btrim(v_financial_year_end_date_text) = ''
  then
    raise exception 'Required setup placeholders cannot be blank.';
  end if;

  if v_auth_user_uuid_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception 'AUTH_USER_UUID must be a valid UUID copied from auth.users.id.';
  end if;

  if v_admin_email !~* '^[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,}$' then
    raise exception 'ADMIN_EMAIL must be a valid email address.';
  end if;

  if v_company_gstin !~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$' then
    raise exception 'COMPANY_GSTIN must be a valid 15-character GSTIN.';
  end if;

  if v_company_state_code !~ '^[0-9]{2}$' then
    raise exception 'COMPANY_STATE_CODE must be a two-digit GST state code.';
  end if;

  if left(v_company_gstin, 2) <> v_company_state_code then
    raise exception 'COMPANY_STATE_CODE must match the first two digits of COMPANY_GSTIN.';
  end if;

  if v_financial_year_code !~ '^[0-9]{4}-[0-9]{2}$' then
    raise exception 'FINANCIAL_YEAR_CODE must use YYYY-YY format, for example 2026-27.';
  end if;

  if v_financial_year_start_date_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    or v_financial_year_end_date_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  then
    raise exception 'Financial year dates must use YYYY-MM-DD format.';
  end if;

  v_auth_user_uuid := v_auth_user_uuid_text::uuid;
  v_financial_year_start_date := v_financial_year_start_date_text::date;
  v_financial_year_end_date := v_financial_year_end_date_text::date;

  if v_financial_year_end_date <= v_financial_year_start_date then
    raise exception 'FINANCIAL_YEAR_END_DATE must be after FINANCIAL_YEAR_START_DATE.';
  end if;

  -- Verify the Supabase Auth user exists before creating public app records.
  select email
  into v_auth_email
  from auth.users
  where id = v_auth_user_uuid;

  if not found then
    raise exception 'No Auth user exists for AUTH_USER_UUID %. Create the user in Supabase Auth first.', v_auth_user_uuid;
  end if;

  if v_auth_email is null or lower(v_auth_email) <> lower(v_admin_email) then
    raise exception 'ADMIN_EMAIL (%) does not match auth.users.email (%) for AUTH_USER_UUID %.',
      v_admin_email, v_auth_email, v_auth_user_uuid;
  end if;

  perform pg_advisory_xact_lock(hashtext('initial_admin_setup:' || v_company_gstin));

  -- 1. Create or link one active company. GSTIN is treated as the natural setup key.
  select count(*)
  into v_company_match_count
  from companies
  where gstin = v_company_gstin;

  if v_company_match_count > 1 then
    raise exception 'Multiple companies already use GSTIN %. Resolve duplicates before rerunning setup.', v_company_gstin;
  end if;

  select id
  into v_company_id
  from companies
  where gstin = v_company_gstin;

  if v_company_id is null then
    insert into companies (
      legal_name,
      trade_name,
      gstin,
      state_code,
      registered_address,
      is_active
    ) values (
      v_company_legal_name,
      nullif(v_company_trade_name, ''),
      v_company_gstin,
      v_company_state_code,
      v_company_address,
      true
    )
    returning id into v_company_id;
  else
    update companies
    set legal_name = v_company_legal_name,
        trade_name = nullif(v_company_trade_name, ''),
        state_code = v_company_state_code,
        registered_address = v_company_address,
        is_active = true
    where id = v_company_id;
  end if;

  -- 2. Create or link one active app_users row through auth_user_id.
  select id
  into v_app_user_id
  from app_users
  where auth_user_id = v_auth_user_uuid;

  if v_app_user_id is not null then
    if exists (
      select 1
      from app_users
      where lower(email::text) = lower(v_admin_email)
        and id <> v_app_user_id
    ) then
      raise exception 'ADMIN_EMAIL % is already used by another app_users row.', v_admin_email;
    end if;

    update app_users
    set full_name = 'Initial Admin',
        email = v_admin_email,
        status = 'active'
    where id = v_app_user_id;
  else
    select id, auth_user_id
    into v_app_user_id, v_existing_auth_user_id
    from app_users
    where lower(email::text) = lower(v_admin_email);

    if v_app_user_id is not null and v_existing_auth_user_id is not null and v_existing_auth_user_id <> v_auth_user_uuid then
      raise exception 'ADMIN_EMAIL % is linked to a different auth_user_id (%).', v_admin_email, v_existing_auth_user_id;
    end if;

    if v_app_user_id is null then
      insert into app_users (
        auth_user_id,
        full_name,
        email,
        status
      ) values (
        v_auth_user_uuid,
        'Initial Admin',
        v_admin_email,
        'active'
      )
      returning id into v_app_user_id;
    else
      update app_users
      set auth_user_id = v_auth_user_uuid,
          full_name = 'Initial Admin',
          status = 'active'
      where id = v_app_user_id;
    end if;
  end if;

  -- 3-5. Create or update the owner membership and make this the default company.
  update company_users
  set is_default_company = false
  where user_id = v_app_user_id
    and company_id <> v_company_id
    and is_default_company = true;

  insert into company_users (
    company_id,
    user_id,
    role,
    is_default_company
  ) values (
    v_company_id,
    v_app_user_id,
    'owner',
    true
  )
  on conflict (company_id, user_id) do update
  set role = 'owner',
      is_default_company = true;

  -- 6. Create or link one current and open financial year.
  select year_code
  into v_current_financial_year
  from financial_years
  where company_id = v_company_id
    and is_current = true
    and year_code <> v_financial_year_code;

  if v_current_financial_year is not null then
    raise exception 'Company already has a different current financial year (%). Close or change it before setup.', v_current_financial_year;
  end if;

  insert into financial_years (
    company_id,
    year_code,
    starts_on,
    ends_on,
    is_current,
    is_closed,
    closed_at
  ) values (
    v_company_id,
    v_financial_year_code,
    v_financial_year_start_date,
    v_financial_year_end_date,
    true,
    false,
    null
  )
  on conflict (company_id, year_code) do update
  set starts_on = excluded.starts_on,
      ends_on = excluded.ends_on,
      is_current = true,
      is_closed = false,
      closed_at = null;

  -- 7. Create invoice settings for all supported numbering document types.
  insert into invoice_settings (
    company_id,
    document_type,
    default_prefix,
    default_padding,
    reset_frequency,
    is_active
  ) values
    (v_company_id, 'sales_invoice', 'INV/' || v_financial_year_code || '/', 5, 'financial_year', true),
    (v_company_id, 'purchase', 'PUR/' || v_financial_year_code || '/', 5, 'financial_year', true),
    (v_company_id, 'sales_return', 'SR/' || v_financial_year_code || '/', 5, 'financial_year', true),
    (v_company_id, 'purchase_return', 'PR/' || v_financial_year_code || '/', 5, 'financial_year', true),
    (v_company_id, 'payment', 'PAY/' || v_financial_year_code || '/', 5, 'financial_year', true)
  on conflict (company_id, document_type) do update
  set default_prefix = excluded.default_prefix,
      default_padding = excluded.default_padding,
      reset_frequency = excluded.reset_frequency,
      is_active = true;

  -- 8. Create document numbering sequences for the current financial year.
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
    v_financial_year_code,
    settings.default_prefix,
    1,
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
  on conflict (company_id, document_type, financial_year) do nothing;

  -- 9. Create common active GST rates.
  insert into gst_rates (
    company_id,
    name,
    rate_percent,
    cgst_percent,
    sgst_percent,
    igst_percent,
    effective_from,
    effective_to,
    is_active
  ) values
    (v_company_id, 'GST 0%', 0.00, 0.00, 0.00, 0.00, '2017-07-01', null, true),
    (v_company_id, 'GST 5%', 5.00, 2.50, 2.50, 5.00, '2017-07-01', null, true),
    (v_company_id, 'GST 12%', 12.00, 6.00, 6.00, 12.00, '2017-07-01', null, true),
    (v_company_id, 'GST 18%', 18.00, 9.00, 9.00, 18.00, '2017-07-01', null, true),
    (v_company_id, 'GST 28%', 28.00, 14.00, 14.00, 28.00, '2017-07-01', null, true)
  on conflict (company_id, rate_percent, effective_from) do update
  set name = excluded.name,
      cgst_percent = excluded.cgst_percent,
      sgst_percent = excluded.sgst_percent,
      igst_percent = excluded.igst_percent,
      effective_to = null,
      is_active = true;
end $$;

commit;

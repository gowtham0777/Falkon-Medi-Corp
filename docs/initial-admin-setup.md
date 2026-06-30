# Initial Admin Setup

Use `supabase/setup/initial_admin_setup.sql` once after the hosted Supabase project has the migrations applied and the first Auth user has been created.

The script creates or links only the initial company, app user, membership, current financial year, invoice settings, and GST rates. It does not create customers, suppliers, products, batches, opening stock, passwords, or service-role credentials.

## 1. Copy The Auth User UUID

1. Open the hosted Supabase project.
2. Go to **Authentication** > **Users**.
3. Create the admin user if it does not already exist.
4. Open the user row.
5. Copy the user's **User UID**. This is `auth.users.id`.
6. Use that UUID as `AUTH_USER_UUID` in the SQL script.

The Auth user must already exist before the script runs. The script verifies `auth.users.id` and also checks that `ADMIN_EMAIL` matches the Auth user's email.

## 2. Replace Placeholders

Open `supabase/setup/initial_admin_setup.sql` and replace every value below:

| Placeholder | Replace with |
| --- | --- |
| `<<AUTH_USER_UUID>>` | The UUID copied from Supabase Auth user details |
| `<<ADMIN_EMAIL>>` | The admin Auth user's email address |
| `<<COMPANY_LEGAL_NAME>>` | Registered legal name of the company |
| `<<COMPANY_TRADE_NAME>>` | Trade name, or leave as an empty string `''` if none |
| `<<COMPANY_GSTIN>>` | 15-character company GSTIN |
| `<<COMPANY_STATE_CODE>>` | Two-digit GST state code matching the GSTIN prefix |
| `<<COMPANY_ADDRESS>>` | Registered company address |
| `<<FINANCIAL_YEAR_CODE>>` | Financial year code in `YYYY-YY` format, for example `2026-27` |
| `<<FINANCIAL_YEAR_START_DATE>>` | Start date in `YYYY-MM-DD` format |
| `<<FINANCIAL_YEAR_END_DATE>>` | End date in `YYYY-MM-DD` format |

Do not add passwords, service-role keys, database passwords, connection strings, customers, suppliers, products, batches, or stock rows to this script.

## 3. Run In Supabase SQL Editor

1. Open the hosted Supabase project.
2. Go to **SQL Editor**.
3. Create a new query.
4. Paste the fully edited contents of `supabase/setup/initial_admin_setup.sql`.
5. Review that no `<<PLACEHOLDER>>` values remain.
6. Click **Run** once.

The script uses an explicit transaction. If any validation fails, Supabase rolls back the setup changes from that run.

## 4. Verify Setup

Run these read-only queries in Supabase SQL Editor after the script succeeds. Replace the sample values with the same values used in the setup script.

```sql
select id, legal_name, trade_name, gstin, state_code, registered_address, is_active
from public.companies
where gstin = 'COMPANY_GSTIN';
```

```sql
select id, auth_user_id, full_name, email, status
from public.app_users
where auth_user_id = 'AUTH_USER_UUID';
```

```sql
select cu.company_id, c.legal_name, cu.user_id, au.email, cu.role, cu.is_default_company
from public.company_users cu
join public.companies c on c.id = cu.company_id
join public.app_users au on au.id = cu.user_id
where au.auth_user_id = 'AUTH_USER_UUID'
  and c.gstin = 'COMPANY_GSTIN';
```

```sql
select fy.company_id, fy.year_code, fy.starts_on, fy.ends_on, fy.is_current, fy.is_closed
from public.financial_years fy
join public.companies c on c.id = fy.company_id
where c.gstin = 'COMPANY_GSTIN'
  and fy.year_code = 'FINANCIAL_YEAR_CODE';
```

```sql
select s.document_type, s.default_prefix, s.default_padding, s.reset_frequency, s.is_active
from public.invoice_settings s
join public.companies c on c.id = s.company_id
where c.gstin = 'COMPANY_GSTIN'
order by s.document_type;
```

Expected invoice settings: `sales_invoice`, `purchase`, `sales_return`, `purchase_return`, and `payment`.

```sql
select gr.name, gr.rate_percent, gr.cgst_percent, gr.sgst_percent, gr.igst_percent, gr.effective_from, gr.is_active
from public.gst_rates gr
join public.companies c on c.id = gr.company_id
where c.gstin = 'COMPANY_GSTIN'
  and gr.rate_percent in (0, 5, 12, 18, 28)
order by gr.rate_percent;
```

Expected GST rates: `0`, `5`, `12`, `18`, and `28`, all active.

## 5. Safely Rerun The Script

The script is idempotent where practical:

- The company is matched by `COMPANY_GSTIN`.
- The app user is matched by `AUTH_USER_UUID`, or by `ADMIN_EMAIL` if an unlinked row already exists.
- The membership is upserted for the company and app user.
- The requested financial year is upserted and kept current/open.
- Invoice settings and common GST rates are upserted.

Before rerunning, use the same placeholder values unless you intentionally want to update company details or the current financial year dates. If the company already has a different current financial year, the script stops instead of changing it automatically.

## 6. Troubleshooting

Duplicate company error:

```sql
select id, legal_name, gstin, is_active, created_at
from public.companies
where gstin = 'COMPANY_GSTIN';
```

If more than one company has the same GSTIN, resolve the duplicate manually before rerunning. The setup script will not guess which company to use.

Invalid Auth user error:

```sql
select id, email, created_at
from auth.users
where id = 'AUTH_USER_UUID';
```

If no row returns, copy the UUID again from **Authentication** > **Users**, or create the Auth user first. If the email differs, either correct `ADMIN_EMAIL` in the script or use the correct Auth user UUID.

Duplicate app user email error:

```sql
select id, auth_user_id, email, status
from public.app_users
where lower(email::text) = lower('ADMIN_EMAIL');
```

If the row has a different `auth_user_id`, verify whether that existing app user is the intended admin. Update the placeholder values or repair the existing row deliberately before rerunning.

Different current financial year error:

```sql
select fy.year_code, fy.starts_on, fy.ends_on, fy.is_current, fy.is_closed
from public.financial_years fy
join public.companies c on c.id = fy.company_id
where c.gstin = 'COMPANY_GSTIN'
order by fy.starts_on;
```

If another year is already current, decide whether to keep it or change it manually. The setup script does not automatically close or demote an existing different current year.

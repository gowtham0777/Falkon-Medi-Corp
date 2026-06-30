# Phase 7A.1 Sales Backend Blocker Fixes

Date implemented: 2026-06-26

## Scope

This phase fixed the audited backend blockers that had to be resolved before billing UI work can safely begin.

- No previously applied migration was edited.
- A new migration was added for the sales-backend fixes.
- No billing UI was implemented.
- No live invoice was posted during verification.

## Files changed

- `supabase/migrations/202606250013_fix_sales_backend_blockers.sql`
- `src/api/app.ts`
- `src/api/middleware/auth.ts`
- `src/api/routes/auth.ts`
- `tests/run-tests.ts`
- `docs/phase7a-sales-audit.md`

## Files added

- `docs/phase7a1-sales-backend-fixes.md`
- `supabase/tests/phase7a1_sales_backend_regression.sql`

## Backend fixes implemented

### Sales posting lifecycle

`public.create_sales_invoice_transaction(...)` now follows the safe draft-to-posted flow:

`validate -> replay check -> generate UUID -> generate document number -> insert draft header -> insert lines/items/stock movements -> insert tax breakdowns -> final single posted update -> insert customer ledger`

Important corrections:

- `p_posting_key` is now rejected when null, blank, or whitespace-only.
- Replay still uses a separate `v_existing_invoice_id` scoped by `(company_id, posting_key)`.
- Customer validation now rejects missing, cross-company, inactive, or state-less customer rows.
- Negative `discount_amount` is now rejected.
- Batch pricing now resolves against `p_invoice_date`, not `now()`.
- Final totals/status mutation is guarded by `si.status = 'draft'` and checked with `row_count`.

### Cancellation RPC ACLs

`public.cancel_sales_invoice_transaction(uuid, uuid, uuid, text)` now has:

- `PUBLIC`: revoked
- `anon`: revoked
- `authenticated`: granted
- `service_role`: granted

### API authentication

The API middleware no longer trusts `X-User-ID`.

Current behavior:

- extracts only a Supabase bearer token from `Authorization`
- verifies the JWT with Supabase server-side
- loads the linked `app_users` row by `auth_user_id`
- requires that `app_users.status = 'active'`
- stores `req.authUserId` as the Supabase auth user id
- stores `req.userId` as the active `app_users.id`
- returns `401` for missing/invalid/expired bearer tokens
- returns `403` for unlinked or inactive app users

`/api/*` now requires verified auth at the app level, and `/api/auth/session` also enforces `requireAuth`.

## Regression coverage added

- `tests/run-tests.ts`
  - verifies the new sales migration keeps the required 7-argument signature with no default for `p_posting_key`
  - verifies draft insert plus final posted update behavior
  - verifies posting-key validation, active-customer validation, negative-discount validation, invoice-date pricing logic, and cancellation ACL statements
  - verifies bearer-token extraction
  - verifies `resolveApiAuth(...)` only authenticates from bearer JWT flow
  - verifies `requireAuth(...)` rejects deferred auth failures and missing auth
- `supabase/tests/phase7a1_sales_backend_regression.sql`
  - read-only catalog assertions for overload count, default count, lifecycle markers, invoice-date pricing markers, and cancellation ACLs

## Verification plan

After local edits, verify with:

- `npx supabase db push --dry-run`
- `npx supabase db push`
- linked remote function-definition and ACL checks
- `npm run build`
- `npm test`
- targeted lint/type checks for changed files

## Expected outcome

If the linked database accepts the new migration and the remote function definitions match the fixed lifecycle and ACL state, Phase 7B can proceed from a backend-safe baseline.

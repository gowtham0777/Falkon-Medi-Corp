# Phase 3 Supabase Auth And Company Context

Phase 3 connects the React application to Supabase Auth and the existing company membership model. It does not add ERP business screens or call financial posting RPCs.

## Environment

Create a local `.env` from `.env.example`:

```text
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
# Optional alias:
# VITE_SUPABASE_PUBLISHABLE_KEY=
```

Only the browser-safe publishable key belongs in Vite environment variables. Use `VITE_SUPABASE_ANON_KEY` or `VITE_SUPABASE_PUBLISHABLE_KEY`. Do not expose service-role keys, database passwords, or connection strings in frontend code.

The app validates these variables with Zod during startup. Missing values show a clear login-time configuration error instead of silently creating a Supabase client with empty strings.

## Auth Flow

1. `AuthProvider` restores the Supabase session.
2. When a session exists, it asks Supabase for the current auth user.
3. `AppUserService` loads the matching `app_users` row by `auth_user_id`.
4. Only `active` application users are allowed into the ERP.
5. Sign-out clears auth state, company state, and the TanStack Query cache.

UI components do not call Supabase Auth directly. The browser client is created once through `getSupabaseBrowserClient()`, and auth operations go through `AuthService`.

## Company Resolution

After the application user is loaded, `CompanyProvider` loads active memberships through `CompanyMembershipService`:

1. Zero active companies: show an access configuration error.
2. One active company: select it and route to `/billing`.
3. Multiple active companies with a valid persisted company ID: restore it after revalidation.
4. Multiple active companies with a default membership: select the default company.
5. Multiple active companies without a valid persisted/default company: route to `/select-company`.

Only the selected company ID is persisted locally. Company details are always reloaded from Supabase and checked against the current memberships.

## Routes

- `/` resolves auth and company state, then redirects.
- `/login` is public-only. Authenticated users are sent to company resolution.
- `/select-company` requires authentication.
- `/billing` requires authentication and a selected company.
- `/dashboard`, `/purchases`, `/products`, `/customers`, `/suppliers`, `/inventory`, `/reports`, and `/settings` remain protected placeholder pages.

The default authenticated destination is `/billing`.

## Query Cache Isolation

Reusable query keys live in `src/lib/queryKeys.ts`. Operational query keys include `companyId`, for example:

```ts
productKeys.list(companyId, filters);
salesKeys.invoice(companyId, invoiceId);
```

When the selected company changes, `CompanyProvider` removes company-scoped queries using `isCompanyScopedQueryKey()`. Auth logout clears the whole Query cache.

## Real Supabase Verification

Docker virtualization is unavailable locally, so database migrations and RLS behavior still need verification against a real Supabase project. Phase 3 can be type-checked, built, linted, and tested locally, but live sign-in, session refresh, RLS-filtered memberships, and company selection require real Supabase environment values and seeded users.

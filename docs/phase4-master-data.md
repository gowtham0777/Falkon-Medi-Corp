# Phase 4 Master Data

Phase 4 replaces the protected placeholders for `/products`, `/customers`, and `/suppliers`, and adds the company-scoped master data routes `/manufacturers`, `/categories`, and `/gst-rates`.

## Routes

- `/products`
- `/manufacturers`
- `/categories`
- `/gst-rates`
- `/customers`
- `/suppliers`

All routes stay behind the existing authenticated company guard. The main sidebar remains unchanged. Manufacturers, categories, and GST rates are reached through the compact secondary navigation rendered on the product-related pages.

## Architecture

- React pages live under `src/features/<feature>/`.
- Each feature owns its `schema.ts`, `hooks.ts`, and page component.
- All data access goes through service classes in `src/services/**`.
- Shared company scoping, permission checks, and normalization helpers live in `src/features/master-data/**`.
- Toasts, drawers, confirmation dialogs, and the reusable `DataTable` provide the common interaction pattern.

## Company Scoping

- Every query key includes the current `companyId`.
- Feature hooks disable company-scoped queries until a company is selected.
- Mutations derive `companyId` from `CompanyProvider`, never from form input.
- Query invalidation stays scoped to the current company and current feature key family.
- Existing query isolation still cancels and clears company-scoped data during company changes and logout.

## Permissions

- `owner`, `admin`, and `manager` can create and edit all Phase 4 master data.
- `accountant` can manage GST rates and stays read-only elsewhere.
- `viewer`, `billing_operator`, `inventory_operator`, and `purchase_operator` are read-only in Phase 4.
- UI buttons honor these rules, and mutation entry points also assert permissions before saving.

## Search Behavior

- Table search is debounced in the UI.
- Services keep search company-scoped and limit-aware.
- Lookup-ready service methods exist for manufacturers, categories, GST rates, customers, suppliers, and products.
- Product, customer, and supplier services expose focused search paths intended for later autocomplete flows.

## Form Validation

- Forms use React Hook Form with Zod resolvers.
- Required labels, HSN codes, state codes, GST percentages, date ranges, and non-negative numeric fields are validated in the client before submit.
- GSTIN values are normalized to uppercase before persistence.
- Optional string fields are trimmed and stored as `null` when left blank.
- Product forms keep batch tracking fixed to `requires_batch = true`.

## Query Invalidation

- Manufacturers invalidate `manufacturerKeys.all(companyId)`.
- Categories invalidate `categoryKeys.all(companyId)`.
- GST rates invalidate `gstRateKeys.all(companyId)`.
- Customers invalidate `customerKeys.all(companyId)`.
- Suppliers invalidate `supplierKeys.all(companyId)`.
- Products invalidate `productKeys.all(companyId)`.

No Phase 4 mutation clears unrelated feature caches or calls `queryClient.clear()`.

## Known Live Supabase Verification Items

- Real RLS enforcement for each new route and service path
- Constraint error wording from live duplicate, foreign-key, and immutable-field failures
- Large company option-set behavior for product form selects
- Effective-date overlap behavior for GST rate writes against production-like history
- Real seeded company switching with active data in all six master modules

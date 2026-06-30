# Phase 7C FEFO, GST, and Price Preview

## Scope

This phase adds the billing preview layer only.

- No sales invoice was posted.
- No migrations, tables, triggers, policies, grants, or RPC definitions were changed.
- Posting, history views, printing, and cancellation remain deferred to later billing phases.

## Billing UI architecture

The billing workspace now renders a real preview-driven draft flow:

- `BillingPage` owns the draft state and preview queries.
- `CustomerSelector` and `ProductSearch` reuse existing company-scoped read services.
- `BillingItemsTable` shows the entered draft items plus per-line FEFO and price history detail.
- `InvoiceTotals` shows database-backed preview totals and readiness status.

## Draft and preview model

The draft remains browser-local and company scoped.

- Draft state includes company, customer, invoice date, financial year, posting key, and items.
- The posting key is generated once per fresh draft and retained while the draft is edited.
- Preview data is derived from the current draft and does not mutate database state.

## FEFO preview

The preview path uses the existing inventory read service and database FEFO ordering.

- Allocation order follows earliest expiry, then batch number.
- Requested quantity can span multiple batches.
- The frontend cannot override the selected batches.
- Invalid or insufficient allocation is surfaced in the preview state.

## GST and pricing preview

Preview pricing uses invoice-date batch pricing and invoice-date GST validation.

- Active batch prices are resolved for the selected invoice date.
- GST rates are resolved for the selected invoice date.
- Intra-state and inter-state preview taxes are calculated from the authoritative preview sale rate.
- Previous customer sale prices and general sale history are shown as advisory history only.

## Browser draft persistence

Drafts are persisted locally by authenticated user and company.

- Draft storage keys are company scoped and user scoped.
- Malformed or stale-company drafts are discarded.
- Refresh restores the current draft without exposing tokens or credentials.

## Unsaved-change protection

The billing page warns before leaving with unsaved changes.

- Leaving the route prompts the user when a draft is dirty.
- Browser unload protection is enabled where supported.
- Switching company keeps drafts isolated by company scope.

## Services reused

The phase reuses existing services and helpers instead of direct Supabase access from the page:

- `CustomerService`
- `ProductService`
- `InventoryReadService`
- `SalesReadService`
- company context and auth context
- existing query keys and UI primitives

## Deferred features

The following remain intentionally deferred:

- Final sales posting
- Invoice printing
- Sales cancellation UI
- History pages
- FEFO final allocation at posting time
- GST/totals finalization by the posting RPC


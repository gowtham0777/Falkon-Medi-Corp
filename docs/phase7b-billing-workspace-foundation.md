# Phase 7B Billing Workspace Foundation

## Scope

This phase replaces the `/billing` placeholder with the real billing workspace shell and local draft flow.

Implemented in this phase:

- billing page layout
- customer selection
- invoice header
- product search
- local invoice draft state
- billing item grid
- local preview totals
- unsaved-change protection
- browser draft persistence

Deferred to later phases:

- FEFO allocation finalization
- GST posting and authoritative totals
- sales posting RPC execution
- invoice history
- printing
- cancellation UI

## UI architecture

The billing workspace is centered on `BillingPage` and uses the existing ERP shell, `PageHeader`, and shared UI primitives.

Layout:

- top header with company context and actions
- invoice information card
- customer selector
- product search
- billing item grid
- preview totals and validation summary

The page uses TanStack Query through feature hooks only. It does not call Supabase directly.

## Draft model

The local billing draft shape is:

```ts
{
  companyId: string;
  customerId: string | null;
  invoiceDate: string;
  financialYear: string;
  postingKey: string;
  items: BillingDraftItem[];
}
```

The draft is local-only and is never treated as a posted invoice.

## Posting-key lifecycle

One posting key is generated when a fresh draft is created.

Rules:

- the key remains stable while editing
- the key survives recoverable UI errors
- a new key is generated only when starting a new invoice or intentionally clearing the draft
- the full key is never displayed

The UI shows only a masked short form.

## Customer selection

Customer search is company-scoped and active-customer only.

Search fields:

- name
- customer code
- GSTIN
- phone

Customer search results show:

- customer name
- code
- GSTIN
- state code
- billing address
- phone
- outstanding balance when available through existing services

After selection, the summary card shows the billing address, GSTIN, phone, state code, and derived tax mode.

## Product search

Product search is company-scoped and active-product only.

Search fields:

- product name
- SKU
- HSN
- manufacturer
- category

Product results show:

- product name
- SKU
- manufacturer
- category
- HSN
- GST rate
- unit
- pack size
- available quantity
- nearest expiry
- current sale rate
- MRP

This phase blocks products that are out of stock or have no active price.

## Local preview calculations

Preview totals are calculated only from local draft values:

- subtotal
- discount total
- taxable total
- estimated total before tax

No CGST, SGST, or IGST totals are calculated yet in the workspace.

The UI clearly labels these figures as preview-only.

## Browser draft persistence

Drafts are stored in browser storage using a key that is scoped by user and company:

```ts
medical-distribution-erp.billing-draft.v1:${appUserId}:${companyId}
```

Persistence rules:

- restore after refresh
- discard malformed data
- discard data for another company
- never store credentials or tokens
- never treat browser storage as posted state

## Company scoping

The billing workspace is isolated by selected company context.

When company context changes:

- the old draft is not reused
- query keys remain company-scoped
- customer and product searches reload for the new company

## Unsaved-change protection

The workspace warns before:

- leaving the billing route
- clearing the draft
- changing company when a draft is dirty
- browser unload where supported

Dirty state is driven by selected customer, invoice date changes, and item rows.

## Services reused

Existing services reused by the billing workspace:

- `CustomerService`
- `ProductService`
- `InventoryReadService`
- `SalesReadService`
- company context
- auth context
- query key helpers
- shared UI primitives
- error helpers

## Deferred features

The following are intentionally deferred:

- FEFO allocation finalization
- draft-to-posted sales transaction execution
- GST calculation and authoritative totals
- invoice numbering submission
- invoice history
- printing
- cancellation workflow

Those pieces are expected in later Phase 7 chunks.

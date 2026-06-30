# Phase 7D Sales Posting and Success Flow

Superseded note:

- This document describes the earlier FEFO-driven browser posting flow.
- Final Scope Phase 1 changes the backend contract to require explicit `batch_id`, submitted `sale_rate`, and selected `gst_rate_id`.
- Until Phase 2 rebuilds the billing editor, the current browser Post Invoice action is intentionally disabled with:
  `Billing editor upgrade required before posting.`

## Scope

This phase implements the final browser-side sales posting flow and success handling for billing.

- It posts invoices only through the transactional RPC.
- It does not touch database migrations or schema objects.
- It does not implement history, printing, or cancellation UI.
- It does not auto-post a live invoice.

## Architecture

The billing workspace now uses a layered split:

- `BillingPage` owns the UI state machine and user interactions.
- `SalesReadService` provides read-only invoice preview and authoritative receipt reloads.
- `SalesPostingService` sends the final transactional RPC call.
- `errorMapping.ts` converts database failures into safe user-facing messages.

The browser never writes directly to sales, inventory, ledger, or tax tables.

## Exact RPC Payload

The posting service calls:

`create_sales_invoice_transaction(p_company_id, p_customer_id, p_invoice_date, p_financial_year, p_items, p_created_by, p_posting_key)`

Payload shape:

```ts
{
  p_company_id: companyId,
  p_customer_id: customerId,
  p_invoice_date: invoiceDate,
  p_financial_year: financialYear,
  p_items: items.map(item => ({
    product_id: item.productId,
    quantity: item.quantity,
    discount_amount: item.discountAmount
  })),
  p_created_by: appUserId,
  p_posting_key: postingKey
}
```

## Pre-Post Validation

Before submission, the UI requires:

- authenticated app user
- selected company
- selected active customer
- valid invoice date
- open financial year
- at least one item
- non-empty posting key
- ready line status
- complete FEFO preview
- valid invoice-date batch price
- valid invoice-date GST rate
- non-negative discount
- discount not greater than gross
- no stale company draft
- no loading FEFO preview

The UI revalidates the preview immediately before posting. If FEFO or price data changes, the user must review the refreshed preview again.

## FEFO Revalidation

FEFO remains database-authoritative.

- The preview state is refreshed immediately before submission.
- If allocations change, the invoice is not posted.
- The user must confirm the updated preview before retrying.
- The frontend does not choose final batches.

## Posting-Key Lifecycle

The draft keeps one stable posting key while the user edits the same invoice.

- The key is preserved across normal edits.
- The key is preserved across network failure and timeout.
- A new key is created only after confirmed success, explicit new invoice, or intentional discard.
- The full key is never displayed.

If posting returns an existing invoice ID, the attempt is treated as a successful idempotent replay.

## Success Flow

After the RPC returns an invoice ID:

1. Load the authoritative posted invoice.
2. Verify the invoice is posted.
3. Rebuild the invoice receipt from read-only tables.
4. Show the success receipt modal.
5. Show the generated invoice number, totals, and final allocations.
6. Only then clear the browser draft and generate a fresh posting key.

The draft is never cleared before success is confirmed.

## Query Invalidation

Successful posting invalidates company-scoped billing data only:

- sales invoices
- invoice details
- inventory
- product availability
- customer balance and history
- billing preview caches

The invalidation stays scoped to the posting company.

## Error Mapping

User-facing messages are mapped for:

- insufficient stock
- FEFO inventory changed
- no valid price
- invalid or inactive customer
- invalid product
- invalid GST rate
- closed financial year
- invoice date outside financial year
- missing invoice sequence
- invalid posting key
- forbidden role
- session expired
- network failure
- request timeout
- database conflict
- financial immutability failure
- unknown posting result

Raw SQL, auth headers, tokens, and complete posting keys are never exposed.

## Timeout and Unknown Result Recovery

Timeouts keep the current draft intact.

- The same posting key remains in place.
- The user can safely retry idempotently.
- The UI shows a recovery message instructing the user to check posting status and retry safely.

## Company-Switch Protection

The posting flow captures the active company at submission start.

- If the company changes during confirmation, posting, or receipt loading, the result is discarded.
- Another company’s invoice result is never shown.
- Old drafts remain isolated in browser storage under their original user and company key.

## Manual Live-Test Steps

Suggested manual check after deployment:

1. Open billing for a company with active customers and stock.
2. Add one or more items with valid preview readiness.
3. Confirm the post invoice dialog.
4. Verify the success receipt shows the authoritative invoice number and final allocations.
5. Refresh the page and confirm the cleared draft does not revert to a posted local state.

## Deferred Features

Still deferred to later phases:

- invoice history
- invoice printing
- cancellation UI
- final post-commit business workflows beyond the success receipt

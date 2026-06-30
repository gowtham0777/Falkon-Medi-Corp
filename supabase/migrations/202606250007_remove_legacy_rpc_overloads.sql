-- Remove legacy RPC overloads that still allow the old optional-argument call paths.
-- Phase 2.7 keeps the mandatory posting_key contract in the new signatures.

begin;

drop function if exists public.create_sales_invoice_transaction(
  uuid,
  uuid,
  date,
  text,
  jsonb,
  uuid
);

drop function if exists public.ingest_purchase_transaction(
  uuid,
  uuid,
  text,
  date,
  text,
  jsonb,
  uuid
);

revoke all on function public.create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text) from public;
revoke all on function public.create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text) from anon;
grant execute on function public.create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text) to authenticated;
grant execute on function public.create_sales_invoice_transaction(uuid, uuid, date, text, jsonb, uuid, text) to service_role;

revoke all on function public.ingest_purchase_transaction(uuid, uuid, text, date, text, jsonb, uuid, text) from public;
revoke all on function public.ingest_purchase_transaction(uuid, uuid, text, date, text, jsonb, uuid, text) from anon;
grant execute on function public.ingest_purchase_transaction(uuid, uuid, text, date, text, jsonb, uuid, text) to authenticated;
grant execute on function public.ingest_purchase_transaction(uuid, uuid, text, date, text, jsonb, uuid, text) to service_role;

commit;

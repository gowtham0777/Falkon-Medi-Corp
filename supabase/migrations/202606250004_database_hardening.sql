-- Phase 2.5 enum preparation.
-- Enum values used by later hardening policies must be committed before they are referenced.

alter type company_user_role add value if not exists 'purchase_operator';
alter type document_type add value if not exists 'stock_adjustment';
alter type document_type add value if not exists 'opening_stock';
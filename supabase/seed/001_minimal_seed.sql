begin;

insert into companies (
  id,
  legal_name,
  trade_name,
  gstin,
  state_code,
  pan,
  drug_license_number,
  registered_address,
  phone,
  email
) values (
  '00000000-0000-4000-8000-000000000001',
  'Aarogya Pharma Distributors Private Limited',
  'Aarogya Pharma',
  '29ABCDE1234F1Z5',
  '29',
  'ABCDE1234F',
  'KA-BNG-20B-123456',
  '12, Industrial Area, Bengaluru, Karnataka 560001',
  '+91-080-40000000',
  'accounts@aarogyapharma.example'
);

insert into app_users (id, full_name, email, status)
values (
  '00000000-0000-4000-8000-000000000101',
  'Operations Admin',
  'admin@aarogyapharma.example',
  'active'
);

insert into company_users (company_id, user_id, role, is_default_company)
values (
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000101',
  'owner',
  true
);

insert into gst_rates (id, company_id, name, rate_percent, cgst_percent, sgst_percent, igst_percent, effective_from)
values
  ('00000000-0000-4000-8000-000000000201', '00000000-0000-4000-8000-000000000001', 'GST 0%', 0.00, 0.00, 0.00, 0.00, '2017-07-01'),
  ('00000000-0000-4000-8000-000000000202', '00000000-0000-4000-8000-000000000001', 'GST 5%', 5.00, 2.50, 2.50, 5.00, '2017-07-01'),
  ('00000000-0000-4000-8000-000000000203', '00000000-0000-4000-8000-000000000001', 'GST 12%', 12.00, 6.00, 6.00, 12.00, '2017-07-01'),
  ('00000000-0000-4000-8000-000000000204', '00000000-0000-4000-8000-000000000001', 'GST 18%', 18.00, 9.00, 9.00, 18.00, '2017-07-01');

insert into financial_years (id, company_id, year_code, starts_on, ends_on, is_current)
values (
  '00000000-0000-4000-8000-000000000251',
  '00000000-0000-4000-8000-000000000001',
  '2026-27',
  '2026-04-01',
  '2027-03-31',
  true
);

insert into product_categories (id, company_id, name, code)
values (
  '00000000-0000-4000-8000-000000000301',
  '00000000-0000-4000-8000-000000000001',
  'Tablets',
  'TAB'
);

insert into manufacturers (id, company_id, name, code, gstin, drug_license_number, address, phone)
values (
  '00000000-0000-4000-8000-000000000351',
  '00000000-0000-4000-8000-000000000001',
  'Reliable Remedies Ltd',
  'REL-REM',
  '27LMNOP1234K1Z2',
  'MH-MUM-21B-456789',
  '88 Pharma Estate, Mumbai, Maharashtra 400001',
  '+91-022-40000000'
);

insert into products (
  id,
  company_id,
  category_id,
  default_gst_rate_id,
  manufacturer_id,
  sku,
  name,
  hsn_code,
  unit,
  pack_size
) values (
  '00000000-0000-4000-8000-000000000401',
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000301',
  '00000000-0000-4000-8000-000000000203',
  '00000000-0000-4000-8000-000000000351',
  'PARA-500-10S',
  'Paracetamol 500mg',
  '30049099',
  'strip',
  '10 tablets'
);

insert into invoice_settings (company_id, document_type, default_prefix, default_padding)
values
  ('00000000-0000-4000-8000-000000000001', 'sales_invoice', 'INV/26-27/', 5),
  ('00000000-0000-4000-8000-000000000001', 'purchase', 'PUR/26-27/', 5),
  ('00000000-0000-4000-8000-000000000001', 'payment', 'PAY/26-27/', 5);

insert into customers (
  id,
  company_id,
  code,
  name,
  gstin,
  state_code,
  drug_license_number,
  billing_address,
  phone
) values (
  '00000000-0000-4000-8000-000000000501',
  '00000000-0000-4000-8000-000000000001',
  'CUST-0001',
  'City Care Medicals',
  '29PQRST1234L1Z3',
  '29',
  'KA-BNG-20-998877',
  '45 Market Road, Bengaluru, Karnataka 560002',
  '+91-9876543210'
);

insert into suppliers (
  id,
  company_id,
  code,
  name,
  gstin,
  state_code,
  drug_license_number,
  address,
  phone
) values (
  '00000000-0000-4000-8000-000000000601',
  '00000000-0000-4000-8000-000000000001',
  'SUP-0001',
  'Reliable Remedies Ltd',
  '27LMNOP1234K1Z2',
  '27',
  'MH-MUM-21B-456789',
  '88 Pharma Estate, Mumbai, Maharashtra 400001',
  '+91-022-40000000'
);

insert into batches (
  id,
  company_id,
  product_id,
  batch_number,
  manufacturing_date,
  expiry_date
) values (
  '00000000-0000-4000-8000-000000000701',
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000401',
  'P500A26',
  '2026-01-01',
  '2028-12-31'
);

insert into batch_prices (
  company_id,
  batch_id,
  purchase_rate,
  sale_rate,
  mrp
) values (
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000701',
  12.5000,
  15.0000,
  18.0000
);

insert into invoice_number_sequences (
  company_id,
  document_type,
  financial_year,
  prefix,
  next_number,
  padding
) values
  ('00000000-0000-4000-8000-000000000001', 'sales_invoice', '2026-27', 'INV/26-27/', 1, 5),
  ('00000000-0000-4000-8000-000000000001', 'purchase', '2026-27', 'PUR/26-27/', 1, 5),
  ('00000000-0000-4000-8000-000000000001', 'payment', '2026-27', 'PAY/26-27/', 1, 5);

insert into stock_movements (
  id,
  company_id,
  product_id,
  batch_id,
  movement_type,
  quantity_delta,
  unit_cost,
  source_document_type,
  source_document_id,
  source_document_item_id,
  created_by,
  reason
) values (
  '00000000-0000-4000-8000-000000000801',
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000401',
  '00000000-0000-4000-8000-000000000701',
  'opening_stock',
  100.000,
  12.5000,
  'opening_stock',
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000701',
  '00000000-0000-4000-8000-000000000101',
  'Opening seed stock'
);

commit;

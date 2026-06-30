export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type AppUserStatus = "invited" | "active" | "suspended" | "inactive";
export type BatchStatus = "active" | "blocked" | "expired" | "recalled";
export type CompanyUserRole =
  | "owner"
  | "admin"
  | "manager"
  | "billing_operator"
  | "inventory_operator"
  | "purchase_operator"
  | "accountant"
  | "viewer";
export type DocumentType = "sales_invoice" | "purchase" | "sales_return" | "purchase_return" | "stock_adjustment" | "opening_stock";
export type InvoiceStatus = "draft" | "posted" | "cancelled";
export type LedgerEntryType = "invoice" | "purchase" | "payment" | "return" | "adjustment" | "opening_balance";
export type LedgerPartyType = "customer" | "supplier";
export type NumberingDocumentType = "sales_invoice" | "purchase" | "sales_return" | "purchase_return" | "payment";
export type PartyStatus = "active" | "inactive" | "blocked";
export type PaymentDirection = "inbound" | "outbound";
export type PaymentMode = "cash" | "bank_transfer" | "upi" | "cheque" | "card" | "adjustment";
export type PaymentStatus = "draft" | "posted" | "cancelled" | "failed";
export type ProductStatus = "active" | "inactive" | "discontinued";
export type PurchaseStatus = "draft" | "posted" | "cancelled";
export type StockMovementType =
  | "opening_stock"
  | "purchase_in"
  | "sales_out"
  | "sales_return"
  | "purchase_return"
  | "adjustment_in"
  | "adjustment_out";

export interface Database {
  public: {
    Tables: {
      companies: {
        Row: CompanyRow;
        Insert: CompanyInsert;
        Update: Partial<CompanyInsert>;
        Relationships: [];
      };
      app_users: {
        Row: AppUserRow;
        Insert: AppUserInsert;
        Update: Partial<AppUserInsert>;
        Relationships: [];
      };
      company_users: {
        Row: CompanyUserRow;
        Insert: CompanyUserInsert;
        Update: Partial<CompanyUserInsert>;
        Relationships: [];
      };
      financial_years: {
        Row: FinancialYearRow;
        Insert: FinancialYearInsert;
        Update: Partial<FinancialYearInsert>;
        Relationships: [];
      };
      invoice_settings: {
        Row: InvoiceSettingsRow;
        Insert: InvoiceSettingsInsert;
        Update: Partial<InvoiceSettingsInsert>;
        Relationships: [];
      };
      manufacturers: {
        Row: ManufacturerRow;
        Insert: ManufacturerInsert;
        Update: Partial<ManufacturerInsert>;
        Relationships: [];
      };
      products: {
        Row: ProductRow;
        Insert: ProductInsert;
        Update: Partial<ProductInsert>;
        Relationships: [];
      };
      customers: {
        Row: CustomerRow;
        Insert: CustomerInsert;
        Update: Partial<CustomerInsert>;
        Relationships: [];
      };
      suppliers: {
        Row: SupplierRow;
        Insert: SupplierInsert;
        Update: Partial<SupplierInsert>;
        Relationships: [];
      };
      product_categories: {
        Row: ProductCategoryRow;
        Insert: ProductCategoryInsert;
        Update: Partial<ProductCategoryInsert>;
        Relationships: [];
      };
      gst_rates: {
        Row: GstRateRow;
        Insert: GstRateInsert;
        Update: Partial<GstRateInsert>;
        Relationships: [];
      };
      batches: {
        Row: BatchRow;
        Insert: BatchInsert;
        Update: Partial<BatchInsert>;
        Relationships: [];
      };
      batch_prices: {
        Row: BatchPriceRow;
        Insert: BatchPriceInsert;
        Update: Partial<BatchPriceInsert>;
        Relationships: [];
      };
      stock_movements: {
        Row: StockMovementRow;
        Insert: StockMovementInsert;
        Update: Partial<StockMovementInsert>;
        Relationships: [];
      };
      stock_balances: {
        Row: StockBalanceRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      invoice_number_sequences: {
        Row: InvoiceNumberSequenceRow;
        Insert: InvoiceNumberSequenceInsert;
        Update: Partial<InvoiceNumberSequenceInsert>;
        Relationships: [];
      };
      purchases: {
        Row: PurchaseRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      purchase_items: {
        Row: PurchaseItemRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      purchase_tax_breakdowns: {
        Row: PurchaseTaxBreakdownRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      sales_invoices: {
        Row: SalesInvoiceRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      sales_invoice_items: {
        Row: SalesInvoiceItemRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      sales_invoice_tax_breakdowns: {
        Row: SalesInvoiceTaxBreakdownRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      sales_invoice_lines: {
        Row: SalesInvoiceLineRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      customer_ledger_entries: {
        Row: CustomerLedgerEntryRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      supplier_ledger_entries: {
        Row: SupplierLedgerEntryRow;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      payments: {
        Row: PaymentRow;
        Insert: PaymentInsert;
        Update: Partial<PaymentInsert>;
        Relationships: [];
      };
    };
    Views: {
      current_inventory: {
        Row: CurrentInventoryRow;
        Relationships: [];
      };
      fefo_available_batches: {
        Row: FefoAvailableBatchRow;
        Relationships: [];
      };
      product_catalog: {
        Row: ProductCatalogRow;
        Relationships: [];
      };
      stock_balance_reconciliation: {
        Row: StockBalanceReconciliationRow;
        Relationships: [];
      };
    };
    Functions: {
      next_document_number: {
        Args: {
          target_company_id: string;
          target_document_type: NumberingDocumentType;
          target_financial_year: string;
        };
        Returns: string;
      };
      select_fefo_batches: {
        Args: {
          p_company_id: string;
          p_product_id: string;
          p_required_quantity: number;
        };
        Returns: FefoSelectionRow[];
      };
      create_sales_invoice_transaction: {
        Args: {
          p_company_id: string;
          p_customer_id: string;
          p_invoice_date: string;
          p_financial_year: string;
          p_items: Json;
          p_created_by: string;
          p_posting_key: string;
        };
        Returns: string;
      };
      ingest_purchase_transaction: {
        Args: {
          p_company_id: string;
          p_supplier_id: string;
          p_supplier_invoice_number: string;
          p_supplier_invoice_date: string;
          p_financial_year: string;
          p_items: Json;
          p_created_by: string;
          p_posting_key: string;
        };
        Returns: string;
      };
      cancel_sales_invoice_transaction: {
        Args: {
          p_company_id: string;
          p_invoice_id: string;
          p_cancelled_by: string;
          p_cancellation_reason: string;
        };
        Returns: string;
      };
      cancel_purchase_transaction: {
        Args: {
          p_company_id: string;
          p_purchase_id: string;
          p_cancelled_by: string;
          p_cancellation_reason: string;
        };
        Returns: string;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

export interface TimestampedRow {
  [key: string]: unknown;
  id: string;
  created_at: string;
  updated_at: string;
}

export interface CompanyScopedRow extends TimestampedRow {
  company_id: string;
}

export interface CompanyRow extends TimestampedRow {
  legal_name: string;
  trade_name: string | null;
  gstin: string;
  state_code: string;
  pan: string | null;
  drug_license_number: string | null;
  registered_address: string;
  phone: string | null;
  email: string | null;
  is_active: boolean;
}

export type CompanyInsert = Omit<CompanyRow, "id" | "created_at" | "updated_at"> & { id?: string };

export interface AppUserRow extends TimestampedRow {
  auth_user_id: string | null;
  full_name: string;
  email: string;
  phone: string | null;
  status: AppUserStatus;
}

export type AppUserInsert = Omit<AppUserRow, "id" | "created_at" | "updated_at"> & { id?: string };

export interface CompanyUserRow extends TimestampedRow {
  company_id: string;
  user_id: string;
  role: CompanyUserRole;
  is_default_company: boolean;
}

export type CompanyUserInsert = Omit<CompanyUserRow, "id" | "created_at" | "updated_at"> & { id?: string };

export interface FinancialYearRow extends CompanyScopedRow {
  year_code: string;
  starts_on: string;
  ends_on: string;
  is_current: boolean;
  is_closed: boolean;
  closed_at: string | null;
}

export type FinancialYearInsert = Omit<FinancialYearRow, "id" | "created_at" | "updated_at"> & { id?: string };

export interface InvoiceSettingsRow extends CompanyScopedRow {
  document_type: NumberingDocumentType;
  default_prefix: string;
  default_padding: number;
  reset_frequency: "financial_year" | "never";
  is_active: boolean;
}

export type InvoiceSettingsInsert = Omit<InvoiceSettingsRow, "id" | "created_at" | "updated_at"> & { id?: string };

export interface ManufacturerRow extends CompanyScopedRow {
  name: string;
  code: string | null;
  gstin: string | null;
  drug_license_number: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  is_active: boolean;
}

export type ManufacturerInsert = Omit<ManufacturerRow, "id" | "created_at" | "updated_at"> & { id?: string };

export interface ProductCategoryRow extends CompanyScopedRow {
  parent_id: string | null;
  name: string;
  code: string | null;
  is_active: boolean;
}

export type ProductCategoryInsert = Omit<ProductCategoryRow, "id" | "created_at" | "updated_at"> & { id?: string };

export interface GstRateRow extends CompanyScopedRow {
  name: string;
  rate_percent: number;
  cgst_percent: number;
  sgst_percent: number;
  igst_percent: number;
  effective_from: string;
  effective_to: string | null;
  is_active: boolean;
}

export type GstRateInsert = Omit<GstRateRow, "id" | "created_at" | "updated_at"> & { id?: string };

export interface ProductRow extends CompanyScopedRow {
  category_id: string | null;
  default_gst_rate_id: string;
  manufacturer_id: string | null;
  sku: string;
  name: string;
  hsn_code: string;
  unit: string;
  pack_size: string | null;
  requires_batch: boolean;
  status: ProductStatus;
}

export type ProductInsert = Omit<ProductRow, "id" | "created_at" | "updated_at"> & { id?: string };

export interface BatchRow extends CompanyScopedRow {
  product_id: string;
  batch_number: string;
  manufacturing_date: string | null;
  expiry_date: string;
  status: BatchStatus;
}

export type BatchInsert = Omit<BatchRow, "id" | "created_at" | "updated_at"> & { id?: string };

export interface CustomerRow extends CompanyScopedRow {
  code: string;
  name: string;
  gstin: string | null;
  state_code: string;
  drug_license_number: string | null;
  billing_address: string;
  shipping_address: string | null;
  phone: string | null;
  email: string | null;
  credit_limit: number;
  opening_balance: number;
  status: PartyStatus;
}

export type CustomerInsert = Omit<CustomerRow, "id" | "created_at" | "updated_at"> & { id?: string };

export interface SupplierRow extends CompanyScopedRow {
  code: string;
  name: string;
  gstin: string | null;
  state_code: string;
  drug_license_number: string | null;
  address: string;
  phone: string | null;
  email: string | null;
  opening_balance: number;
  status: PartyStatus;
}

export type SupplierInsert = Omit<SupplierRow, "id" | "created_at" | "updated_at"> & { id?: string };

export interface BatchPriceRow extends CompanyScopedRow {
  batch_id: string;
  purchase_rate: number;
  sale_rate: number;
  mrp: number;
  effective_from: string;
  effective_to: string | null;
}

export type BatchPriceInsert = Omit<BatchPriceRow, "id" | "created_at" | "updated_at"> & { id?: string };

export interface CurrentInventoryRow {
  [key: string]: unknown;
  company_id: string;
  product_id: string;
  batch_id: string;
  quantity_on_hand: number;
  last_movement_at: string | null;
}

export interface StockBalanceRow {
  [key: string]: unknown;
  company_id: string;
  product_id: string;
  batch_id: string;
  quantity_on_hand: number;
  last_movement_id: string | null;
  last_movement_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StockBalanceReconciliationRow {
  [key: string]: unknown;
  company_id: string;
  product_id: string;
  batch_id: string;
  balance_quantity: number;
  movement_quantity: number;
  quantity_delta: number;
}

export interface FefoAvailableBatchRow {
  [key: string]: unknown;
  company_id: string;
  product_id: string;
  batch_id: string;
  batch_number: string;
  expiry_date: string;
  quantity_on_hand: number;
}

export interface FefoSelectionRow {
  [key: string]: unknown;
  batch_id: string;
  batch_number: string;
  expiry_date: string;
  available_quantity: number;
  allocated_quantity: number;
}

export interface StockMovementRow extends CompanyScopedRow {
  product_id: string;
  batch_id: string;
  movement_type: StockMovementType;
  movement_date: string;
  quantity_delta: number;
  unit_cost: number | null;
  source_document_type: DocumentType | null;
  source_document_id: string | null;
  source_document_item_id: string | null;
  reason: string | null;
  created_by: string | null;
}

export type StockMovementInsert = Omit<StockMovementRow, "id" | "created_at" | "updated_at" | "movement_date"> & {
  id?: string;
  movement_date?: string;
};

export interface InvoiceNumberSequenceRow extends CompanyScopedRow {
  document_type: NumberingDocumentType;
  financial_year: string;
  prefix: string;
  next_number: number;
  padding: number;
}

export type InvoiceNumberSequenceInsert = Omit<InvoiceNumberSequenceRow, "id" | "created_at" | "updated_at"> & { id?: string };

export interface PurchaseRow extends CompanyScopedRow {
  supplier_id: string;
  purchase_number: string;
  supplier_invoice_number: string;
  supplier_invoice_date: string;
  financial_year: string;
  posting_key: string | null;
  status: PurchaseStatus;
  subtotal_amount: number;
  discount_amount: number;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  round_off_amount: number;
  total_amount: number;
  posted_at: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  created_by: string | null;
}

export interface PurchaseItemRow extends CompanyScopedRow {
  purchase_id: string;
  product_id: string;
  batch_id: string;
  gst_rate_id: string;
  line_number: number;
  quantity: number;
  free_quantity: number;
  purchase_rate: number;
  discount_amount: number;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_amount: number;
}

export interface PurchaseTaxBreakdownRow extends CompanyScopedRow {
  purchase_id: string;
  gst_rate_id: string;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  is_reversal: boolean;
}

export interface SalesInvoiceRow extends CompanyScopedRow {
  customer_id: string;
  invoice_number: string;
  invoice_date: string;
  financial_year: string;
  posting_key: string | null;
  status: InvoiceStatus;
  customer_code_snapshot: string | null;
  customer_name_snapshot: string | null;
  customer_billing_address_snapshot: string | null;
  customer_gstin_snapshot: string | null;
  customer_state_code_snapshot: string | null;
  customer_phone_snapshot: string | null;
  subtotal_amount: number;
  discount_amount: number;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  round_off_amount: number;
  total_amount: number;
  posted_at: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  created_by: string | null;
}

export interface SalesInvoiceItemRow extends CompanyScopedRow {
  sales_invoice_id: string;
  sales_invoice_line_id: string | null;
  product_id: string;
  batch_id: string;
  gst_rate_id: string;
  line_number: number;
  quantity: number;
  sale_rate: number;
  mrp: number;
  discount_amount: number;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_amount: number;
  description_snapshot: string | null;
  manufacturer_snapshot: string | null;
  hsn_snapshot: string | null;
  pack_snapshot: string | null;
  batch_number_snapshot: string | null;
  expiry_date_snapshot: string | null;
  gst_rate_percent_snapshot: number | null;
}

export interface SalesInvoiceLineRow extends CompanyScopedRow {
  sales_invoice_id: string;
  product_id: string;
  gst_rate_id: string;
  line_number: number;
  requested_quantity: number;
  fulfilled_quantity: number;
  gross_amount: number;
  discount_amount: number;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_amount: number;
  description_snapshot: string | null;
  manufacturer_snapshot: string | null;
  hsn_snapshot: string | null;
  pack_snapshot: string | null;
  batch_number_snapshot: string | null;
  expiry_date_snapshot: string | null;
  sale_rate_snapshot: number | null;
  mrp_snapshot: number | null;
  gst_rate_percent_snapshot: number | null;
}

export interface SalesInvoiceTaxBreakdownRow extends CompanyScopedRow {
  sales_invoice_id: string;
  gst_rate_id: string;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  is_reversal: boolean;
}

export interface CustomerLedgerEntryRow extends CompanyScopedRow {
  customer_id: string;
  entry_date: string;
  entry_type: LedgerEntryType;
  source_document_type: DocumentType | null;
  source_document_id: string | null;
  debit_amount: number;
  credit_amount: number;
  description: string | null;
}

export interface SupplierLedgerEntryRow extends CompanyScopedRow {
  supplier_id: string;
  entry_date: string;
  entry_type: LedgerEntryType;
  source_document_type: DocumentType | null;
  source_document_id: string | null;
  debit_amount: number;
  credit_amount: number;
  description: string | null;
}

export interface PaymentRow extends CompanyScopedRow {
  party_type: LedgerPartyType;
  customer_id: string | null;
  supplier_id: string | null;
  payment_number: string;
  financial_year: string;
  payment_date: string;
  direction: PaymentDirection;
  mode: PaymentMode;
  status: PaymentStatus;
  amount: number;
  reference_number: string | null;
  notes: string | null;
  posted_at: string | null;
  cancelled_at: string | null;
  created_by: string | null;
}

export type PaymentInsert = Omit<PaymentRow, "id" | "created_at" | "updated_at"> & { id?: string };

export interface ProductCatalogRow extends TimestampedRow {
  company_id: string;
  category_id: string | null;
  category_name: string | null;
  manufacturer_id: string | null;
  manufacturer_name: string | null;
  default_gst_rate_id: string;
  gst_percent: number;
  sku: string;
  name: string;
  hsn_code: string;
  unit: string;
  pack_size: string | null;
  requires_batch: boolean;
  status: ProductStatus;
}

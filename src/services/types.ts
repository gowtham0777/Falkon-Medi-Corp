/**
 * Comprehensive type exports for service layer.
 * Import common types from this file rather than individual service modules.
 */

// Core types and utilities
export type { DateRange, PageRequest, ServiceContext, BatchStock, ProductInventory, StockTraceability, PartySummary } from "@/services/core/types";
export type { CompanyScopedRequest } from "@/services/core/companyScope";
export { assertCompanyScope } from "@/services/core/companyScope";
export { ServiceError, mapPostgrestError, invariant } from "@/services/core/errors";
export type { ServiceErrorCode } from "@/services/core/errors";

// Party types
export type {
  CustomerSearchRequest,
  CreateCustomerRequest,
  CreateCustomerResult,
  CustomerDetails
} from "@/services/customers/types";

export type {
  SupplierSearchRequest,
  CreateSupplierRequest,
  CreateSupplierResult,
  SupplierDetails
} from "@/services/suppliers/types";

// Inventory types
export type {
  FefoPlanRequest,
  StockMovementHistoryRequest,
  ExpiredBatchQueryRequest
} from "@/services/inventory/InventoryService";

// Purchase types
export type {
  PurchaseLineInput,
  IngestPurchaseRequest,
  IngestPurchaseResult,
  CancelPurchaseRequest,
  CancelPurchaseResult
} from "@/services/purchases/types";

// Sales types
export type {
  SalesInvoiceLineInput,
  CreateSalesInvoiceRequest,
  CreateSalesInvoiceResult,
  CancelSalesInvoiceRequest,
  CancelSalesInvoiceResult
} from "@/services/sales/types";

// Database types - commonly used
export type {
  CompanyRow,
  ProductRow,
  BatchRow,
  BatchPriceRow,
  CurrentInventoryRow,
  FefoAvailableBatchRow,
  FefoSelectionRow,
  StockBalanceRow,
  StockMovementRow,
  PurchaseRow,
  PurchaseItemRow,
  SalesInvoiceRow,
  SalesInvoiceLineRow,
  SalesInvoiceItemRow,
  CustomerLedgerEntryRow,
  SupplierLedgerEntryRow
} from "@/services/supabase/database.types";

export type {
  AppUserStatus,
  BatchStatus,
  InvoiceStatus,
  PartyStatus,
  ProductStatus,
  PurchaseStatus,
  CompanyUserRole,
  DocumentType,
  StockMovementType
} from "@/services/supabase/database.types";

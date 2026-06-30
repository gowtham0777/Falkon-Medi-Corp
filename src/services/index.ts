/**
 * Service Layer Exports - Medical Distribution ERP
 *
 * The service layer provides clean, typed access to business logic
 * without UI concerns. All services are:
 *
 * - Company-scoped (every operation is tied to a company)
 * - Transaction-safe (via RPC functions for financial writes)
 * - FEFO-aware (inventory consumption is deterministic)
 * - Error-rich (specific error codes for UI handling)
 *
 * Services are stateless—create a new instance per request.
 * Pass a Supabase client to each service constructor.
 *
 * Example:
 * ```
 * const salesService = new SalesService(supabaseClient);
 * const result = await salesService.createSalesInvoice({
 *   companyId: "company-123",
 *   customerId: "customer-456",
 *   invoiceDate: "2024-06-25",
 *   financialYear: "2024-25",
 *   postingKey: "req-abc-123",
 *   createdBy: "user-789",
 *   items: [...]
 * });
 * ```
 */

// Core utilities
export * from "./core/companyScope";
export * from "./core/errors";
export * from "./core/query";
export * from "./core/types";

// Services
export { CompanyService } from "./company/CompanyService";
export { CompanyMembershipService } from "./company/CompanyMembershipService";
export { AppUserService } from "./auth/AppUserService";
export { AuthService } from "./auth/AuthService";
export { BatchService } from "./batches/BatchService";
export { ProductService } from "./products/ProductService";
export { CustomerService } from "./customers/CustomerService";
export { SupplierService } from "./suppliers/SupplierService";
export { InventoryService } from "./inventory/InventoryService";
export { PurchaseService } from "./purchases/PurchaseService";
export { SalesService } from "./sales/SalesService";
export { SalesReadService } from "./sales/SalesReadService";
export { SalesHistoryService } from "./sales/SalesHistoryService";
export { SalesPostingService } from "./sales/SalesPostingService";
export { InvoiceNumberService } from "./invoices/InvoiceNumberService";
export { LedgerService } from "./ledger/LedgerService";

// Types
export * from "./customers/types";
export * from "./suppliers/types";
export * from "./purchases/types";
export * from "./sales/types";
export * from "./inventory/InventoryService";
export * from "./types";
export type { CompanyMembership } from "./company/CompanyMembershipService";
export type { AuthChange, AuthChangeHandler } from "./auth/AuthService";

// Supabase client and types
export * from "./supabase/client";
export * from "./supabase/database.types";

// HTTP utilities for REST APIs
export { ApiError, parseJsonResponse } from "./http";
export type { ApiResult } from "./http";

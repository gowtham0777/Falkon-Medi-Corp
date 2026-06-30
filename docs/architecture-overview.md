# Medical Distribution ERP - Service Layer Architecture

## Project Overview

This is **Phase 3** of a medical distribution ERP built on Supabase. Phase 3 implements the **service layer** with strong typing, clean business logic, and FEFO-safe inventory management.

## Technology Stack

- **TypeScript** - Strong typing for all interfaces
- **Supabase PostgreSQL** - Database with RLS policies
- **PostgREST** - Automatic REST API generation
- **RPC Functions** - Transaction-safe business logic
- **No UI** - Backend only (suitable for multiple frontends)

## Directory Structure

```
src/services/
├── core/                          # Fundamental utilities
│   ├── types.ts                  # DateRange, PageRequest, ServiceContext
│   ├── errors.ts                 # ServiceError, invariant(), mapPostgrestError()
│   ├── query.ts                  # unwrap(), unwrapList(), unwrapMaybe()
│   └── companyScope.ts           # Company-scoped request validation
│
├── supabase/                      # Database client and types
│   ├── client.ts                 # Supabase JS client factory
│   ├── database.types.ts         # Generated Row/Insert types
│   └── party.types.ts            # Customer/Supplier row types
│
├── company/                       # Company context
│   └── CompanyService.ts         # listAccessibleCompanies(), getCompany()
│
├── customers/                     # Customer party management
│   ├── CustomerService.ts        # Search, create, balance, status
│   └── types.ts                  # CustomerSearchRequest, CreateCustomerRequest
│
├── suppliers/                     # Supplier party management
│   ├── SupplierService.ts        # Search, create, balance, status
│   └── types.ts                  # SupplierSearchRequest, CreateSupplierRequest
│
├── products/                      # Product master
│   └── ProductService.ts         # Search, categories, HSN lookup
│
├── batches/                       # Batch lifecycle and pricing
│   └── BatchService.ts           # List, get, price history, expiry
│
├── inventory/                     # Stock visibility and FEFO
│   └── InventoryService.ts       # Current stock, FEFO plan, movements, expiry
│
├── purchases/                     # Purchase ingestion
│   ├── PurchaseService.ts        # Ingest, retrieve, list, analytics
│   └── types.ts                  # IngestPurchaseRequest, PurchaseLineInput
│
├── sales/                         # Sales invoicing
│   ├── SalesService.ts           # Create, retrieve, list, analytics
│   └── types.ts                  # CreateSalesInvoiceRequest, SalesInvoiceLineInput
│
├── invoices/                      # Document numbering
│   └── InvoiceNumberService.ts   # Reserve sequential invoice/purchase numbers
│
├── ledger/                        # Financial audit trail
│   └── LedgerService.ts          # Customer/supplier ledgers, balance history
│
├── http.ts                        # HTTP error handling (for REST APIs)
├── index.ts                       # Main service export
└── types.ts                       # Consolidated type exports
```

## Service Classes and Responsibilities

### 1. **CompanyService** - Company context
Provides company master data and GST state information.

**Methods:**
- `listAccessibleCompanies()` - For company selector
- `getCompany(companyId)` - Get company details (state code)
- `getCompanyByGstin(gstin)` - Lookup by GSTIN

**Why company state matters:**
- CGST/SGST apply if customer is in same state as company
- IGST applies if customer is in different state

### 2. **ProductService** - Product master
Product catalog, search, and categorization.

**Methods:**
- `searchProducts(companyId, search)` - Autocomplete
- `listCategories(companyId)` - Category list
- `getProduct(companyId, productId)` - Product details
- `getProductBySku(companyId, sku)` - Lookup by SKU
- `listProductsByCategory(companyId, categoryId)` - Filter by category
- `findProductsByHsn(companyId, hsnCode)` - Tax classification

**Key constraint:**
All products require batch tracking (enforced at DB level).

### 3. **BatchService** - Batch lifecycle
Batch identity, pricing, and shelf life management.

**Methods:**
- `listProductBatches(companyId, productId)` - All batches for a product
- `getBatch(companyId, batchId)` - Get batch details
- `getBatchByNumber(companyId, productId, batchNumber)` - Lookup by number
- `getActiveBatchPrice(companyId, batchId)` - Current price
- `getBatchPriceAsOf(companyId, batchId, date)` - Historical price
- `getBatchPriceHistory(companyId, batchId)` - All price records
- `isBatchExpired(batch, date)` - Check expiry
- `getDaysUntilExpiry(batch, fromDate)` - Days remaining

**Batch lifecycle:**
1. Created by purchase (one supplier line = one batch)
2. Prices set at purchase time
3. Prices can change (effective date windows)
4. Expiry is fixed at batch creation
5. Status: active → expired → disposed

### 4. **CustomerService** - Customer party
Customer master and settlement tracking.

**Methods:**
- `searchCustomers(companyId, search)` - Find by code/name/GSTIN
- `getCustomer(companyId, customerId)` - Get details
- `getCustomerByCode(companyId, code)` - Lookup by code
- `listActiveCustomers(companyId)` - All active customers
- `createCustomer(request)` - Register new customer
- `updateCustomerStatus(companyId, customerId, status)` - Block/unblock
- `getCustomerBalance(companyId, customerId)` - Outstanding balance

**Customer uniqueness:**
- Codes are unique per company
- GSTINs are unique per company (if provided)
- State code is required (for GST matching)

### 5. **SupplierService** - Supplier party
Supplier master and settlement tracking.

**Methods:**
- `searchSuppliers(companyId, search)` - Find by code/name/GSTIN
- `getSupplier(companyId, supplierId)` - Get details
- `getSupplierByCode(companyId, code)` - Lookup by code
- `listActiveSuppliers(companyId)` - All active suppliers
- `createSupplier(request)` - Register new supplier
- `updateSupplierStatus(companyId, supplierId, status)` - Block/unblock
- `getSupplierBalance(companyId, supplierId)` - Payable amount

**Supplier uniqueness:**
- Codes are unique per company
- GSTINs are unique per company (if provided)
- State code is required (for GST matching)

### 6. **InventoryService** - Stock visibility
Current inventory, FEFO planning, and traceability.

**Methods:**
- `getCurrentInventory(companyId)` - All products with stock
- `getProductInventory(companyId, productId)` - Stock for one product
- `getProductTotalQuantity(companyId, productId)` - Total quantity
- `listFefoAvailableBatches(companyId, productId)` - Sellable batches (FEFO order)
- `planFefoConsumption(companyId, productId, quantity)` - Allocation preview
- `getStockMovementHistory(companyId, productId, batchId)` - Audit trail
- `getExpiredBatches(companyId, asOfDate)` - Disposal candidates
- `hasAvailableStock(companyId, productId, quantity)` - Validation check

**Stock calculation:**
```
Current stock = SUM(quantity_delta) from stock_movements
where company_id = X
  and product_id = Y
  and batch_id = Z
```

### 7. **PurchaseService** - Purchase ingestion
Creates purchases and batches in one atomic transaction.

**Methods:**
- `ingestPurchase(request)` - Create purchase + batches
- `getPurchase(companyId, purchaseId)` - Purchase details
- `getPurchaseByNumber(companyId, number, fy)` - Lookup by number
- `listPurchaseItems(companyId, purchaseId)` - Line items
- `listSupplierPurchases(companyId, supplierId, range)` - Supplier history
- `getSupplierPurchaseTotal(companyId, supplierId, range)` - Analytics

**Purchase flow:**
1. Supplier sends invoice: SKU, batch number, expiry, quantity, rates
2. `ingestPurchase()` RPC creates:
   - `purchases` record (header)
   - `batches` record (if new batch number)
   - `batch_prices` record (purchase_rate, sale_rate, MRP)
   - `purchase_items` records (line details)
   - `stock_movements` records (type='purchase_in')
   - Tax breakdown aggregations
3. Stock is immediately available for sale

### 8. **SalesService** - Sales invoicing
Creates sales invoices with automatic FEFO batch allocation.

**Methods:**
- `createSalesInvoice(request)` - Create invoice + allocate batches
- `getInvoice(companyId, invoiceId)` - Invoice details
- `getInvoiceByNumber(companyId, number, fy)` - Lookup by number
- `listInvoiceItems(companyId, invoiceId)` - Line items
- `listCustomerInvoices(companyId, customerId, range)` - Customer history
- `getCustomerSalesTotal(companyId, customerId, range)` - Analytics

**Sales flow:**
1. Frontend requests: customer, invoice date, financial year, items (product + quantity)
2. `createSalesInvoice()` RPC:
   - Reserves next invoice number
   - For each item:
     a. Calls `select_fefo_batches()` → returns batch allocation plan
     b. Looks up batch prices and GST rate
     c. Calculates taxes (CGST/SGST or IGST based on state)
     d. Creates `sales_invoice_items` records
     e. Creates `stock_movements` records (type='sales_out')
   - Aggregates tax breakdown
3. Invoice is immediately posted (no draft mode)
4. Stock is immediately consumed

### 9. **InvoiceNumberService** - Sequential numbering
Reserves sequential invoice and purchase numbers per company/document type/financial year.

**Methods:**
- `reserveNextNumber(companyId, docType, fy)` - Get next number

**Numbering logic:**
- Number is reserved before creation
- Format: prefix + zero-padded number
- Example: "SI00042" (sales_invoice, number 42)
- Numbers cannot be reused (gaps OK)

### 10. **LedgerService** - Financial audit trail
Party ledgers (customer and supplier) for settlement and reporting.

**Methods:**
- `getCustomerLedger(companyId, customerId, range)` - Customer entries
- `getSupplierLedger(companyId, supplierId, range)` - Supplier entries
- `getCustomerLedgerSummary(companyId, customerId, range)` - Aggregate by type
- `getSupplierLedgerSummary(companyId, supplierId, range)` - Aggregate by type
- `getCustomerBalanceAsOf(companyId, customerId, date)` - Historical balance
- `getSupplierBalanceAsOf(companyId, supplierId, date)` - Historical balance

**Ledger entries:**
- Immutable, append-only
- Every invoice, purchase, payment creates entries
- Balance = opening_balance + sum(debit - credit) up to date

## Critical Design Patterns

### 1. Company Scope is Mandatory

Every service method that takes `companyId` validates it:

```typescript
assertCompanyScope(companyId);
```

This ensures:
- No cross-company data leaks
- Works with Supabase RLS policies
- Prevents accidental multi-company queries

### 2. No Direct Database Writes to Stock Tables

✅ **Correct:**
```
Stock change → stock_movements RPC
              → creates stock_movements row
              → Current inventory is derived query
```

❌ **Wrong:**
```
Stock change → UPDATE current_inventory SET quantity = X
              → Loses traceability
              → Cannot trace stock back to source
```

### 3. Financial Records are Immutable

✅ **After posting:**
```
Invoice is read-only
Can cancel (with reason)
Can create returns (linking back to original)
Cannot edit
```

### 4. FEFO Allocation is Automatic

✅ **Sales:**
```
Developer inputs: product_id, quantity
RPC outputs: [batch_1 (60 units), batch_2 (40 units)]
No manual batch selection
No "use fresh stock instead of expiring"
```

### 5. GST Calculation is Database-Enforced

✅ **Constraint in DB:**
```
if (company_state == customer_state) {
  cgst + sgst = rate_percent
  igst = 0
} else {
  cgst = 0
  sgst = 0
  igst = rate_percent
}
```

Frontend never calculates GST.

### 6. Errors are Semantic

All errors throw `ServiceError` with a code:

```typescript
switch (error.code) {
  case "insufficient_stock": // ← Specific
  case "conflict":
  case "bad_request":
  case "forbidden":
  case "database_error":
}
```

## Error Handling Strategy

### ServiceError

All services throw `ServiceError` on failure:

```typescript
export type ServiceErrorCode =
  | "bad_request"        // Invalid input
  | "not_found"          // Resource missing
  | "conflict"           // Duplicate key
  | "insufficient_stock" // FEFO failed
  | "forbidden"          // RLS denied
  | "unauthorized"       // Auth required
  | "database_error";    // DB error
```

### Usage

```typescript
try {
  const invoice = await salesService.createSalesInvoice(request);
} catch (err) {
  if (err instanceof ServiceError) {
    switch (err.code) {
      case "insufficient_stock":
        ui.error(`Not enough stock. Available: X, Needed: Y`);
        break;
      case "conflict":
        ui.error("Duplicate data - Customer code already exists");
        break;
      case "forbidden":
        ui.error("You don't have access to this company");
        break;
      default:
        ui.error("An error occurred. Please try again.");
        logError(err);
    }
  }
}
```

## Type Safety

All imports are from `@/services`:

```typescript
import {
  // Services
  SalesService,
  PurchaseService,
  CustomerService,
  InventoryService,
  
  // Types
  CreateSalesInvoiceRequest,
  SalesInvoiceLineInput,
  CustomerDetails,
  
  // Error handling
  ServiceError,
  invariant,
  
  // Database types
  SalesInvoiceRow,
  BatchRow,
  StockMovementRow
} from "@/services";
```

## Testing

Each service is stateless and injectable:

```typescript
describe("SalesService", () => {
  let salesService: SalesService;
  let mockDb: AppSupabaseClient;

  beforeEach(() => {
    mockDb = createMockSupabaseClient();
    salesService = new SalesService(mockDb);
  });

  it("creates invoice with FEFO allocation", async () => {
    const result = await salesService.createSalesInvoice({
      companyId: "co-1",
      customerId: "cust-1",
      invoiceDate: "2024-06-25",
      financialYear: "2024-25",
      items: [{ productId: "prod-1", quantity: 100 }]
    });

    expect(result.invoiceId).toBeDefined();
  });
});
```

## Next Phases

### Phase 4: API Routes
Create REST API endpoints wrapping services:
```typescript
POST /api/sales/invoices
  → SalesService.createSalesInvoice()
  → Returns JSON response
```

### Phase 5: Frontend UI
Build React/Vue components consuming services via API.

### Phase 6: Reports
Generate financial statements, tax compliance reports, stock cards.

### Phase 7: Analytics
Dashboards, sales trends, supplier performance, expiry predictions.

## Files Checklist

- [x] src/services/core/types.ts - DateRange, PageRequest, BatchStock, ProductInventory, PartySummary
- [x] src/services/core/errors.ts - ServiceError, mapPostgrestError, invariant, isServiceError
- [x] src/services/core/query.ts - unwrap, unwrapMaybe, unwrapList, checkSuccess
- [x] src/services/core/companyScope.ts - CompanyScopedRequest, assertCompanyScope
- [x] src/services/company/CompanyService.ts - listAccessibleCompanies, getCompany, getCompanyByGstin
- [x] src/services/products/ProductService.ts - searchProducts, listCategories, getProduct, listProductsByCategory
- [x] src/services/batches/BatchService.ts - listProductBatches, getActiveBatchPrice, getBatchPriceAsOf, isBatchExpired
- [x] src/services/customers/CustomerService.ts - searchCustomers, createCustomer, getCustomer, getCustomerBalance
- [x] src/services/customers/types.ts - CustomerSearchRequest, CreateCustomerRequest, CustomerDetails
- [x] src/services/suppliers/SupplierService.ts - searchSuppliers, createSupplier, getSupplier, getSupplierBalance
- [x] src/services/suppliers/types.ts - SupplierSearchRequest, CreateSupplierRequest, SupplierDetails
- [x] src/services/inventory/InventoryService.ts - getCurrentInventory, listFefoAvailableBatches, planFefoConsumption, getStockMovementHistory
- [x] src/services/purchases/PurchaseService.ts - ingestPurchase, getPurchase, listPurchaseItems
- [x] src/services/purchases/types.ts - IngestPurchaseRequest, PurchaseLineInput
- [x] src/services/sales/SalesService.ts - createSalesInvoice, getInvoice, listInvoiceItems
- [x] src/services/sales/types.ts - CreateSalesInvoiceRequest, SalesInvoiceLineInput
- [x] src/services/invoices/InvoiceNumberService.ts - reserveNextNumber
- [x] src/services/ledger/LedgerService.ts - getCustomerLedger, getSupplierLedger, getCustomerBalanceAsOf, getSupplierBalanceAsOf
- [x] src/services/supabase/client.ts - createSupabaseServiceClient
- [x] src/services/supabase/database.types.ts - Row/Insert types (auto-generated)
- [x] src/services/supabase/party.types.ts - CustomerRow, SupplierRow
- [x] src/services/index.ts - Main exports
- [x] src/services/types.ts - Consolidated type exports
- [x] src/services/http.ts - HTTP error handling
- [x] docs/service-layer.md - Architecture and usage guide
- [x] docs/architecture-overview.md - This file

## Summary

The service layer provides:

1. **Type Safety** - TypeScript interfaces for all data
2. **Company Scoping** - Multi-tenant isolation
3. **Transaction Safety** - RPC functions for atomic writes
4. **FEFO Allocation** - Deterministic batch selection
5. **Traceability** - Stock movements linked to source
6. **Immutability** - Financial records cannot be edited
7. **Error Handling** - Semantic error codes for UI
8. **Documentation** - Inline comments explaining why, not what

This foundation supports multiple frontends, API layers, and AI integrations without code duplication or logic leaks.

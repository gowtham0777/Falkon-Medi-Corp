# Service Layer Architecture

## Overview

The service layer is the backend abstraction for the Medical Distribution ERP. It provides:

- **Type-safe database access** via Supabase JS client
- **Company-scoped operations** (every call includes `companyId`)
- **Transaction safety** (financial writes via PostgreSQL RPC)
- **FEFO batch allocation** (automatic, deterministic)
- **Rich error handling** (semantic error codes for UI)
- **Audit trails** (document traceability via stock_movements)

## Core Principles

### 1. **No UI Logic in Services**

Services do not render, format, or filter for display. They return raw data.
Formatting is a frontend concern.

```typescript
// ✅ Good: Raw ledger entries
const entries = await ledgerService.getCustomerLedger(companyId, customerId);

// ❌ Bad: Formatted for display (frontend job)
const formatted = entries.map(e => ({
  date: format(e.entry_date, "dd-MMM"),
  type: e.entry_type.toUpperCase(),
  amount: `₹${e.debit_amount || e.credit_amount}`
}));
```

### 2. **Company-Scoped Everything**

Every service operation requires `companyId`. This:
- Enables multi-tenant isolation
- Prevents accidental cross-company queries
- Works with Supabase RLS policies

```typescript
// ✅ All operations are scoped
const customer = await customerService.getCustomer(companyId, customerId);

// ❌ companyId is mandatory
assertCompanyScope(companyId); // Throws if missing or invalid
```

### 3. **Database-First Enforcement**

Validation happens at the database layer:
- Foreign key constraints
- Check constraints (amounts, dates, quantities)
- Unique constraints (codes, invoice numbers)
- RLS policies (access control)

Services throw mapped database errors, not custom business logic errors.

```typescript
try {
  await customerService.createCustomer({
    companyId,
    code: "DUP", // Already exists
    // ...
  });
} catch (err) {
  if (err instanceof ServiceError && err.code === "conflict") {
    // Handle duplicate gracefully
  }
}
```

### 4. **Immutable Financial Records**

Invoices and purchases cannot be edited after posting. They can only be:
- Viewed (read-only queries)
- Cancelled (with reason and timestamp)
- Linked to returns/adjustments

```typescript
// ✅ View an invoice
const invoice = await salesService.getInvoice(companyId, invoiceId);

// ❌ Invoices are never updated
// await salesService.updateInvoice(...); // ← Does not exist
```

### 5. **Stock Changes via Movements**

**Never update inventory tables directly.** All stock changes go through `stock_movements`:

```
Purchase RPC ingest_purchase_transaction
  ↓
  Creates batches
  Creates purchase_items (line details)
  Creates stock_movements (type='purchase_in')
  ↓
Current inventory is derived from stock_movements
```

Sales are identical:
```
Sales RPC create_sales_invoice_transaction
  ↓
  Selects FEFO batches
  Creates sales_invoice_items
  Creates stock_movements (type='sales_out')
  ↓
Current inventory updated
```

This ensures traceability: any stock change traces back to its source document.

### 6. **FEFO Allocation is Automatic**

Sales automatically allocate batches using FEFO (First Expiry, First Out):

```typescript
// Developer writes: quantity
const result = await salesService.createSalesInvoice({
  items: [
    { productId: "prod-1", quantity: 100 } // "Which batches?"
  ]
});

// RPC logic (create_sales_invoice_transaction):
// 1. Call select_fefo_batches(product_id=prod-1, quantity=100)
// 2. Returns: [
//      { batch_id: "b1", expiry: "2024-08-15", allocated: 60 },
//      { batch_id: "b2", expiry: "2024-09-20", allocated: 40 }
//    ]
// 3. Create sales_invoice_items for each batch
// 4. Create stock_movements linking items to batches
```

No manual batch selection. No room for "use fresh stock instead of expiring." FEFO is deterministic.

### 7. **GST Calculation Matches Database**

GST logic mirrors database constraints:

```typescript
// In RPC:
if (company.state_code === customer.state_code) {
  cgst = taxable * gst_rate.cgst_percent / 100;
  sgst = taxable * gst_rate.sgst_percent / 100;
  igst = 0;
} else {
  cgst = 0;
  sgst = 0;
  igst = taxable * gst_rate.igst_percent / 100;
}

// Database constraint ensures:
// cgst + sgst = igst (only one applies)
```

Frontend never calculates GST. Never.

## Service Classes

### CompanyService

**Purpose:** Company master access and multi-company context.

**Key Methods:**
- `listAccessibleCompanies()` → active companies for selector
- `getCompany(companyId)` → company details + state code
- `getCompanyByGstin(gstin)` → lookup by GSTIN

**Why:** Companies define GST state (determines CGST/SGST vs IGST).

### ProductService

**Purpose:** Product search and master data.

**Key Methods:**
- `searchProducts(companyId, search)` → autocomplete
- `getProduct(companyId, productId)` → details
- `listProductsByCategory(companyId, categoryId)` → filtering
- `findProductsByHsn(companyId, hsnCode)` → tax classification

**Why:** Products are referenced in every sale and purchase. Cached heavily by frontends.

### BatchService

**Purpose:** Batch lifecycle and pricing.

**Key Methods:**
- `listProductBatches(companyId, productId)` → all batches
- `getBatch(companyId, batchId)` → batch details
- `getActiveBatchPrice(companyId, batchId)` → current price
- `getBatchPriceAsOf(companyId, batchId, date)` → historical price
- `isBatchExpired(batch, date)` → expiry check
- `getDaysUntilExpiry(batch, fromDate)` → expiry countdown

**Why:** Batches are medicine identifiers. Prices vary over time. Expiry is critical.

### CustomerService

**Purpose:** Customer party master and balance calculation.

**Key Methods:**
- `searchCustomers(companyId, search)` → find customers
- `createCustomer(request)` → register new customer
- `getCustomer(companyId, customerId)` → customer details
- `updateCustomerStatus(companyId, customerId, status)` → block/unblock
- `getCustomerBalance(companyId, customerId)` → settlement amount

**Why:** Sales are linked to customers. Credit limits and balances control order approval.

### SupplierService

**Purpose:** Supplier party master and balance calculation.

**Key Methods:**
- `searchSuppliers(companyId, search)` → find suppliers
- `createSupplier(request)` → register new supplier
- `getSupplier(companyId, supplierId)` → supplier details
- `updateSupplierStatus(companyId, supplierId, status)` → block/unblock
- `getSupplierBalance(companyId, supplierId)` → payable amount

**Why:** Purchases are linked to suppliers. Balances control payment authorizations.

### InventoryService

**Purpose:** Stock visibility and FEFO planning.

**Key Methods:**
- `getCurrentInventory(companyId)` → all products with stock
- `listFefoAvailableBatches(companyId, productId)` → sellable batches
- `planFefoConsumption(companyId, productId, qty)` → allocation preview
- `getStockMovementHistory(companyId, productId, batchId)` → audit trail
- `getExpiredBatches(companyId, asOfDate)` → disposal list
- `hasAvailableStock(companyId, productId, qty)` → validation

**Why:** Stock is derived from movements, not stored. Planning ensures FEFO compliance.

### PurchaseService

**Purpose:** Purchase ingestion and batch creation.

**Key Methods:**
- `ingestPurchase(request)` → create purchase + batches
- `getPurchase(companyId, purchaseId)` → purchase details
- `listPurchaseItems(companyId, purchaseId)` → line items
- `listSupplierPurchases(companyId, supplierId)` → supplier history
- `getSupplierPurchaseTotal(companyId, supplierId, range)` → analytics

**Why:** Purchases are how batches enter the system. One supplier line = one batch.

### SalesService

**Purpose:** Sales invoice creation with FEFO allocation.

**Key Methods:**
- `createSalesInvoice(request)` → create invoice + allocate batches
- `getInvoice(companyId, invoiceId)` → invoice details
- `listInvoiceItems(companyId, invoiceId)` → line items
- `listCustomerInvoices(companyId, customerId, range)` → customer history
- `getCustomerSalesTotal(companyId, customerId, range)` → analytics

**Why:** Sales are the primary transaction. FEFO allocation is automatic via RPC.

### InvoiceNumberService

**Purpose:** Sequential document numbering.

**Key Methods:**
- `reserveNextNumber(companyId, docType, fy)` → next invoice number

**Why:** Numbers must be reserved before display (cannot reuse gaps in sequence).

### LedgerService

**Purpose:** Party ledger and balance history.

**Key Methods:**
- `getCustomerLedger(companyId, customerId, range)` → customer entries
- `getSupplierLedger(companyId, supplierId, range)` → supplier entries
- `getCustomerBalanceAsOf(companyId, customerId, date)` → historical balance
- `getSupplierBalanceAsOf(companyId, supplierId, date)` → historical balance
- `getCustomerLedgerSummary(companyId, customerId, range)` → aggregate by type
- `getSupplierLedgerSummary(companyId, supplierId, range)` → aggregate by type

**Why:** Ledgers are immutable, append-only. Balance is sum of entries, not stored.

## Error Handling

### ServiceError

All service operations throw `ServiceError` on failure:

```typescript
export type ServiceErrorCode =
  | "bad_request"        // 400: Invalid input
  | "not_found"          // 404: Resource missing
  | "conflict"           // 409: Duplicate key
  | "insufficient_stock" // 422: FEFO failed
  | "forbidden"          // 403: RLS denied
  | "unauthorized"       // 401: Auth required
  | "database_error";    // 500: Generic failure
```

**Usage:**

```typescript
try {
  await salesService.createSalesInvoice(request);
} catch (err) {
  if (err instanceof ServiceError) {
    switch (err.code) {
      case "insufficient_stock":
        // Show: "Not enough stock. Available: X, Requested: Y"
        break;
      case "conflict":
        // Show: "Customer code already exists"
        break;
      case "bad_request":
        // Show: "Invalid input: " + err.message
        break;
      case "forbidden":
        // Show: "You don't have permission for this company"
        break;
      default:
        // Show: "An error occurred. Please try again."
        logError(err);
    }
  }
}
```

### Validation

Input validation happens in two places:

1. **Service layer** (invariant checks)
   ```typescript
   invariant(quantity > 0, "Quantity must be positive.");
   ```

2. **Database layer** (constraints)
   - Foreign keys
   - Check constraints
   - Unique constraints
   - RLS policies

Database errors are mapped to `ServiceError` with semantic codes.

## Usage Example

### Complete Sales Flow

```typescript
import {
  CompanyService,
  ProductService,
  CustomerService,
  InventoryService,
  SalesService,
  InvoiceNumberService
} from "@/services";
import { createSupabaseServiceClient } from "@/services/supabase/client";

// Initialize
const supabase = createSupabaseServiceClient(url, key);
const companyService = new CompanyService(supabase);
const customerService = new CustomerService(supabase);
const productService = new ProductService(supabase);
const inventoryService = new InventoryService(supabase);
const salesService = new SalesService(supabase);
const invoiceNumberService = new InvoiceNumberService(supabase);

// 1. Get company context
const company = await companyService.getCompany(companyId);
console.log("Company:", company.legal_name, `State: ${company.state_code}`);

// 2. Search for customer
const customers = await customerService.searchCustomers({
  companyId,
  search: "ABC Pharmacy"
});
const customer = customers[0];
console.log("Customer:", customer.name, `State: ${customer.stateCode}`);

// 3. Search for products
const products = await productService.searchProducts({
  companyId,
  search: "Paracetamol"
});
console.log("Products found:", products.length);

// 4. Check stock availability
for (const product of products) {
  const stock = await inventoryService.hasAvailableStock(companyId, product.id, 100);
  console.log(`${product.name}: ${stock.available} available, sufficient: ${stock.sufficient}`);
}

// 5. Preview FEFO allocation
const allocation = await inventoryService.planFefoConsumption({
  companyId,
  productId: products[0].id,
  quantity: 100
});
console.log("Allocation plan:", allocation);

// 6. Reserve invoice number
const invoiceNumber = await invoiceNumberService.reserveNextNumber({
  companyId,
  documentType: "sales_invoice",
  financialYear: "2024-25"
});
console.log("Invoice number:", invoiceNumber);

// 7. Create invoice (automatic FEFO allocation)
const result = await salesService.createSalesInvoice({
  companyId,
  customerId: customer.id,
  invoiceDate: "2024-06-25",
  financialYear: "2024-25",
  items: [
    {
      productId: products[0].id,
      quantity: 100,
      discountAmount: 0
    }
  ]
});
console.log("Invoice created:", result.invoiceId);

// 8. Retrieve invoice details
const invoice = await salesService.getInvoice(companyId, result.invoiceId);
console.log("Invoice total:", invoice.total_amount);
```

### Error Handling

```typescript
try {
  const result = await salesService.createSalesInvoice({
    companyId,
    customerId,
    invoiceDate: "2024-06-25",
    financialYear: "2024-25",
    items: [{ productId, quantity: 1000 }] // Probably too much
  });
} catch (err) {
  if (err instanceof ServiceError) {
    if (err.code === "insufficient_stock") {
      console.log("Not enough stock:", err.message);
    } else if (err.code === "bad_request") {
      console.log("Invalid input:", err.message);
    } else if (err.code === "forbidden") {
      console.log("Access denied:", err.message);
    } else {
      console.log("System error:", err.message);
    }
  } else {
    console.error("Unknown error:", err);
  }
}
```

## Testing

Services are stateless, so each test can create isolated instances:

```typescript
describe("SalesService", () => {
  let salesService: SalesService;
  let supabase: AppSupabaseClient;

  beforeEach(() => {
    supabase = createMockSupabaseClient();
    salesService = new SalesService(supabase);
  });

  it("creates sales invoice with FEFO allocation", async () => {
    const result = await salesService.createSalesInvoice({
      companyId: "company-1",
      customerId: "customer-1",
      invoiceDate: "2024-06-25",
      financialYear: "2024-25",
      items: [{ productId: "prod-1", quantity: 50 }]
    });

    expect(result.invoiceId).toBeDefined();
  });

  it("throws on insufficient stock", async () => {
    await expect(
      salesService.createSalesInvoice({
        companyId: "company-1",
        customerId: "customer-1",
        invoiceDate: "2024-06-25",
        financialYear: "2024-25",
        items: [{ productId: "prod-1", quantity: 10000 }]
      })
    ).rejects.toThrow(ServiceError);
  });
});
```

## Performance Considerations

1. **Indexes**: Database has indexes on company_id, product_id, batch_id, dates.
2. **Queries**: Most queries fetch only needed columns.
3. **Caching**: Frontend caches product/batch/customer lists (they change rarely).
4. **Pagination**: Use `limit` and `offset` for large datasets.
5. **Partitioning**: For 1M+ records, partition tables by company or financial year.

## Security

1. **RLS Policies**: Database enforces company scoping via RLS.
2. **Company Scope Assertion**: Every service checks `companyId` is valid.
3. **Immutable Records**: Financial records cannot be edited after posting.
4. **Audit Trail**: All stock changes traced via `stock_movements`.
5. **Type Safety**: TypeScript prevents invalid field access.

## Next Steps

- [ ] Add customer credit limit checks to sales service
- [ ] Add supplier payment approval workflow
- [ ] Add batch recall and disposal workflows
- [ ] Add inventory adjustment (manual stock corrections)
- [ ] Add payment settlement logic
- [ ] Add tax return generation (GSTR-1, GSTR-2)

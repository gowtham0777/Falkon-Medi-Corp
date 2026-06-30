/**
 * Date range for filtering queries (ISO 8601 dates).
 * Both bounds are inclusive if provided.
 */
export interface DateRange {
  from?: string;
  to?: string;
}

/**
 * Pagination parameters for list operations.
 * Limit is the number of records to return.
 * Offset is the number of records to skip.
 */
export interface PageRequest {
  limit?: number;
  offset?: number;
}

/**
 * Optional execution context with actor information.
 * Used for audit trail and permission tracking.
 */
export interface ServiceContext {
  actorUserId?: string | null;
}

/**
 * Batch stock information with pricing.
 * Represents a specific product batch in a specific location.
 */
export interface BatchStock {
  batchId: string;
  batchNumber: string;
  quantity: number;
  expiryDate: string;
  saleRate: number;
  mrp: number;
}

/**
 * Product inventory snapshot including all batches and total quantity.
 * Used for inventory dashboards and stock cards.
 */
export interface ProductInventory {
  productId: string;
  productName: string;
  productSku: string;
  totalQuantity: number;
  batches: BatchStock[];
}

/**
 * Stock traceability record from document to physical movement.
 * Allows tracing any physical inventory change back to its source document.
 */
export interface StockTraceability {
  movementId: string;
  productId: string;
  batchId: string;
  quantity: number;
  movementType: string;
  sourceDocumentType: string | null;
  sourceDocumentId: string | null;
  movementDate: string;
  reason: string | null;
}

/**
 * Party (customer or supplier) summary with balance information.
 * Used for party-scoped analytics and ledger queries.
 */
export interface PartySummary {
  partyId: string;
  partyCode: string;
  partyName: string;
  gstin: string | null;
  openingBalance: number;
  currentBalance: number;
  status: "active" | "inactive" | "blocked";
}

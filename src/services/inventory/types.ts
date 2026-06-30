import type { BatchStatus, CompanyUserRole, DocumentType, StockMovementType } from "../supabase/database.types.js";

interface CompanyScopedRequest {
  companyId: string;
}

interface DateRange {
  from?: string;
  to?: string;
}

interface PagedResult<TItem> {
  items: TItem[];
  total: number;
}

export type StockFilter = "all" | "in_stock" | "out_of_stock" | "low_stock";
export type ExpiryFilter = "all" | "within_30" | "within_60" | "within_90" | "expired";
export type InventorySort = "product_expiry" | "expiry_asc" | "product_name" | "available_quantity" | "updated_desc";
export type ExpiryStatus = "Expired" | "Expiring within 30 days" | "Expiring within 60 days" | "Expiring within 90 days" | "Safe";
export type StockStatus = "Out of stock" | "Low stock" | "Available";

export interface InventoryListFilters extends CompanyScopedRequest {
  search?: string;
  status?: BatchStatus;
  expiryFilter?: ExpiryFilter;
  stockFilter?: StockFilter;
  manufacturerId?: string;
  categoryId?: string;
  lowStockThreshold?: number;
  limit?: number;
  offset?: number;
  sort?: InventorySort;
}

export interface InventoryRecord {
  id: string;
  companyId: string;
  productId: string;
  batchId: string;
  productName: string;
  genericName: string | null;
  manufacturerId: string | null;
  manufacturerName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  hsnCode: string;
  gstPercent: number;
  batchNumber: string;
  manufacturingDate: string | null;
  expiryDate: string;
  batchStatus: BatchStatus;
  quantityOnHand: number;
  purchaseRate: number | null;
  sellingRate: number | null;
  mrp: number | null;
  priceEffectiveDate: string | null;
  lastMovementAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProductStockSummaryRecord {
  productId: string;
  productName: string;
  manufacturerName: string | null;
  categoryName: string | null;
  totalQuantity: number;
  activeBatchCount: number;
  nearestExpiry: string | null;
  expiringQuantity: number;
  status: "In Stock" | "Out of Stock" | "Low Stock";
}

export interface FefoBatchRecord {
  rank: number;
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  availableQuantity: number;
  sellingRate: number | null;
  mrp: number | null;
  recommended: boolean;
}

export interface FefoPreviewRow extends FefoBatchRecord {
  allocatedQuantity: number;
}

export interface FefoPreviewResult {
  requestedQuantity: number;
  allocatedQuantity: number;
  remainingQuantity: number;
  rows: FefoPreviewRow[];
}

export interface BatchPriceHistoryRecord {
  id: string;
  purchaseRate: number;
  sellingRate: number;
  mrp: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  createdAt: string;
}

export interface InventoryOverview {
  activeProductCount: number;
  availableStockQuantity: number;
  currentStockValue: number;
  lowStockProducts: number;
  expiredBatches: number;
  expiringWithin30Days: number;
  expiringWithin60Days: number;
  expiringWithin90Days: number;
}

export interface StockMovementFilters extends CompanyScopedRequest {
  productId?: string;
  batchId?: string;
  movementType?: StockMovementType;
  sourceDocumentType?: DocumentType;
  dateRange?: DateRange;
  limit?: number;
  offset?: number;
}

export interface StockMovementRecord {
  id: string;
  productId: string;
  productName: string;
  batchId: string;
  batchNumber: string;
  movementType: StockMovementType;
  movementDate: string;
  quantityDelta: number;
  sourceDocumentType: DocumentType | null;
  sourceDocumentReference: string | null;
  reason: string | null;
  userId: string | null;
}

export interface InventoryReconciliationMismatch {
  productId: string;
  productName: string;
  batchId: string;
  batchNumber: string;
  cachedStock: number;
  movementDerivedStock: number;
  difference: number;
}

export interface InventoryReconciliationStatus {
  checkedAt: string;
  totalMismatches: number;
  items: InventoryReconciliationMismatch[];
}

export interface InventoryServiceContract {
  listCurrentInventory(filters: InventoryListFilters): Promise<PagedResult<InventoryRecord>>;
  getBatchInventory(companyId: string, batchId: string): Promise<InventoryRecord>;
  getProductStockSummary(filters: InventoryListFilters): Promise<PagedResult<ProductStockSummaryRecord>>;
  listFefoBatches(companyId: string, productId: string): Promise<FefoBatchRecord[]>;
  previewFefoAllocation(request: { companyId: string; productId: string; quantity: number }): Promise<FefoPreviewResult>;
  listBatchPriceHistory(companyId: string, batchId: string): Promise<BatchPriceHistoryRecord[]>;
  getInventoryOverview(filters: Pick<InventoryListFilters, "companyId" | "lowStockThreshold">): Promise<InventoryOverview>;
  listExpiringBatches(filters: InventoryListFilters): Promise<PagedResult<InventoryRecord>>;
  listExpiredBatches(filters: InventoryListFilters): Promise<PagedResult<InventoryRecord>>;
  listLowStock(filters: InventoryListFilters): Promise<PagedResult<InventoryRecord>>;
  listStockMovements(filters: StockMovementFilters): Promise<PagedResult<StockMovementRecord>>;
  getInventoryReconciliationStatus(companyId: string): Promise<InventoryReconciliationStatus>;
}

const reconciliationRoles = new Set<CompanyUserRole>(["owner", "admin", "manager", "accountant"]);

export function canViewInventoryReconciliation(role: CompanyUserRole | null): boolean {
  return role !== null && reconciliationRoles.has(role);
}

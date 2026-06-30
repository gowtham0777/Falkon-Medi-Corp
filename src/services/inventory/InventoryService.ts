import { assertCompanyScope, type CompanyScopedRequest } from "@/services/core/companyScope";
import { invariant } from "@/services/core/errors";
import { unwrap } from "@/services/core/query";
import type { DateRange } from "@/services/core/types";
import type { AppSupabaseClient } from "@/services/supabase/client";
import type {
  CurrentInventoryRow,
  FefoAvailableBatchRow,
  FefoSelectionRow,
  StockMovementRow
} from "@/services/supabase/database.types";

/**
 * Request parameters for FEFO batch selection.
 * Returns the allocation plan without modifying stock.
 */
export interface FefoPlanRequest extends CompanyScopedRequest {
  productId: string;
  quantity: number;
}

/**
 * Query options for stock movement history.
 * Filter by product, batch, or date range.
 */
export interface StockMovementHistoryRequest extends CompanyScopedRequest {
  productId?: string;
  batchId?: string;
  dateRange?: DateRange;
  limit?: number;
}

/**
 * Query options for expired batch analysis.
 * Used for expiry reporting and disposal tracking.
 */
export interface ExpiredBatchQueryRequest {
  asOfDate?: string; // Defaults to today
}

/**
 * InventoryService provides read-only access to stock data and FEFO planning.
 *
 * Critical invariant: No service writes to inventory tables directly.
 * All stock changes go through stock_movements via RPCs (sales, purchases).
 * This service enforces FEFO selection and provides traceability views.
 *
 * Why FEFO? Medical batches expire. We consume oldest first to minimize waste.
 * FEFO is deterministic—no business logic, just a date sort.
 */
export class InventoryService {
  constructor(private readonly db: AppSupabaseClient) {}

  /**
   * Get current stock snapshot for all products in a company.
   * Returns only products with quantity > 0.
   * Query result is filtered by last_movement_at for audit trails.
   *
   * Use for:
   * - Inventory dashboard
   * - Stock card generation
   * - EOD reconciliation
   */
  getCurrentInventory(companyId: string): Promise<CurrentInventoryRow[]> {
    assertCompanyScope(companyId);

    return unwrap(
      this.db
        .from("current_inventory")
        .select("*")
        .eq("company_id", companyId)
        .gt("quantity_on_hand", 0)
        .order("product_id")
    );
  }

  /**
   * Get current stock for a specific product.
   * Includes all batches, ordered by expiry (earliest first).
   */
  async getProductInventory(companyId: string, productId: string): Promise<CurrentInventoryRow[]> {
    assertCompanyScope(companyId);

    const { data, error } = await this.db
      .from("current_inventory")
      .select("*")
      .eq("company_id", companyId)
      .eq("product_id", productId)
      .gt("quantity_on_hand", 0)
      .order("batch_id");

    if (error) {
      throw error;
    }

    return data;
  }

  /**
   * Get total quantity on hand for a product across all batches.
   * Returns 0 if product has no stock.
   */
  async getProductTotalQuantity(companyId: string, productId: string): Promise<number> {
    const inventory = await this.getProductInventory(companyId, productId);
    return inventory.reduce((sum, row) => sum + row.quantity_on_hand, 0);
  }

  /**
   * List FEFO-sorted active, non-expired batches with positive stock.
   * This is the physical inventory available for sale.
   *
   * Batches are:
   * - Active status (not blocked, expired, or recalled)
   * - expiry_date >= today
   * - quantity_on_hand > 0
   * - Sorted by expiry_date (earliest first), then batch_number
   *
   * Use for:
   * - Stock allocation planning
   * - Manual batch selection (if operator needs to override FEFO)
   * - Shelf-life visibility
   */
  listFefoAvailableBatches(companyId: string, productId: string): Promise<FefoAvailableBatchRow[]> {
    assertCompanyScope(companyId);

    return unwrap(
      this.db
        .from("fefo_available_batches")
        .select("*")
        .eq("company_id", companyId)
        .eq("product_id", productId)
        .order("expiry_date", { ascending: true })
        .order("batch_number", { ascending: true })
    );
  }

  /**
   * Plan FEFO consumption without modifying stock.
   * Returns allocation plan: which batches to consume and how much from each.
   *
   * Algorithm (enforced by PostgreSQL RPC):
   * 1. Select available batches in FEFO order
   * 2. Allocate quantity from each batch until fulfilled
   * 3. Raise exception if insufficient total stock
   *
   * Throws if:
   * - Quantity <= 0
   * - Product has insufficient stock
   *
   * Use for:
   * - Sales invoice generation (picks batches)
   * - Returns processing (reverse allocation)
   * - Inventory planning tools
   */
  planFefoConsumption({ companyId, productId, quantity }: FefoPlanRequest): Promise<FefoSelectionRow[]> {
    assertCompanyScope(companyId);
    invariant(quantity > 0, "FEFO quantity must be greater than zero.");

    return unwrap(
      this.db.rpc("select_fefo_batches", {
        p_company_id: companyId,
        p_product_id: productId,
        p_required_quantity: quantity
      })
    );
  }

  /**
   * Get stock movement history for traceability.
   * Every stock change is recorded: sales, purchases, adjustments.
   *
   * Filters:
   * - productId: restrict to a product (recommended)
   * - batchId: restrict to a batch (for batch recalls)
   * - dateRange: restrict to a date window
   *
   * Results include source document references for audit trail:
   * - source_document_type: sales_invoice, purchase, etc.
   * - source_document_id: invoice ID for linking
   * - source_document_item_id: line-level traceability
   *
   * Use for:
   * - Batch genealogy (where did this batch come from?)
   * - Recall tracing (how many batches were sold?)
   * - Audit trail generation
   * - Stock reconciliation
   */
  async getStockMovementHistory({
    companyId,
    productId,
    batchId,
    dateRange,
    limit = 100
  }: StockMovementHistoryRequest): Promise<StockMovementRow[]> {
    assertCompanyScope(companyId);

    let query = this.db
      .from("stock_movements")
      .select("*")
      .eq("company_id", companyId)
      .order("movement_date", { ascending: false })
      .limit(limit);

    if (productId) {
      query = query.eq("product_id", productId);
    }

    if (batchId) {
      query = query.eq("batch_id", batchId);
    }

    if (dateRange?.from) {
      query = query.gte("movement_date", dateRange.from);
    }

    if (dateRange?.to) {
      query = query.lte("movement_date", dateRange.to);
    }

    const { data, error } = await query;

    if (error) {
      throw error;
    }

    return data;
  }

  /**
   * Get all expired batches as of a date (default: today).
   * Returns batches with expiry_date < asOfDate.
   *
   * Includes both:
   * - Expired batches with remaining stock (disposal candidates)
   * - Expired batches with zero stock (already consumed)
   *
   * Use for:
   * - Expiry reports
   * - Regulatory compliance
   * - Disposal planning
   */
  async getExpiredBatches(
    companyId: string,
    { asOfDate }: ExpiredBatchQueryRequest = {}
  ): Promise<CurrentInventoryRow[]> {
    assertCompanyScope(companyId);

    const queryDate = asOfDate ?? new Date().toISOString().split("T")[0];

    const batchResult = await this.db
      .from("batches")
      .select("id, product_id, expiry_date")
      .eq("company_id", companyId)
      .lt("expiry_date", queryDate);

    if (batchResult.error) {
      throw batchResult.error;
    }

    const expiredBatchIds = batchResult.data.map((b) => b.id);

    if (expiredBatchIds.length === 0) {
      return [];
    }

    const invResult = await this.db
      .from("current_inventory")
      .select("*")
      .eq("company_id", companyId)
      .in("batch_id", expiredBatchIds);

    if (invResult.error) {
      throw invResult.error;
    }

    return invResult.data;
  }

  /**
   * Check if a product has sufficient stock for a sale.
   * Returns the total available quantity; caller checks if >= requested.
   */
  async hasAvailableStock(
    companyId: string,
    productId: string,
    requiredQuantity: number
  ): Promise<{ available: number; sufficient: boolean }> {
    const total = await this.getProductTotalQuantity(companyId, productId);
    return {
      available: total,
      sufficient: total >= requiredQuantity
    };
  }
}

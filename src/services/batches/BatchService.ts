import { assertCompanyScope } from "@/services/core/companyScope";
import { invariant } from "@/services/core/errors";
import { unwrap, unwrapMaybe } from "@/services/core/query";
import type { AppSupabaseClient } from "@/services/supabase/client";
import type { BatchPriceRow, BatchRow } from "@/services/supabase/database.types";

/**
 * BatchService provides read-only access to batch records and pricing.
 *
 * Batches are created by purchases (ingest_purchase_transaction RPC).
 * Every batch has an expiry date and belongs to exactly one product.
 * Batch prices change over time (effective_from/effective_to windows).
 *
 * Why separate prices from batches?
 * - A batch bought at ₹50 might be retailed at ₹120 (MRP).
 * - Retail prices can change; cost is historical.
 * - Prices support effective date ranges for promotions.
 */
export class BatchService {
  constructor(private readonly db: AppSupabaseClient) {}

  /**
   * List all batches for a product, ordered by expiry (earliest first).
   * Includes all statuses (active, blocked, expired, recalled).
   *
   * Use for:
   * - Batch master lists
   * - Full batch traceability
   * - Regulatory reporting
   */
  async listProductBatches(companyId: string, productId: string): Promise<BatchRow[]> {
    assertCompanyScope(companyId);

    const { data, error } = await this.db
      .from("batches")
      .select("*")
      .eq("company_id", companyId)
      .eq("product_id", productId)
      .order("expiry_date", { ascending: true })
      .order("batch_number", { ascending: true });

    if (error) {
      throw error;
    }

    return data || [];
  }

  /**
   * Get a specific batch by ID.
   */
  async getBatch(companyId: string, batchId: string): Promise<BatchRow> {
    assertCompanyScope(companyId);

    return unwrap(this.db.from("batches").select("*").eq("company_id", companyId).eq("id", batchId).single());
  }

  /**
   * Find a batch by product and batch number.
   * Batch numbers are unique within a product per company.
   */
  async getBatchByNumber(companyId: string, productId: string, batchNumber: string): Promise<BatchRow> {
    assertCompanyScope(companyId);

    return unwrap(
      this.db
        .from("batches")
        .select("*")
        .eq("company_id", companyId)
        .eq("product_id", productId)
        .eq("batch_number", batchNumber)
        .single()
    );
  }

  /**
   * Get the active (current) price for a batch.
   * Returns the price with the latest effective_from date where:
   * - effective_from <= now()
   * - effective_to is null or effective_to > now()
   */
  async getActiveBatchPrice(companyId: string, batchId: string): Promise<BatchPriceRow> {
    assertCompanyScope(companyId);

    return unwrap(
      this.db
        .from("batch_prices")
        .select("*")
        .eq("company_id", companyId)
        .eq("batch_id", batchId)
        .is("effective_to", null)
        .order("effective_from", { ascending: false })
        .limit(1)
        .single()
    );
  }

  /**
   * Get active price for a batch as of a specific date/time.
   * Useful for historical invoice/purchase calculations.
   */
  async getBatchPriceAsOf(
    companyId: string,
    batchId: string,
    asOfDate: string
  ): Promise<BatchPriceRow | null> {
    assertCompanyScope(companyId);
    invariant(asOfDate.trim().length > 0, "Date is required for historical price lookup.");

    return await unwrapMaybe(
      this.db
        .from("batch_prices")
        .select("*")
        .eq("company_id", companyId)
        .eq("batch_id", batchId)
        .lte("effective_from", asOfDate)
        .or(`effective_to.is.null,effective_to.gt.${asOfDate}`)
        .order("effective_from", { ascending: false })
        .limit(1)
        .single()
    );
  }

  /**
   * List all prices for a batch (historical audit).
   * Sorted by effective_from (oldest first).
   */
  async getBatchPriceHistory(companyId: string, batchId: string): Promise<BatchPriceRow[]> {
    assertCompanyScope(companyId);

    const { data, error } = await this.db
      .from("batch_prices")
      .select("*")
      .eq("company_id", companyId)
      .eq("batch_id", batchId)
      .order("effective_from", { ascending: true });

    if (error) {
      throw error;
    }

    return data || [];
  }

  /**
   * Check if a batch has expired.
   */
  isBatchExpired(batch: BatchRow, asOfDate?: string): boolean {
    const date = asOfDate ? new Date(asOfDate) : new Date();
    const expiryDate = new Date(batch.expiry_date);
    return expiryDate < date;
  }

  /**
   * Get days until batch expiry.
   * Returns negative if already expired.
   */
  getDaysUntilExpiry(batch: BatchRow, fromDate?: string): number {
    const startDate = fromDate ? new Date(fromDate) : new Date();
    const expiryDate = new Date(batch.expiry_date);
    const ms = expiryDate.getTime() - startDate.getTime();
    return Math.floor(ms / (1000 * 60 * 60 * 24));
  }
}

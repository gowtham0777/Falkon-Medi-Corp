import { assertCompanyScope } from "@/services/core/companyScope";
import { invariant } from "@/services/core/errors";
import { unwrap, unwrapList } from "@/services/core/query";
import type { AppSupabaseClient } from "@/services/supabase/client";
import type { Json, PurchaseItemRow, PurchaseRow } from "@/services/supabase/database.types";
import type {
  CancelPurchaseRequest,
  CancelPurchaseResult,
  IngestPurchaseRequest,
  IngestPurchaseResult
} from "@/services/purchases/types";

/**
 * PurchaseService ingests purchase invoices and creates batches.
 *
 * Critical design:
 * - All logic happens in ingest_purchase_transaction RPC
 * - Batches are created automatically (one batch per line)
 * - Batch prices are set from the purchase (purchase_rate, sale_rate, MRP)
 * - GST is calculated based on company/supplier state matching
 * - Purchases are immediately posted (status='posted')
 * - No draft-then-post workflow—purchases are transactional
 *
 * Why automatic batches?
 * Medicines are always tracked by batch. A supplier invoice line becomes
 * a batch record. Batch prices are frozen at purchase time.
 */
export class PurchaseService {
  constructor(private readonly db: AppSupabaseClient) {}

  /**
   * Ingest a supplier invoice as a purchase transaction.
   *
   * Inputs:
   * - supplierId: must exist and be active
   * - supplierInvoiceNumber: unique per supplier per company
   * - supplierInvoiceDate: date the supplier issued the invoice
   * - financialYear: for internal purchase numbering (e.g., "2024-25")
   * - items: list of batches with quantities, rates, and prices
   *
   * Per item:
   * - productId: must exist and be active
   * - batchNumber: batch identifier (e.g., "B001" or "LOT2024JUN001")
   * - expiryDate: batch expiry (must be >= manufacturing date if provided)
   * - quantity: received quantity
   * - freeQuantity: bonus/promotional quantity
   * - purchaseRate: cost per unit
   * - saleRate: suggested retail rate
   * - MRP: maximum retail price (for reference)
   *
   * Processing:
   * 1. Create batch record (if new) or link to existing batch
   * 2. Set batch prices (purchase_rate, sale_rate, MRP)
   * 3. Create purchase_items with line-level details
   * 4. Calculate GST based on company/supplier state
   * 5. Create stock_movements of type 'purchase_in'
   * 6. Aggregate tax breakdown by GST slab
   * 7. Return purchase ID on success
   *
   * Batch creation rules:
   * - Batch numbers are unique within (company, product, batch_number)
   * - If the batch already exists, we add a new price record
   * - Batch status defaults to 'active'
   * - Expiry date is mandatory
   *
   * Stock impact:
   * - Adds quantity to current inventory immediately
   * - Creates stock_movement entries of type 'purchase_in'
   * - Links movements to purchase_items for traceability
   * - Inventory is available for sale immediately (no quarantine)
   *
   * Error cases:
   * - Supplier is inactive → "bad_request"
   * - Product is inactive → "bad_request"
   * - Supplier invoice number is duplicate → "conflict"
   * - Expiry date is before manufacturing date → "bad_request"
   * - Quantity <= 0 → "bad_request"
   */
  async ingestPurchase(request: IngestPurchaseRequest): Promise<IngestPurchaseResult> {
    assertCompanyScope(request.companyId);
    invariant(request.items.length > 0, "Purchase requires at least one item.");
    invariant(request.supplierId.trim().length > 0, "Supplier ID is required.");

    const purchaseId = await unwrap(
      this.db.rpc("ingest_purchase_transaction", {
        p_company_id: request.companyId,
        p_supplier_id: request.supplierId,
        p_supplier_invoice_number: request.supplierInvoiceNumber,
        p_supplier_invoice_date: request.supplierInvoiceDate,
        p_financial_year: request.financialYear,
        p_created_by: request.createdBy,
        p_posting_key: request.postingKey,
        p_items: request.items.map((item) => ({
          product_id: item.productId,
          batch_number: item.batchNumber,
          manufacturing_date: item.manufacturingDate ?? null,
          expiry_date: item.expiryDate,
          quantity: item.quantity,
          free_quantity: item.freeQuantity ?? 0,
          purchase_rate: item.purchaseRate,
          sale_rate: item.saleRate,
          mrp: item.mrp,
          discount_amount: item.discountAmount ?? 0,
          gst_rate_id: item.gstRateId
        })) satisfies Json
      })
    );

    return { purchaseId };
  }

  /**
   * Cancel a posted purchase.
   */
  async cancelPurchase(request: CancelPurchaseRequest): Promise<CancelPurchaseResult> {
    assertCompanyScope(request.companyId);
    invariant(request.purchaseId.trim().length > 0, "Purchase ID is required.");
    invariant(request.cancelledBy.trim().length > 0, "Cancelled by is required.");
    invariant(request.cancellationReason.trim().length > 0, "Cancellation reason is required.");

    const purchaseId = await unwrap(
      this.db.rpc("cancel_purchase_transaction", {
        p_company_id: request.companyId,
        p_purchase_id: request.purchaseId,
        p_cancelled_by: request.cancelledBy,
        p_cancellation_reason: request.cancellationReason
      })
    );

    return { purchaseId };
  }

  /**
   * Retrieve a purchase by ID.
   */
  async getPurchase(companyId: string, purchaseId: string): Promise<PurchaseRow> {
    assertCompanyScope(companyId);

    return unwrap(
      this.db.from("purchases").select("*").eq("company_id", companyId).eq("id", purchaseId).single()
    );
  }

  /**
   * Retrieve a purchase by purchase number within a financial year.
   */
  async getPurchaseByNumber(
    companyId: string,
    purchaseNumber: string,
    financialYear: string
  ): Promise<PurchaseRow> {
    assertCompanyScope(companyId);

    return unwrap(
      this.db
        .from("purchases")
        .select("*")
        .eq("company_id", companyId)
        .eq("purchase_number", purchaseNumber)
        .eq("financial_year", financialYear)
        .single()
    );
  }

  /**
   * List all line items for a purchase.
   * Ordered by line number.
   */
  async listPurchaseItems(companyId: string, purchaseId: string): Promise<PurchaseItemRow[]> {
    assertCompanyScope(companyId);

    return unwrapList(
      this.db
        .from("purchase_items")
        .select("*")
        .eq("company_id", companyId)
        .eq("purchase_id", purchaseId)
        .order("line_number")
    );
  }

  /**
   * List purchases from a supplier within a date range.
   * Useful for supplier history and ledger statements.
   */
  async listSupplierPurchases(
    companyId: string,
    supplierId: string,
    options?: { fromDate?: string; toDate?: string; limit?: number }
  ): Promise<PurchaseRow[]> {
    assertCompanyScope(companyId);

    let query = this.db
      .from("purchases")
      .select("*")
      .eq("company_id", companyId)
      .eq("supplier_id", supplierId)
      .order("supplier_invoice_date", { ascending: false });

    if (options?.fromDate) {
      query = query.gte("supplier_invoice_date", options.fromDate);
    }

    if (options?.toDate) {
      query = query.lte("supplier_invoice_date", options.toDate);
    }

    if (options?.limit) {
      query = query.limit(options.limit);
    }

    return unwrapList(query);
  }

  /**
   * List purchases for a financial year.
   * Useful for financial statements and compliance reports.
   */
  async listPurchasesByFinancialYear(
    companyId: string,
    financialYear: string,
    limit?: number
  ): Promise<PurchaseRow[]> {
    assertCompanyScope(companyId);
    const effectiveLimit = limit ?? 1000;

    return unwrapList(
      this.db
        .from("purchases")
        .select("*")
        .eq("company_id", companyId)
        .eq("financial_year", financialYear)
        .order("supplier_invoice_date", { ascending: true })
        .limit(effectiveLimit)
    );
  }

  /**
   * Get total purchases (gross, before tax) from a supplier in a period.
   * Useful for credit analysis and supplier analytics.
   */
  async getSupplierPurchaseTotal(
    companyId: string,
    supplierId: string,
    options?: { fromDate?: string; toDate?: string }
  ): Promise<number> {
    assertCompanyScope(companyId);

    const purchases = await this.listSupplierPurchases(companyId, supplierId, {
      fromDate: options?.fromDate,
      toDate: options?.toDate
    });

    return purchases.reduce((sum, p) => sum + p.total_amount, 0);
  }
}

import { assertCompanyScope } from "@/services/core/companyScope";
import { invariant } from "@/services/core/errors";
import { unwrap, unwrapList } from "@/services/core/query";
import type { AppSupabaseClient } from "@/services/supabase/client";
import type { Json, SalesInvoiceItemRow, SalesInvoiceRow } from "@/services/supabase/database.types";
import type {
  CancelSalesInvoiceRequest,
  CancelSalesInvoiceResult,
  CreateSalesInvoiceRequest,
  CreateSalesInvoiceResult
} from "@/services/sales/types";

/**
 * SalesService creates sales invoices with FEFO batch allocation.
 *
 * Critical design:
 * - All logic happens in create_sales_invoice_transaction RPC
 * - Batch allocation is automatic (FEFO selection)
 * - GST calculation depends on company/customer state matching
 * - Invoices are immediately posted (status='posted')
 * - No draft-then-post workflow—sales are transactional
 *
 * Why transactional?
 * Medical inventory must be accurate. Drafts invite data corruption.
 * If a sale fails, the entire transaction rolls back—no orphaned stock movements.
 */
export class SalesService {
  constructor(private readonly db: AppSupabaseClient) {}

  /**
   * Create a sales invoice with automatic FEFO batch selection.
   *
   * Inputs:
   * - customerId: must exist and be active
   * - invoiceDate: date of sale (for GST effectivity lookup)
   * - financialYear: for invoice numbering (e.g., "2024-25")
   * - items: product list with quantities and optional discounts
   *
   * Processing:
   * 1. Reserve next invoice number (incremented sequentially)
   * 2. Load customer state and company state
   * 3. For each product:
   *    a. Select FEFO batches to fulfill the quantity
   *    b. Look up batch prices (sale_rate, MRP)
   *    c. Look up GST rate for the product as of invoice date
   *    d. Calculate CGST/SGST if same state, IGST if different
   *    e. Create sales_invoice_items + stock_movements
   * 4. Aggregate tax breakdown by GST slab
   * 5. Return invoice ID on success
   *
   * Error cases:
   * - Customer is inactive → "bad_request"
   * - Product is inactive → "bad_request"
   * - Insufficient stock for any line → "insufficient_stock"
   * - No active GST rate found → "bad_request"
   * - No active batch price found → "bad_request"
   *
   * GST logic:
   * - Same state (company.state_code == customer.state_code) → CGST + SGST
   * - Different states → IGST only
   * - CGST + SGST must equal IGST (database constraint)
   * - GST is calculated on (quantity * sale_rate - discount)
   *
   * Stock impact:
   * - Creates stock_movement entries of type 'sales_out'
   * - Links movements to sales_invoice_items for traceability
   * - Inventory is immediately available (not held pending approval)
   */
  async createSalesInvoice(request: CreateSalesInvoiceRequest): Promise<CreateSalesInvoiceResult> {
    assertCompanyScope(request.companyId);
    invariant(request.items.length > 0, "Sales invoice requires at least one item.");
    invariant(request.customerId.trim().length > 0, "Customer ID is required.");

    const invoiceId = await unwrap(
      this.db.rpc("create_sales_invoice_transaction", {
        p_company_id: request.companyId,
        p_customer_id: request.customerId,
        p_invoice_date: request.invoiceDate,
        p_financial_year: request.financialYear,
        p_created_by: request.createdBy,
        p_posting_key: request.postingKey,
        p_items: request.items.map((item) => ({
          product_id: item.productId,
          batch_id: item.batchId,
          quantity: item.quantity,
          sale_rate: item.saleRate,
          discount_amount: item.discountAmount ?? 0,
          gst_rate_id: item.gstRateId,
          description_snapshot: item.descriptionSnapshot,
          manufacturer_snapshot: item.manufacturerSnapshot,
          hsn_snapshot: item.hsnSnapshot,
          pack_snapshot: item.packSnapshot
        })) satisfies Json
      })
    );

    return { invoiceId };
  }

  /**
   * Cancel a posted sales invoice.
   */
  async cancelSalesInvoice(request: CancelSalesInvoiceRequest): Promise<CancelSalesInvoiceResult> {
    assertCompanyScope(request.companyId);
    invariant(request.invoiceId.trim().length > 0, "Invoice ID is required.");
    invariant(request.cancelledBy.trim().length > 0, "Cancelled by is required.");
    invariant(request.cancellationReason.trim().length > 0, "Cancellation reason is required.");

    const invoiceId = await unwrap(
      this.db.rpc("cancel_sales_invoice_transaction", {
        p_company_id: request.companyId,
        p_invoice_id: request.invoiceId,
        p_cancelled_by: request.cancelledBy,
        p_cancellation_reason: request.cancellationReason
      })
    );

    return { invoiceId };
  }

  /**
   * Retrieve a sales invoice by ID.
   */
  async getInvoice(companyId: string, invoiceId: string): Promise<SalesInvoiceRow> {
    assertCompanyScope(companyId);

    return unwrap(
      this.db.from("sales_invoices").select("*").eq("company_id", companyId).eq("id", invoiceId).single()
    );
  }

  /**
   * Retrieve a sales invoice by invoice number within a financial year.
   */
  async getInvoiceByNumber(
    companyId: string,
    invoiceNumber: string,
    financialYear: string
  ): Promise<SalesInvoiceRow> {
    assertCompanyScope(companyId);

    return unwrap(
      this.db
        .from("sales_invoices")
        .select("*")
        .eq("company_id", companyId)
        .eq("invoice_number", invoiceNumber)
        .eq("financial_year", financialYear)
        .single()
    );
  }

  /**
   * List all line items for a sales invoice.
   * Ordered by line number.
   */
  async listInvoiceItems(companyId: string, invoiceId: string): Promise<SalesInvoiceItemRow[]> {
    assertCompanyScope(companyId);

    return unwrapList(
      this.db
        .from("sales_invoice_items")
        .select("*")
        .eq("company_id", companyId)
        .eq("sales_invoice_id", invoiceId)
        .order("line_number")
    );
  }

  /**
   * List invoices for a customer within a date range.
   * Useful for customer history and ledger statements.
   */
  async listCustomerInvoices(
    companyId: string,
    customerId: string,
    options?: { fromDate?: string; toDate?: string; limit?: number }
  ): Promise<SalesInvoiceRow[]> {
    assertCompanyScope(companyId);

    let query = this.db
      .from("sales_invoices")
      .select("*")
      .eq("company_id", companyId)
      .eq("customer_id", customerId)
      .order("invoice_date", { ascending: false });

    if (options?.fromDate) {
      query = query.gte("invoice_date", options.fromDate);
    }

    if (options?.toDate) {
      query = query.lte("invoice_date", options.toDate);
    }

    if (options?.limit) {
      query = query.limit(options.limit);
    }

    return unwrapList(query);
  }

  /**
   * List invoices for a financial year.
   * Useful for financial statements and compliance reports.
   */
  async listInvoicesByFinancialYear(
    companyId: string,
    financialYear: string,
    limit: number = 1000
  ): Promise<SalesInvoiceRow[]> {
    assertCompanyScope(companyId);

    return unwrapList(
      this.db
        .from("sales_invoices")
        .select("*")
        .eq("company_id", companyId)
        .eq("financial_year", financialYear)
        .order("invoice_date", { ascending: true })
        .limit(limit)
    );
  }

  /**
   * Get total sales (gross, before tax) for a customer in a period.
   * Useful for credit limit checks and customer analytics.
   */
  async getCustomerSalesTotal(
    companyId: string,
    customerId: string,
    options?: { fromDate?: string; toDate?: string }
  ): Promise<number> {
    assertCompanyScope(companyId);

    const invoices = await this.listCustomerInvoices(companyId, customerId, {
      fromDate: options?.fromDate,
      toDate: options?.toDate
    });

    return invoices.reduce((sum, inv) => sum + inv.total_amount, 0);
  }
}

import type { Response } from "express";
import { PurchaseService } from "@/services";
import type { ApiRequest } from "@/api/middleware/auth";
import { invariant } from "@/services/core/errors";
import { sendSuccess, sendPaginated } from "@/api/middleware/errorHandler";
import type {
  PurchaseIngestBody,
  PurchaseParam,
  PurchaseSupplierParam,
  PurchaseSupplierQuery,
  PurchaseFinancialYearQuery,
  PurchaseDetailsResponse
} from "@/api/schemas/purchases";
import type { AppSupabaseClient } from "@/services/supabase/client";

/**
 * Purchase controller.
 * Thin wrapper around PurchaseService.
 */
export class PurchaseController {
  private purchaseService: PurchaseService;

  constructor(db: AppSupabaseClient) {
    this.purchaseService = new PurchaseService(db);
  }

  /**
   * Ingest a purchase (create purchase invoice).
   * POST /api/companies/:companyId/purchases/ingest
   * Body: { supplierId, invoiceNumber, invoiceDate, lines: [...] }
   */
  async ingest(req: ApiRequest, res: Response): Promise<void> {
    const body = req.body as PurchaseIngestBody;
    const companyId = req.companyId!;
    const createdBy = req.userId ?? "";
    invariant(createdBy.length > 0, "Authentication required.");

    const result = await this.purchaseService.ingestPurchase({
      companyId,
      supplierId: body.supplierId,
      supplierInvoiceNumber: body.supplierInvoiceNumber,
      supplierInvoiceDate: body.supplierInvoiceDate,
      financialYear: body.financialYear,
      items: body.items,
      createdBy,
      postingKey: body.postingKey
    });

    sendSuccess(res, result, 201);
  }

  /**
   * Get a single purchase.
   * GET /api/companies/:companyId/purchases/:purchaseId
   */
  async getById(req: ApiRequest, res: Response): Promise<void> {
    const params = req.params as PurchaseParam;
    const companyId = req.companyId!;

    const purchase = await this.purchaseService.getPurchase(companyId, params.purchaseId);

    sendSuccess(res, mapPurchaseToResponse(purchase));
  }

  /**
   * List purchases for a supplier.
   * GET /api/companies/:companyId/suppliers/:supplierId/purchases?limit=25&offset=0
   */
  async listForSupplier(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as PurchaseSupplierQuery;
    const params = req.params as PurchaseSupplierParam;
    const companyId = req.companyId!;

    const purchases = await this.purchaseService.listSupplierPurchases(
      companyId,
      params.supplierId,
      { fromDate: query.fromDate, toDate: query.toDate, limit: query.limit }
    );

    const response = purchases.map(mapPurchaseToResponse);
    sendPaginated(res, response, { limit: query.limit, offset: query.offset });
  }

  /**
   * Get supplier purchase total.
   * GET /api/companies/:companyId/suppliers/:supplierId/purchases/total
   */
  async getSupplierTotal(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as PurchaseSupplierQuery;
    const params = req.params as PurchaseSupplierParam;
    const companyId = req.companyId!;

    const total = await this.purchaseService.getSupplierPurchaseTotal(companyId, params.supplierId, {
      fromDate: query.fromDate,
      toDate: query.toDate
    });

    sendSuccess(res, { total });
  }

  async listByFinancialYear(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as PurchaseFinancialYearQuery;
    const companyId = req.companyId!;

    const purchases = await this.purchaseService.listPurchasesByFinancialYear(
      companyId,
      query.financialYear,
      query.limit
    );

    sendSuccess(res, purchases.map(mapPurchaseToResponse));
  }
}

function mapPurchaseToResponse(purchase: any): PurchaseDetailsResponse {
  return {
    id: purchase.id,
    companyId: purchase.company_id,
    supplierId: purchase.supplier_id,
    purchaseNumber: purchase.purchase_number,
    supplierInvoiceNumber: purchase.supplier_invoice_number,
    supplierInvoiceDate: purchase.supplier_invoice_date,
    financialYear: purchase.financial_year,
    totalAmount: purchase.total_amount,
    createdAt: purchase.created_at
  };
}

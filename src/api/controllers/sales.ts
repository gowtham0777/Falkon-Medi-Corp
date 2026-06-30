import type { Response } from "express";
import { SalesService } from "@/services";
import type { ApiRequest } from "@/api/middleware/auth";
import { invariant } from "@/services/core/errors";
import { sendSuccess, sendPaginated } from "@/api/middleware/errorHandler";
import type {
  SalesCreateInvoiceBody,
  SalesParam,
  SalesCustomerParam,
  SalesCustomerQuery,
  SalesFinancialYearQuery,
  SalesDetailsResponse
} from "@/api/schemas/sales";
import type { AppSupabaseClient } from "@/services/supabase/client";
import type { SalesInvoiceRow } from "@/services/supabase/database.types";

/**
 * Sales controller.
 * Thin wrapper around SalesService.
 */
export class SalesController {
  private salesService: SalesService;

  constructor(db: AppSupabaseClient) {
    this.salesService = new SalesService(db);
  }

  /**
   * Create a sales invoice (with automatic FEFO batch selection).
   * POST /api/companies/:companyId/sales
   * Body: { customerId, invoiceNumber, invoiceDate, lines: [...] }
   */
  async createInvoice(req: ApiRequest, res: Response): Promise<void> {
    const body = req.body as SalesCreateInvoiceBody;
    const companyId = req.companyId ?? "";
    const createdBy = req.userId ?? "";
    invariant(companyId.length > 0, "Company context required.");
    invariant(createdBy.length > 0, "Authentication required.");

    const result = await this.salesService.createSalesInvoice({
      companyId,
      customerId: body.customerId,
      invoiceDate: body.invoiceDate,
      financialYear: body.financialYear,
      items: body.items,
      createdBy,
      postingKey: body.postingKey
    });

    sendSuccess(res, result, 201);
  }

  /**
   * Get a single sales invoice.
   * GET /api/companies/:companyId/sales/:invoiceId
   */
  async getById(req: ApiRequest, res: Response): Promise<void> {
    const params = req.params as SalesParam;
    const companyId = req.companyId ?? "";
    invariant(companyId.length > 0, "Company context required.");

    const invoice = await this.salesService.getInvoice(companyId, params.invoiceId);

    sendSuccess(res, mapSalesToResponse(invoice));
  }

  /**
   * List invoices for a customer.
   * GET /api/companies/:companyId/customers/:customerId/sales?limit=25&offset=0
   */
  async listForCustomer(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as SalesCustomerQuery;
    const params = req.params as SalesCustomerParam;
    const companyId = req.companyId ?? "";
    invariant(companyId.length > 0, "Company context required.");

    const invoices = await this.salesService.listCustomerInvoices(
      companyId,
      params.customerId,
      { fromDate: query.fromDate, toDate: query.toDate, limit: query.limit }
    );

    const response = invoices.map(mapSalesToResponse);
    sendPaginated(res, response, { limit: query.limit, offset: query.offset });
  }

  /**
   * Get customer sales total.
   * GET /api/companies/:companyId/customers/:customerId/sales/total
   */
  async getCustomerTotal(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as SalesCustomerQuery;
    const params = req.params as SalesCustomerParam;
    const companyId = req.companyId ?? "";
    invariant(companyId.length > 0, "Company context required.");

    const total = await this.salesService.getCustomerSalesTotal(companyId, params.customerId, {
      fromDate: query.fromDate,
      toDate: query.toDate
    });

    sendSuccess(res, { total });
  }

  async listByFinancialYear(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as SalesFinancialYearQuery;
    const companyId = req.companyId ?? "";
    invariant(companyId.length > 0, "Company context required.");

    const invoices = await this.salesService.listInvoicesByFinancialYear(companyId, query.financialYear, query.limit);

    sendSuccess(res, invoices.map(mapSalesToResponse));
  }
}

function mapSalesToResponse(invoice: SalesInvoiceRow): SalesDetailsResponse {
  return {
    id: invoice.id,
    companyId: invoice.company_id,
    customerId: invoice.customer_id,
    invoiceNumber: invoice.invoice_number,
    invoiceDate: invoice.invoice_date,
    financialYear: invoice.financial_year,
    totalAmount: invoice.total_amount,
    createdAt: invoice.created_at
  };
}

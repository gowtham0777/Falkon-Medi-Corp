import type { Response } from "express";
import { LedgerService } from "@/services";
import type { ApiRequest } from "@/api/middleware/auth";
import { sendSuccess, sendPaginated } from "@/api/middleware/errorHandler";
import type {
  LedgerCustomerQuery,
  LedgerCustomerParam,
  LedgerSupplierQuery,
  LedgerSupplierParam,
  LedgerDateRangeQuery,
  LedgerEntryResponse
} from "@/api/schemas/ledger";
import type { AppSupabaseClient } from "@/services/supabase/client";

/**
 * Ledger controller.
 * Thin wrapper around LedgerService.
 * Read-only—no mutations.
 */
export class LedgerController {
  private ledgerService: LedgerService;

  constructor(db: AppSupabaseClient) {
    this.ledgerService = new LedgerService(db);
  }

  /**
   * Get customer ledger.
   * GET /api/companies/:companyId/customers/:customerId/ledger?limit=50&offset=0
   */
  async getCustomerLedger(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as LedgerCustomerQuery;
    const params = req.params as LedgerCustomerParam;
    const companyId = req.companyId!;

    const entries = await this.ledgerService.getCustomerLedger(
      companyId,
      params.customerId,
      { from: query.fromDate, to: query.toDate }
    );

    const response = entries.map(mapLedgerEntryToResponse);
    sendPaginated(res, response, { limit: query.limit, offset: query.offset });
  }

  /**
   * Get supplier ledger.
   * GET /api/companies/:companyId/suppliers/:supplierId/ledger?limit=50&offset=0
   */
  async getSupplierLedger(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as LedgerSupplierQuery;
    const params = req.params as LedgerSupplierParam;
    const companyId = req.companyId!;

    const entries = await this.ledgerService.getSupplierLedger(
      companyId,
      params.supplierId,
      { from: query.fromDate, to: query.toDate }
    );

    const response = entries.map(mapLedgerEntryToResponse);
    sendPaginated(res, response, { limit: query.limit, offset: query.offset });
  }

  /**
   * Get customer ledger summary.
   * GET /api/companies/:companyId/customers/:customerId/ledger/summary
   */
  async getCustomerLedgerSummary(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as LedgerCustomerQuery;
    const params = req.params as LedgerCustomerParam;
    const companyId = req.companyId!;

    const summary = await this.ledgerService.getCustomerLedgerSummary(companyId, params.customerId, {
      from: query.fromDate,
      to: query.toDate
    });

    sendSuccess(res, summary);
  }

  /**
   * Get supplier ledger summary.
   * GET /api/companies/:companyId/suppliers/:supplierId/ledger/summary
   */
  async getSupplierLedgerSummary(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as LedgerSupplierQuery;
    const params = req.params as LedgerSupplierParam;
    const companyId = req.companyId!;

    const summary = await this.ledgerService.getSupplierLedgerSummary(companyId, params.supplierId, {
      from: query.fromDate,
      to: query.toDate
    });

    sendSuccess(res, summary);
  }

  /**
   * Get customer balance as of date.
   * GET /api/companies/:companyId/customers/:customerId/balance?asOf=2024-12-31
   */
  async getCustomerBalanceAsOf(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as LedgerCustomerQuery & LedgerDateRangeQuery;
    const params = req.params as LedgerCustomerParam;
    const companyId = req.companyId!;

    const balance = await this.ledgerService.getCustomerBalanceAsOf(
      companyId,
      params.customerId,
      query.toDate ?? new Date().toISOString().split("T")[0]!
    );

    sendSuccess(res, { balance });
  }

  /**
   * Get supplier balance as of date.
   * GET /api/companies/:companyId/suppliers/:supplierId/balance?asOf=2024-12-31
   */
  async getSupplierBalanceAsOf(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as LedgerSupplierQuery & LedgerDateRangeQuery;
    const params = req.params as LedgerSupplierParam;
    const companyId = req.companyId!;

    const balance = await this.ledgerService.getSupplierBalanceAsOf(
      companyId,
      params.supplierId,
      query.toDate ?? new Date().toISOString().split("T")[0]!
    );

    sendSuccess(res, { balance });
  }
}

function mapLedgerEntryToResponse(entry: any): LedgerEntryResponse {
  return {
    id: entry.id,
    referenceType: entry.reference_type ?? entry.entry_type,
    referenceNumber: entry.reference_number ?? entry.source_reference ?? "",
    referenceDate: entry.reference_date ?? entry.entry_date,
    debit: entry.debit ?? entry.debit_amount,
    credit: entry.credit ?? entry.credit_amount,
    description: entry.description
  };
}


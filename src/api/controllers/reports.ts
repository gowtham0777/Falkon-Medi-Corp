import type { Response } from "express";
import { InventoryService, PurchaseService, SalesService } from "@/services";
import type { ApiRequest } from "@/api/middleware/auth";
import { sendSuccess } from "@/api/middleware/errorHandler";
import type { AppSupabaseClient } from "@/services/supabase/client";
import type { PurchaseFinancialYearQuery } from "@/api/schemas/purchases";
import type { SalesFinancialYearQuery } from "@/api/schemas/sales";
import type { ReportExpiredBatchesQuery } from "@/api/schemas/reports";

export class ReportsController {
  private inventoryService: InventoryService;
  private purchaseService: PurchaseService;
  private salesService: SalesService;

  constructor(db: AppSupabaseClient) {
    this.inventoryService = new InventoryService(db);
    this.purchaseService = new PurchaseService(db);
    this.salesService = new SalesService(db);
  }

  async expiredBatches(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as ReportExpiredBatchesQuery;
    const companyId = req.companyId!;

    const rows = await this.inventoryService.getExpiredBatches(companyId, { asOfDate: query.asOfDate });

    sendSuccess(res, rows);
  }

  async salesByFinancialYear(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as SalesFinancialYearQuery;
    const companyId = req.companyId!;

    const rows = await this.salesService.listInvoicesByFinancialYear(companyId, query.financialYear, query.limit);

    sendSuccess(res, rows);
  }

  async purchasesByFinancialYear(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as PurchaseFinancialYearQuery;
    const companyId = req.companyId!;

    const rows = await this.purchaseService.listPurchasesByFinancialYear(companyId, query.financialYear, query.limit);

    sendSuccess(res, rows);
  }
}

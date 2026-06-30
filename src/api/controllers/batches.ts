import type { Response } from "express";
import { BatchService } from "@/services";
import type { ApiRequest } from "@/api/middleware/auth";
import { sendSuccess } from "@/api/middleware/errorHandler";
import type {
  BatchParam,
  BatchListProductQuery,
  BatchDetailsResponse
} from "@/api/schemas/batches";
import type { AppSupabaseClient } from "@/services/supabase/client";

/**
 * Batch controller.
 * Thin wrapper around BatchService.
 */
export class BatchController {
  private batchService: BatchService;

  constructor(db: AppSupabaseClient) {
    this.batchService = new BatchService(db);
  }

  /**
   * List batches for a product.
   * GET /api/companies/:companyId/products/:productId/batches
   */
  async listForProduct(req: ApiRequest, res: Response): Promise<void> {
    const params = req.params as BatchListProductQuery;
    const companyId = req.companyId!;

    const batches = await this.batchService.listProductBatches(companyId, params.productId);

    const response = batches.map(mapBatchToResponse);
    sendSuccess(res, response);
  }

  /**
   * Get a single batch.
   * GET /api/companies/:companyId/batches/:batchId
   */
  async getById(req: ApiRequest, res: Response): Promise<void> {
    const params = req.params as BatchParam;
    const companyId = req.companyId!;

    const batch = await this.batchService.getBatch(companyId, params.batchId);

    sendSuccess(res, mapBatchToResponse(batch));
  }

  /**
   * Get batch price history.
   * GET /api/companies/:companyId/batches/:batchId/priceHistory
   */
  async getPriceHistory(req: ApiRequest, res: Response): Promise<void> {
    const params = req.params as BatchParam;
    const companyId = req.companyId!;

    const history = await this.batchService.getBatchPriceHistory(companyId, params.batchId);

    sendSuccess(res, history);
  }

  /**
   * Check if batch is expired.
   * GET /api/companies/:companyId/batches/:batchId/isExpired
   */
  async isExpired(req: ApiRequest, res: Response): Promise<void> {
    const params = req.params as BatchParam;
    const companyId = req.companyId!;

    const batch = await this.batchService.getBatch(companyId, params.batchId);
    const expired = this.batchService.isBatchExpired(batch);

    sendSuccess(res, { expired });
  }

  /**
   * Get days until expiry.
   * GET /api/companies/:companyId/batches/:batchId/daysUntilExpiry
   */
  async getDaysUntilExpiry(req: ApiRequest, res: Response): Promise<void> {
    const params = req.params as BatchParam;
    const companyId = req.companyId!;

    const batch = await this.batchService.getBatch(companyId, params.batchId);
    const days = this.batchService.getDaysUntilExpiry(batch);

    sendSuccess(res, { daysUntilExpiry: days });
  }
}

function mapBatchToResponse(batch: any): BatchDetailsResponse {
  return {
    id: batch.id,
    product_id: batch.product_id,
    batch_number: batch.batch_number,
    manufacturing_date: batch.manufacturing_date,
    expiry_date: batch.expiry_date,
    status: batch.status
  };
}

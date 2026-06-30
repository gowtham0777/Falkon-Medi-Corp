import type { Response } from "express";
import { InventoryService } from "@/services";
import type { ApiRequest } from "@/api/middleware/auth";
import { sendSuccess } from "@/api/middleware/errorHandler";
import type {
  InventoryProductQuery,
  InventoryFefoQuery,
  InventoryMovementHistoryQuery,
  InventoryHasStockQuery
} from "@/api/schemas/inventory";
import type { AppSupabaseClient } from "@/services/supabase/client";

/**
 * Inventory controller.
 * Thin wrapper around InventoryService.
 * Read-only—no mutations.
 */
export class InventoryController {
  private inventoryService: InventoryService;

  constructor(db: AppSupabaseClient) {
    this.inventoryService = new InventoryService(db);
  }

  /**
   * Get current inventory for company.
   * GET /api/companies/:companyId/inventory/current
   */
  async getCurrent(req: ApiRequest, res: Response): Promise<void> {
    const companyId = req.companyId!;

    const inventory = await this.inventoryService.getCurrentInventory(companyId);

    sendSuccess(res, inventory);
  }

  /**
   * Get inventory for a product.
   * GET /api/companies/:companyId/inventory/product/:productId
   */
  async getProductInventory(req: ApiRequest, res: Response): Promise<void> {
    const params = req.params as InventoryProductQuery;
    const companyId = req.companyId!;

    const inventory = await this.inventoryService.getProductInventory(companyId, params.productId);

    sendSuccess(res, inventory);
  }

  /**
   * Get total quantity for product.
   * GET /api/companies/:companyId/inventory/product/:productId/total
   */
  async getProductTotal(req: ApiRequest, res: Response): Promise<void> {
    const params = req.params as InventoryProductQuery;
    const companyId = req.companyId!;

    const totalQuantity = await this.inventoryService.getProductTotalQuantity(companyId, params.productId);

    sendSuccess(res, { totalQuantity });
  }

  /**
   * List FEFO available batches for a product.
   * GET /api/companies/:companyId/inventory/fefo?productId=...&quantity=...
   */
  async listFefoAvailable(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as InventoryFefoQuery;
    const companyId = req.companyId!;

    const batches = await this.inventoryService.listFefoAvailableBatches(companyId, query.productId);

    sendSuccess(res, batches);
  }

  /**
   * Plan FEFO consumption.
   * GET /api/companies/:companyId/inventory/fefo/plan?productId=...&quantity=...
   */
  async planFefo(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as InventoryFefoQuery;
    const companyId = req.companyId!;

    const plan = await this.inventoryService.planFefoConsumption({
      companyId,
      productId: query.productId,
      quantity: query.quantity
    });

    sendSuccess(res, plan);
  }

  /**
   * Get stock movement history.
   * GET /api/companies/:companyId/inventory/movements?productId=...&limit=50
   */
  async getMovementHistory(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as InventoryMovementHistoryQuery;
    const companyId = req.companyId!;

    const movements = await this.inventoryService.getStockMovementHistory({
      companyId,
      productId: query.productId,
      batchId: query.batchId,
      limit: query.limit
    });

    sendSuccess(res, movements);
  }

  /**
   * Get expired batches.
   * GET /api/companies/:companyId/inventory/expired
   */
  async getExpired(req: ApiRequest, res: Response): Promise<void> {
    const companyId = req.companyId!;

    const expiredBatches = await this.inventoryService.getExpiredBatches(companyId);

    sendSuccess(res, expiredBatches);
  }

  /**
   * Check if product has available stock.
   * GET /api/companies/:companyId/inventory/hasStock?productId=...&quantity=...
   */
  async hasAvailableStock(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as InventoryHasStockQuery;
    const companyId = req.companyId!;

    const stock = await this.inventoryService.hasAvailableStock(companyId, query.productId, query.quantity);

    sendSuccess(res, stock);
  }
}

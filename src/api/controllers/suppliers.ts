import type { Response } from "express";
import { SupplierService } from "@/services";
import type { ApiRequest } from "@/api/middleware/auth";
import { sendSuccess, sendPaginated } from "@/api/middleware/errorHandler";
import type {
  SupplierCreateBody,
  SupplierDetailsResponse,
  SupplierParam,
  SupplierSearchQuery,
  SupplierUpdateStatusBody
} from "@/api/schemas/suppliers";
import type { AppSupabaseClient } from "@/services/supabase/client";

/**
 * Supplier controller.
 * Thin wrapper around SupplierService.
 * Zero business logic—only validation and response formatting.
 */
export class SupplierController {
  private supplierService: SupplierService;

  constructor(db: AppSupabaseClient) {
    this.supplierService = new SupplierService(db);
  }

  /**
   * Search suppliers.
   * GET /api/companies/:companyId/suppliers?search=...&limit=25
   */
  async search(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as SupplierSearchQuery;
    const companyId = req.companyId!;

    const suppliers = await this.supplierService.searchSuppliers({
      companyId,
      search: query.search,
      statusFilter: query.status,
      limit: query.limit,
      offset: query.offset
    });

    const response = suppliers.map(mapSupplierToResponse);
    sendPaginated(res, response, { limit: query.limit, offset: query.offset });
  }

  /**
   * Get a single supplier.
   * GET /api/companies/:companyId/suppliers/:supplierId
   */
  async getById(req: ApiRequest, res: Response): Promise<void> {
    const params = req.params as SupplierParam;
    const companyId = req.companyId!;

    const supplier = await this.supplierService.getSupplier(companyId, params.supplierId);

    sendSuccess(res, mapSupplierToResponse(supplier));
  }

  /**
   * Create a new supplier.
   * POST /api/companies/:companyId/suppliers
   */
  async create(req: ApiRequest, res: Response): Promise<void> {
    const body = req.body as SupplierCreateBody;
    const companyId = req.companyId!;

    const result = await this.supplierService.createSupplier({
      companyId,
      code: body.code,
      name: body.name,
      gstin: body.gstin,
      stateCode: body.stateCode,
      drugLicenseNumber: body.drugLicenseNumber,
      address: body.address,
      phone: body.phone,
      email: body.email,
      openingBalance: body.openingBalance
    });

    sendSuccess(res, { supplierId: result.supplierId, code: result.code }, 201);
  }

  /**
   * Update supplier status.
   * PATCH /api/companies/:companyId/suppliers/:supplierId/status
   */
  async updateStatus(req: ApiRequest, res: Response): Promise<void> {
    const params = req.params as SupplierParam;
    const body = req.body as SupplierUpdateStatusBody;
    const companyId = req.companyId!;

    await this.supplierService.updateSupplierStatus(companyId, params.supplierId, body.status);

    sendSuccess(res, { success: true });
  }

  /**
   * Get supplier balance.
   * GET /api/companies/:companyId/suppliers/:supplierId/balance
   */
  async getBalance(req: ApiRequest, res: Response): Promise<void> {
    const params = req.params as SupplierParam;
    const companyId = req.companyId!;

    const balance = await this.supplierService.getSupplierBalance(companyId, params.supplierId);

    sendSuccess(res, { balance });
  }
}

/**
 * Map service response to API response.
 */
function mapSupplierToResponse(supplier: any): SupplierDetailsResponse {
  return {
    id: supplier.id,
    code: supplier.code,
    name: supplier.name,
    gstin: supplier.gstin,
    stateCode: supplier.stateCode,
    drugLicenseNumber: supplier.drugLicenseNumber,
    address: supplier.address,
    phone: supplier.phone,
    email: supplier.email,
    openingBalance: supplier.openingBalance,
    status: supplier.status,
    createdAt: supplier.createdAt
  };
}

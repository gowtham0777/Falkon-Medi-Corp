import type { Response } from "express";
import { CustomerService } from "@/services";
import type { ApiRequest } from "@/api/middleware/auth";
import { sendSuccess, sendPaginated } from "@/api/middleware/errorHandler";
import type {
  CustomerCreateBody,
  CustomerDetailsResponse,
  CustomerGetParam,
  CustomerSearchQuery,
  CustomerUpdateStatusBody,
  CustomerUpdateStatusParam
} from "@/api/schemas/customers";
import type { AppSupabaseClient } from "@/services/supabase/client";

/**
 * Customer controller.
 * Thin wrapper around CustomerService.
 * Zero business logic—only validation and response formatting.
 */
export class CustomerController {
  private customerService: CustomerService;

  constructor(db: AppSupabaseClient) {
    this.customerService = new CustomerService(db);
  }

  /**
   * Search customers.
   * GET /api/companies/:companyId/customers?search=...&limit=25&offset=0
   */
  async search(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as CustomerSearchQuery;
    const companyId = req.companyId!;

    const customers = await this.customerService.searchCustomers({
      companyId,
      search: query.search,
      statusFilter: query.status,
      limit: query.limit,
      offset: query.offset
    });

    const response = customers.map(mapCustomerToResponse);
    sendPaginated(res, response, { limit: query.limit, offset: query.offset });
  }

  /**
   * Get a single customer.
   * GET /api/companies/:companyId/customers/:customerId
   */
  async getById(req: ApiRequest, res: Response): Promise<void> {
    const params = req.params as CustomerGetParam;
    const companyId = req.companyId!;

    const customer = await this.customerService.getCustomer(companyId, params.customerId);

    sendSuccess(res, mapCustomerToResponse(customer));
  }

  /**
   * Create a new customer.
   * POST /api/companies/:companyId/customers
   * Body: { code, name, stateCode, billingAddress, ... }
   */
  async create(req: ApiRequest, res: Response): Promise<void> {
    const body = req.body as CustomerCreateBody;
    const companyId = req.companyId!;

    const result = await this.customerService.createCustomer({
      companyId,
      code: body.code,
      name: body.name,
      gstin: body.gstin,
      stateCode: body.stateCode,
      drugLicenseNumber: body.drugLicenseNumber,
      billingAddress: body.billingAddress,
      shippingAddress: body.shippingAddress,
      phone: body.phone,
      email: body.email,
      creditLimit: body.creditLimit,
      openingBalance: body.openingBalance
    });

    sendSuccess(res, { customerId: result.customerId, code: result.code }, 201);
  }

  /**
   * Update customer status.
   * PATCH /api/companies/:companyId/customers/:customerId/status
   * Body: { status: "active" | "inactive" | "blocked" }
   */
  async updateStatus(req: ApiRequest, res: Response): Promise<void> {
    const params = req.params as CustomerUpdateStatusParam;
    const body = req.body as CustomerUpdateStatusBody;
    const companyId = req.companyId!;

    await this.customerService.updateCustomerStatus(companyId, params.customerId, body.status);

    sendSuccess(res, { success: true });
  }

  /**
   * Get customer balance.
   * GET /api/companies/:companyId/customers/:customerId/balance
   */
  async getBalance(req: ApiRequest, res: Response): Promise<void> {
    const params = req.params as CustomerGetParam;
    const companyId = req.companyId!;

    const balance = await this.customerService.getCustomerBalance(companyId, params.customerId);

    sendSuccess(res, { balance });
  }
}

/**
 * Map service response to API response.
 * Simple field mapping (no transformation).
 */
function mapCustomerToResponse(customer: any): CustomerDetailsResponse {
  return {
    id: customer.id,
    code: customer.code,
    name: customer.name,
    gstin: customer.gstin,
    stateCode: customer.stateCode,
    drugLicenseNumber: customer.drugLicenseNumber,
    billingAddress: customer.billingAddress,
    shippingAddress: customer.shippingAddress,
    phone: customer.phone,
    email: customer.email,
    creditLimit: customer.creditLimit,
    openingBalance: customer.openingBalance,
    status: customer.status,
    createdAt: customer.createdAt
  };
}

import type { Response } from "express";
import { CompanyService } from "@/services";
import type { ApiRequest } from "@/api/middleware/auth";
import { sendSuccess, sendPaginated } from "@/api/middleware/errorHandler";
import type {
  CompanyListAccessibleQuery,
  CompanyParam,
  CompanyGstinQuery,
  CompanyDetailsResponse
} from "@/api/schemas/companies";
import type { AppSupabaseClient } from "@/services/supabase/client";

/**
 * Company controller.
 * Thin wrapper around CompanyService.
 */
export class CompanyController {
  private companyService: CompanyService;

  constructor(db: AppSupabaseClient) {
    this.companyService = new CompanyService(db);
  }

  /**
   * List accessible companies.
   * GET /api/companies?limit=50&offset=0
   * (no company scoping required—user is auth'd)
   */
  async listAccessible(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as unknown as CompanyListAccessibleQuery;

    const companies = await this.companyService.listAccessibleCompanies();

    const response = companies.map(mapCompanyToResponse);
    sendPaginated(res, response, { limit: query.limit, offset: query.offset });
  }

  /**
   * Get a single company.
   * GET /api/companies/:companyId
   */
  async getById(req: ApiRequest, res: Response): Promise<void> {
    const params = req.params as CompanyParam;

    const company = await this.companyService.getCompany(params.companyId);

    sendSuccess(res, mapCompanyToResponse(company));
  }

  /**
   * Get company by GSTIN.
   * GET /api/companies/gstin/:gstin
   */
  async getByGstin(req: ApiRequest, res: Response): Promise<void> {
    const query = req.query as CompanyGstinQuery;

    const company = await this.companyService.getCompanyByGstin(query.gstin);

    sendSuccess(res, mapCompanyToResponse(company));
  }
}

function mapCompanyToResponse(company: any): CompanyDetailsResponse {
  return {
    id: company.id,
    legalName: company.legal_name,
    tradeName: company.trade_name,
    gstin: company.gstin,
    stateCode: company.state_code,
    registeredAddress: company.registered_address,
    status: company.status,
    createdAt: company.created_at
  };
}

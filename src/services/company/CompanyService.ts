import type { AppSupabaseClient } from "@/services/supabase/client";
import type { CompanyRow } from "@/services/supabase/database.types";
import { unwrap, unwrapList } from "@/services/core/query";

/**
 * CompanyService provides access to company master records.
 *
 * Companies are the legal entity boundary for GST, financial years,
 * and multi-tenant scoping. Every operational record in the system
 * belongs to exactly one company.
 *
 * Note: Company creation and GST registration are admin flows,
 * not included in this service layer.
 */
export class CompanyService {
  constructor(private readonly db: AppSupabaseClient) {}

  /**
   * List all active companies accessible to the current user.
   * Use for company selection on login or in multi-company selectors.
   */
  async listAccessibleCompanies(): Promise<CompanyRow[]> {
    return unwrapList(this.db.from("companies").select("*").eq("is_active", true).order("legal_name"));
  }

  /**
   * Get a specific company by ID.
   * Throws if company not found or is inactive.
   */
  async getCompany(companyId: string): Promise<CompanyRow> {
    return unwrap(
      this.db
        .from("companies")
        .select("*")
        .eq("id", companyId)
        .eq("is_active", true)
        .single()
    );
  }

  /**
   * Get company by GSTIN.
   * GSTINs are globally unique in the system.
   */
  async getCompanyByGstin(gstin: string): Promise<CompanyRow> {
    return unwrap(this.db.from("companies").select("*").eq("gstin", gstin).eq("is_active", true).single());
  }
}


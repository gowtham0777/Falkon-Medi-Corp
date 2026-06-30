import { ServiceError } from "@/services/core/errors";
import { unwrapList } from "@/services/core/query";
import type { AppSupabaseClient } from "@/services/supabase/client";
import type { CompanyRow, CompanyUserRole } from "@/services/supabase/database.types";

export interface CompanyMembership {
  companyId: string;
  legalName: string;
  tradeName: string | null;
  gstin: string;
  stateCode: string;
  role: CompanyUserRole;
  isDefaultCompany: boolean;
  isActive: boolean;
}

export class CompanyMembershipService {
  constructor(private readonly db: AppSupabaseClient) {}

  async listActiveMemberships(appUserId: string): Promise<CompanyMembership[]> {
    const memberships = await unwrapList(
      this.db
        .from("company_users")
        .select("company_id, role, is_default_company")
        .eq("user_id", appUserId)
        .order("is_default_company", { ascending: false })
    );

    const companyIds = memberships.map((membership) => membership.company_id);

    if (companyIds.length === 0) {
      return [];
    }

    const companies = await unwrapList(
      this.db
        .from("companies")
        .select("id, legal_name, trade_name, gstin, state_code, is_active")
        .in("id", companyIds)
        .eq("is_active", true)
        .order("legal_name")
    );

    const companyById = new Map<string, Pick<CompanyRow, "id" | "legal_name" | "trade_name" | "gstin" | "state_code" | "is_active">>(
      companies.map((company) => [company.id, company])
    );

    return memberships.flatMap((membership) => {
      const company = companyById.get(membership.company_id);

      if (!company) {
        return [];
      }

      return [
        {
          companyId: company.id,
          legalName: company.legal_name,
          tradeName: company.trade_name,
          gstin: company.gstin,
          stateCode: company.state_code,
          role: membership.role,
          isDefaultCompany: membership.is_default_company,
          isActive: company.is_active
        }
      ];
    });
  }

  async requireMembership(appUserId: string, companyId: string): Promise<CompanyMembership> {
    const memberships = await this.listActiveMemberships(appUserId);
    const membership = memberships.find((item) => item.companyId === companyId);

    if (!membership) {
      throw new ServiceError("forbidden", "You do not have access to this company.");
    }

    return membership;
  }
}

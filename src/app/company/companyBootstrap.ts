import { resolveCompanySelection } from "../routes/companyResolution.js";
import { withTimeout } from "../auth/authBootstrap.js";
import type { CompanyUserRole } from "../../services/supabase/database.types.js";

export const COMPANY_INIT_TIMEOUT_MS = 8000;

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

export interface CompanyMembershipLoader {
  listActiveMemberships: (appUserId: string) => Promise<CompanyMembership[]>;
}

export interface CompanyBootstrapResult {
  availableCompanies: CompanyMembership[];
  currentCompany: CompanyMembership | null;
  companyError: string | null;
  discardedPersistedCompanyId: string | null;
}

export async function resolveCompanyBootstrap(
  service: CompanyMembershipLoader,
  appUserId: string,
  persistedCompanyId: string | null,
  timeoutMs = COMPANY_INIT_TIMEOUT_MS
): Promise<CompanyBootstrapResult> {
  const memberships = await withTimeout(
    service.listActiveMemberships(appUserId),
    timeoutMs,
    "Timed out while loading company access."
  );

  const resolution = resolveCompanySelection(memberships, persistedCompanyId);

  if (resolution.status === "none") {
    return {
      availableCompanies: memberships,
      currentCompany: null,
      companyError: "No active company access is configured for this user.",
      discardedPersistedCompanyId: resolution.discardedPersistedCompanyId
    };
  }

  if (resolution.status === "selected") {
    return {
      availableCompanies: memberships,
      currentCompany: memberships.find((company) => company.companyId === resolution.companyId) ?? null,
      companyError: null,
      discardedPersistedCompanyId: resolution.discardedPersistedCompanyId
    };
  }

  return {
    availableCompanies: memberships,
    currentCompany: null,
    companyError: null,
    discardedPersistedCompanyId: resolution.discardedPersistedCompanyId
  };
}

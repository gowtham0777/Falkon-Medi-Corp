import { createContext, useContext } from "react";

import type { CompanyMembership } from "@/services/company/CompanyMembershipService";
import type { CompanyUserRole } from "@/services/supabase/database.types";

export interface CompanyContextValue {
  currentCompany: CompanyMembership | null;
  currentCompanyId: string | null;
  currentRole: CompanyUserRole | null;
  availableCompanies: CompanyMembership[];
  isCompanyLoading: boolean;
  companyError: string | null;
  setCurrentCompany: (companyId: string) => Promise<void>;
  clearCurrentCompany: () => Promise<void>;
}

export const CompanyContext = createContext<CompanyContextValue | null>(null);

export function useCompany(): CompanyContextValue {
  const value = useContext(CompanyContext);

  if (!value) {
    throw new Error("useCompany must be used within CompanyProvider.");
  }

  return value;
}

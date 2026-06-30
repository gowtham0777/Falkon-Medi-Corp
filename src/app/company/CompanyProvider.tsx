import { useCallback, useEffect, useMemo, useRef, useState, type PropsWithChildren } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/app/auth/AuthContext";
import { logDevelopmentDiagnostic } from "@/app/auth/authBootstrap";
import { COMPANY_INIT_TIMEOUT_MS, resolveCompanyBootstrap } from "@/app/company/companyBootstrap";
import { CompanyContext } from "@/app/company/CompanyContext";
import { clearPersistedCompanyId, getPersistedCompanyId, persistCompanyId } from "@/app/company/companyStorage";
import {
  cancelAndRemoveCompanyScopedQueries,
  cancelCompanyScopedQueries,
  removeCompanyScopedQueries
} from "@/lib/queryIsolation";
import { CompanyMembershipService, type CompanyMembership } from "@/services/company/CompanyMembershipService";
import { ServiceError } from "@/services/core/errors";
import { getSupabaseBrowserClient } from "@/services/supabase/client";

function toCompanyError(error: unknown): string {
  if (error instanceof ServiceError) {
    return error.message;
  }

  return "Company access could not be loaded. Please try again.";
}

export function CompanyProvider({ children }: PropsWithChildren) {
  const queryClient = useQueryClient();
  const { appUser, isAuthenticated } = useAuth();
  const operationIdRef = useRef(0);
  const [availableCompanies, setAvailableCompanies] = useState<CompanyMembership[]>([]);
  const [currentCompany, setSelectedCompany] = useState<CompanyMembership | null>(null);
  const [isCompanyLoading, setIsCompanyLoading] = useState(false);
  const [companyError, setCompanyError] = useState<string | null>(null);

  const clearCurrentCompany = useCallback(async () => {
    const operationId = (operationIdRef.current += 1);
    await cancelCompanyScopedQueries(queryClient);
    setSelectedCompany(null);
    clearPersistedCompanyId();
    removeCompanyScopedQueries(queryClient);

    if (operationId !== operationIdRef.current) {
      return;
    }
  }, [queryClient]);

  const setCurrentCompany = useCallback(
    async (companyId: string) => {
      const operationId = (operationIdRef.current += 1);
      await cancelCompanyScopedQueries(queryClient);
      setSelectedCompany(null);
      removeCompanyScopedQueries(queryClient);

      if (operationId !== operationIdRef.current) {
        return;
      }

      const membership = availableCompanies.find((company) => company.companyId === companyId);

      if (!membership) {
        clearPersistedCompanyId();
        setCompanyError("The selected company is no longer available.");
        return;
      }

      setCompanyError(null);
      persistCompanyId(membership.companyId);
      setSelectedCompany(membership);
    },
    [availableCompanies, queryClient]
  );

  useEffect(() => {
    const operationId = (operationIdRef.current += 1);

    if (!isAuthenticated || !appUser) {
      setAvailableCompanies([]);
      setCompanyError(null);
      setIsCompanyLoading(false);
      setSelectedCompany(null);
      clearPersistedCompanyId();
      void cancelAndRemoveCompanyScopedQueries(queryClient);
      return undefined;
    }

    const activeAppUser = appUser;
    let isMounted = true;
    const service = new CompanyMembershipService(getSupabaseBrowserClient());
    const isCurrentOperation = () => isMounted && operationId === operationIdRef.current;

    async function loadMemberships() {
      setAvailableCompanies([]);
      setSelectedCompany(null);
      setIsCompanyLoading(true);
      setCompanyError(null);

      try {
        await cancelAndRemoveCompanyScopedQueries(queryClient);

        if (!isCurrentOperation()) {
          return;
        }

        const result = await resolveCompanyBootstrap(service, activeAppUser.id, getPersistedCompanyId(), COMPANY_INIT_TIMEOUT_MS);

        if (!isCurrentOperation()) {
          return;
        }

        setAvailableCompanies(result.availableCompanies);

        if (result.discardedPersistedCompanyId) {
          clearPersistedCompanyId();
        }

        if (result.currentCompany) {
          persistCompanyId(result.currentCompany.companyId);
        } else if (result.companyError) {
          clearPersistedCompanyId();
        }

        setSelectedCompany(result.currentCompany);
        setCompanyError(result.companyError);
      } catch (error) {
        if (isCurrentOperation()) {
          logDevelopmentDiagnostic("company", error);
          setSelectedCompany(null);
          setCompanyError(toCompanyError(error));
        }
      } finally {
        if (isCurrentOperation()) {
          setIsCompanyLoading(false);
        }
      }
    }

    void loadMemberships();

    return () => {
      isMounted = false;
    };
  }, [appUser, isAuthenticated, queryClient]);

  const value = useMemo(
    () => ({
      currentCompany,
      currentCompanyId: currentCompany?.companyId ?? null,
      currentRole: currentCompany?.role ?? null,
      availableCompanies,
      isCompanyLoading,
      companyError,
      setCurrentCompany,
      clearCurrentCompany
    }),
    [availableCompanies, clearCurrentCompany, companyError, currentCompany, isCompanyLoading, setCurrentCompany]
  );

  return <CompanyContext.Provider value={value}>{children}</CompanyContext.Provider>;
}

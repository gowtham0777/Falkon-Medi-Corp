import { useQuery } from "@tanstack/react-query";

import { useCompany } from "@/app/company/CompanyContext";
import { salesHistoryKeys } from "@/lib/queryKeys";
import { getSupabaseBrowserClient } from "@/services/supabase/client";
import { SalesHistoryService } from "@/services/sales/SalesHistoryService";
import type { SalesHistoryInvoiceFilterValues } from "./types";

const SALES_HISTORY_STALE_TIME_MS = 20_000;
const NO_COMPANY_KEY = "no-company";

let salesHistoryService: SalesHistoryService | null = null;

function getSalesHistoryService(): SalesHistoryService {
  salesHistoryService ??= new SalesHistoryService(getSupabaseBrowserClient());
  return salesHistoryService;
}

export function useSalesHistoryFinancialYears() {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: salesHistoryKeys.financialYears(currentCompanyId ?? NO_COMPANY_KEY),
    queryFn: () => getSalesHistoryService().listFinancialYears(currentCompanyId ?? ""),
    enabled: Boolean(currentCompanyId),
    staleTime: SALES_HISTORY_STALE_TIME_MS
  });
}

export function useSalesHistoryMonthSummaries(financialYear: string | null) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: salesHistoryKeys.monthSummaries(currentCompanyId ?? NO_COMPANY_KEY, financialYear ?? "no-financial-year"),
    queryFn: () =>
      getSalesHistoryService().getMonthSummaries({
        companyId: currentCompanyId ?? "",
        financialYear: financialYear ?? ""
      }),
    enabled: Boolean(currentCompanyId && financialYear),
    staleTime: SALES_HISTORY_STALE_TIME_MS
  });
}

export function useSalesHistoryMonthlyInvoices(
  financialYear: string | null,
  startDate: string | null,
  endDate: string | null,
  filters: SalesHistoryInvoiceFilterValues
) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: salesHistoryKeys.monthlyInvoices(
      currentCompanyId ?? NO_COMPANY_KEY,
      financialYear ?? "no-financial-year",
      startDate ?? "no-start",
      endDate ?? "no-end",
      filters as unknown as Record<string, unknown>
    ),
    queryFn: () =>
      getSalesHistoryService().listMonthlyInvoices({
        companyId: currentCompanyId ?? "",
        financialYear: financialYear ?? "",
        startDate: startDate ?? "",
        endDate: endDate ?? "",
        filters
      }),
    enabled: Boolean(currentCompanyId && financialYear && startDate && endDate),
    staleTime: SALES_HISTORY_STALE_TIME_MS
  });
}

export function useSalesHistoryMonthlyTaxBreakdown(financialYear: string | null, startDate: string | null, endDate: string | null) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: salesHistoryKeys.monthlyTaxBreakdown(currentCompanyId ?? NO_COMPANY_KEY, financialYear ?? "no-financial-year", startDate ?? "no-start", endDate ?? "no-end"),
    queryFn: () =>
      getSalesHistoryService().getMonthlyTaxBreakdown({
        companyId: currentCompanyId ?? "",
        financialYear: financialYear ?? "",
        startDate: startDate ?? "",
        endDate: endDate ?? ""
      }),
    enabled: Boolean(currentCompanyId && financialYear && startDate && endDate),
    staleTime: SALES_HISTORY_STALE_TIME_MS
  });
}

export function useSalesHistoryInvoiceDetails(invoiceId: string | null, enabled: boolean) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: salesHistoryKeys.invoiceDetails(currentCompanyId ?? NO_COMPANY_KEY, invoiceId ?? "no-invoice"),
    queryFn: () => getSalesHistoryService().getInvoiceDetails(currentCompanyId ?? "", invoiceId ?? ""),
    enabled: Boolean(currentCompanyId && invoiceId && enabled),
    staleTime: SALES_HISTORY_STALE_TIME_MS
  });
}

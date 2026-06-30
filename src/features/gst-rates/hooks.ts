import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useCompany } from "@/app/company/CompanyContext";
import { gstRateKeys } from "@/lib/queryKeys";
import { GstRateService } from "@/services/gstRates/GstRateService";
import type { GstRateListFilters, GstRateUpsertInput } from "@/services/gstRates/types";
import { getSupabaseBrowserClient } from "@/services/supabase/client";

const GST_RATE_STALE_TIME_MS = 30_000;
const NO_COMPANY_KEY = "no-company";

let gstRateService: GstRateService | null = null;

function getGstRateService() {
  gstRateService ??= new GstRateService(getSupabaseBrowserClient());
  return gstRateService;
}

export function useGstRates(filters: Omit<GstRateListFilters, "companyId">) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: gstRateKeys.list(currentCompanyId ?? NO_COMPANY_KEY, filters),
    queryFn: () => getGstRateService().listGstRates({ companyId: currentCompanyId ?? "", ...filters }),
    enabled: Boolean(currentCompanyId),
    staleTime: GST_RATE_STALE_TIME_MS
  });
}

export function useCreateGstRate() {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();

  return useMutation({
    mutationFn: async (input: Omit<GstRateUpsertInput, "companyId">) =>
      getGstRateService().createGstRate({ ...input, companyId: currentCompanyId ?? "" }),
    onSuccess: async () => {
      if (currentCompanyId) {
        await queryClient.invalidateQueries({ queryKey: gstRateKeys.all(currentCompanyId) });
      }
    }
  });
}

export function useUpdateGstRate(gstRateId: string | null) {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();

  return useMutation({
    mutationFn: async (input: Omit<GstRateUpsertInput, "companyId">) =>
      getGstRateService().updateGstRate(currentCompanyId ?? "", gstRateId ?? "", { ...input, companyId: currentCompanyId ?? "" }),
    onSuccess: async () => {
      if (currentCompanyId) {
        await queryClient.invalidateQueries({ queryKey: gstRateKeys.all(currentCompanyId) });
      }
    }
  });
}

export function useSetGstRateActive() {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();

  return useMutation({
    mutationFn: async ({ gstRateId, isActive }: { gstRateId: string; isActive: boolean }) =>
      getGstRateService().setGstRateActive(currentCompanyId ?? "", gstRateId, isActive),
    onSuccess: async () => {
      if (currentCompanyId) {
        await queryClient.invalidateQueries({ queryKey: gstRateKeys.all(currentCompanyId) });
      }
    }
  });
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useCompany } from "@/app/company/CompanyContext";
import { manufacturerKeys } from "@/lib/queryKeys";
import type { ManufacturerListFilters, ManufacturerUpsertInput } from "@/services/manufacturers/types";
import { ManufacturerService } from "@/services/manufacturers/ManufacturerService";
import { getSupabaseBrowserClient } from "@/services/supabase/client";

const MANUFACTURER_STALE_TIME_MS = 30_000;
const NO_COMPANY_KEY = "no-company";

let manufacturerService: ManufacturerService | null = null;

function getManufacturerService() {
  manufacturerService ??= new ManufacturerService(getSupabaseBrowserClient());
  return manufacturerService;
}

export function useManufacturers(filters: Omit<ManufacturerListFilters, "companyId">) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: manufacturerKeys.list(currentCompanyId ?? NO_COMPANY_KEY, filters),
    queryFn: () => getManufacturerService().listManufacturers({ companyId: currentCompanyId ?? "", ...filters }),
    enabled: Boolean(currentCompanyId),
    staleTime: MANUFACTURER_STALE_TIME_MS
  });
}

export function useManufacturer(manufacturerId: string | null) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: manufacturerKeys.detail(currentCompanyId ?? NO_COMPANY_KEY, manufacturerId ?? "pending"),
    queryFn: () => getManufacturerService().getManufacturer(currentCompanyId ?? "", manufacturerId ?? ""),
    enabled: Boolean(currentCompanyId && manufacturerId),
    staleTime: MANUFACTURER_STALE_TIME_MS
  });
}

export function useCreateManufacturer() {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();

  return useMutation({
    mutationFn: async (input: Omit<ManufacturerUpsertInput, "companyId">) =>
      getManufacturerService().createManufacturer({ ...input, companyId: currentCompanyId ?? "" }),
    onSuccess: async () => {
      if (currentCompanyId) {
        await queryClient.invalidateQueries({ queryKey: manufacturerKeys.all(currentCompanyId) });
      }
    }
  });
}

export function useUpdateManufacturer(manufacturerId: string | null) {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();

  return useMutation({
    mutationFn: async (input: Omit<ManufacturerUpsertInput, "companyId">) =>
      getManufacturerService().updateManufacturer(currentCompanyId ?? "", manufacturerId ?? "", {
        ...input,
        companyId: currentCompanyId ?? ""
      }),
    onSuccess: async () => {
      if (currentCompanyId) {
        await queryClient.invalidateQueries({ queryKey: manufacturerKeys.all(currentCompanyId) });
      }
    }
  });
}

export function useSetManufacturerActive() {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();

  return useMutation({
    mutationFn: async ({ manufacturerId, isActive }: { manufacturerId: string; isActive: boolean }) =>
      getManufacturerService().setManufacturerActive(currentCompanyId ?? "", manufacturerId, isActive),
    onSuccess: async () => {
      if (currentCompanyId) {
        await queryClient.invalidateQueries({ queryKey: manufacturerKeys.all(currentCompanyId) });
      }
    }
  });
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useCompany } from "@/app/company/CompanyContext";
import { supplierKeys } from "@/lib/queryKeys";
import { SupplierService } from "@/services/suppliers/SupplierService";
import type { SupplierListFilters, SupplierUpsertInput } from "@/services/suppliers/types";
import { getSupabaseBrowserClient } from "@/services/supabase/client";

const SUPPLIER_STALE_TIME_MS = 30_000;
const NO_COMPANY_KEY = "no-company";

let supplierService: SupplierService | null = null;

function getSupplierService() {
  supplierService ??= new SupplierService(getSupabaseBrowserClient());
  return supplierService;
}

export function useSuppliers(filters: Omit<SupplierListFilters, "companyId">) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: supplierKeys.list(currentCompanyId ?? NO_COMPANY_KEY, filters),
    queryFn: () => getSupplierService().listSuppliers({ companyId: currentCompanyId ?? "", ...filters }),
    enabled: Boolean(currentCompanyId),
    staleTime: SUPPLIER_STALE_TIME_MS
  });
}

export function useCreateSupplier() {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();

  return useMutation({
    mutationFn: async (input: Omit<SupplierUpsertInput, "companyId">) =>
      getSupplierService().createSupplier({ ...input, companyId: currentCompanyId ?? "" }),
    onSuccess: async () => {
      if (currentCompanyId) {
        await queryClient.invalidateQueries({ queryKey: supplierKeys.all(currentCompanyId) });
      }
    }
  });
}

export function useUpdateSupplier(supplierId: string | null) {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();

  return useMutation({
    mutationFn: async (input: Omit<SupplierUpsertInput, "companyId">) =>
      getSupplierService().updateSupplier(currentCompanyId ?? "", supplierId ?? "", { ...input, companyId: currentCompanyId ?? "" }),
    onSuccess: async () => {
      if (currentCompanyId) {
        await queryClient.invalidateQueries({ queryKey: supplierKeys.all(currentCompanyId) });
      }
    }
  });
}

export function useSetSupplierStatus() {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();

  return useMutation({
    mutationFn: async ({ supplierId, status }: { supplierId: string; status: "active" | "inactive" | "blocked" }) =>
      getSupplierService().setSupplierStatus(currentCompanyId ?? "", supplierId, status),
    onSuccess: async () => {
      if (currentCompanyId) {
        await queryClient.invalidateQueries({ queryKey: supplierKeys.all(currentCompanyId) });
      }
    }
  });
}

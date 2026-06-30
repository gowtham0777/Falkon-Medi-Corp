import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useCompany } from "@/app/company/CompanyContext";
import { customerKeys } from "@/lib/queryKeys";
import { CustomerService } from "@/services/customers/CustomerService";
import type { CustomerListFilters, CustomerUpsertInput } from "@/services/customers/types";
import { getSupabaseBrowserClient } from "@/services/supabase/client";

const CUSTOMER_STALE_TIME_MS = 30_000;
const NO_COMPANY_KEY = "no-company";

let customerService: CustomerService | null = null;

function getCustomerService() {
  customerService ??= new CustomerService(getSupabaseBrowserClient());
  return customerService;
}

export function useCustomers(filters: Omit<CustomerListFilters, "companyId">) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: customerKeys.list(currentCompanyId ?? NO_COMPANY_KEY, filters),
    queryFn: () => getCustomerService().listCustomers({ companyId: currentCompanyId ?? "", ...filters }),
    enabled: Boolean(currentCompanyId),
    staleTime: CUSTOMER_STALE_TIME_MS
  });
}

export function useCreateCustomer() {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();

  return useMutation({
    mutationFn: async (input: Omit<CustomerUpsertInput, "companyId">) =>
      getCustomerService().createCustomer({ ...input, companyId: currentCompanyId ?? "" }),
    onSuccess: async () => {
      if (currentCompanyId) {
        await queryClient.invalidateQueries({ queryKey: customerKeys.all(currentCompanyId) });
      }
    }
  });
}

export function useUpdateCustomer(customerId: string | null) {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();

  return useMutation({
    mutationFn: async (input: Omit<CustomerUpsertInput, "companyId">) =>
      getCustomerService().updateCustomer(currentCompanyId ?? "", customerId ?? "", { ...input, companyId: currentCompanyId ?? "" }),
    onSuccess: async () => {
      if (currentCompanyId) {
        await queryClient.invalidateQueries({ queryKey: customerKeys.all(currentCompanyId) });
      }
    }
  });
}

export function useSetCustomerStatus() {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();

  return useMutation({
    mutationFn: async ({ customerId, status }: { customerId: string; status: "active" | "inactive" | "blocked" }) =>
      getCustomerService().setCustomerStatus(currentCompanyId ?? "", customerId, status),
    onSuccess: async () => {
      if (currentCompanyId) {
        await queryClient.invalidateQueries({ queryKey: customerKeys.all(currentCompanyId) });
      }
    }
  });
}

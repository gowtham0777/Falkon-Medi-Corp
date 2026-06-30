import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useCompany } from "@/app/company/CompanyContext";
import { productKeys } from "@/lib/queryKeys";
import { ProductService } from "@/services/products/ProductService";
import type { ProductListFilters, ProductLookupFilters, ProductUpsertInput } from "@/services/products/types";
import { getSupabaseBrowserClient } from "@/services/supabase/client";

const PRODUCT_STALE_TIME_MS = 30_000;
const NO_COMPANY_KEY = "no-company";

let productService: ProductService | null = null;

function getProductService() {
  productService ??= new ProductService(getSupabaseBrowserClient());
  return productService;
}

export function useProducts(filters: Omit<ProductListFilters, "companyId">) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: productKeys.list(currentCompanyId ?? NO_COMPANY_KEY, filters),
    queryFn: () => getProductService().listProducts({ companyId: currentCompanyId ?? "", ...filters }),
    enabled: Boolean(currentCompanyId),
    staleTime: PRODUCT_STALE_TIME_MS
  });
}

export function useProductLookup(search: string, filters: ProductLookupFilters = {}) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: productKeys.lookup(currentCompanyId ?? NO_COMPANY_KEY, search, filters),
    queryFn: () => getProductService().lookupProducts(currentCompanyId ?? "", search, filters),
    enabled: Boolean(currentCompanyId && search.trim().length >= 2),
    staleTime: PRODUCT_STALE_TIME_MS
  });
}

export function useCreateProduct() {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();

  return useMutation({
    mutationFn: async (input: Omit<ProductUpsertInput, "companyId">) =>
      getProductService().createProduct({ ...input, companyId: currentCompanyId ?? "" }),
    onSuccess: async () => {
      if (currentCompanyId) {
        await queryClient.invalidateQueries({ queryKey: productKeys.all(currentCompanyId) });
      }
    }
  });
}

export function useUpdateProduct(productId: string | null) {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();

  return useMutation({
    mutationFn: async (input: Omit<ProductUpsertInput, "companyId">) =>
      getProductService().updateProduct(currentCompanyId ?? "", productId ?? "", { ...input, companyId: currentCompanyId ?? "" }),
    onSuccess: async () => {
      if (currentCompanyId) {
        await queryClient.invalidateQueries({ queryKey: productKeys.all(currentCompanyId) });
      }
    }
  });
}

export function useSetProductStatus() {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();

  return useMutation({
    mutationFn: async ({ productId, status }: { productId: string; status: "active" | "inactive" | "discontinued" }) =>
      getProductService().setProductStatus(currentCompanyId ?? "", productId, status),
    onSuccess: async () => {
      if (currentCompanyId) {
        await queryClient.invalidateQueries({ queryKey: productKeys.all(currentCompanyId) });
      }
    }
  });
}

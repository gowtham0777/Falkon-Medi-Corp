import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useCompany } from "@/app/company/CompanyContext";
import { categoryKeys } from "@/lib/queryKeys";
import { CategoryService } from "@/services/categories/CategoryService";
import type { CategoryListFilters, CategoryUpsertInput } from "@/services/categories/types";
import { getSupabaseBrowserClient } from "@/services/supabase/client";

const CATEGORY_STALE_TIME_MS = 30_000;
const NO_COMPANY_KEY = "no-company";

let categoryService: CategoryService | null = null;

function getCategoryService() {
  categoryService ??= new CategoryService(getSupabaseBrowserClient());
  return categoryService;
}

export function useCategories(filters: Omit<CategoryListFilters, "companyId">) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: categoryKeys.list(currentCompanyId ?? NO_COMPANY_KEY, filters),
    queryFn: () => getCategoryService().listCategories({ companyId: currentCompanyId ?? "", ...filters }),
    enabled: Boolean(currentCompanyId),
    staleTime: CATEGORY_STALE_TIME_MS
  });
}

export function useCategoryHierarchy() {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: categoryKeys.lookup(currentCompanyId ?? NO_COMPANY_KEY, "hierarchy"),
    queryFn: () => getCategoryService().listCategoryHierarchy(currentCompanyId ?? ""),
    enabled: Boolean(currentCompanyId),
    staleTime: CATEGORY_STALE_TIME_MS
  });
}

export function useCreateCategory() {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();

  return useMutation({
    mutationFn: async (input: Omit<CategoryUpsertInput, "companyId">) =>
      getCategoryService().createCategory({ ...input, companyId: currentCompanyId ?? "" }),
    onSuccess: async () => {
      if (currentCompanyId) {
        await queryClient.invalidateQueries({ queryKey: categoryKeys.all(currentCompanyId) });
      }
    }
  });
}

export function useUpdateCategory(categoryId: string | null) {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();

  return useMutation({
    mutationFn: async (input: Omit<CategoryUpsertInput, "companyId">) =>
      getCategoryService().updateCategory(currentCompanyId ?? "", categoryId ?? "", {
        ...input,
        companyId: currentCompanyId ?? ""
      }),
    onSuccess: async () => {
      if (currentCompanyId) {
        await queryClient.invalidateQueries({ queryKey: categoryKeys.all(currentCompanyId) });
      }
    }
  });
}

export function useSetCategoryActive() {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();

  return useMutation({
    mutationFn: async ({ categoryId, isActive }: { categoryId: string; isActive: boolean }) =>
      getCategoryService().setCategoryActive(currentCompanyId ?? "", categoryId, isActive),
    onSuccess: async () => {
      if (currentCompanyId) {
        await queryClient.invalidateQueries({ queryKey: categoryKeys.all(currentCompanyId) });
      }
    }
  });
}

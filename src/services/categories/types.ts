import type { CompanyScopedRequest } from "@/services/core/companyScope";
import type { LookupOption, MasterDataListFilters, PagedResult } from "@/services/masterData/types";

export interface CategoryListFilters extends MasterDataListFilters {}

export interface CategoryRecord {
  id: string;
  name: string;
  code: string | null;
  parentId: string | null;
  parentName: string | null;
  isActive: boolean;
  updatedAt: string;
}

export interface CategoryUpsertInput extends CompanyScopedRequest {
  name: string;
  code?: string | null;
  parentId?: string | null;
}

export interface CategoryHierarchyItem {
  id: string;
  name: string;
  parentId: string | null;
}

export interface CategoryServiceContract {
  listCategories(filters: CategoryListFilters): Promise<PagedResult<CategoryRecord>>;
  getCategory(companyId: string, categoryId: string): Promise<CategoryRecord>;
  listCategoryHierarchy(companyId: string): Promise<CategoryHierarchyItem[]>;
  lookupCategories(companyId: string, search: string, limit?: number): Promise<LookupOption[]>;
  createCategory(input: CategoryUpsertInput): Promise<CategoryRecord>;
  updateCategory(companyId: string, categoryId: string, input: CategoryUpsertInput): Promise<CategoryRecord>;
  setCategoryActive(companyId: string, categoryId: string, isActive: boolean): Promise<void>;
}

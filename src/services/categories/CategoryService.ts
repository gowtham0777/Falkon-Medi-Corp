import { assertCompanyScope } from "@/services/core/companyScope";
import { invariant } from "@/services/core/errors";
import { unwrap } from "@/services/core/query";
import { normalizeMasterDataError } from "@/services/masterData/errors";
import type { LookupOption } from "@/services/masterData/types";
import type { AppSupabaseClient } from "@/services/supabase/client";
import type { ProductCategoryInsert, ProductCategoryRow } from "@/services/supabase/database.types";
import type { CategoryHierarchyItem, CategoryListFilters, CategoryRecord, CategoryUpsertInput } from "@/services/categories/types";

const categoryProjection = "id, name, code, parent_id, is_active, updated_at";

function mapCategory(
  row: Pick<ProductCategoryRow, "id" | "name" | "code" | "parent_id" | "is_active" | "updated_at">,
  parentName: string | null
): CategoryRecord {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    parentId: row.parent_id,
    parentName,
    isActive: row.is_active,
    updatedAt: row.updated_at
  };
}

function toCategoryInsert(input: CategoryUpsertInput): ProductCategoryInsert {
  return {
    company_id: input.companyId,
    name: input.name.trim(),
    code: input.code ?? null,
    parent_id: input.parentId ?? null,
    is_active: true
  };
}

function ensureNoCategoryCycle(categoryId: string, parentId: string | null, hierarchy: CategoryHierarchyItem[]) {
  if (!parentId) {
    return;
  }

  invariant(categoryId !== parentId, "A category cannot be its own parent.");

  let currentParentId: string | null = parentId;
  const hierarchyById = new Map(hierarchy.map((item) => [item.id, item]));

  while (currentParentId) {
    invariant(currentParentId !== categoryId, "This parent category would create a circular hierarchy.");
    currentParentId = hierarchyById.get(currentParentId)?.parentId ?? null;
  }
}

export class CategoryService {
  constructor(private readonly db: AppSupabaseClient) {}

  async listCategories({ companyId, search, isActive, limit = 25, offset = 0 }: CategoryListFilters) {
    assertCompanyScope(companyId);

    let query = this.db
      .from("product_categories")
      .select(categoryProjection, { count: "exact" })
      .eq("company_id", companyId)
      .order("updated_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (typeof isActive === "boolean") {
      query = query.eq("is_active", isActive);
    }

    if (search?.trim()) {
      const term = `%${search.trim()}%`;
      query = query.or(`name.ilike.${term},code.ilike.${term}`);
    }

    const { data, error, count } = await query;

    if (error) {
      throw normalizeMasterDataError(error, {
        duplicate: "A category with this name already exists for the current company.",
        duplicateCode: "This category code is already in use for the current company."
      });
    }

    const parentIds = [...new Set(data.map((row) => row.parent_id).filter((value): value is string => Boolean(value)))];
    const parentNames = await this.getParentNameMap(companyId, parentIds);

    return {
      items: data.map((row) => mapCategory(row, row.parent_id ? (parentNames.get(row.parent_id) ?? null) : null)),
      total: count
    };
  }

  async getCategory(companyId: string, categoryId: string): Promise<CategoryRecord> {
    assertCompanyScope(companyId);

    const row = await unwrap(
      this.db
        .from("product_categories")
        .select(categoryProjection)
        .eq("company_id", companyId)
        .eq("id", categoryId)
        .single()
    );

    const parentNames = await this.getParentNameMap(companyId, row.parent_id ? [row.parent_id] : []);
    return mapCategory(row, row.parent_id ? parentNames.get(row.parent_id) ?? null : null);
  }

  async listCategoryHierarchy(companyId: string): Promise<CategoryHierarchyItem[]> {
    assertCompanyScope(companyId);

    const { data, error } = await this.db
      .from("product_categories")
      .select("id, name, parent_id")
      .eq("company_id", companyId)
      .order("name");

    if (error) {
      throw normalizeMasterDataError(error);
    }

    return data.map((row) => ({
      id: row.id,
      name: row.name,
      parentId: row.parent_id
    }));
  }

  async lookupCategories(companyId: string, search: string, limit = 10): Promise<LookupOption[]> {
    assertCompanyScope(companyId);

    let query = this.db
      .from("product_categories")
      .select("id, name, code")
      .eq("company_id", companyId)
      .eq("is_active", true)
      .order("name")
      .limit(limit);

    if (search.trim().length >= 2) {
      const term = `%${search.trim()}%`;
      query = query.or(`name.ilike.${term},code.ilike.${term}`);
    }

    const { data, error } = await query;

    if (error) {
      throw normalizeMasterDataError(error);
    }

    return data.map((row) => ({
      id: row.id,
      label: row.name,
      secondaryLabel: row.code
    }));
  }

  async createCategory(input: CategoryUpsertInput): Promise<CategoryRecord> {
    assertCompanyScope(input.companyId);

    if (input.parentId) {
      const hierarchy = await this.listCategoryHierarchy(input.companyId);
      ensureNoCategoryCycle("__new__", input.parentId, hierarchy);
    }

    const { data, error } = await this.db
      .from("product_categories")
      .insert(toCategoryInsert(input))
      .select(categoryProjection)
      .single();

    if (error) {
      throw normalizeMasterDataError(error, {
        duplicate: "A category with this name already exists for the current company.",
        duplicateCode: "This category code is already in use for the current company.",
        invalidReference: "The selected parent category is not available in the current company."
      });
    }

    const parentNames = await this.getParentNameMap(input.companyId, data.parent_id ? [data.parent_id] : []);
    return mapCategory(data, data.parent_id ? parentNames.get(data.parent_id) ?? null : null);
  }

  async updateCategory(companyId: string, categoryId: string, input: CategoryUpsertInput): Promise<CategoryRecord> {
    assertCompanyScope(companyId);

    const hierarchy = await this.listCategoryHierarchy(companyId);
    ensureNoCategoryCycle(categoryId, input.parentId ?? null, hierarchy);

    const { data, error } = await this.db
      .from("product_categories")
      .update({
        name: input.name.trim(),
        code: input.code ?? null,
        parent_id: input.parentId ?? null
      })
      .eq("company_id", companyId)
      .eq("id", categoryId)
      .select(categoryProjection)
      .single();

    if (error) {
      throw normalizeMasterDataError(error, {
        duplicate: "A category with this name already exists for the current company.",
        duplicateCode: "This category code is already in use for the current company.",
        invalidReference: "The selected parent category is not available in the current company."
      });
    }

    const parentNames = await this.getParentNameMap(companyId, data.parent_id ? [data.parent_id] : []);
    return mapCategory(data, data.parent_id ? parentNames.get(data.parent_id) ?? null : null);
  }

  async setCategoryActive(companyId: string, categoryId: string, isActive: boolean): Promise<void> {
    assertCompanyScope(companyId);

    const { error } = await this.db
      .from("product_categories")
      .update({ is_active: isActive })
      .eq("company_id", companyId)
      .eq("id", categoryId);

    if (error) {
      throw normalizeMasterDataError(error);
    }
  }

  private async getParentNameMap(companyId: string, parentIds: string[]) {
    if (parentIds.length === 0) {
      return new Map<string, string>();
    }

    const { data, error } = await this.db
      .from("product_categories")
      .select("id, name")
      .eq("company_id", companyId)
      .in("id", parentIds);

    if (error) {
      throw normalizeMasterDataError(error);
    }

    return new Map(data.map((row) => [row.id, row.name]));
  }
}

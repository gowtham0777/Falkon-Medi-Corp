import { assertCompanyScope } from "@/services/core/companyScope";
import { invariant } from "@/services/core/errors";
import { unwrap } from "@/services/core/query";
import { normalizeMasterDataError } from "@/services/masterData/errors";
import type { LookupOption } from "@/services/masterData/types";
import type { AppSupabaseClient } from "@/services/supabase/client";
import type { ProductCatalogRow, ProductInsert, ProductStatus } from "@/services/supabase/database.types";
import type { ProductListFilters, ProductLookupFilters, ProductRecord, ProductUpsertInput } from "@/services/products/types";

const productCatalogProjection =
  "id, company_id, category_id, category_name, manufacturer_id, manufacturer_name, default_gst_rate_id, gst_percent, sku, name, hsn_code, unit, pack_size, requires_batch, status, updated_at, created_at";

function mapProduct(row: ProductCatalogRow): ProductRecord {
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    manufacturerId: row.manufacturer_id,
    manufacturerName: row.manufacturer_name,
    categoryId: row.category_id,
    categoryName: row.category_name,
    defaultGstRateId: row.default_gst_rate_id,
    gstPercent: row.gst_percent,
    hsnCode: row.hsn_code,
    unit: row.unit,
    packSize: row.pack_size,
    requiresBatch: row.requires_batch,
    status: row.status,
    updatedAt: row.updated_at
  };
}

function toProductInsert(input: ProductUpsertInput): ProductInsert {
  return {
    company_id: input.companyId,
    category_id: input.categoryId ?? null,
    default_gst_rate_id: input.defaultGstRateId,
    manufacturer_id: input.manufacturerId ?? null,
    sku: input.sku.trim(),
    name: input.name.trim(),
    hsn_code: input.hsnCode.trim(),
    unit: input.unit.trim(),
    pack_size: input.packSize ?? null,
    requires_batch: true,
    status: input.status
  };
}

export interface ProductSearchRequest {
  companyId: string;
  search?: string;
  limit?: number;
}

export class ProductService {
  constructor(private readonly db: AppSupabaseClient) {}

  async listProducts({
    companyId,
    search,
    manufacturerId,
    categoryId,
    gstRateId,
    status,
    limit = 25,
    offset = 0
  }: ProductListFilters) {
    assertCompanyScope(companyId);

    let query = this.db
      .from("product_catalog")
      .select(productCatalogProjection, { count: "exact" })
      .eq("company_id", companyId)
      .order("name")
      .range(offset, offset + limit - 1);

    if (manufacturerId) {
      query = query.eq("manufacturer_id", manufacturerId);
    }

    if (categoryId) {
      query = query.eq("category_id", categoryId);
    }

    if (gstRateId) {
      query = query.eq("default_gst_rate_id", gstRateId);
    }

    if (status) {
      query = query.eq("status", status);
    }

    if (search?.trim()) {
      const term = `%${search.trim()}%`;
      query = query.or(`name.ilike.${term},sku.ilike.${term},hsn_code.ilike.${term},manufacturer_name.ilike.${term},category_name.ilike.${term}`);
    }

    const { data, error, count } = await query;

    if (error) {
      throw normalizeMasterDataError(error);
    }

    return {
      items: data.map((row) => mapProduct(row)),
      total: count
    };
  }

  async searchProducts({ companyId, search, limit = 25 }: ProductSearchRequest): Promise<ProductRecord[]> {
    const result = await this.listProducts({ companyId, search, status: "active", limit, offset: 0 });
    return result.items;
  }

  async getProduct(companyId: string, productId: string): Promise<ProductRecord> {
    assertCompanyScope(companyId);

    const row = await unwrap(
      this.db.from("product_catalog").select(productCatalogProjection).eq("company_id", companyId).eq("id", productId).single()
    );

    return mapProduct(row);
  }

  async listProductsByCategory(companyId: string, categoryId: string): Promise<ProductRecord[]> {
    const result = await this.listProducts({ companyId, categoryId, status: "active", limit: 200, offset: 0 });
    return result.items;
  }

  async findProductsByHsn(companyId: string, hsnCode: string): Promise<ProductRecord[]> {
    assertCompanyScope(companyId);
    invariant(/^\d{4,8}$/.test(hsnCode), "HSN code must be 4-8 digits.");

    const query = this.db
      .from("product_catalog")
      .select(productCatalogProjection)
      .eq("company_id", companyId)
      .eq("status", "active")
      .eq("hsn_code", hsnCode)
      .order("name");

    const { data, error } = await query;

    if (error) {
      throw normalizeMasterDataError(error);
    }

    return data.map((row) => mapProduct(row));
  }

  async lookupProducts(
    companyId: string,
    search: string,
    filters: ProductLookupFilters = {}
  ): Promise<LookupOption[]> {
    assertCompanyScope(companyId);

    const { limit = 10, activeOnly = true } = filters;
    let query = this.db.from("product_catalog").select("id, name, sku, status, company_id").eq("company_id", companyId).order("name").limit(limit);

    if (activeOnly) {
      query = query.eq("status", "active");
    }

    if (search.trim().length >= 2) {
      const term = `%${search.trim()}%`;
      query = query.or(`name.ilike.${term},sku.ilike.${term},hsn_code.ilike.${term}`);
    }

    const { data, error } = await query;

    if (error) {
      throw normalizeMasterDataError(error);
    }

    return data.map((row) => ({
      id: row.id,
      label: row.name,
      secondaryLabel: row.sku
    }));
  }

  async createProduct(input: ProductUpsertInput): Promise<ProductRecord> {
    assertCompanyScope(input.companyId);
    invariant(input.sku.trim().length > 0, "Product SKU is required.");
    invariant(input.name.trim().length > 0, "Product name is required.");
    invariant(/^\d{4,8}$/.test(input.hsnCode.trim()), "HSN code must be 4-8 digits.");
    invariant(input.unit.trim().length > 0, "Unit is required.");

    const { data, error } = await this.db.from("products").insert(toProductInsert(input)).select("id").single();

    if (error) {
      throw normalizeMasterDataError(error, {
        duplicate: "A product with this name and manufacturer already exists for the current company.",
        duplicateCode: "This SKU is already in use for the current company.",
        invalidReference: "The selected manufacturer, category, or GST rate is not available in the current company."
      });
    }

    return this.getProduct(input.companyId, data.id);
  }

  async updateProduct(companyId: string, productId: string, input: ProductUpsertInput): Promise<ProductRecord> {
    assertCompanyScope(companyId);
    invariant(input.sku.trim().length > 0, "Product SKU is required.");
    invariant(input.name.trim().length > 0, "Product name is required.");
    invariant(/^\d{4,8}$/.test(input.hsnCode.trim()), "HSN code must be 4-8 digits.");
    invariant(input.unit.trim().length > 0, "Unit is required.");

    const { error } = await this.db
      .from("products")
      .update({
        category_id: input.categoryId ?? null,
        default_gst_rate_id: input.defaultGstRateId,
        manufacturer_id: input.manufacturerId ?? null,
        sku: input.sku.trim(),
        name: input.name.trim(),
        hsn_code: input.hsnCode.trim(),
        unit: input.unit.trim(),
        pack_size: input.packSize ?? null,
        requires_batch: true,
        status: input.status
      })
      .eq("company_id", companyId)
      .eq("id", productId);

    if (error) {
      throw normalizeMasterDataError(error, {
        duplicate: "A product with this name and manufacturer already exists for the current company.",
        duplicateCode: "This SKU is already in use for the current company.",
        invalidReference: "The selected manufacturer, category, or GST rate is not available in the current company.",
        immutable: "This product cannot change its manufacturer under the current database rules."
      });
    }

    return this.getProduct(companyId, productId);
  }

  async setProductStatus(companyId: string, productId: string, status: ProductStatus): Promise<void> {
    assertCompanyScope(companyId);

    const { error } = await this.db
      .from("products")
      .update({ status })
      .eq("company_id", companyId)
      .eq("id", productId);

    if (error) {
      throw normalizeMasterDataError(error);
    }
  }
}

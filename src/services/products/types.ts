import type { CompanyScopedRequest } from "@/services/core/companyScope";
import type { LookupOption, MasterDataListFilters, PagedResult } from "@/services/masterData/types";
import type { ProductStatus } from "@/services/supabase/database.types";

export interface ProductListFilters extends MasterDataListFilters {
  manufacturerId?: string;
  categoryId?: string;
  gstRateId?: string;
  status?: ProductStatus;
}

export interface ProductRecord {
  id: string;
  sku: string;
  name: string;
  manufacturerId: string | null;
  manufacturerName: string | null;
  categoryId: string | null;
  categoryName: string | null;
  defaultGstRateId: string;
  gstPercent: number;
  hsnCode: string;
  unit: string;
  packSize: string | null;
  requiresBatch: boolean;
  status: ProductStatus;
  updatedAt: string;
}

export interface ProductLookupFilters extends Readonly<Record<string, unknown>> {
  limit?: number;
  activeOnly?: boolean;
}

export interface ProductUpsertInput extends CompanyScopedRequest {
  sku: string;
  name: string;
  manufacturerId?: string | null;
  categoryId?: string | null;
  defaultGstRateId: string;
  hsnCode: string;
  unit: string;
  packSize?: string | null;
  status: ProductStatus;
}

export interface ProductServiceContract {
  listProducts(filters: ProductListFilters): Promise<PagedResult<ProductRecord>>;
  getProduct(companyId: string, productId: string): Promise<ProductRecord>;
  lookupProducts(companyId: string, search: string, filters?: ProductLookupFilters): Promise<LookupOption[]>;
  createProduct(input: ProductUpsertInput): Promise<ProductRecord>;
  updateProduct(companyId: string, productId: string, input: ProductUpsertInput): Promise<ProductRecord>;
  setProductStatus(companyId: string, productId: string, status: ProductStatus): Promise<void>;
}

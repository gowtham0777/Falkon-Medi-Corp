import type { CompanyScopedRequest } from "@/services/core/companyScope";

export interface MasterDataListFilters extends CompanyScopedRequest {
  search?: string;
  isActive?: boolean;
  limit?: number;
  offset?: number;
}

export interface PagedResult<TItem> {
  items: TItem[];
  total: number;
}

export interface LookupOption {
  id: string;
  label: string;
  secondaryLabel?: string | null;
}

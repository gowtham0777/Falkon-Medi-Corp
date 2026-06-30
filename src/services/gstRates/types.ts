import type { CompanyScopedRequest } from "@/services/core/companyScope";
import type { LookupOption, MasterDataListFilters, PagedResult } from "@/services/masterData/types";

export interface GstRateListFilters extends MasterDataListFilters {}

export interface GstRateRecord {
  id: string;
  name: string;
  ratePercent: number;
  cgstPercent: number;
  sgstPercent: number;
  igstPercent: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  isActive: boolean;
  updatedAt: string;
}

export interface GstRateUpsertInput extends CompanyScopedRequest {
  name: string;
  ratePercent: number;
  cgstPercent: number;
  sgstPercent: number;
  igstPercent: number;
  effectiveFrom: string;
  effectiveTo?: string | null;
}

export interface GstRateServiceContract {
  listGstRates(filters: GstRateListFilters): Promise<PagedResult<GstRateRecord>>;
  getGstRate(companyId: string, gstRateId: string): Promise<GstRateRecord>;
  lookupGstRates(companyId: string, search: string, limit?: number): Promise<LookupOption[]>;
  createGstRate(input: GstRateUpsertInput): Promise<GstRateRecord>;
  updateGstRate(companyId: string, gstRateId: string, input: GstRateUpsertInput): Promise<GstRateRecord>;
  setGstRateActive(companyId: string, gstRateId: string, isActive: boolean): Promise<void>;
}

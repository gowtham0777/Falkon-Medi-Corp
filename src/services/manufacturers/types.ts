import type { CompanyScopedRequest } from "@/services/core/companyScope";
import type { LookupOption, MasterDataListFilters, PagedResult } from "@/services/masterData/types";

export interface ManufacturerListFilters extends MasterDataListFilters {}

export interface ManufacturerRecord {
  id: string;
  name: string;
  code: string | null;
  gstin: string | null;
  drugLicenseNumber: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  isActive: boolean;
  updatedAt: string;
}

export interface ManufacturerUpsertInput extends CompanyScopedRequest {
  name: string;
  code?: string | null;
  gstin?: string | null;
  drugLicenseNumber?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
}

export interface ManufacturerServiceContract {
  listManufacturers(filters: ManufacturerListFilters): Promise<PagedResult<ManufacturerRecord>>;
  getManufacturer(companyId: string, manufacturerId: string): Promise<ManufacturerRecord>;
  lookupManufacturers(companyId: string, search: string, limit?: number): Promise<LookupOption[]>;
  createManufacturer(input: ManufacturerUpsertInput): Promise<ManufacturerRecord>;
  updateManufacturer(companyId: string, manufacturerId: string, input: ManufacturerUpsertInput): Promise<ManufacturerRecord>;
  setManufacturerActive(companyId: string, manufacturerId: string, isActive: boolean): Promise<void>;
}

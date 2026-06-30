import type { CompanyScopedRequest } from "@/services/core/companyScope";
import type { LookupOption, MasterDataListFilters, PagedResult } from "@/services/masterData/types";
import type { PartyStatus } from "@/services/supabase/database.types";

export interface SupplierListFilters extends MasterDataListFilters {
  stateCode?: string;
  status?: PartyStatus;
}

export interface SupplierRecord {
  id: string;
  code: string;
  name: string;
  gstin: string | null;
  stateCode: string;
  drugLicenseNumber: string | null;
  address: string;
  phone: string | null;
  email: string | null;
  openingBalance: number;
  status: PartyStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierUpsertInput extends CompanyScopedRequest {
  code: string;
  name: string;
  gstin?: string | null;
  stateCode: string;
  drugLicenseNumber?: string | null;
  address: string;
  phone?: string | null;
  email?: string | null;
  openingBalance?: number;
  status: PartyStatus;
}

export interface SupplierServiceContract {
  listSuppliers(filters: SupplierListFilters): Promise<PagedResult<SupplierRecord>>;
  getSupplier(companyId: string, supplierId: string): Promise<SupplierRecord>;
  lookupSuppliers(companyId: string, search: string, limit?: number, activeOnly?: boolean): Promise<LookupOption[]>;
  createSupplier(input: CreateSupplierRequest): Promise<CreateSupplierResult>;
  updateSupplier(companyId: string, supplierId: string, input: SupplierUpsertInput): Promise<SupplierRecord>;
  setSupplierStatus(companyId: string, supplierId: string, status: PartyStatus): Promise<void>;
}

export interface SupplierSearchRequest extends CompanyScopedRequest {
  search?: string;
  statusFilter?: PartyStatus;
  limit?: number;
  offset?: number;
}

export interface CreateSupplierRequest extends Omit<SupplierUpsertInput, "status"> {
  status?: PartyStatus;
}

export interface CreateSupplierResult {
  supplierId: string;
  code: string;
}

export type SupplierDetails = SupplierRecord;

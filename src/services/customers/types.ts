import type { CompanyScopedRequest } from "@/services/core/companyScope";
import type { LookupOption, MasterDataListFilters, PagedResult } from "@/services/masterData/types";
import type { PartyStatus } from "@/services/supabase/database.types";

export interface CustomerListFilters extends MasterDataListFilters {
  stateCode?: string;
  status?: PartyStatus;
}

export interface CustomerRecord {
  id: string;
  code: string;
  name: string;
  gstin: string | null;
  stateCode: string;
  drugLicenseNumber: string | null;
  billingAddress: string;
  shippingAddress: string | null;
  phone: string | null;
  email: string | null;
  creditLimit: number;
  openingBalance: number;
  status: PartyStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerUpsertInput extends CompanyScopedRequest {
  code: string;
  name: string;
  gstin?: string | null;
  stateCode: string;
  drugLicenseNumber?: string | null;
  billingAddress: string;
  shippingAddress?: string | null;
  phone?: string | null;
  email?: string | null;
  creditLimit?: number;
  openingBalance?: number;
  status: PartyStatus;
}

export interface CustomerServiceContract {
  listCustomers(filters: CustomerListFilters): Promise<PagedResult<CustomerRecord>>;
  getCustomer(companyId: string, customerId: string): Promise<CustomerRecord>;
  lookupCustomers(companyId: string, search: string, limit?: number, activeOnly?: boolean): Promise<LookupOption[]>;
  createCustomer(input: CreateCustomerRequest): Promise<CreateCustomerResult>;
  updateCustomer(companyId: string, customerId: string, input: CustomerUpsertInput): Promise<CustomerRecord>;
  setCustomerStatus(companyId: string, customerId: string, status: PartyStatus): Promise<void>;
}

export interface CustomerSearchRequest extends CompanyScopedRequest {
  search?: string;
  statusFilter?: PartyStatus;
  limit?: number;
  offset?: number;
}

export interface CreateCustomerRequest extends Omit<CustomerUpsertInput, "status"> {
  status?: PartyStatus;
}

export interface CreateCustomerResult {
  customerId: string;
  code: string;
}

export type CustomerDetails = CustomerRecord;

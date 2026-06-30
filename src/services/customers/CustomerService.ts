import { assertCompanyScope } from "@/services/core/companyScope";
import { invariant } from "@/services/core/errors";
import { unwrap } from "@/services/core/query";
import { normalizeMasterDataError } from "@/services/masterData/errors";
import type { LookupOption } from "@/services/masterData/types";
import type { AppSupabaseClient } from "@/services/supabase/client";
import type { CustomerInsert, CustomerRow, PartyStatus } from "@/services/supabase/database.types";
import type {
  CreateCustomerRequest,
  CreateCustomerResult,
  CustomerDetails,
  CustomerListFilters,
  CustomerRecord,
  CustomerSearchRequest,
  CustomerUpsertInput
} from "@/services/customers/types";

const customerProjection =
  "id, code, name, gstin, state_code, drug_license_number, billing_address, shipping_address, phone, email, credit_limit, opening_balance, status, created_at, updated_at";

function mapCustomer(
  row: Pick<
    CustomerRow,
    | "id"
    | "code"
    | "name"
    | "gstin"
    | "state_code"
    | "drug_license_number"
    | "billing_address"
    | "shipping_address"
    | "phone"
    | "email"
    | "credit_limit"
    | "opening_balance"
    | "status"
    | "created_at"
    | "updated_at"
  >
): CustomerRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    gstin: row.gstin,
    stateCode: row.state_code,
    drugLicenseNumber: row.drug_license_number,
    billingAddress: row.billing_address,
    shippingAddress: row.shipping_address,
    phone: row.phone,
    email: row.email,
    creditLimit: row.credit_limit,
    openingBalance: row.opening_balance,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function validateStateCode(stateCode: string): string {
  const trimmed = stateCode.trim();
  invariant(/^\d{2}$/.test(trimmed), "State code must be a 2-digit code.");
  return trimmed;
}

function toCustomerInsert(input: CustomerUpsertInput): CustomerInsert {
  return {
    company_id: input.companyId,
    code: input.code.trim(),
    name: input.name.trim(),
    gstin: input.gstin ?? null,
    state_code: validateStateCode(input.stateCode),
    drug_license_number: input.drugLicenseNumber ?? null,
    billing_address: input.billingAddress.trim(),
    shipping_address: input.shippingAddress ?? null,
    phone: input.phone ?? null,
    email: input.email ?? null,
    credit_limit: input.creditLimit ?? 0,
    opening_balance: input.openingBalance ?? 0,
    status: input.status
  };
}

export class CustomerService {
  constructor(private readonly db: AppSupabaseClient) {}

  async listCustomers({
    companyId,
    search,
    status,
    stateCode,
    limit = 25,
    offset = 0
  }: CustomerListFilters) {
    assertCompanyScope(companyId);

    let query = this.db
      .from("customers")
      .select(customerProjection, { count: "exact" })
      .eq("company_id", companyId)
      .order("updated_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (status) {
      query = query.eq("status", status);
    }

    if (stateCode?.trim()) {
      query = query.eq("state_code", stateCode.trim());
    }

    if (search?.trim()) {
      const term = `%${search.trim()}%`;
      query = query.or(`code.ilike.${term},name.ilike.${term},gstin.ilike.${term},phone.ilike.${term}`);
    }

    const { data, error, count } = await query;

    if (error) {
      throw normalizeMasterDataError(error);
    }

    return {
      items: data.map((row) => mapCustomer(row)),
      total: count
    };
  }

  async searchCustomers({ companyId, search, statusFilter, limit = 25, offset = 0 }: CustomerSearchRequest): Promise<CustomerDetails[]> {
    const result = await this.listCustomers({ companyId, search, status: statusFilter, limit, offset });
    return result.items;
  }

  async getCustomer(companyId: string, customerId: string): Promise<CustomerRecord> {
    assertCompanyScope(companyId);

    const row = await unwrap(
      this.db.from("customers").select(customerProjection).eq("company_id", companyId).eq("id", customerId).single()
    );

    return mapCustomer(row);
  }

  async getCustomerByCode(companyId: string, code: string): Promise<CustomerDetails> {
    assertCompanyScope(companyId);

    const row = await unwrap(
      this.db.from("customers").select(customerProjection).eq("company_id", companyId).eq("code", code).single()
    );

    return mapCustomer(row);
  }

  async listActiveCustomers(companyId: string): Promise<CustomerDetails[]> {
    const result = await this.listCustomers({ companyId, status: "active", limit: 200, offset: 0 });
    return result.items;
  }

  async lookupCustomers(
    companyId: string,
    search: string,
    limit = 10,
    activeOnly = true
  ): Promise<LookupOption[]> {
    assertCompanyScope(companyId);

    let query = this.db.from("customers").select("id, name, code, status").eq("company_id", companyId).order("name").limit(limit);

    if (activeOnly) {
      query = query.eq("status", "active");
    }

    if (search.trim().length >= 2) {
      const term = `%${search.trim()}%`;
      query = query.or(`code.ilike.${term},name.ilike.${term},gstin.ilike.${term}`);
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

  async createCustomer(input: CreateCustomerRequest): Promise<CreateCustomerResult> {
    assertCompanyScope(input.companyId);
    invariant(input.code.trim().length > 0, "Customer code is required.");
    invariant(input.name.trim().length > 0, "Customer name is required.");
    invariant(input.billingAddress.trim().length > 0, "Billing address is required.");
    invariant((input.creditLimit ?? 0) >= 0, "Credit limit cannot be negative.");

    const payload: CustomerUpsertInput = {
      ...input,
      status: input.status ?? "active"
    };

    const { data, error } = await this.db.from("customers").insert(toCustomerInsert(payload)).select("id, code").single();

    if (error) {
      throw normalizeMasterDataError(error, {
        duplicate: "A customer with this GSTIN already exists for the current company.",
        duplicateCode: "This customer code is already in use for the current company."
      });
    }

    return {
      customerId: data.id,
      code: data.code
    };
  }

  async updateCustomer(companyId: string, customerId: string, input: CustomerUpsertInput): Promise<CustomerRecord> {
    assertCompanyScope(companyId);
    invariant(input.code.trim().length > 0, "Customer code is required.");
    invariant(input.name.trim().length > 0, "Customer name is required.");
    invariant(input.billingAddress.trim().length > 0, "Billing address is required.");
    invariant((input.creditLimit ?? 0) >= 0, "Credit limit cannot be negative.");

    const { data, error } = await this.db
      .from("customers")
      .update({
        code: input.code.trim(),
        name: input.name.trim(),
        gstin: input.gstin ?? null,
        state_code: validateStateCode(input.stateCode),
        drug_license_number: input.drugLicenseNumber ?? null,
        billing_address: input.billingAddress.trim(),
        shipping_address: input.shippingAddress ?? null,
        phone: input.phone ?? null,
        email: input.email ?? null,
        credit_limit: input.creditLimit ?? 0,
        opening_balance: input.openingBalance ?? 0,
        status: input.status
      })
      .eq("company_id", companyId)
      .eq("id", customerId)
      .select(customerProjection)
      .single();

    if (error) {
      throw normalizeMasterDataError(error, {
        duplicate: "A customer with this GSTIN already exists for the current company.",
        duplicateCode: "This customer code is already in use for the current company."
      });
    }

    return mapCustomer(data);
  }

  async setCustomerStatus(companyId: string, customerId: string, status: PartyStatus): Promise<void> {
    assertCompanyScope(companyId);

    const { error } = await this.db
      .from("customers")
      .update({ status })
      .eq("company_id", companyId)
      .eq("id", customerId);

    if (error) {
      throw normalizeMasterDataError(error);
    }
  }

  async updateCustomerStatus(companyId: string, customerId: string, status: PartyStatus): Promise<void> {
    await this.setCustomerStatus(companyId, customerId, status);
  }

  async getCustomerBalance(companyId: string, customerId: string): Promise<number> {
    assertCompanyScope(companyId);

    const customer = await this.getCustomer(companyId, customerId);
    const { data, error } = await this.db
      .from("customer_ledger_entries")
      .select("debit_amount, credit_amount")
      .eq("company_id", companyId)
      .eq("customer_id", customerId);

    if (error) {
      throw normalizeMasterDataError(error);
    }

    const ledgerSum = data.reduce((sum, entry) => sum + (entry.debit_amount - entry.credit_amount), 0);
    return customer.openingBalance + ledgerSum;
  }
}

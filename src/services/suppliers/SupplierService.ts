import { assertCompanyScope } from "@/services/core/companyScope";
import { invariant } from "@/services/core/errors";
import { unwrap } from "@/services/core/query";
import { normalizeMasterDataError } from "@/services/masterData/errors";
import type { LookupOption } from "@/services/masterData/types";
import type { AppSupabaseClient } from "@/services/supabase/client";
import type { PartyStatus, SupplierInsert, SupplierRow } from "@/services/supabase/database.types";
import type {
  CreateSupplierRequest,
  CreateSupplierResult,
  SupplierDetails,
  SupplierListFilters,
  SupplierRecord,
  SupplierSearchRequest,
  SupplierUpsertInput
} from "@/services/suppliers/types";

const supplierProjection =
  "id, code, name, gstin, state_code, drug_license_number, address, phone, email, opening_balance, status, created_at, updated_at";

function mapSupplier(
  row: Pick<
    SupplierRow,
    | "id"
    | "code"
    | "name"
    | "gstin"
    | "state_code"
    | "drug_license_number"
    | "address"
    | "phone"
    | "email"
    | "opening_balance"
    | "status"
    | "created_at"
    | "updated_at"
  >
): SupplierRecord {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    gstin: row.gstin,
    stateCode: row.state_code,
    drugLicenseNumber: row.drug_license_number,
    address: row.address,
    phone: row.phone,
    email: row.email,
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

function toSupplierInsert(input: SupplierUpsertInput): SupplierInsert {
  return {
    company_id: input.companyId,
    code: input.code.trim(),
    name: input.name.trim(),
    gstin: input.gstin ?? null,
    state_code: validateStateCode(input.stateCode),
    drug_license_number: input.drugLicenseNumber ?? null,
    address: input.address.trim(),
    phone: input.phone ?? null,
    email: input.email ?? null,
    opening_balance: input.openingBalance ?? 0,
    status: input.status
  };
}

export class SupplierService {
  constructor(private readonly db: AppSupabaseClient) {}

  async listSuppliers({
    companyId,
    search,
    status,
    stateCode,
    limit = 25,
    offset = 0
  }: SupplierListFilters) {
    assertCompanyScope(companyId);

    let query = this.db
      .from("suppliers")
      .select(supplierProjection, { count: "exact" })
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
      items: data.map((row) => mapSupplier(row)),
      total: count
    };
  }

  async searchSuppliers({ companyId, search, statusFilter, limit = 25, offset = 0 }: SupplierSearchRequest): Promise<SupplierDetails[]> {
    const result = await this.listSuppliers({ companyId, search, status: statusFilter, limit, offset });
    return result.items;
  }

  async getSupplier(companyId: string, supplierId: string): Promise<SupplierRecord> {
    assertCompanyScope(companyId);

    const row = await unwrap(
      this.db.from("suppliers").select(supplierProjection).eq("company_id", companyId).eq("id", supplierId).single()
    );

    return mapSupplier(row);
  }

  async getSupplierByCode(companyId: string, code: string): Promise<SupplierDetails> {
    assertCompanyScope(companyId);

    const row = await unwrap(
      this.db.from("suppliers").select(supplierProjection).eq("company_id", companyId).eq("code", code).single()
    );

    return mapSupplier(row);
  }

  async listActiveSuppliers(companyId: string): Promise<SupplierDetails[]> {
    const result = await this.listSuppliers({ companyId, status: "active", limit: 200, offset: 0 });
    return result.items;
  }

  async lookupSuppliers(
    companyId: string,
    search: string,
    limit = 10,
    activeOnly = true
  ): Promise<LookupOption[]> {
    assertCompanyScope(companyId);

    let query = this.db.from("suppliers").select("id, name, code, status").eq("company_id", companyId).order("name").limit(limit);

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

  async createSupplier(input: CreateSupplierRequest): Promise<CreateSupplierResult> {
    assertCompanyScope(input.companyId);
    invariant(input.code.trim().length > 0, "Supplier code is required.");
    invariant(input.name.trim().length > 0, "Supplier name is required.");
    invariant(input.address.trim().length > 0, "Address is required.");

    const payload: SupplierUpsertInput = {
      ...input,
      status: input.status ?? "active"
    };

    const { data, error } = await this.db.from("suppliers").insert(toSupplierInsert(payload)).select("id, code").single();

    if (error) {
      throw normalizeMasterDataError(error, {
        duplicate: "A supplier with this GSTIN already exists for the current company.",
        duplicateCode: "This supplier code is already in use for the current company."
      });
    }

    return {
      supplierId: data.id,
      code: data.code
    };
  }

  async updateSupplier(companyId: string, supplierId: string, input: SupplierUpsertInput): Promise<SupplierRecord> {
    assertCompanyScope(companyId);
    invariant(input.code.trim().length > 0, "Supplier code is required.");
    invariant(input.name.trim().length > 0, "Supplier name is required.");
    invariant(input.address.trim().length > 0, "Address is required.");

    const { data, error } = await this.db
      .from("suppliers")
      .update({
        code: input.code.trim(),
        name: input.name.trim(),
        gstin: input.gstin ?? null,
        state_code: validateStateCode(input.stateCode),
        drug_license_number: input.drugLicenseNumber ?? null,
        address: input.address.trim(),
        phone: input.phone ?? null,
        email: input.email ?? null,
        opening_balance: input.openingBalance ?? 0,
        status: input.status
      })
      .eq("company_id", companyId)
      .eq("id", supplierId)
      .select(supplierProjection)
      .single();

    if (error) {
      throw normalizeMasterDataError(error, {
        duplicate: "A supplier with this GSTIN already exists for the current company.",
        duplicateCode: "This supplier code is already in use for the current company."
      });
    }

    return mapSupplier(data);
  }

  async setSupplierStatus(companyId: string, supplierId: string, status: PartyStatus): Promise<void> {
    assertCompanyScope(companyId);

    const { error } = await this.db
      .from("suppliers")
      .update({ status })
      .eq("company_id", companyId)
      .eq("id", supplierId);

    if (error) {
      throw normalizeMasterDataError(error);
    }
  }

  async updateSupplierStatus(companyId: string, supplierId: string, status: PartyStatus): Promise<void> {
    await this.setSupplierStatus(companyId, supplierId, status);
  }

  async getSupplierBalance(companyId: string, supplierId: string): Promise<number> {
    assertCompanyScope(companyId);

    const supplier = await this.getSupplier(companyId, supplierId);
    const { data, error } = await this.db
      .from("supplier_ledger_entries")
      .select("debit_amount, credit_amount")
      .eq("company_id", companyId)
      .eq("supplier_id", supplierId);

    if (error) {
      throw normalizeMasterDataError(error);
    }

    const ledgerSum = data.reduce((sum, entry) => sum + (entry.debit_amount - entry.credit_amount), 0);
    return supplier.openingBalance + ledgerSum;
  }
}

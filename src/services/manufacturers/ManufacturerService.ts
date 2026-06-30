import { assertCompanyScope } from "@/services/core/companyScope";
import { unwrap } from "@/services/core/query";
import { normalizeMasterDataError } from "@/services/masterData/errors";
import type { LookupOption } from "@/services/masterData/types";
import type { AppSupabaseClient } from "@/services/supabase/client";
import type { ManufacturerInsert, ManufacturerRow } from "@/services/supabase/database.types";
import type {
  ManufacturerListFilters,
  ManufacturerRecord,
  ManufacturerUpsertInput
} from "@/services/manufacturers/types";

const manufacturerProjection = "id, name, code, gstin, drug_license_number, address, phone, email, is_active, updated_at";

function mapManufacturer(row: Pick<ManufacturerRow, "id" | "name" | "code" | "gstin" | "drug_license_number" | "address" | "phone" | "email" | "is_active" | "updated_at">): ManufacturerRecord {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    gstin: row.gstin,
    drugLicenseNumber: row.drug_license_number,
    address: row.address,
    phone: row.phone,
    email: row.email,
    isActive: row.is_active,
    updatedAt: row.updated_at
  };
}

function toManufacturerInsert(input: ManufacturerUpsertInput): ManufacturerInsert {
  return {
    company_id: input.companyId,
    name: input.name.trim(),
    code: input.code ?? null,
    gstin: input.gstin ?? null,
    drug_license_number: input.drugLicenseNumber ?? null,
    address: input.address ?? null,
    phone: input.phone ?? null,
    email: input.email ?? null,
    is_active: true
  };
}

export class ManufacturerService {
  constructor(private readonly db: AppSupabaseClient) {}

  async listManufacturers({ companyId, search, isActive, limit = 25, offset = 0 }: ManufacturerListFilters) {
    assertCompanyScope(companyId);

    let query = this.db
      .from("manufacturers")
      .select(manufacturerProjection, { count: "exact" })
      .eq("company_id", companyId)
      .order("updated_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (typeof isActive === "boolean") {
      query = query.eq("is_active", isActive);
    }

    if (search?.trim()) {
      const term = `%${search.trim()}%`;
      query = query.or(`name.ilike.${term},code.ilike.${term},gstin.ilike.${term},phone.ilike.${term}`);
    }

    const { data, error, count } = await query;

    if (error) {
      throw normalizeMasterDataError(error, {
        duplicate: "A manufacturer with this name already exists for the current company."
      });
    }

    return {
      items: data.map((row) => mapManufacturer(row)),
      total: count
    };
  }

  async getManufacturer(companyId: string, manufacturerId: string): Promise<ManufacturerRecord> {
    assertCompanyScope(companyId);

    const row = await unwrap(
      this.db
        .from("manufacturers")
        .select(manufacturerProjection)
        .eq("company_id", companyId)
        .eq("id", manufacturerId)
        .single()
    );

    return mapManufacturer(row);
  }

  async lookupManufacturers(companyId: string, search: string, limit = 10): Promise<LookupOption[]> {
    assertCompanyScope(companyId);

    let query = this.db
      .from("manufacturers")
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

  async createManufacturer(input: ManufacturerUpsertInput): Promise<ManufacturerRecord> {
    assertCompanyScope(input.companyId);

    const { data, error } = await this.db
      .from("manufacturers")
      .insert(toManufacturerInsert(input))
      .select(manufacturerProjection)
      .single();

    if (error) {
      throw normalizeMasterDataError(error, {
        duplicate: "A manufacturer with this name already exists for the current company.",
        duplicateCode: "This manufacturer code is already in use for the current company."
      });
    }

    return mapManufacturer(data);
  }

  async updateManufacturer(companyId: string, manufacturerId: string, input: ManufacturerUpsertInput): Promise<ManufacturerRecord> {
    assertCompanyScope(companyId);

    const { data, error } = await this.db
      .from("manufacturers")
      .update({
        name: input.name.trim(),
        code: input.code ?? null,
        gstin: input.gstin ?? null,
        drug_license_number: input.drugLicenseNumber ?? null,
        address: input.address ?? null,
        phone: input.phone ?? null,
        email: input.email ?? null
      })
      .eq("company_id", companyId)
      .eq("id", manufacturerId)
      .select(manufacturerProjection)
      .single();

    if (error) {
      throw normalizeMasterDataError(error, {
        duplicate: "A manufacturer with this name already exists for the current company.",
        duplicateCode: "This manufacturer code is already in use for the current company."
      });
    }

    return mapManufacturer(data);
  }

  async setManufacturerActive(companyId: string, manufacturerId: string, isActive: boolean): Promise<void> {
    assertCompanyScope(companyId);

    const { error } = await this.db
      .from("manufacturers")
      .update({ is_active: isActive })
      .eq("company_id", companyId)
      .eq("id", manufacturerId);

    if (error) {
      throw normalizeMasterDataError(error);
    }
  }
}

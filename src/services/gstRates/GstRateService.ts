import { assertCompanyScope } from "@/services/core/companyScope";
import { unwrap } from "@/services/core/query";
import { normalizeMasterDataError } from "@/services/masterData/errors";
import type { LookupOption } from "@/services/masterData/types";
import type { AppSupabaseClient } from "@/services/supabase/client";
import type { GstRateInsert, GstRateRow } from "@/services/supabase/database.types";
import type { GstRateListFilters, GstRateRecord, GstRateUpsertInput } from "@/services/gstRates/types";

const gstRateProjection = "id, name, rate_percent, cgst_percent, sgst_percent, igst_percent, effective_from, effective_to, is_active, updated_at";

function mapGstRate(row: Pick<GstRateRow, "id" | "name" | "rate_percent" | "cgst_percent" | "sgst_percent" | "igst_percent" | "effective_from" | "effective_to" | "is_active" | "updated_at">): GstRateRecord {
  return {
    id: row.id,
    name: row.name,
    ratePercent: row.rate_percent,
    cgstPercent: row.cgst_percent,
    sgstPercent: row.sgst_percent,
    igstPercent: row.igst_percent,
    effectiveFrom: row.effective_from,
    effectiveTo: row.effective_to,
    isActive: row.is_active,
    updatedAt: row.updated_at
  };
}

function toGstRateInsert(input: GstRateUpsertInput): GstRateInsert {
  return {
    company_id: input.companyId,
    name: input.name.trim(),
    rate_percent: input.ratePercent,
    cgst_percent: input.cgstPercent,
    sgst_percent: input.sgstPercent,
    igst_percent: input.igstPercent,
    effective_from: input.effectiveFrom,
    effective_to: input.effectiveTo ?? null,
    is_active: true
  };
}

export class GstRateService {
  constructor(private readonly db: AppSupabaseClient) {}

  async listGstRates({ companyId, search, isActive, limit = 25, offset = 0 }: GstRateListFilters) {
    assertCompanyScope(companyId);

    let query = this.db
      .from("gst_rates")
      .select(gstRateProjection, { count: "exact" })
      .eq("company_id", companyId)
      .order("effective_from", { ascending: false })
      .order("rate_percent", { ascending: true })
      .range(offset, offset + limit - 1);

    if (typeof isActive === "boolean") {
      query = query.eq("is_active", isActive);
    }

    if (search?.trim()) {
      const term = `%${search.trim()}%`;
      query = query.or(`name.ilike.${term}`);
    }

    const { data, error, count } = await query;

    if (error) {
      throw normalizeMasterDataError(error, {
        duplicate: "A GST rate with this effective date already exists for the current company.",
        overlap: "The effective dates for this GST rate overlap an existing record."
      });
    }

    return {
      items: data.map((row) => mapGstRate(row)),
      total: count
    };
  }

  async getGstRate(companyId: string, gstRateId: string): Promise<GstRateRecord> {
    assertCompanyScope(companyId);

    const row = await unwrap(
      this.db
        .from("gst_rates")
        .select(gstRateProjection)
        .eq("company_id", companyId)
        .eq("id", gstRateId)
        .single()
    );

    return mapGstRate(row);
  }

  async lookupGstRates(companyId: string, search: string, limit = 10): Promise<LookupOption[]> {
    assertCompanyScope(companyId);

    let query = this.db
      .from("gst_rates")
      .select("id, name, rate_percent")
      .eq("company_id", companyId)
      .eq("is_active", true)
      .order("effective_from", { ascending: false })
      .order("name")
      .limit(limit);

    if (search.trim().length >= 2) {
      const term = `%${search.trim()}%`;
      query = query.or(`name.ilike.${term}`);
    }

    const { data, error } = await query;

    if (error) {
      throw normalizeMasterDataError(error);
    }

    return data.map((row) => ({
      id: row.id,
      label: `${row.name} (${String(row.rate_percent)}%)`
    }));
  }

  async createGstRate(input: GstRateUpsertInput): Promise<GstRateRecord> {
    assertCompanyScope(input.companyId);

    const { data, error } = await this.db
      .from("gst_rates")
      .insert(toGstRateInsert(input))
      .select(gstRateProjection)
      .single();

    if (error) {
      throw normalizeMasterDataError(error, {
        duplicate: "A GST rate with this effective date already exists for the current company.",
        overlap: "The effective dates for this GST rate overlap an existing record."
      });
    }

    return mapGstRate(data);
  }

  async updateGstRate(companyId: string, gstRateId: string, input: GstRateUpsertInput): Promise<GstRateRecord> {
    assertCompanyScope(companyId);

    const { data, error } = await this.db
      .from("gst_rates")
      .update({
        name: input.name.trim(),
        rate_percent: input.ratePercent,
        cgst_percent: input.cgstPercent,
        sgst_percent: input.sgstPercent,
        igst_percent: input.igstPercent,
        effective_from: input.effectiveFrom,
        effective_to: input.effectiveTo ?? null
      })
      .eq("company_id", companyId)
      .eq("id", gstRateId)
      .select(gstRateProjection)
      .single();

    if (error) {
      throw normalizeMasterDataError(error, {
        duplicate: "A GST rate with this effective date already exists for the current company.",
        overlap: "The effective dates for this GST rate overlap an existing record."
      });
    }

    return mapGstRate(data);
  }

  async setGstRateActive(companyId: string, gstRateId: string, isActive: boolean): Promise<void> {
    assertCompanyScope(companyId);

    const { error } = await this.db
      .from("gst_rates")
      .update({ is_active: isActive })
      .eq("company_id", companyId)
      .eq("id", gstRateId);

    if (error) {
      throw normalizeMasterDataError(error);
    }
  }
}

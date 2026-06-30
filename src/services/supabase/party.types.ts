import type { CompanyScopedRow } from "@/services/supabase/database.types";

/**
 * Customer party row from database.
 * Includes master data and financial standing.
 */
export interface CustomerRow extends CompanyScopedRow {
  code: string;
  name: string;
  gstin: string | null;
  state_code: string;
  drug_license_number: string | null;
  billing_address: string;
  shipping_address: string | null;
  phone: string | null;
  email: string | null;
  credit_limit: number;
  opening_balance: number;
  status: "active" | "inactive" | "blocked";
}

export type CustomerInsert = Omit<CustomerRow, "id" | "created_at" | "updated_at"> & { id?: string };

/**
 * Supplier party row from database.
 * Includes master data and financial standing.
 */
export interface SupplierRow extends CompanyScopedRow {
  code: string;
  name: string;
  gstin: string | null;
  state_code: string;
  drug_license_number: string | null;
  address: string;
  phone: string | null;
  email: string | null;
  opening_balance: number;
  status: "active" | "inactive" | "blocked";
}

export type SupplierInsert = Omit<SupplierRow, "id" | "created_at" | "updated_at"> & { id?: string };

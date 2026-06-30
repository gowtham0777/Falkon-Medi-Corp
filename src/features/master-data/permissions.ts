import { ServiceError } from "../../services/core/errors.js";
import type { CompanyUserRole } from "../../services/supabase/database.types.js";

export type MasterDataFeature = "manufacturers" | "categories" | "gst-rates" | "customers" | "suppliers" | "products";

const fullAccessRoles: CompanyUserRole[] = ["owner", "admin", "manager"];

export function canViewMasterData(role: CompanyUserRole | null): boolean {
  return role !== null;
}

export function canEditMasterData(role: CompanyUserRole | null, feature: MasterDataFeature): boolean {
  if (!role) {
    return false;
  }

  if (fullAccessRoles.includes(role)) {
    return true;
  }

  if (feature === "gst-rates" && role === "accountant") {
    return true;
  }

  return false;
}

export function assertCanEditMasterData(role: CompanyUserRole | null, feature: MasterDataFeature): void {
  if (!canEditMasterData(role, feature)) {
    throw new ServiceError("forbidden", "You do not have permission to modify this master data.");
  }
}

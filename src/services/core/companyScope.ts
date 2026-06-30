import { invariant } from "./errors.js";

export interface CompanyScopedRequest {
  companyId: string;
}

export function assertCompanyScope(companyId: string) {
  invariant(Boolean(companyId), "A companyId is required for every service operation.");
}

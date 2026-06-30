export const selectedCompanyStorageKey = "medical-distribution-erp.selected-company-id";

export function getPersistedCompanyId(): string | null {
  return window.localStorage.getItem(selectedCompanyStorageKey);
}

export function persistCompanyId(companyId: string): void {
  window.localStorage.setItem(selectedCompanyStorageKey, companyId);
}

export function clearPersistedCompanyId(): void {
  window.localStorage.removeItem(selectedCompanyStorageKey);
}

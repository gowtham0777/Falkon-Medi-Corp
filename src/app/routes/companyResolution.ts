export interface ResolvableCompanyMembership {
  companyId: string;
  isDefaultCompany: boolean;
  isActive: boolean;
}

export type CompanyResolution =
  | {
      status: "none";
      discardedPersistedCompanyId: string | null;
    }
  | {
      status: "select";
      discardedPersistedCompanyId: string | null;
    }
  | {
      status: "selected";
      companyId: string;
      reason: "persisted" | "single" | "default";
      discardedPersistedCompanyId: string | null;
    };

export function resolveCompanySelection(
  memberships: readonly ResolvableCompanyMembership[],
  persistedCompanyId: string | null
): CompanyResolution {
  const activeMemberships = memberships.filter((membership) => membership.isActive);
  const persistedMembership = persistedCompanyId
    ? activeMemberships.find((membership) => membership.companyId === persistedCompanyId)
    : undefined;
  const discardedPersistedCompanyId = persistedCompanyId && !persistedMembership ? persistedCompanyId : null;

  if (activeMemberships.length === 0) {
    return { status: "none", discardedPersistedCompanyId };
  }

  if (persistedMembership) {
    return {
      status: "selected",
      companyId: persistedMembership.companyId,
      reason: "persisted",
      discardedPersistedCompanyId
    };
  }

  if (activeMemberships.length === 1) {
    const onlyMembership = activeMemberships[0];

    if (!onlyMembership) {
      return { status: "none", discardedPersistedCompanyId };
    }

    return {
      status: "selected",
      companyId: onlyMembership.companyId,
      reason: "single",
      discardedPersistedCompanyId
    };
  }

  const defaultMembership = activeMemberships.find((membership) => membership.isDefaultCompany);

  if (defaultMembership) {
    return {
      status: "selected",
      companyId: defaultMembership.companyId,
      reason: "default",
      discardedPersistedCompanyId
    };
  }

  return { status: "select", discardedPersistedCompanyId };
}

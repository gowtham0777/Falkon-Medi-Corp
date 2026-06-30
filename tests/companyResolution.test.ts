import test from "node:test";
import assert from "node:assert/strict";

import { resolveCompanySelection, type ResolvableCompanyMembership } from "../src/app/routes/companyResolution.js";

const company = (
  companyId: string,
  options: Partial<Pick<ResolvableCompanyMembership, "isDefaultCompany" | "isActive">> = {}
): ResolvableCompanyMembership => ({
  companyId,
  isDefaultCompany: options.isDefaultCompany ?? false,
  isActive: options.isActive ?? true
});

void test("selects the only accessible company", () => {
  assert.deepEqual(resolveCompanySelection([company("company-1")], null), {
    status: "selected",
    companyId: "company-1",
    reason: "single",
    discardedPersistedCompanyId: null
  });
});

void test("requires selection when multiple companies have no persisted or default company", () => {
  assert.deepEqual(resolveCompanySelection([company("company-1"), company("company-2")], null), {
    status: "select",
    discardedPersistedCompanyId: null
  });
});

void test("selects the default company when multiple companies are accessible", () => {
  assert.deepEqual(resolveCompanySelection([company("company-1"), company("company-2", { isDefaultCompany: true })], null), {
    status: "selected",
    companyId: "company-2",
    reason: "default",
    discardedPersistedCompanyId: null
  });
});

void test("restores a valid persisted company before falling back to the default", () => {
  assert.deepEqual(
    resolveCompanySelection([company("company-1", { isDefaultCompany: true }), company("company-2")], "company-2"),
    {
      status: "selected",
      companyId: "company-2",
      reason: "persisted",
      discardedPersistedCompanyId: null
    }
  );
});

void test("discards an invalid persisted company", () => {
  assert.deepEqual(resolveCompanySelection([company("company-1"), company("company-2")], "company-3"), {
    status: "select",
    discardedPersistedCompanyId: "company-3"
  });
});

void test("reports no access when all memberships are inactive", () => {
  assert.deepEqual(resolveCompanySelection([company("company-1", { isActive: false })], null), {
    status: "none",
    discardedPersistedCompanyId: null
  });
});

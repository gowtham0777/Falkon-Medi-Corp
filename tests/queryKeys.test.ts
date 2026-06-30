import test from "node:test";
import assert from "node:assert/strict";

import { customerKeys, inventoryKeys, isCompanyScopedQueryKey, productKeys, salesHistoryKeys, salesKeys } from "../src/lib/queryKeys.js";

void test("operational query keys include company id", () => {
  assert.deepEqual(productKeys.list("company-1", { search: "para" }), ["products", "company-1", "list", { search: "para" }]);
  assert.deepEqual(customerKeys.detail("company-2", "customer-1"), ["customers", "company-2", "detail", "customer-1"]);
  assert.deepEqual(salesKeys.invoice("company-3", "invoice-1"), ["sales", "company-3", "invoice", "invoice-1"]);
  assert.deepEqual(inventoryKeys.fefo("company-4", "product-1"), ["inventory", "company-4", "fefo", "product-1"]);
  assert.deepEqual(salesHistoryKeys.monthSummaries("company-5", "2026-27"), ["sales-history", "company-5", "month-summaries", "2026-27"]);
});

void test("company scoped query predicate identifies operational keys", () => {
  assert.equal(isCompanyScopedQueryKey(productKeys.list("company-1")), true);
  assert.equal(isCompanyScopedQueryKey(salesHistoryKeys.financialYears("company-1")), true);
  assert.equal(isCompanyScopedQueryKey(["auth", "current-user"]), false);
  assert.equal(isCompanyScopedQueryKey(["products"]), false);
});

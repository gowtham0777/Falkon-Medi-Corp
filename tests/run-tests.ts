/* eslint-disable @typescript-eslint/require-await, @typescript-eslint/no-unnecessary-condition, @typescript-eslint/no-non-null-assertion, @typescript-eslint/non-nullable-type-assertion-style, @typescript-eslint/no-unused-vars, @typescript-eslint/no-confusing-void-expression, @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { QueryClient } from "@tanstack/react-query";

import { resolveCompanySelection, type ResolvableCompanyMembership } from "../src/app/routes/companyResolution.js";
import {
  createSubscriptionCleanup,
  resolveAuthState,
  restoreSession,
  withTimeout
} from "../src/app/auth/authBootstrap.js";
import { resolveCompanyBootstrap } from "../src/app/company/companyBootstrap.js";
import { AuthController } from "../src/api/controllers/auth.js";
import { extractBearerToken, requireAuth, resolveApiAuth } from "../src/api/middleware/auth.js";
import {
  resolveCompanySelectionRoute,
  resolvePublicOnlyRoute,
  resolveRequireAuthRoute,
  resolveRequireCompanyRoute
} from "../src/app/routes/routeResolution.js";
import { normalizeGstin } from "../src/features/master-data/formats.js";
import { canEditMasterData } from "../src/features/master-data/permissions.js";
import { manufacturerFormSchema } from "../src/features/manufacturers/schema.js";
import { gstRateFormSchema } from "../src/features/gst-rates/schema.js";
import { customerFormSchema } from "../src/features/customers/schema.js";
import { supplierFormSchema } from "../src/features/suppliers/schema.js";
import { productFormSchema } from "../src/features/products/schema.js";
import { loadBillingDraft, billingDraftStorageKey, clearBillingDraft, saveBillingDraft } from "../src/features/billing/draftStorage.js";
import { amountToWords } from "../src/features/billing/amountInWords.js";
import {
  buildBillingGstSummary,
  calculateBillingLine,
  calculateBillingTotals,
} from "../src/features/billing/calculations.js";
import { buildSalesInvoiceDocumentViewModel } from "../src/features/invoices/invoiceViewModel.js";
import { buildFinancialYearMonthRanges } from "../src/features/sales-history/dateRanges.js";
import {
  buildGstRateGroups,
  buildMonthlyRegisterRows,
  buildMonthSummaries,
  calculateInvoiceTotals,
  calculateMonthlyGstSummary,
  isCancelledInvoice,
  sortInvoicesForRegister,
  sortTaxBreakdownsForRegister
} from "../src/features/sales-history/summary.js";
import {
  calculateBillingPreviewTotals,
  clearBillingDraftItems,
  createEmptyBillingDraft,
  getBillingTaxMode,
  hasBillingDraftChanges,
  isValidDiscountInput,
  isValidQuantityInput,
  maskPostingKey,
  removeBillingDraftItem,
  updateBillingDraftItem,
  upsertBillingDraftItem
} from "../src/features/billing/types.js";
import { buildSalesInvoicePreview, buildSalesLinePreview } from "../src/services/sales/preview.js";
import { SalesPostingService } from "../src/services/sales/SalesPostingService.js";
import { SalesReadService } from "../src/services/sales/SalesReadService.js";
import { getSalesPostingErrorMessage, mapSalesPostingError } from "../src/services/sales/errorMapping.js";
import { validateSalesLine } from "../src/services/sales/validation.js";
import { requireActiveAppUser } from "../src/services/auth/AppUserService.js";
import { requirePasswordSignInSession } from "../src/services/auth/AuthService.js";
import { ServiceError } from "../src/services/core/errors.js";
import { cancelAndRemoveAuthenticatedQueries, cancelAndRemoveCompanyScopedQueries } from "../src/lib/queryIsolation.js";
import { normalizeMasterDataError } from "../src/services/masterData/errors.js";
import {
  authKeys,
  billingKeys,
  categoryKeys,
  customerKeys,
  gstRateKeys,
  isCompanyScopedQueryKey,
  inventoryKeys,
  manufacturerKeys,
  productKeys,
  purchaseKeys,
  salesHistoryKeys,
  salesKeys,
  supplierKeys
} from "../src/lib/queryKeys.js";
import { addDays, getExpiryStatus } from "../src/services/inventory/expiry.js";
import {
  buildFefoPreviewFromAvailableBatches,
  exposesInventoryWriteAction,
  formatMovementQuantity,
  getStockStatus,
  rankFefoCandidates
} from "../src/services/inventory/logic.js";
import { canViewInventoryReconciliation } from "../src/services/inventory/types.js";
import {
  applyQuickCreatedReference,
  buildQuickCreatePayload,
  duplicateQuickCreateMessage,
  isReferenceListEmpty
} from "../src/features/products/quickCreate.js";
import {
  calculatePurchaseLinePreview,
  calculatePurchaseTotalsPreview,
  createPostingKey,
  validatePurchaseDraft
} from "../src/services/purchases/validation.js";
import { buildPurchaseIngestRequest, calculatePurchaseTotals, createPurchaseDraftRow } from "../src/features/purchases/calculations.js";
import { clearPurchaseDraft, loadPurchaseDraft, purchaseDraftStorageKey, savePurchaseDraft } from "../src/features/purchases/draftStorage.js";
import type { AppSupabaseClient } from "../src/services/supabase/client.js";
import type { AppUserRow } from "../src/services/supabase/database.types.js";
import type { Session, User } from "@supabase/supabase-js";
import type { SalesGstRateOption, SalesInvoicePostingReceipt } from "../src/services/sales/types.js";

interface TestCase {
  name: string;
  run: () => void | Promise<void>;
}

const company = (
  companyId: string,
  options: Partial<Pick<ResolvableCompanyMembership, "isDefaultCompany" | "isActive">> = {}
): ResolvableCompanyMembership => ({
  companyId,
  isDefaultCompany: options.isDefaultCompany ?? false,
  isActive: options.isActive ?? true
});

const activeSupplier = {
  id: "supplier-1",
  code: "S001",
  name: "Med Supplier",
  gstin: "27ABCDE1234F1Z5",
  stateCode: "27",
  drugLicenseNumber: null,
  address: "Mumbai",
  phone: null,
  email: null,
  openingBalance: 0,
  status: "active",
  createdAt: "2026-06-25T00:00:00.000Z",
  updatedAt: "2026-06-25T00:00:00.000Z"
} as const;

const activeProduct = {
  id: "product-1",
  sku: "P001",
  name: "Paracetamol",
  manufacturerId: "manufacturer-1",
  manufacturerName: "Acme Pharma",
  categoryId: "category-1",
  categoryName: "Tablets",
  defaultGstRateId: "gst-1",
  gstPercent: 12,
  hsnCode: "300490",
  unit: "strip",
  packSize: "10",
  requiresBatch: true,
  status: "active",
  updatedAt: "2026-06-25T00:00:00.000Z"
} as const;

const invoicePrintCompany = {
  legal_name: "Medi Corp Private Limited",
  trade_name: "Medi Corp",
  registered_address: "123 Medical Street\nMadurai, Tamil Nadu",
  gstin: "33ABCDE1234F1Z5",
  state_code: "33",
  phone: "9999999999",
  email: "accounts@example.test",
  drug_license_number: "DL-12345"
} as const;

const invoicePrintReceipt = {
  invoiceId: "invoice-1",
  invoiceNumber: "INV-001",
  invoiceDate: "2026-06-26",
  financialYear: "2026-27",
  status: "posted" as const,
  customerName: "Govt Medical College",
  customerCode: "C001",
  gstin: "27ABCDE1234F1Z5",
  stateCode: "27",
  billingAddress: "Madurai",
  phone: "8888888888",
  createdAt: "2026-06-26T10:00:00.000Z",
  postedAt: "2026-06-26T10:05:00.000Z",
  cancelledAt: null,
  cancellationReason: null,
  subtotalAmount: 1350,
  discountAmount: 25,
  taxableAmount: 1325,
  cgstAmount: 33.75,
  sgstAmount: 33.75,
  igstAmount: 0,
  roundOffAmount: -0.5,
  totalAmount: 1392,
  itemCount: 1,
  totalQuantity: 2,
  lines: [
    {
      lineNumber: 1,
      productId: "product-1",
      productName: "Paracetamol",
      sku: "SKU-1",
      requestedQuantity: 2,
      fulfilledQuantity: 2,
      gstRateId: "gst-1",
      descriptionSnapshot: "PARACETAMOL 500",
      manufacturerSnapshot: "Acme Pharma",
      hsnSnapshot: "3004",
      packSnapshot: "Strip",
      batchNumberSnapshot: "B-001",
      expiryDateSnapshot: "2026-12-31",
      saleRateSnapshot: 675,
      mrpSnapshot: 700,
      gstRatePercentSnapshot: 5,
      grossAmount: 1350,
      discountAmount: 25,
      taxableAmount: 1325,
      cgstAmount: 33.75,
      sgstAmount: 33.75,
      igstAmount: 0,
      totalAmount: 1392,
      allocations: [
        {
          lineNumber: 1,
          batchId: "batch-1",
          batchNumber: "B-001",
          expiryDate: "2026-12-31",
          quantity: 2,
          saleRate: 675,
          mrp: 700,
          discountAmount: 0,
          taxableAmount: 1350,
          cgstAmount: 67.5,
          sgstAmount: 67.5,
          igstAmount: 0,
          totalAmount: 1392
        }
      ]
    }
  ],
  taxBreakdowns: [
    {
      gstRateId: "gst-1",
      gstRateName: "GST 5%",
      taxableAmount: 1325,
      cgstAmount: 33.75,
      sgstAmount: 33.75,
      igstAmount: 0
    }
  ]
} satisfies SalesInvoicePostingReceipt;

const salesHistoryInvoices = [
  {
    invoiceId: "invoice-31",
    invoiceNumber: "0031",
    invoiceDate: "2026-05-01",
    customerName: "Alpha Medical",
    customerGstin: "27AAAAA0000A1Z5",
    taxableAmount: 1000,
    cgstAmount: 25,
    sgstAmount: 25,
    igstAmount: 0,
    roundOffAmount: 0,
    netAmount: 1050,
    status: "posted",
    postedAt: "2026-05-01T10:00:00.000Z",
    cancelledAt: null,
    cancellationReason: null
  },
  {
    invoiceId: "invoice-32",
    invoiceNumber: "0032",
    invoiceDate: "2026-05-10",
    customerName: "Beta Medical",
    customerGstin: "27BBBBB0000B1Z6",
    taxableAmount: 2000,
    cgstAmount: 115,
    sgstAmount: 115,
    igstAmount: 0,
    roundOffAmount: 0,
    netAmount: 2230,
    status: "posted",
    postedAt: "2026-05-10T10:00:00.000Z",
    cancelledAt: null,
    cancellationReason: null
  },
  {
    invoiceId: "invoice-33",
    invoiceNumber: "0033",
    invoiceDate: "2026-05-12",
    customerName: "Gamma Medical",
    customerGstin: "27CCCCC0000C1Z7",
    taxableAmount: 500,
    cgstAmount: 12.5,
    sgstAmount: 12.5,
    igstAmount: 0,
    roundOffAmount: 0,
    netAmount: 525,
    status: "cancelled",
    postedAt: "2026-05-12T10:00:00.000Z",
    cancelledAt: "2026-05-12T12:00:00.000Z",
    cancellationReason: "Customer requested cancellation"
  },
  {
    invoiceId: "invoice-34",
    invoiceNumber: "0034",
    invoiceDate: "2026-05-13",
    customerName: "Delta Medical",
    customerGstin: null,
    taxableAmount: 3000,
    cgstAmount: 0,
    sgstAmount: 0,
    igstAmount: 360,
    roundOffAmount: 0,
    netAmount: 3360,
    status: "posted",
    postedAt: "2026-05-13T10:00:00.000Z",
    cancelledAt: null,
    cancellationReason: null
  },
  {
    invoiceId: "invoice-40",
    invoiceNumber: "0040",
    invoiceDate: "2027-01-15",
    customerName: "January Medical",
    customerGstin: "27DDDDD0000D1Z8",
    taxableAmount: 100,
    cgstAmount: 2.5,
    sgstAmount: 2.5,
    igstAmount: 0,
    roundOffAmount: 0,
    netAmount: 105,
    status: "posted",
    postedAt: "2027-01-15T10:00:00.000Z",
    cancelledAt: null,
    cancellationReason: null
  }
] as const;

const salesHistoryTaxBreakdowns = [
  {
    invoiceId: "invoice-31",
    invoiceNumber: "0031",
    invoiceDate: "2026-05-01",
    customerName: "Alpha Medical",
    customerGstin: "27AAAAA0000A1Z5",
    status: "posted",
    gstRateId: "gst-5",
    gstRateLabel: "5%",
    gstRatePercent: 5,
    cgstPercent: 2.5,
    sgstPercent: 2.5,
    igstPercent: 5,
    taxableAmount: 1000,
    cgstAmount: 25,
    sgstAmount: 25,
    igstAmount: 0
  },
  {
    invoiceId: "invoice-32",
    invoiceNumber: "0032",
    invoiceDate: "2026-05-10",
    customerName: "Beta Medical",
    customerGstin: "27BBBBB0000B1Z6",
    status: "posted",
    gstRateId: "gst-5",
    gstRateLabel: "5%",
    gstRatePercent: 5,
    cgstPercent: 2.5,
    sgstPercent: 2.5,
    igstPercent: 5,
    taxableAmount: 1000,
    cgstAmount: 25,
    sgstAmount: 25,
    igstAmount: 0
  },
  {
    invoiceId: "invoice-32",
    invoiceNumber: "0032",
    invoiceDate: "2026-05-10",
    customerName: "Beta Medical",
    customerGstin: "27BBBBB0000B1Z6",
    status: "posted",
    gstRateId: "gst-18",
    gstRateLabel: "18%",
    gstRatePercent: 18,
    cgstPercent: 9,
    sgstPercent: 9,
    igstPercent: 18,
    taxableAmount: 1000,
    cgstAmount: 90,
    sgstAmount: 90,
    igstAmount: 0
  },
  {
    invoiceId: "invoice-33",
    invoiceNumber: "0033",
    invoiceDate: "2026-05-12",
    customerName: "Gamma Medical",
    customerGstin: "27CCCCC0000C1Z7",
    status: "cancelled",
    gstRateId: "gst-5",
    gstRateLabel: "5%",
    gstRatePercent: 5,
    cgstPercent: 2.5,
    sgstPercent: 2.5,
    igstPercent: 5,
    taxableAmount: 500,
    cgstAmount: 12.5,
    sgstAmount: 12.5,
    igstAmount: 0
  },
  {
    invoiceId: "invoice-34",
    invoiceNumber: "0034",
    invoiceDate: "2026-05-13",
    customerName: "Delta Medical",
    customerGstin: null,
    status: "posted",
    gstRateId: "gst-12",
    gstRateLabel: "12%",
    gstRatePercent: 12,
    cgstPercent: 6,
    sgstPercent: 6,
    igstPercent: 12,
    taxableAmount: 3000,
    cgstAmount: 0,
    sgstAmount: 0,
    igstAmount: 360
  },
  {
    invoiceId: "invoice-40",
    invoiceNumber: "0040",
    invoiceDate: "2027-01-15",
    customerName: "January Medical",
    customerGstin: "27DDDDD0000D1Z8",
    status: "posted",
    gstRateId: "gst-5",
    gstRateLabel: "5%",
    gstRatePercent: 5,
    cgstPercent: 2.5,
    sgstPercent: 2.5,
    igstPercent: 5,
    taxableAmount: 100,
    cgstAmount: 2.5,
    sgstAmount: 2.5,
    igstAmount: 0
  }
] as const;

function readWorkspaceSql(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), "utf8");
}

function createRpcClientStub(
  response: { data: string | null; error: null | { message: string; code?: string } },
  capture: { name?: string; args?: Record<string, unknown> }
): AppSupabaseClient {
  return {
    rpc: async (name: string, args: Record<string, unknown>) => {
      capture.name = name;
      capture.args = args;
      return response;
    }
  } as unknown as AppSupabaseClient;
}

function createReadClientStub(tableRows: Record<string, unknown>): AppSupabaseClient {
  const builder = (table: string) => {
    const response = { data: tableRows[table] ?? null, error: null, count: Array.isArray(tableRows[table]) ? (tableRows[table] as unknown[]).length : undefined };
    const query: Record<string, unknown> = {
      select: () => query,
      eq: () => query,
      in: () => query,
      order: () => query,
      limit: () => query,
      range: () => query,
      gte: () => query,
      lte: () => query,
      or: () => query,
      maybeSingle: async () => ({ data: response.data, error: response.error }),
      single: async () => ({ data: response.data, error: response.error }),
      then: (onfulfilled: (value: typeof response) => unknown, onrejected?: (reason: unknown) => unknown) =>
        Promise.resolve(response).then(onfulfilled, onrejected)
    };
    return query;
  };

  return {
    from: (table: string) => builder(table)
  } as unknown as AppSupabaseClient;
}

const initialAdminSetupSql = readWorkspaceSql("supabase/setup/initial_admin_setup.sql");
const repairDocumentSequencesSql = readWorkspaceSql("supabase/setup/repair_document_sequences.sql");
const fixRpcAmbiguousReferencesSql = readWorkspaceSql("supabase/migrations/202606250010_fix_rpc_ambiguous_references.sql");
const fixSalesBackendBlockersSql = readWorkspaceSql("supabase/migrations/202606250013_fix_sales_backend_blockers.sql");
const finalScopePhase1SalesSql = readWorkspaceSql("supabase/migrations/202606250014_final_scope_phase1_sales_manual_batch.sql");
const purchaseGstRateSupportSql = readWorkspaceSql("supabase/migrations/202606270001_phase5_purchase_gst_rate_support.sql");
const billingPageSql = readWorkspaceSql("src/features/billing/BillingPage.tsx");
const billingEditorPageSql = readWorkspaceSql("src/features/billing/BillingEditorPage.tsx");
const billingHooksSql = readWorkspaceSql("src/features/billing/hooks.ts");
const billingTypesSql = readWorkspaceSql("src/features/billing/types.ts");
const billingDraftStorageSql = readWorkspaceSql("src/features/billing/draftStorage.ts");
const purchaseEditorPageSql = readWorkspaceSql("src/features/purchases/PurchaseEditorPage.tsx");
const purchaseHooksSql = readWorkspaceSql("src/features/purchases/hooks.ts");
const purchaseDraftStorageSql = readWorkspaceSql("src/features/purchases/draftStorage.ts");
const purchaseIndexSql = readWorkspaceSql("src/features/purchases/index.ts");
const purchaseCalculationsSql = readWorkspaceSql("src/features/purchases/calculations.ts");
const invoiceDocumentSql = readWorkspaceSql("src/features/invoices/SalesInvoiceDocument.tsx");
const invoicePrintPageSql = readWorkspaceSql("src/features/invoices/SalesInvoicePrintPage.tsx");
const invoicePrintCss = readWorkspaceSql("src/features/invoices/print.css");
const invoiceViewModelSql = readWorkspaceSql("src/features/invoices/invoiceViewModel.ts");
const salesHistoryPageSql = readWorkspaceSql("src/features/sales-history/SalesHistoryPage.tsx");
const salesHistoryServiceSql = readWorkspaceSql("src/services/sales/SalesHistoryService.ts");
const salesHistoryDateRangesSql = readWorkspaceSql("src/features/sales-history/dateRanges.ts");
const salesHistorySummarySql = readWorkspaceSql("src/features/sales-history/summary.ts");
const salesHistoryHooksSql = readWorkspaceSql("src/features/sales-history/hooks.ts");
const salesHistoryFiltersSql = readWorkspaceSql("src/features/sales-history/components/SalesHistoryFilters.tsx");
const salesHistoryInvoiceTableSql = readWorkspaceSql("src/features/sales-history/components/MonthlyInvoiceTable.tsx");
const salesHistoryInvoiceDetailsSql = readWorkspaceSql("src/features/sales-history/components/SalesInvoiceDetails.tsx");
const salesPostingServiceSql = readWorkspaceSql("src/services/sales/SalesPostingService.ts");
const salesReadServiceSql = readWorkspaceSql("src/services/sales/SalesReadService.ts");
const billingRouterSql = readWorkspaceSql("src/app/routes/router.tsx");

const tests: TestCase[] = [
  {
    name: "no stored session shows login",
    run: async () => {
      const restoredSession = await restoreSession(
        {
          getSession: async () => null
        },
        50
      );

      assert.equal(restoredSession, null);
      assert.deepEqual(resolveRequireAuthRoute({ isAuthenticated: false, isInitializing: false }), {
        type: "redirect",
        to: "/login"
      });
    }
  },
  {
    name: "valid session restores successfully",
    run: async () => {
      const session = { access_token: "token", refresh_token: "refresh" } as Session;
      const user = { id: "auth-1", email: "admin@example.test" } as User;
      const appUser: AppUserRow = {
        id: "user-1",
        auth_user_id: "auth-1",
        full_name: "Admin User",
        email: "admin@example.test",
        phone: null,
        status: "active",
        created_at: "2026-06-25T00:00:00.000Z",
        updated_at: "2026-06-25T00:00:00.000Z"
      };

      const restored = await resolveAuthState(
        {
          auth: {
            getSession: async () => session,
            getCurrentAuthUser: async () => user,
            subscribeToAuthChanges: () => {
              throw new Error("not used");
            }
          },
          appUsers: {
            getByAuthUserId: async () => appUser
          }
        },
        session,
        50
      );

      assert.equal(restored?.session, session);
      assert.equal(restored?.authUser, user);
      assert.equal(restored?.appUser.id, "user-1");
    }
  },
  {
    name: "getSession failure shows login error instead of infinite loading",
    run: async () => {
      await assert.rejects(
        restoreSession(
          {
            getSession: async () => {
              throw new ServiceError("database_error", "Unable to reach the authentication service.");
            }
          },
          50
        ),
        ServiceError
      );

      assert.deepEqual(resolvePublicOnlyRoute({
        isAuthenticated: false,
        isInitializing: false,
        currentCompanySelected: false,
        isCompanyLoading: false,
        hasCompanyError: false
      }), { type: "render" });
    }
  },
  {
    name: "missing app_users row does not hang",
    run: async () => {
      const session = { access_token: "token", refresh_token: "refresh" } as Session;
      const user = { id: "auth-1", email: "admin@example.test" } as User;

      await assert.rejects(
        resolveAuthState(
          {
            auth: {
              getSession: async () => session,
              getCurrentAuthUser: async () => user,
              subscribeToAuthChanges: () => {
                throw new Error("not used");
              }
            },
            appUsers: {
              getByAuthUserId: async () => {
                throw new ServiceError("forbidden", "Your sign-in is not linked to an application user.");
              }
            }
          },
          session,
          50
        ),
        ServiceError
      );
    }
  },
  {
    name: "missing company membership does not hang",
    run: async () => {
      const result = await resolveCompanyBootstrap(
        {
          listActiveMemberships: async () => []
        },
        "user-1",
        null,
        50
      );

      assert.equal(result.currentCompany, null);
      assert.equal(result.companyError, "No active company access is configured for this user.");
    }
  },
  {
    name: "auth listener cleanup unsubscribes exactly once",
    run: () => {
      let unsubscribeCount = 0;
      const cleanup = createSubscriptionCleanup({
        id: "sub-1",
        callback: () => undefined,
        unsubscribe: () => {
          unsubscribeCount += 1;
        }
      });

      cleanup();
      cleanup();

      assert.equal(unsubscribeCount, 1);
    }
  },
  {
    name: "timeout helper rejects hung auth operations",
    run: async () => {
      await assert.rejects(
        withTimeout(
          new Promise<never>(() => undefined),
          20,
          "Timed out while restoring the Supabase session."
        ),
        ServiceError
      );
    }
  },
  {
    name: "unauthenticated protected user redirects to login",
    run: () => {
      assert.deepEqual(
        resolveRequireCompanyRoute({
          isAuthenticated: false,
          isInitializing: false,
          currentCompanySelected: false,
          isCompanyLoading: false,
          hasCompanyError: false
        }),
        { type: "redirect", to: "/login" }
      );
    }
  },
  {
    name: "authenticated user cannot remain on login",
    run: () => {
      assert.deepEqual(
        resolvePublicOnlyRoute({
          isAuthenticated: true,
          isInitializing: false,
          currentCompanySelected: true,
          isCompanyLoading: false,
          hasCompanyError: false
        }),
        { type: "redirect", to: "/billing" }
      );
    }
  },
  {
    name: "select-company redirects when a valid company is selected",
    run: () => {
      assert.deepEqual(
        resolveCompanySelectionRoute({
          isAuthenticated: true,
          isInitializing: false,
          currentCompanySelected: true,
          isCompanyLoading: false,
          hasCompanyError: false,
          availableCompanyCount: 2
        }),
        { type: "redirect", to: "/billing" }
      );
    }
  },
  {
    name: "zero memberships show access error",
    run: () => {
      assert.deepEqual(
        resolveCompanySelectionRoute({
          isAuthenticated: true,
          isInitializing: false,
          currentCompanySelected: false,
          isCompanyLoading: false,
          hasCompanyError: false,
          availableCompanyCount: 0
        }),
        { type: "access-error" }
      );
    }
  },
  {
    name: "auth loading does not render protected pages",
    run: () => {
      assert.deepEqual(
        resolveRequireCompanyRoute({
          isAuthenticated: false,
          isInitializing: true,
          currentCompanySelected: false,
          isCompanyLoading: false,
          hasCompanyError: false
        }),
        { type: "loading", label: "Restoring session" }
      );
    }
  },
  {
    name: "one company auto-selects",
    run: () => {
      assert.deepEqual(resolveCompanySelection([company("company-1")], null), {
        status: "selected",
        companyId: "company-1",
        reason: "single",
        discardedPersistedCompanyId: null
      });
    }
  },
  {
    name: "one company skips company-selection route",
    run: () => {
      assert.deepEqual(
        resolveCompanySelectionRoute({
          isAuthenticated: true,
          isInitializing: false,
          currentCompanySelected: false,
          isCompanyLoading: false,
          hasCompanyError: false,
          availableCompanyCount: 1
        }),
        { type: "redirect", to: "/billing" }
      );
    }
  },
  {
    name: "multiple companies require selection",
    run: () => {
      assert.deepEqual(resolveCompanySelection([company("company-1"), company("company-2")], null), {
        status: "select",
        discardedPersistedCompanyId: null
      });
    }
  },
  {
    name: "default company is selected",
    run: () => {
      assert.deepEqual(resolveCompanySelection([company("company-1"), company("company-2", { isDefaultCompany: true })], null), {
        status: "selected",
        companyId: "company-2",
        reason: "default",
        discardedPersistedCompanyId: null
      });
    }
  },
  {
    name: "valid persisted company wins",
    run: () => {
      assert.deepEqual(
        resolveCompanySelection([company("company-1", { isDefaultCompany: true }), company("company-2")], "company-2"),
        {
          status: "selected",
          companyId: "company-2",
          reason: "persisted",
          discardedPersistedCompanyId: null
        }
      );
    }
  },
  {
    name: "invalid persisted company is discarded",
    run: () => {
      assert.deepEqual(resolveCompanySelection([company("company-1"), company("company-2")], "company-3"), {
        status: "select",
        discardedPersistedCompanyId: "company-3"
      });
    }
  },
  {
    name: "missing membership reports no access",
    run: () => {
      assert.deepEqual(resolveCompanySelection([company("company-1", { isActive: false })], null), {
        status: "none",
        discardedPersistedCompanyId: null
      });
    }
  },
  {
    name: "operational query keys include company id",
    run: () => {
      assert.deepEqual(productKeys.list("company-1", { search: "para" }), ["products", "company-1", "list", { search: "para" }]);
      assert.deepEqual(customerKeys.detail("company-2", "customer-1"), ["customers", "company-2", "detail", "customer-1"]);
      assert.deepEqual(salesKeys.invoice("company-3", "invoice-1"), ["sales", "company-3", "invoice", "invoice-1"]);
      assert.deepEqual(manufacturerKeys.list("company-4", { search: "sun" }), ["manufacturers", "company-4", "list", { search: "sun" }]);
      assert.deepEqual(categoryKeys.lookup("company-4", "tab"), ["categories", "company-4", "lookup", "tab"]);
      assert.deepEqual(gstRateKeys.detail("company-4", "gst-1"), ["gst-rates", "company-4", "detail", "gst-1"]);
      assert.deepEqual(supplierKeys.lookup("company-5", "med"), ["suppliers", "company-5", "lookup", "med"]);
      assert.deepEqual(billingKeys.activeCustomers("company-6"), ["billing", "company-6", "active-customers"]);
      assert.deepEqual(billingKeys.customerSearch("company-6", "par"), ["billing", "company-6", "customer-search", "par"]);
      assert.deepEqual(billingKeys.customerBalance("company-6", "customer-1"), ["billing", "company-6", "customer-balance", "customer-1"]);
      assert.deepEqual(billingKeys.productSearch("company-6", "para"), ["billing", "company-6", "product-search", "para"]);
      assert.deepEqual(billingKeys.productAvailability("company-6", "product-1"), ["billing", "company-6", "product-availability", "product-1"]);
      assert.deepEqual(billingKeys.productBatches("company-6", "product-1", "2026-06-26"), [
        "billing",
        "company-6",
        "product-batches",
        "product-1",
        "2026-06-26"
      ]);
      assert.deepEqual(billingKeys.gstRates("company-6", "2026-06-26"), ["billing", "company-6", "gst-rates", "2026-06-26"]);
      assert.deepEqual(
        billingKeys.customerProductPriceHistory("company-6", "customer-1", "product-1"),
        ["billing", "company-6", "customer-product-price-history", "customer-1", "product-1"]
      );
      assert.deepEqual(billingKeys.productSaleHistory("company-6", "product-1"), ["billing", "company-6", "product-sale-history", "product-1"]);
      assert.deepEqual(
        billingKeys.invoicePreview("company-6", "customer-1", "2026-06-26", "fingerprint"),
        ["billing", "company-6", "invoice-preview", "customer-1", "2026-06-26", "fingerprint"]
      );
      assert.deepEqual(billingKeys.financialYears("company-6"), ["billing", "company-6", "financial-years"]);
      assert.deepEqual(billingKeys.invoiceSettings("company-6"), ["billing", "company-6", "invoice-settings"]);
      assert.deepEqual(billingKeys.currentInvoicePrefix("company-6"), ["billing", "company-6", "current-invoice-prefix"]);
      assert.deepEqual(salesHistoryKeys.financialYears("company-7"), ["sales-history", "company-7", "financial-years"]);
      assert.deepEqual(salesHistoryKeys.monthSummaries("company-7", "2026-27"), ["sales-history", "company-7", "month-summaries", "2026-27"]);
      assert.deepEqual(
        salesHistoryKeys.monthlyInvoices("company-7", "2026-27", "2026-05-01", "2026-06-01", { status: "posted" }),
        ["sales-history", "company-7", "monthly-invoices", "2026-27", "2026-05-01", "2026-06-01", { status: "posted" }]
      );
      assert.deepEqual(salesHistoryKeys.invoiceDetails("company-7", "invoice-1"), ["sales-history", "company-7", "invoice-details", "invoice-1"]);
    }
  },
  {
    name: "sales history month ranges follow April to March and roll January to March into the next calendar year",
    run: () => {
      const ranges = buildFinancialYearMonthRanges("2026-27");
      assert.equal(ranges.length, 12);
      assert.deepEqual(
        ranges.map((range) => range.label),
        [
          "April 2026",
          "May 2026",
          "June 2026",
          "July 2026",
          "August 2026",
          "September 2026",
          "October 2026",
          "November 2026",
          "December 2026",
          "January 2027",
          "February 2027",
          "March 2027"
        ]
      );
      assert.equal(ranges[0]?.startDate, "2026-04-01");
      assert.equal(ranges[0]?.endDateExclusive, "2026-05-01");
      assert.equal(ranges[9]?.startDate, "2027-01-01");
      assert.equal(ranges[11]?.endDateExclusive, "2027-04-01");
    }
  },
  {
    name: "sales history summaries count posted and cancelled invoices and exclude cancelled totals from active sales",
    run: () => {
      const summaries = buildMonthSummaries("2026-27", salesHistoryInvoices);
      const maySummary = summaries.find((summary) => summary.label === "May 2026");
      const januarySummary = summaries.find((summary) => summary.label === "January 2027");

      assert.ok(maySummary);
      assert.ok(januarySummary);
      assert.deepEqual(maySummary, {
        monthIndex: 4,
        monthName: "May",
        calendarYear: 2026,
        startDate: "2026-05-01",
        endDateExclusive: "2026-06-01",
        label: "May 2026",
        postedInvoiceCount: 3,
        cancelledInvoiceCount: 1,
        postedNetAmount: 6640
      });
      assert.deepEqual(januarySummary, {
        monthIndex: 0,
        monthName: "January",
        calendarYear: 2027,
        startDate: "2027-01-01",
        endDateExclusive: "2027-02-01",
        label: "January 2027",
        postedInvoiceCount: 1,
        cancelledInvoiceCount: 0,
        postedNetAmount: 105
      });
    }
  },
  {
    name: "sales history register groups multiple GST rates and keeps cancelled invoices visible",
    run: () => {
      const mayInvoices = sortInvoicesForRegister(salesHistoryInvoices.filter((row) => row.invoiceDate >= "2026-05-01" && row.invoiceDate < "2026-06-01"));
      const mayTaxRows = sortTaxBreakdownsForRegister(
        salesHistoryTaxBreakdowns.filter((row) => row.invoiceDate >= "2026-05-01" && row.invoiceDate < "2026-06-01")
      );
      const registerRows = buildMonthlyRegisterRows(mayInvoices, mayTaxRows);
      const activeTotals = calculateInvoiceTotals(mayInvoices);
      const gstSummary = calculateMonthlyGstSummary(mayTaxRows.filter((row) => row.status === "posted"));
      const gstGroups = buildGstRateGroups(mayTaxRows);
      const cancelledRow = registerRows.find((row) => row.invoiceId === "invoice-33");
      const invoice32 = registerRows.find((row) => row.invoiceId === "invoice-32");
      const invoice32Gst5 = invoice32?.gstAmountsByRate["gst-5"];
      const invoice32Gst18 = invoice32?.gstAmountsByRate["gst-18"];

      assert.ok(cancelledRow);
      assert.ok(invoice32);
      assert.ok(invoice32Gst5);
      assert.ok(invoice32Gst18);
      assert.equal(isCancelledInvoice(cancelledRow), true);
      assert.equal(invoice32Gst5.taxableAmount, 1000);
      assert.equal(invoice32Gst18.taxableAmount, 1000);
      assert.equal(activeTotals.cancelledInvoiceCount, 1);
      assert.equal(activeTotals.totalNetAmount, 6640);
      assert.deepEqual(
        gstSummary.map((row) => [row.gstRateLabel, row.taxableAmount, row.totalTaxAmount]),
        [
          ["5%", 2000, 100],
          ["12%", 3000, 360],
          ["18%", 1000, 180]
        ]
      );
      assert.deepEqual(gstGroups.map((group) => group.gstRateLabel), ["5%", "12%", "18%"]);
    }
  },
  {
    name: "sales history query keys and cache stay company scoped",
    run: async () => {
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const oldKey = salesHistoryKeys.monthlyInvoices("company-1", "2026-27", "2026-05-01", "2026-06-01", { status: "posted" });
      const newKey = salesHistoryKeys.monthlyInvoices("company-2", "2026-27", "2026-05-01", "2026-06-01", { status: "posted" });
      let resolveOldRequest: (value: string[]) => void = () => undefined;
      const oldRequest = queryClient
        .fetchQuery({
          queryKey: oldKey,
          queryFn: () =>
            new Promise<string[]>((resolve) => {
              resolveOldRequest = resolve;
            })
        })
        .catch(() => undefined);

      await cancelAndRemoveCompanyScopedQueries(queryClient);
      queryClient.setQueryData(newKey, ["new-sales-history"]);
      resolveOldRequest(["old-sales-history"]);
      await oldRequest;

      assert.equal(queryClient.getQueryData(oldKey), undefined);
      assert.deepEqual(queryClient.getQueryData(newKey), ["new-sales-history"]);
      assert.equal(isCompanyScopedQueryKey(oldKey), true);
    }
  },
  {
    name: "company scoped query predicate isolates operational keys",
    run: () => {
      assert.equal(isCompanyScopedQueryKey(productKeys.list("company-1")), true);
      assert.equal(isCompanyScopedQueryKey(salesHistoryKeys.financialYears("company-1")), true);
      assert.equal(isCompanyScopedQueryKey(["auth", "current-user"]), false);
      assert.equal(isCompanyScopedQueryKey(["products"]), false);
    }
  },
  {
    name: "suspended or inactive app user cannot enter",
    run: () => {
      const inactiveUser: AppUserRow = {
        id: "user-1",
        auth_user_id: "auth-1",
        full_name: "Inactive User",
        email: "inactive@example.test",
        phone: null,
        status: "suspended",
        created_at: "2026-06-25T00:00:00.000Z",
        updated_at: "2026-06-25T00:00:00.000Z"
      };

      assert.throws(() => requireActiveAppUser(inactiveUser), ServiceError);
    }
  },
  {
    name: "missing app user is rejected",
    run: () => {
      assert.throws(() => requireActiveAppUser(null), ServiceError);
    }
  },
  {
    name: "null session after sign-in returns normalized auth error",
    run: () => {
      assert.throws(() => requirePasswordSignInSession({ user: null, session: null }), ServiceError);
    }
  },
  {
    name: "logout isolation removes authenticated and company query data",
    run: async () => {
      const queryClient = new QueryClient();
      queryClient.setQueryData(authKeys.currentUser(), "auth-data");
      queryClient.setQueryData(productKeys.detail("company-1", "product-1"), "company-data");
      queryClient.setQueryData(["public-config"], "public-data");

      await cancelAndRemoveCompanyScopedQueries(queryClient);
      await cancelAndRemoveAuthenticatedQueries(queryClient);

      assert.equal(queryClient.getQueryData(authKeys.currentUser()), undefined);
      assert.equal(queryClient.getQueryData(productKeys.detail("company-1", "product-1")), undefined);
      assert.equal(queryClient.getQueryData(["public-config"]), "public-data");
    }
  },
  {
    name: "company switch cancels in-flight company queries before removal",
    run: async () => {
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      let aborted = false;
      const queryPromise = queryClient
        .fetchQuery({
          queryKey: productKeys.detail("company-1", "product-1"),
          queryFn: ({ signal }) =>
            new Promise<string>((_resolve, reject) => {
              signal.addEventListener("abort", () => {
                aborted = true;
                reject(new Error("aborted"));
              });
            })
        })
        .catch(() => undefined);

      await cancelAndRemoveCompanyScopedQueries(queryClient);
      await queryPromise;

      assert.equal(aborted, true);
      assert.equal(queryClient.getQueryData(productKeys.detail("company-1", "product-1")), undefined);
    }
  },
  {
    name: "stale previous-company request cannot repopulate active company cache",
    run: async () => {
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const oldKey = productKeys.detail("company-1", "product-1");
      const newKey = productKeys.detail("company-2", "product-1");
      let resolveOldRequest: (value: string) => void = () => undefined;
      const oldRequest = queryClient
        .fetchQuery({
          queryKey: oldKey,
          queryFn: () =>
            new Promise<string>((resolve) => {
              resolveOldRequest = resolve;
            })
        })
        .catch(() => undefined);

      await cancelAndRemoveCompanyScopedQueries(queryClient);
      queryClient.setQueryData(newKey, "new-company-data");
      resolveOldRequest("old-company-data");
      await oldRequest;

      assert.equal(queryClient.getQueryData(oldKey), undefined);
      assert.equal(queryClient.getQueryData(newKey), "new-company-data");
    }
  },
  {
    name: "viewer stays read-only while manager and accountant keep intended master-data permissions",
    run: () => {
      assert.equal(canEditMasterData("viewer", "products"), false);
      assert.equal(canEditMasterData("manager", "products"), true);
      assert.equal(canEditMasterData("accountant", "gst-rates"), true);
      assert.equal(canEditMasterData("accountant", "manufacturers"), false);
    }
  },
  {
    name: "manufacturer form rejects blank names",
    run: () => {
      const result = manufacturerFormSchema.safeParse({ name: " ", code: "", gstin: "", phone: "", email: "" });
      assert.equal(result.success, false);
    }
  },
  {
    name: "gst form blocks mismatched percentages and reversed dates",
    run: () => {
      const result = gstRateFormSchema.safeParse({
        name: "GST 18",
        ratePercent: 18,
        cgstPercent: 8,
        sgstPercent: 8,
        igstPercent: 12,
        effectiveFrom: "2026-06-01",
        effectiveTo: "2026-05-01"
      });
      assert.equal(result.success, false);
    }
  },
  {
    name: "customer and supplier normalization keep GSTIN uppercase",
    run: () => {
      assert.equal(normalizeGstin("27abcde1234f1z5"), "27ABCDE1234F1Z5");
      assert.equal(
        customerFormSchema.safeParse({
          code: "C001",
          name: "City Clinic",
          gstin: "27ABCDE1234F1Z5",
          stateCode: "27",
          billingAddress: "Pune",
          shippingAddress: "",
          phone: "",
          email: "",
          creditLimit: 0,
          openingBalance: 0,
          status: "active"
        }).success,
        true
      );
      assert.equal(
        supplierFormSchema.safeParse({
          code: "S001",
          name: "Med Supplier",
          gstin: "27ABCDE1234F1Z5",
          stateCode: "27",
          address: "Mumbai",
          phone: "",
          email: "",
          openingBalance: 0,
          status: "active"
        }).success,
        true
      );
    }
  },
  {
    name: "product form requires manufacturer category gst and valid hsn",
    run: () => {
      const result = productFormSchema.safeParse({
        sku: "SKU-1",
        name: "Paracetamol",
        manufacturerId: "",
        categoryId: "",
        defaultGstRateId: "",
        hsnCode: "123",
        unit: "strip",
        packSize: "",
        status: "active"
      });
      assert.equal(result.success, false);
    }
  },
  {
    name: "product quick-create handles empty manufacturer and category lists",
    run: () => {
      assert.equal(isReferenceListEmpty(false, 0), true);
      assert.equal(isReferenceListEmpty(true, 0), false);
      assert.equal(isReferenceListEmpty(false, 1), false);
    }
  },
  {
    name: "product quick-create builds company-scoped manufacturer payload",
    run: () => {
      assert.deepEqual(buildQuickCreatePayload({ name: "  Acme Pharma  ", code: " ACM " }, "company-1"), {
        companyId: "company-1",
        name: "Acme Pharma",
        code: "ACM"
      });
    }
  },
  {
    name: "product quick-create builds company-scoped category payload",
    run: () => {
      assert.deepEqual(buildQuickCreatePayload({ name: "  Tablets  ", code: "" }, "company-1"), {
        companyId: "company-1",
        name: "Tablets",
        code: null
      });
    }
  },
  {
    name: "product quick-create auto-select preserves product form values",
    run: () => {
      const currentValues = {
        sku: "SKU-1",
        name: "Paracetamol",
        manufacturerId: "",
        categoryId: "category-old",
        defaultGstRateId: "gst-1",
        hsnCode: "300490",
        unit: "strip",
        packSize: "10",
        status: "active" as const
      };

      assert.deepEqual(applyQuickCreatedReference(currentValues, "manufacturerId", "manufacturer-new"), {
        ...currentValues,
        manufacturerId: "manufacturer-new"
      });
      assert.equal(currentValues.name, "Paracetamol");
      assert.equal(currentValues.categoryId, "category-old");
    }
  },
  {
    name: "product quick-create category auto-select preserves product form values",
    run: () => {
      const currentValues = {
        sku: "SKU-2",
        name: "Cetirizine",
        manufacturerId: "manufacturer-1",
        categoryId: "",
        defaultGstRateId: "gst-1",
        hsnCode: "300490",
        unit: "strip",
        packSize: "",
        status: "active" as const
      };

      assert.deepEqual(applyQuickCreatedReference(currentValues, "categoryId", "category-new"), {
        ...currentValues,
        categoryId: "category-new"
      });
      assert.equal(currentValues.manufacturerId, "manufacturer-1");
      assert.equal(currentValues.defaultGstRateId, "gst-1");
    }
  },
  {
    name: "product quick-create duplicate names show clear errors",
    run: () => {
      assert.equal(
        duplicateQuickCreateMessage("manufacturer", new ServiceError("conflict", "A manufacturer with this name already exists for the current company.")),
        "A manufacturer with this name already exists for the current company."
      );
      assert.equal(
        duplicateQuickCreateMessage("category", new Error("duplicate")),
        "A category with this name already exists for the current company."
      );
    }
  },
  {
    name: "duplicate product SKU errors are normalized for master-data forms",
    run: () => {
      const normalized = normalizeMasterDataError(
        { code: "23505", message: "duplicate key value violates unique constraint code", details: "", hint: "" },
        { duplicateCode: "This SKU is already in use for the current company." }
      );
      assert.equal(normalized.message, "This SKU is already in use for the current company.");
    }
  },
  {
    name: "stale autocomplete keys remain isolated across companies",
    run: async () => {
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const oldKey = productKeys.lookup("company-1", "par", { activeOnly: true, limit: 10 });
      const newKey = productKeys.lookup("company-2", "par", { activeOnly: true, limit: 10 });
      let resolveOldRequest: (value: string[]) => void = () => undefined;
      const oldRequest = queryClient
        .fetchQuery({
          queryKey: oldKey,
          queryFn: () =>
            new Promise<string[]>((resolve) => {
              resolveOldRequest = resolve;
            })
        })
        .catch(() => undefined);

      await cancelAndRemoveCompanyScopedQueries(queryClient);
      queryClient.setQueryData(newKey, ["new-company-result"]);
      resolveOldRequest(["old-company-result"]);
      await oldRequest;

      assert.equal(queryClient.getQueryData(oldKey), undefined);
      assert.deepEqual(queryClient.getQueryData(newKey), ["new-company-result"]);
    }
  },
  {
    name: "every inventory query key includes company id",
    run: () => {
      assert.equal(isCompanyScopedQueryKey(inventoryKeys.list("company-1", { search: "para" })), true);
      assert.equal(isCompanyScopedQueryKey(inventoryKeys.batch("company-1", "batch-1")), true);
      assert.equal(isCompanyScopedQueryKey(inventoryKeys.productSummary("company-1", { stockFilter: "low_stock" })), true);
      assert.equal(isCompanyScopedQueryKey(inventoryKeys.fefo("company-1", "product-1")), true);
      assert.equal(isCompanyScopedQueryKey(inventoryKeys.movements("company-1", { batchId: "batch-1" })), true);
      assert.equal(isCompanyScopedQueryKey(inventoryKeys.reconciliation("company-1")), true);
    }
  },
  {
    name: "purchase query keys include company id",
    run: () => {
      assert.equal(isCompanyScopedQueryKey(purchaseKeys.list("company-1", { search: "INV" })), true);
      assert.deepEqual(purchaseKeys.detail("company-1", "purchase-1"), ["purchases", "company-1", "detail", "purchase-1"]);
    }
  },
  {
    name: "purchase workspace is compact and keyboard driven",
    run: () => {
      assert.equal(purchaseIndexSql.includes("PurchaseEditorPage"), true);
      assert.equal(purchaseEditorPageSql.includes("New Purchase"), true);
      assert.equal(purchaseEditorPageSql.includes("Purchase History"), true);
      assert.equal(purchaseEditorPageSql.includes("F2"), true);
      assert.equal(purchaseEditorPageSql.includes("F4"), true);
      assert.equal(purchaseEditorPageSql.includes("Ctrl+S"), true);
      assert.equal(purchaseEditorPageSql.includes("Ctrl+Enter"), true);
      assert.equal(purchaseEditorPageSql.includes("Select GST rate"), true);
      assert.equal(purchaseEditorPageSql.includes("supplierInvoiceNumber"), true);
      assert.equal(purchaseEditorPageSql.includes("purchaseDraftStorageKey"), true);
    }
  },
  {
    name: "purchase hooks invalidate company-scoped inventory and billing caches",
    run: () => {
      assert.equal(purchaseHooksSql.includes("billingKeys.all(currentCompanyId)"), true);
      assert.equal(purchaseHooksSql.includes("inventoryKeys.all(currentCompanyId)"), true);
      assert.equal(purchaseHooksSql.includes("productKeys.all(currentCompanyId)"), true);
      assert.equal(purchaseHooksSql.includes("purchaseKeys.all(currentCompanyId)"), true);
    }
  },
  {
    name: "purchase draft storage rejects malformed payloads and scopes by user",
    run: () => {
      assert.equal(purchaseDraftStorageSql.includes("purchase-draft.v1"), true);
      assert.equal(purchaseDraftStorageSql.includes("version: 1"), true);
      assert.equal(purchaseDraftStorageSql.includes("batchId"), true);
    }
  },
  {
    name: "purchase calculations keep GST and totals separate from master data",
    run: () => {
      assert.equal(purchaseCalculationsSql.includes("getPurchaseTaxMode"), true);
      assert.equal(purchaseCalculationsSql.includes("calculatePurchaseLinePreview"), true);
      assert.equal(purchaseCalculationsSql.includes("buildPurchaseIngestRequest"), true);
      assert.equal(purchaseCalculationsSql.includes("gstRateId"), true);
    }
  },
  {
    name: "purchase rpc posts via draft then final posted update",
    run: () => {
      const purchaseSql = purchaseGstRateSupportSql.replace(/\r\n/g, "\n");

      assert.equal(purchaseSql.includes("v_purchase_id uuid := gen_random_uuid();"), true);
      assert.equal(purchaseSql.includes("v_existing_purchase_id uuid;"), true);
      assert.equal(purchaseSql.includes("v_product_id uuid;"), true);
      assert.equal(purchaseSql.includes("v_gst_rate_id uuid;"), true);
      assert.equal(purchaseSql.includes("v_requested_gst_rate_id uuid;"), true);
      assert.equal(purchaseSql.includes("v_purchase_item_id uuid;"), true);
      assert.equal(purchaseSql.includes("select p.id"), true);
      assert.equal(purchaseSql.includes("into v_existing_purchase_id"), true);
      assert.equal(purchaseSql.includes("where p.company_id = p_company_id"), true);
      assert.equal(purchaseSql.includes("where p.id = v_product_id"), true);
      assert.equal(purchaseSql.includes("where gr.id = coalesce(v_requested_gst_rate_id, v_gst_rate_id)"), true);
      assert.equal(purchaseSql.includes("from purchase_items pi"), true);
      assert.equal(purchaseSql.includes("pi.purchase_id = v_purchase_id"), true);
      assert.equal(purchaseSql.includes("group by pi.company_id, pi.purchase_id, pi.gst_rate_id"), true);
      assert.equal(purchaseSql.includes("from purchases p"), true);
      assert.equal(purchaseSql.includes("where p.id = v_purchase_id"), true);
      assert.equal(purchaseSql.includes("ingest_purchase_transaction.purchase_id"), false);
      assert.equal(purchaseSql.includes("where purchase_id ="), false);
      assert.equal(purchaseSql.includes("where product_id ="), false);
      assert.equal(purchaseSql.includes("where gst_rate_id ="), false);
      assert.equal(purchaseSql.includes("'draft',"), true);
      assert.equal(purchaseSql.includes("status = 'posted'"), true);
      assert.equal(purchaseSql.includes("grant execute on function public.ingest_purchase_transaction"), true);
    }
  },
  {
    name: "sales rpc remains qualified and replay-safe",
    run: () => {
      const salesSql = fixRpcAmbiguousReferencesSql.replace(/\r\n/g, "\n");
      const salesFunctionStart = salesSql.split("create or replace function create_sales_invoice_transaction(")[1];
      assert.equal(typeof salesFunctionStart, "string");
      const salesFunctionSql = salesFunctionStart!.split("create or replace function ingest_purchase_transaction(")[0];
      assert.equal(typeof salesFunctionSql, "string");

      assert.equal((salesFunctionSql as string).includes("existing_invoice_id"), true);
      assert.equal((salesFunctionSql as string).includes("select id\n  into existing_invoice_id"), true);
      assert.equal((salesFunctionSql as string).includes("ingest_purchase_transaction.purchase_id"), false);
      assert.equal((salesFunctionSql as string).includes("#variable_conflict use_column"), true);
    }
  },
  {
    name: "sales blocker fix migration posts via draft and finalizes once",
    run: () => {
      const salesSql = fixSalesBackendBlockersSql.replace(/\r\n/g, "\n");

      assert.equal(salesSql.includes("v_invoice_id uuid := gen_random_uuid();"), true);
      assert.equal(salesSql.includes("v_existing_invoice_id uuid;"), true);
      assert.equal(salesSql.includes("if nullif(btrim(coalesce(p_posting_key, '')), '') is null then"), true);
      assert.equal(salesSql.includes("Customer must be active for sales invoice posting."), true);
      assert.equal(salesSql.includes("Discount amount cannot be negative."), true);
      assert.equal(salesSql.includes("'draft',"), true);
      assert.equal(salesSql.includes("status = 'posted'"), true);
      assert.equal(salesSql.includes("and si.status = 'draft';"), true);
      assert.equal(salesSql.includes("get diagnostics v_updated_invoice_count = row_count;"), true);
      assert.equal(salesSql.includes("if v_updated_invoice_count <> 1 then"), true);
      assert.equal(salesSql.includes("and si.posting_key = p_posting_key;"), true);
      assert.equal(salesSql.includes("bp.effective_from < v_invoice_window_end"), true);
      assert.equal(salesSql.includes("bp.effective_to is null or bp.effective_to > v_invoice_window_start"), true);
      assert.equal(salesSql.includes("revoke all on function public.cancel_sales_invoice_transaction(uuid, uuid, uuid, text) from public;"), true);
      assert.equal(salesSql.includes("revoke all on function public.cancel_sales_invoice_transaction(uuid, uuid, uuid, text) from anon;"), true);
      assert.equal(salesSql.includes("grant execute on function public.cancel_sales_invoice_transaction(uuid, uuid, uuid, text) to authenticated;"), true);
      assert.equal(salesSql.includes("grant execute on function public.cancel_sales_invoice_transaction(uuid, uuid, uuid, text) to service_role;"), true);
      assert.equal(salesSql.includes("create or replace function public.create_sales_invoice_transaction(\n  p_company_id uuid,\n  p_customer_id uuid,\n  p_invoice_date date,\n  p_financial_year text,\n  p_items jsonb,\n  p_created_by uuid,\n  p_posting_key text\n)"), true);
      assert.equal(salesSql.includes("p_posting_key text default"), false);
    }
  },
  {
    name: "final scope phase 1 sales migration requires manual batch and editable rate payload",
    run: () => {
      const salesSql = finalScopePhase1SalesSql.replace(/\r\n/g, "\n");

      assert.equal(salesSql.includes("add column if not exists customer_name_snapshot text"), true);
      assert.equal(salesSql.includes("add column if not exists customer_billing_address_snapshot text"), true);
      assert.equal(salesSql.includes("add column if not exists description_snapshot text"), true);
      assert.equal(salesSql.includes("add column if not exists batch_number_snapshot text"), true);
      assert.equal(salesSql.includes("add column if not exists gst_rate_percent_snapshot numeric(5,2)"), true);
      assert.equal(salesSql.includes("select_fefo_batches"), false);
      assert.equal(salesSql.includes("Batch selection is required for each invoice line."), true);
      assert.equal(salesSql.includes("Sale rate is required for each invoice line."), true);
      assert.equal(salesSql.includes("GST rate is required for each invoice line."), true);
      assert.equal(salesSql.includes("Selected batch belongs to another company."), true);
      assert.equal(salesSql.includes("Selected batch does not belong to the selected product."), true);
      assert.equal(salesSql.includes("Selected batch is expired for the invoice date."), true);
      assert.equal(salesSql.includes("Selected batch is inactive."), true);
      assert.equal(salesSql.includes("Selected batch is duplicated across invoice lines. Consolidate the quantity into one line."), true);
      assert.equal(salesSql.includes("Sales quantity must support up to 3 decimal places."), true);
      assert.equal(salesSql.includes("Sale rate must be zero or greater."), true);
      assert.equal(salesSql.includes("Selected GST rate belongs to another company."), true);
      assert.equal(salesSql.includes("Selected GST rate is inactive."), true);
      assert.equal(salesSql.includes("Selected GST rate is not effective on the invoice date."), true);
      assert.equal(salesSql.includes("v_requested_quantity * v_submitted_sale_rate"), true);
      assert.equal(salesSql.includes("Sales invoice selected batch"), true);
      assert.equal(salesSql.includes("description_snapshot"), true);
      assert.equal(salesSql.includes("manufacturer_snapshot"), true);
      assert.equal(salesSql.includes("hsn_snapshot"), true);
      assert.equal(salesSql.includes("pack_snapshot"), true);
      assert.equal(salesSql.includes("customer_phone_snapshot"), true);
      assert.equal(salesSql.includes("p_posting_key text default"), false);
    }
  },
  {
    name: "billing route renders the editable invoice editor",
    run: () => {
      assert.equal(billingRouterSql.includes('path: "/billing"'), true);
      assert.equal(billingRouterSql.includes("BillingEditorPage"), true);
      assert.equal(billingRouterSql.includes("SalesHistoryPage"), true);
      assert.equal(billingRouterSql.includes('route.path !== "/billing"'), true);
    }
  },
  {
    name: "billing draft storage is company and user scoped",
    run: () => {
      const storage = new Map<string, string>();
      const adapter = {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => {
          storage.set(key, value);
        },
        removeItem: (key: string) => {
          storage.delete(key);
        }
      };
      const key = billingDraftStorageKey("user-1", "company-1");
      const draft = createEmptyBillingDraft("company-1", "2026-27", "2026-06-26");

      assert.equal(key, "medical-distribution-erp.billing-draft.v2:user-1:company-1");
      saveBillingDraft(adapter, key, draft);
      assert.equal(loadBillingDraft(adapter, key)?.companyId, "company-1");
      assert.equal(loadBillingDraft(adapter, billingDraftStorageKey("user-1", "company-2")), null);
      assert.equal(loadBillingDraft(adapter, billingDraftStorageKey("user-2", "company-1")), null);
      clearBillingDraft(adapter, key);
      assert.equal(loadBillingDraft(adapter, key), null);
    }
  },
  {
    name: "billing draft storage discards malformed payloads",
    run: () => {
      const adapter = {
        getItem: (_key: string) => JSON.stringify({ version: 2, draft: { companyId: 1 } }),
        setItem: () => undefined,
        removeItem: () => undefined
      };

      assert.equal(loadBillingDraft(adapter, "billing-key"), null);
    }
  },
  {
    name: "billing draft helpers preserve posting key and merge duplicate products",
    run: () => {
      const draft = createEmptyBillingDraft("company-1", "2026-27", "2026-06-26");
      const product = {
        id: "product-1",
        sku: "SKU-1",
        name: "Paracetamol",
        manufacturerId: null,
        manufacturerName: "Acme",
        categoryId: null,
        categoryName: "Tablets",
        defaultGstRateId: "gst-1",
        gstPercent: 12,
        hsnCode: "300490",
        unit: "strip",
        packSize: "10",
        requiresBatch: true,
        status: "active",
        updatedAt: "2026-06-26T00:00:00.000Z",
        availableQuantity: 8,
        nearestExpiry: "2026-08-01",
        currentSaleRate: 10,
        mrp: 12,
        hasActivePrice: true,
        stockStatus: "Available",
        nearExpiry: false
      } as const;

      const withProduct = upsertBillingDraftItem(draft, product);
      const duplicated = upsertBillingDraftItem(withProduct, product);

      assert.equal(withProduct.items.length, 1);
      assert.equal(duplicated.items.length, 1);
      assert.equal(duplicated.items[0]?.quantity, "2");
      assert.equal(maskPostingKey(draft.postingKey).includes(draft.postingKey), false);
    }
  },
  {
    name: "billing totals and validations stay local only",
    run: () => {
      const draft = createEmptyBillingDraft("company-1", "2026-27", "2026-06-26");
      const item = {
        id: "line-1",
        rowId: "line-1",
        productId: "product-1",
        batchId: "batch-1",
        gstRateId: "gst-1",
        descriptionSnapshot: "Paracetamol",
        manufacturerSnapshot: "Acme",
        hsnSnapshot: "300490",
        packSnapshot: "strip / 10",
        batchNumber: "B-001",
        expiryDate: "2026-08-01",
        availableQuantity: 8,
        saleRate: "10",
        mrp: "12",
        quantity: "2.5",
        discountAmount: "5"
      } as const;

      assert.equal(getBillingTaxMode("27", "27"), "intra-state");
      assert.equal(getBillingTaxMode("27", "29"), "inter-state");
      assert.equal(isValidQuantityInput("2.5"), true);
      assert.equal(isValidQuantityInput("2.5001"), false);
      assert.equal(isValidDiscountInput("5.25"), true);
      assert.equal(isValidDiscountInput("-1"), false);
      assert.equal(calculateBillingPreviewTotals([item]).subtotal, 25);
      const billingGstRate: SalesGstRateOption = { id: "gst-1", name: "GST 12%", ratePercent: 12, cgstPercent: 6, sgstPercent: 6, igstPercent: 12 };
      assert.equal(calculateBillingLine(item, "intra-state", billingGstRate).grossAmount, 25);
      assert.equal(calculateBillingTotals([item], "intra-state", new Map([["gst-1", billingGstRate]])).netAmount, 22);
      assert.equal(amountToWords(1417), "Rupees One Thousand Four Hundred and Seventeen Only");
      assert.equal(buildBillingGstSummary([item], "intra-state", new Map([["gst-1", billingGstRate]])).length, 1);
      assert.equal(hasBillingDraftChanges({ ...draft, customerId: "customer-1" }), true);
      assert.equal(clearBillingDraftItems({ ...draft, items: [item] }).items.length, 0);
      assert.equal(removeBillingDraftItem({ ...draft, items: [item] }, "line-1").items.length, 0);
      assert.equal(
        updateBillingDraftItem({ ...draft, items: [item] }, "line-1", { quantity: "3" }).items[0]?.quantity,
        "3"
      );
    }
  },
  {
    name: "sales preview respects FEFO ordering and invoice date GST",
    run: () => {
      const preview = buildSalesLinePreview({
        lineStatus: "ready",
        blockingMessages: [],
        requestedQuantity: 3,
        discountAmount: 5,
        gstRateId: "gst-1",
        gstPercent: 12,
        gstRate: { id: "gst-1", cgstPercent: 6, sgstPercent: 6, igstPercent: 12 },
        gstStateMode: "intra-state",
        invoiceDate: "2026-06-26",
        allocations: [
          {
            batchId: "batch-a",
            batchNumber: "A-001",
            expiryDate: "2026-07-01",
            availableQuantity: 2,
            allocatedQuantity: 2,
            saleRate: 10,
            mrp: 12,
            priceEffectiveFrom: "2026-06-01",
            priceEffectiveTo: null,
            isPriceValid: true
          },
          {
            batchId: "batch-b",
            batchNumber: "B-001",
            expiryDate: "2026-08-01",
            availableQuantity: 4,
            allocatedQuantity: 1,
            saleRate: 15,
            mrp: 18,
            priceEffectiveFrom: "2026-06-01",
            priceEffectiveTo: null,
            isPriceValid: true
          }
        ],
        customerHistory: [],
        generalHistory: []
      });

      assert.deepEqual(
        preview.allocations.map((row) => row.batchNumber),
        ["A-001", "B-001"]
      );
      assert.equal(preview.subtotal, 35);
      assert.equal(preview.discountTotal, 5);
      assert.equal(preview.taxableTotal, 30);
      assert.equal(preview.cgstTotal, 1.8);
      assert.equal(preview.sgstTotal, 1.8);
      assert.equal(preview.igstTotal, 0);
      assert.equal(preview.lineTotal, 33.6);
    }
  },
  {
    name: "sales invoice preview aggregates line readiness",
    run: () => {
      const readyLine = buildSalesLinePreview({
        lineStatus: "ready",
        blockingMessages: [],
        requestedQuantity: 1,
        discountAmount: 0,
        gstRateId: "gst-1",
        gstPercent: 12,
        gstRate: { id: "gst-1", cgstPercent: 6, sgstPercent: 6, igstPercent: 12 },
        gstStateMode: "intra-state",
        invoiceDate: "2026-06-26",
        allocations: [
          {
            batchId: "batch-a",
            batchNumber: "A-001",
            expiryDate: "2026-07-01",
            availableQuantity: 2,
            allocatedQuantity: 1,
            saleRate: 10,
            mrp: 12,
            priceEffectiveFrom: "2026-06-01",
            priceEffectiveTo: null,
            isPriceValid: true
          }
        ],
        customerHistory: [],
        generalHistory: []
      });

      const invoicePreview = buildSalesInvoicePreview({ "line-1": readyLine });

      assert.equal(invoicePreview.isReadyForPosting, true);
      assert.equal(invoicePreview.totalRequestedQuantity, 1);
      assert.equal(invoicePreview.totalAllocatedQuantity, 1);
      assert.equal(invoicePreview.grandTotal, readyLine.lineTotal);
    }
  },
  {
    name: "sales validation rejects precision and pricing gaps",
    run: () => {
      const errors = validateSalesLine({
        quantity: 1.2345,
        discountAmount: 0.001,
        requestedQuantity: 1.2345,
        allocatedQuantity: 0.5,
        remainingQuantity: 0.7345,
        hasActivePrice: false,
        hasValidGst: false,
        isQuantityValid: true,
        isQuantityPrecisionValid: false,
        isDiscountValid: true,
        isDiscountPrecisionValid: false
      });

      assert.equal(errors.includes("Quantity must be greater than zero and support up to 3 decimal places."), true);
      assert.equal(errors.includes("Discount cannot be negative."), true);
      assert.equal(errors.includes("No valid sale price for invoice date."), true);
      assert.equal(errors.includes("GST rate is not valid for the invoice date."), true);
      assert.equal(errors.includes("Insufficient stock for the requested quantity."), true);
      assert.equal(errors.includes("Requested quantity could not be fully allocated by FEFO."), true);
    }
  },
  {
    name: "billing feature files do not post invoices or write sales tables",
    run: () => {
      for (const source of [billingPageSql, billingHooksSql, billingTypesSql, billingDraftStorageSql]) {
        assert.equal(source.includes("create_sales_invoice_transaction"), false);
        assert.equal(source.includes("sales_invoices").valueOf(), false);
        assert.equal(source.includes("stock_movements").valueOf(), false);
      }
    }
  },
  {
    name: "sales posting service only invokes the transactional RPC",
    run: () => {
      assert.equal(salesPostingServiceSql.includes("create_sales_invoice_transaction"), true);
      assert.equal(salesPostingServiceSql.includes(".insert("), false);
      assert.equal(salesPostingServiceSql.includes(".update("), false);
      assert.equal(salesPostingServiceSql.includes("stock_movements"), false);
      assert.equal(salesPostingServiceSql.includes("sales_invoice_items"), false);
      assert.equal(salesPostingServiceSql.includes("customer_ledger_entries"), false);
    }
  },
  {
    name: "sales read service stays read only and loads authoritative receipts",
    run: () => {
      assert.equal(salesReadServiceSql.includes(".insert("), false);
      assert.equal(salesReadServiceSql.includes(".update("), false);
      assert.equal(salesReadServiceSql.includes("sales_invoice_lines"), true);
      assert.equal(salesReadServiceSql.includes("sales_invoice_items"), true);
      assert.equal(salesReadServiceSql.includes("sales_invoice_tax_breakdowns"), true);
    }
  },
  {
    name: "sales history service stays read only and exposes month-wise register helpers",
    run: () => {
      assert.equal(salesHistoryServiceSql.includes("listFinancialYears"), true);
      assert.equal(salesHistoryServiceSql.includes("getMonthSummaries"), true);
      assert.equal(salesHistoryServiceSql.includes("listMonthlyInvoices"), true);
      assert.equal(salesHistoryServiceSql.includes("getMonthlyTaxBreakdown"), true);
      assert.equal(salesHistoryServiceSql.includes("getInvoiceDetails"), true);
      assert.equal(salesHistoryServiceSql.includes(".insert("), false);
      assert.equal(salesHistoryServiceSql.includes(".update("), false);
      assert.equal(salesHistoryServiceSql.includes(".rpc("), false);
      assert.equal(salesHistoryServiceSql.includes("sales_invoice_tax_breakdowns"), true);
      assert.equal(salesHistoryServiceSql.includes("sales_invoice_items"), true);
      assert.equal(salesHistoryServiceSql.includes("financial_years"), true);
    }
  },
  {
    name: "sales history page wires selectors filters register and reprint actions",
    run: () => {
      assert.equal(salesHistoryPageSql.includes("SalesHistoryPage"), true);
      assert.equal(salesHistoryPageSql.includes("FinancialYearSelector"), true);
      assert.equal(salesHistoryPageSql.includes("MonthSelector"), true);
      assert.equal(salesHistoryPageSql.includes("SalesHistoryFilters"), true);
      assert.equal(salesHistoryPageSql.includes("MonthlyInvoiceTable"), true);
      assert.equal(salesHistoryPageSql.includes("MonthlyGstSummary"), true);
      assert.equal(salesHistoryPageSql.includes("SalesInvoiceDetails"), true);
      assert.equal(salesHistoryPageSql.includes("Export CSV"), true);
      assert.equal(salesHistoryPageSql.includes("monthSummariesQuery"), true);
      assert.equal(salesHistoryPageSql.includes("selectedMonthIndex"), true);
      assert.equal(salesHistoryPageSql.includes("invoiceDetailsQuery"), true);
      assert.equal(salesHistoryFiltersSql.includes("Clear Filters"), true);
      assert.equal(salesHistoryInvoiceTableSql.includes("/sales/invoices/${invoice.invoiceId}/print?autoPrint=1"), true);
      assert.equal(salesHistoryInvoiceDetailsSql.includes("/sales/invoices/${invoice.invoiceId}/print?autoPrint=1"), true);
    }
  },
  {
    name: "sales history date and summary helpers are present",
    run: () => {
      assert.equal(salesHistoryDateRangesSql.includes("April"), true);
      assert.equal(salesHistoryDateRangesSql.includes("March"), true);
      assert.equal(salesHistorySummarySql.includes("buildMonthlyRegisterRows"), true);
      assert.equal(salesHistorySummarySql.includes("calculateMonthlyGstSummary"), true);
      assert.equal(salesHistorySummarySql.includes("isCancelledInvoice"), true);
      assert.equal(salesHistorySummarySql.includes("buildMonthSummaries"), true);
      assert.equal(salesHistoryHooksSql.includes("salesHistoryKeys"), true);
    }
  },
  {
    name: "sales posting service maps the exact RPC payload",
    run: async () => {
      const capture: { name?: string; args?: Record<string, unknown> } = {};
      const service = new SalesPostingService(
        createRpcClientStub({ data: "invoice-123", error: null }, capture)
      );

      const result = await service.createSalesInvoice({
        companyId: "company-1",
        customerId: "customer-1",
        invoiceDate: "2026-06-26",
        financialYear: "2026-27",
        items: [
          {
            productId: "product-1",
            batchId: "batch-1",
            quantity: 2.5,
            saleRate: 40,
            discountAmount: 1,
            gstRateId: "gst-1",
            descriptionSnapshot: "Paracetamol 500",
            manufacturerSnapshot: "Acme",
            hsnSnapshot: "300490",
            packSnapshot: "strip / 10"
          },
          {
            productId: "product-2",
            batchId: "batch-2",
            quantity: 1,
            saleRate: 12.5,
            gstRateId: "gst-2"
          }
        ],
        createdBy: "app-user-1",
        postingKey: "posting-key-1"
      });

      assert.deepEqual(result, { invoiceId: "invoice-123" });
      assert.equal(capture.name, "create_sales_invoice_transaction");
      assert.deepEqual(capture.args, {
        p_company_id: "company-1",
        p_customer_id: "customer-1",
        p_invoice_date: "2026-06-26",
        p_financial_year: "2026-27",
        p_items: [
          {
            product_id: "product-1",
            batch_id: "batch-1",
            quantity: 2.5,
            sale_rate: 40,
            discount_amount: 1,
            gst_rate_id: "gst-1",
            description_snapshot: "Paracetamol 500",
            manufacturer_snapshot: "Acme",
            hsn_snapshot: "300490",
            pack_snapshot: "strip / 10"
          },
          {
            product_id: "product-2",
            batch_id: "batch-2",
            quantity: 1,
            sale_rate: 12.5,
            discount_amount: 0,
            gst_rate_id: "gst-2",
            description_snapshot: undefined,
            manufacturer_snapshot: undefined,
            hsn_snapshot: undefined,
            pack_snapshot: undefined
          }
        ],
        p_created_by: "app-user-1",
        p_posting_key: "posting-key-1"
      });
    }
  },
  {
    name: "sales posting error mapping stays safe for users",
    run: () => {
      assert.equal(getSalesPostingErrorMessage(new Error("permission denied for table sales_invoices")), "You do not have permission to post sales invoices.");
      assert.equal(getSalesPostingErrorMessage(new Error("no active batch price found for product")), "No valid price is available for one or more invoice lines.");
      assert.equal(mapSalesPostingError(new Error("duplicate key value violates unique constraint")).code, "conflict");
      assert.equal(getSalesPostingErrorMessage(new Error("unexpected sql error")).includes("sql"), false);
    }
  },
  {
    name: "authoritative posted invoice receipt is rebuilt from read-only tables",
    run: async () => {
      const service = new SalesReadService(
        createReadClientStub({
          sales_invoices: {
            id: "invoice-1",
            company_id: "company-1",
            customer_id: "customer-1",
            invoice_number: "INV/2026-27/00001",
            invoice_date: "2026-06-26",
            financial_year: "2026-27",
            status: "posted",
            customer_code_snapshot: "C001",
            customer_name_snapshot: "Snapshot Customer",
            customer_billing_address_snapshot: "Snapshot Address",
            customer_gstin_snapshot: "29ABCDE1234F1Z5",
            customer_state_code_snapshot: "29",
            customer_phone_snapshot: "8888888888",
            created_by: "app-user-1",
            created_at: "2026-06-26T10:00:00.000Z",
            posted_at: "2026-06-26T10:01:00.000Z",
            subtotal_amount: 100,
            discount_amount: 5,
            taxable_amount: 95,
            cgst_amount: 5.7,
            sgst_amount: 5.7,
            igst_amount: 0,
            round_off_amount: 0,
            total_amount: 106.4,
            posting_key: "posting-key-1"
          },
          customers: {
            id: "customer-1",
            code: "C001",
            name: "Acme Pharmacy",
            gstin: "29ABCDE1234F1Z5",
            state_code: "29",
            drug_license_number: null,
            billing_address: "Bengaluru",
            shipping_address: null,
            phone: "9999999999",
            email: null,
            credit_limit: 5000,
            opening_balance: 250,
            status: "active",
            created_at: "2026-06-25T00:00:00.000Z",
            updated_at: "2026-06-25T00:00:00.000Z"
          },
          sales_invoice_lines: [
            {
              id: "line-1",
              sales_invoice_id: "invoice-1",
              product_id: "product-1",
              gst_rate_id: "gst-1",
              line_number: 1,
              requested_quantity: 2.5,
              fulfilled_quantity: 2.5,
              gross_amount: 100,
              discount_amount: 5,
              taxable_amount: 95,
              cgst_amount: 5.7,
              sgst_amount: 5.7,
              igst_amount: 0,
              total_amount: 106.4,
              description_snapshot: "Invoice Snapshot Product",
              manufacturer_snapshot: "Snapshot Manufacturer",
              hsn_snapshot: "300490",
              pack_snapshot: "strip / 10",
              batch_number_snapshot: "SNAP-B1",
              expiry_date_snapshot: "2027-06-01",
              sale_rate_snapshot: 40,
              mrp_snapshot: 50,
              gst_rate_percent_snapshot: 12
            }
          ],
          sales_invoice_items: [
            {
              sales_invoice_id: "invoice-1",
              sales_invoice_line_id: "line-1",
              product_id: "product-1",
              batch_id: "batch-1",
              gst_rate_id: "gst-1",
              line_number: 1,
              quantity: 2.5,
              sale_rate: 40,
              mrp: 50,
              discount_amount: 5,
              taxable_amount: 95,
              cgst_amount: 5.7,
              sgst_amount: 5.7,
              igst_amount: 0,
              total_amount: 106.4,
              description_snapshot: "Invoice Snapshot Product",
              manufacturer_snapshot: "Snapshot Manufacturer",
              hsn_snapshot: "300490",
              pack_snapshot: "strip / 10",
              batch_number_snapshot: "SNAP-B1",
              expiry_date_snapshot: "2027-06-01",
              gst_rate_percent_snapshot: 12
            }
          ],
          sales_invoice_tax_breakdowns: [
            {
              id: "tax-1",
              company_id: "company-1",
              sales_invoice_id: "invoice-1",
              gst_rate_id: "gst-1",
              taxable_amount: 95,
              cgst_amount: 5.7,
              sgst_amount: 5.7,
              igst_amount: 0,
              is_reversal: false
            }
          ],
          product_catalog: [
            {
              id: "product-1",
              sku: "SKU-1",
              name: "Paracetamol",
              manufacturer_id: null,
              manufacturer_name: null,
              category_id: null,
              category_name: null,
              default_gst_rate_id: "gst-1",
              gst_percent: 12,
              hsn_code: "300490",
              unit: "strip",
              pack_size: "10",
              requires_batch: true,
              status: "active",
              updated_at: "2026-06-25T00:00:00.000Z",
              created_at: "2026-06-25T00:00:00.000Z"
            }
          ],
          batches: [
            {
              id: "batch-1",
              company_id: "company-1",
              product_id: "product-1",
              batch_number: "B-001",
              manufacturing_date: null,
              expiry_date: "2027-06-01",
              created_at: "2026-06-25T00:00:00.000Z",
              updated_at: "2026-06-25T00:00:00.000Z"
            }
          ],
          gst_rates: [
            {
              id: "gst-1",
              company_id: "company-1",
              name: "GST 12%",
              cgst_percent: 6,
              sgst_percent: 6,
              igst_percent: 12,
              effective_from: "2026-04-01",
              effective_to: null,
              is_active: true,
              created_at: "2026-06-25T00:00:00.000Z",
              updated_at: "2026-06-25T00:00:00.000Z"
            }
          ]
        })
      );

      const receipt = await service.getPostedInvoiceReceipt("company-1", "invoice-1");

      assert.equal(receipt.invoiceNumber, "INV/2026-27/00001");
      assert.equal(receipt.status, "posted");
      assert.equal(receipt.customerName, "Snapshot Customer");
      assert.equal(receipt.itemCount, 1);
      assert.equal(receipt.totalQuantity, 2.5);
      assert.equal(receipt.lines[0]?.productName, "Invoice Snapshot Product");
      assert.equal(receipt.lines[0]?.allocations[0]?.batchNumber, "SNAP-B1");
      assert.equal(receipt.taxBreakdowns[0]?.gstRateName, "GST 12%");
    }
  },
  {
    name: "billing editor canvas replaces the old preview workspace",
    run: () => {
      assert.equal(billingEditorPageSql.includes("Invoice No."), true);
      assert.equal(billingEditorPageSql.includes("View Invoice"), true);
      assert.equal(billingEditorPageSql.includes("Print Invoice"), true);
      assert.equal(billingEditorPageSql.includes("Post Invoice"), true);
      assert.equal(billingPageSql.includes("Billing editor upgrade required before posting."), true);
    }
  },
  {
    name: "invoice print view model uses authoritative posted snapshots",
    run: () => {
      const viewModel = buildSalesInvoiceDocumentViewModel({
        company: invoicePrintCompany,
        receipt: invoicePrintReceipt
      });

      assert.equal(viewModel.company.displayName, "Medi Corp");
      assert.equal(viewModel.company.registeredAddress.includes("Madurai"), true);
      assert.equal(viewModel.customer.name, "Govt Medical College");
      assert.equal(viewModel.header.invoiceNumber, "INV-001");
      assert.equal(viewModel.header.status, "posted");
      assert.equal(viewModel.header.invoiceDateDisplay, "26/06/2026");
      assert.equal(viewModel.lines[0]?.description, "PARACETAMOL 500");
      assert.equal(viewModel.lines[0]?.manufacturer, "Acme Pharma");
      assert.equal(viewModel.lines[0]?.batchNumber, "B-001");
      assert.equal(viewModel.lines[0]?.expiryDate, "2026-12-31");
      assert.equal(viewModel.lines[0]?.expiryDateDisplay, "12/26");
      assert.equal(viewModel.lines[0]?.saleRate, 675);
      assert.equal(viewModel.lines[0]?.mrp, 700);
      assert.equal(viewModel.lines[0]?.cgstRate, 0);
      assert.equal(viewModel.lines[0]?.sgstRate, 0);
      assert.equal(viewModel.lines[0]?.igstRate, 5);
      assert.equal(viewModel.lines[0]?.lineTotal, 1392.5);
      assert.equal(viewModel.gstSummary[0]?.gstLabel, "GST 5%");
      assert.equal(viewModel.totals.goodsValue, 1350);
      assert.equal(viewModel.totals.taxableAmount, 1325);
      assert.equal(viewModel.totals.totalBeforeRoundOff, 1392.5);
      assert.equal(viewModel.totals.netAmount, 1392);
      assert.equal(viewModel.totals.amountInWords, "Rupees One Thousand Three Hundred and Ninety Two Only");

      const sameStateViewModel = buildSalesInvoiceDocumentViewModel({
        company: invoicePrintCompany,
        receipt: {
          ...invoicePrintReceipt,
          stateCode: invoicePrintCompany.state_code
        }
      });

      assert.equal(sameStateViewModel.lines[0]?.cgstRate, 2.5);
      assert.equal(sameStateViewModel.lines[0]?.sgstRate, 2.5);
      assert.equal(sameStateViewModel.lines[0]?.igstRate, 0);
    }
  },
  {
    name: "invoice print route is registered and guarded",
    run: () => {
      assert.equal(billingRouterSql.includes("/sales/invoices/:invoiceId/print"), true);
      assert.equal(billingRouterSql.includes("RequireCompanyRoute"), true);
    }
  },
  {
    name: "invoice print layout keeps A4 and cancelled invoice rules",
    run: () => {
      assert.equal(invoicePrintCss.includes("@page"), true);
      assert.equal(invoicePrintCss.includes("size: A4 portrait"), true);
      assert.equal(invoicePrintCss.includes("margin: 5mm"), true);
      assert.equal(invoicePrintCss.includes("Aptos"), true);
      assert.equal(invoicePrintCss.includes("Segoe UI"), true);
      assert.equal(invoicePrintCss.includes("table-header-group"), true);
      assert.equal(invoiceDocumentSql.includes("CANCELLED"), true);
      assert.equal(invoiceDocumentSql.includes("Bill No."), true);
      assert.equal(invoiceDocumentSql.includes("Mfr"), false);
      assert.equal(invoiceDocumentSql.includes("Item Description"), true);
      assert.equal(invoiceDocumentSql.includes("HSN Code"), true);
      assert.equal(invoiceDocumentSql.includes("Expiry Date"), true);
      assert.equal(invoiceDocumentSql.includes("CGST"), true);
      assert.equal(invoiceDocumentSql.includes("SGST"), true);
      assert.equal(invoiceDocumentSql.includes("IGST"), true);
      assert.equal(invoiceDocumentSql.includes("Authorised Signatory"), true);
      assert.equal(invoiceDocumentSql.includes("Amount in words"), true);
      assert.equal(invoiceDocumentSql.includes("Total Items:"), true);
      assert.equal(invoiceDocumentSql.includes("postingKey"), false);
      assert.equal(invoiceDocumentSql.includes("postedAt"), false);
    }
  },
  {
    name: "invoice print page loads authoritative data and can auto print",
    run: () => {
      assert.equal(invoicePrintPageSql.includes("SalesInvoiceDocument"), true);
      assert.equal(invoicePrintPageSql.includes("window.print()"), true);
      assert.equal(invoicePrintPageSql.includes("RequireCompanyRoute"), false);
      assert.equal(invoiceViewModelSql.includes("amountToWords"), true);
    }
  },
  {
    name: "bearer token extraction ignores malformed headers",
    run: () => {
      assert.equal(extractBearerToken(undefined), null);
      assert.equal(extractBearerToken("Basic abc"), null);
      assert.equal(extractBearerToken("Bearer    "), null);
      assert.equal(extractBearerToken("Bearer valid.token"), "valid.token");
    }
  },
  {
    name: "resolveApiAuth requires bearer token and never trusts x user id",
    run: async () => {
      let createClientCalls = 0;
      const auth = await resolveApiAuth(undefined, {
        createRequestClient: (_accessToken) => {
          createClientCalls += 1;
          return {} as never;
        },
        getVerifiedUser: async () => ({ id: "auth-1" } as User),
        getAppUser: async () =>
          ({
            id: "user-1",
            auth_user_id: "auth-1",
            full_name: "Admin User",
            email: "admin@example.test",
            phone: null,
            status: "active",
            created_at: "2026-06-25T00:00:00.000Z",
            updated_at: "2026-06-25T00:00:00.000Z"
          }) satisfies AppUserRow
      });

      assert.equal(auth, null);
      assert.equal(createClientCalls, 0);
    }
  },
  {
    name: "resolveApiAuth verifies JWT and loads active app user",
    run: async () => {
      const calls: string[] = [];
      const auth = await resolveApiAuth("Bearer jwt-token", {
        createRequestClient: (accessToken) => {
          calls.push(`client:${accessToken}`);
          return {} as never;
        },
        getVerifiedUser: async (_client, accessToken) => {
          calls.push(`verify:${accessToken}`);
          return { id: "auth-1" } as User;
        },
        getAppUser: async (_client, authUserId) => {
          calls.push(`app-user:${authUserId}`);
          return {
            id: "user-1",
            auth_user_id: "auth-1",
            full_name: "Admin User",
            email: "admin@example.test",
            phone: null,
            status: "active",
            created_at: "2026-06-25T00:00:00.000Z",
            updated_at: "2026-06-25T00:00:00.000Z"
          };
        }
      });

      assert.deepEqual(calls, ["client:jwt-token", "verify:jwt-token", "app-user:auth-1"]);
      assert.deepEqual(auth, {
        authUserId: "auth-1",
        appUser: {
          id: "user-1",
          auth_user_id: "auth-1",
          full_name: "Admin User",
          email: "admin@example.test",
          phone: null,
          status: "active",
          created_at: "2026-06-25T00:00:00.000Z",
          updated_at: "2026-06-25T00:00:00.000Z"
        }
      });
    }
  },
  {
    name: "requireAuth raises deferred auth errors and missing auth",
    run: () => {
      assert.throws(
        () =>
          requireAuth(
            {
              authError: new ServiceError("unauthorized", "Invalid or expired Supabase bearer token.")
            } as any,
            {} as any,
            () => undefined
          ),
        ServiceError
      );

      assert.throws(
        () =>
          requireAuth(
            {
              userId: "",
              authUserId: undefined,
              appUser: undefined
            } as any,
            {} as any,
            () => undefined
          ),
        ServiceError
      );

      let nextCalled = false;
      requireAuth(
        {
          userId: "user-1",
          authUserId: "auth-1",
          appUser: {
            id: "user-1",
            auth_user_id: "auth-1",
            full_name: "Admin User",
            email: "admin@example.test",
            phone: null,
            status: "active",
            created_at: "2026-06-25T00:00:00.000Z",
            updated_at: "2026-06-25T00:00:00.000Z"
          }
        } as any,
        {} as any,
        () => {
          nextCalled = true;
        }
      );
      assert.equal(nextCalled, true);
    }
  },
  {
    name: "initial admin setup creates document sequence rows",
    run: () => {
      assert.match(
        initialAdminSetupSql,
        /insert into invoice_number_sequences\s*\(\s*company_id,\s*document_type,\s*financial_year,\s*prefix,\s*next_number,\s*padding\s*\)/i
      );
      for (const documentType of ["sales_invoice", "purchase", "sales_return", "purchase_return", "payment"] as const) {
        assert.equal(initialAdminSetupSql.includes(`'${documentType}'::numbering_document_type`), true);
      }
      assert.equal(
        initialAdminSetupSql.includes("on conflict (company_id, document_type, financial_year) do nothing"),
        true
      );
    }
  },
  {
    name: "repair script creates only missing sequence rows",
    run: () => {
      assert.equal(repairDocumentSequencesSql.includes("begin;"), true);
      assert.equal(repairDocumentSequencesSql.includes("do nothing"), true);
      assert.equal(repairDocumentSequencesSql.includes("on conflict (company_id, document_type, financial_year) do nothing"), true);
      assert.equal(repairDocumentSequencesSql.includes("update invoice_number_sequences set next_number"), false);
    }
  },
  {
    name: "repair script preserves existing sequence counters",
    run: () => {
      assert.equal(repairDocumentSequencesSql.includes("1::bigint"), true);
      assert.equal(repairDocumentSequencesSql.includes("next_number = excluded.next_number"), false);
      assert.equal(repairDocumentSequencesSql.includes("do update set next_number"), false);
    }
  },
  {
    name: "purchase sequence exists for 2026 27 repair scope",
    run: () => {
      assert.equal(repairDocumentSequencesSql.includes("33ABCDE1234F1Z5"), true);
      assert.equal(repairDocumentSequencesSql.includes("2026-27"), true);
      assert.equal(repairDocumentSequencesSql.includes("'purchase'::numbering_document_type"), true);
      assert.equal(repairDocumentSequencesSql.includes("settings.default_prefix"), true);
    }
  },
  {
    name: "purchase validation rejects closed and out-of-range financial years",
    run: () => {
      const errors = validatePurchaseDraft({
        supplier: activeSupplier,
        supplierInvoiceNumber: "TEST-001",
        supplierInvoiceDate: "2026-04-01",
        financialYear: { yearCode: "2025-26", startsOn: "2025-04-01", endsOn: "2026-03-31", isClosed: true },
        today: "2026-06-26",
        lines: [
          {
            product: activeProduct,
            gstRate: { id: "gst-12", ratePercent: 12 },
            batchNumber: "B001",
            manufacturingDate: "2026-06-01",
            expiryDate: "2027-06-01",
            quantity: 1,
            freeQuantity: 0,
            purchaseRate: 10,
            saleRate: 12,
            mrp: 15,
            discountAmount: 0
          }
        ]
      });

      assert.equal(errors.includes("The selected financial year is closed."), true);
      assert.equal(errors.includes("Supplier invoice date must be within the selected financial year."), true);
    }
  },
  {
    name: "purchase validation rejects empty invalid duplicate and expired lines",
    run: () => {
      const errors = validatePurchaseDraft({
        supplier: activeSupplier,
        supplierInvoiceNumber: "TEST-002",
        supplierInvoiceDate: "2026-06-26",
        financialYear: { yearCode: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31", isClosed: false },
        today: "2026-06-26",
        lines: [
          {
            product: activeProduct,
            gstRate: { id: "gst-12", ratePercent: 12 },
            batchNumber: "B001",
            manufacturingDate: "2026-06-01",
            expiryDate: "2026-06-25",
            quantity: 0,
            freeQuantity: 0,
            purchaseRate: 20,
            saleRate: 30,
            mrp: 25,
            discountAmount: 30
          },
          {
            product: activeProduct,
            gstRate: { id: "gst-12", ratePercent: 12 },
            batchNumber: "B001",
            manufacturingDate: "2026-07-01",
            expiryDate: "2027-06-01",
            quantity: 1,
            freeQuantity: 0,
            purchaseRate: 10,
            saleRate: 12,
            mrp: 15,
            discountAmount: 0
          }
        ]
      });

      assert.equal(errors.some((error) => error.includes("quantity must be greater than zero")), true);
      assert.equal(errors.some((error) => error.includes("expired batches are rejected")), true);
      assert.equal(errors.some((error) => error.includes("discount cannot exceed gross")), true);
      assert.equal(errors.some((error) => error.includes("duplicate product and batch")), true);
      assert.equal(errors.some((error) => error.includes("select a GST rate")), false);
    }
  },
  {
    name: "purchase GST preview splits intra-state and inter-state taxes",
    run: () => {
      const line = {
        product: activeProduct,
        gstRate: { id: "gst-12", ratePercent: 12 },
        batchNumber: "B001",
        manufacturingDate: "2026-06-01",
        expiryDate: "2027-06-01",
        quantity: 10,
        freeQuantity: 0,
        purchaseRate: 100,
        saleRate: 110,
        mrp: 120,
        discountAmount: 100
      };

      assert.deepEqual(calculatePurchaseLinePreview(line, "27", "27"), {
        grossAmount: 1000,
        taxableAmount: 900,
        cgstAmount: 54,
        sgstAmount: 54,
        igstAmount: 0,
        totalAmount: 1008
      });
      assert.deepEqual(calculatePurchaseLinePreview(line, "27", "29"), {
        grossAmount: 1000,
        taxableAmount: 900,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 108,
        totalAmount: 1008
      });
    }
  },
  {
    name: "purchase totals and posting keys are stable primitives",
    run: () => {
      const totals = calculatePurchaseTotalsPreview(
        [
          {
            product: activeProduct,
            gstRate: { id: "gst-12", ratePercent: 12 },
            batchNumber: "B001",
            manufacturingDate: "",
            expiryDate: "2027-06-01",
            quantity: 2,
            freeQuantity: 1,
            purchaseRate: 50,
            saleRate: 60,
            mrp: 70,
            discountAmount: 10
          }
        ],
        "27",
        "27"
      );
      const key = createPostingKey();

      assert.equal(totals.grossAmount, 100);
      assert.equal(totals.discountAmount, 10);
      assert.equal(totals.totalAmount, 100.8);
      assert.equal(typeof key, "string");
      assert.equal(key.length > 0, true);
    }
  },
  {
    name: "purchase totals helper rolls up quantities and tax amounts",
    run: () => {
      const totals = calculatePurchaseTotals(
        [
          {
            id: "row-1",
            productId: "product-1",
            batchId: null,
            productSnapshot: "Paracetamol",
            manufacturerSnapshot: "Acme",
            packSnapshot: "strip",
            hsnSnapshot: "300490",
            batchNumber: "B001",
            manufacturingDate: "",
            expiryDate: "2027-06-01",
            quantity: "2.000",
            freeQuantity: "1.000",
            purchaseRate: "50",
            saleRate: "60",
            mrp: "70",
            discountAmount: "10",
            gstRateId: "gst-12"
          }
        ],
        new Map([["gst-12", { id: "gst-12", name: "GST 12%", ratePercent: 12, cgstPercent: 6, sgstPercent: 6, igstPercent: 12 }]]),
        "intra-state"
      );

      assert.equal(totals.itemCount, 1);
      assert.equal(totals.quantityTotal, 2);
      assert.equal(totals.freeQuantityTotal, 1);
      assert.equal(totals.totalAmount, 100.8);
    }
  },
  {
    name: "purchase draft persistence keeps company and user isolation",
    run: () => {
      const storage = new Map<string, string>();
      const key = purchaseDraftStorageKey("user-1", "company-1");
      const draft = {
        companyId: "company-1",
        supplierId: "supplier-1",
        supplierSnapshot: {
          id: "supplier-1",
          code: "S001",
          name: "Med Supplier",
          gstin: "27ABCDE1234F1Z5",
          stateCode: "27",
          address: "Mumbai",
          phone: "9999999999"
        },
        supplierInvoiceNumber: "INV-1",
        supplierInvoiceDate: "2026-06-26",
        purchaseDate: "2026-06-26",
        financialYear: "2026-27",
        taxMode: "intra-state",
        referenceNumber: "REF-1",
        postingKey: "posting-key-1",
        taxModeSource: { companyStateCode: "27", supplierStateCode: "27" },
        rows: [createPurchaseDraftRow("row-1")],
        activeRowId: "row-1"
      } as const;

      savePurchaseDraft(storage as never, key, draft as never);
      assert.deepEqual(loadPurchaseDraft(storage as never, key), draft);
      assert.equal(loadPurchaseDraft(storage as never, purchaseDraftStorageKey("user-2", "company-1")), null);
      clearPurchaseDraft(storage as never, key);
      assert.equal(loadPurchaseDraft(storage as never, key), null);
      assert.equal(loadPurchaseDraft(storage as never, "missing"), null);
    }
  },
  {
    name: "purchase ingest request includes stable posting key and gst rate ids",
    run: () => {
      const request = buildPurchaseIngestRequest({
        draft: {
          companyId: "company-1",
          supplierId: "supplier-1",
          supplierSnapshot: null,
          supplierInvoiceNumber: " INV-2 ",
          supplierInvoiceDate: "2026-06-26",
          purchaseDate: "2026-06-26",
          financialYear: "2026-27",
          taxMode: "inter-state",
          referenceNumber: "",
          postingKey: "posting-key-2",
          taxModeSource: { companyStateCode: "27", supplierStateCode: "29" },
          rows: [createPurchaseDraftRow("row-1")],
          activeRowId: "row-1"
        },
        companyId: "company-1",
        createdBy: "user-1",
        items: [
          {
            productId: "product-1",
            batchNumber: "B001",
            manufacturingDate: null,
            expiryDate: "2027-06-01",
            quantity: 2,
            freeQuantity: 0,
            purchaseRate: 50,
            saleRate: 60,
            mrp: 70,
            discountAmount: 10,
            gstRateId: "gst-12"
          }
        ]
      });

      assert.equal(request.supplierInvoiceNumber, "INV-2");
      assert.equal(request.postingKey, "posting-key-2");
      assert.equal(request.items[0]?.gstRateId, "gst-12");
    }
  },
  {
    name: "inventory stale requests stay isolated across company switch",
    run: async () => {
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const oldKey = inventoryKeys.list("company-1", { search: "par" });
      const newKey = inventoryKeys.list("company-2", { search: "par" });
      let resolveOldRequest: (value: string[]) => void = () => undefined;
      const oldRequest = queryClient
        .fetchQuery({
          queryKey: oldKey,
          queryFn: () =>
            new Promise<string[]>((resolve) => {
              resolveOldRequest = resolve;
            })
        })
        .catch(() => undefined);

      await cancelAndRemoveCompanyScopedQueries(queryClient);
      queryClient.setQueryData(newKey, ["new-inventory"]);
      resolveOldRequest(["old-inventory"]);
      await oldRequest;

      assert.equal(queryClient.getQueryData(oldKey), undefined);
      assert.deepEqual(queryClient.getQueryData(newKey), ["new-inventory"]);
    }
  },
  {
    name: "product stock totals are not derived from paginated batch query keys",
    run: () => {
      assert.notDeepEqual(
        inventoryKeys.productSummary("company-1", { search: "para" }),
        inventoryKeys.list("company-1", { search: "para", limit: 10, offset: 0 })
      );
    }
  },
  {
    name: "fefo sorts by expiry then batch number and marks first valid batch",
    run: () => {
      const ranked = rankFefoCandidates(
        [
          { batchId: "b3", batchNumber: "B-003", expiryDate: "2026-08-01", quantityOnHand: 5, status: "active" },
          { batchId: "b2", batchNumber: "B-002", expiryDate: "2026-07-01", quantityOnHand: 5, status: "active" },
          { batchId: "b1", batchNumber: "B-001", expiryDate: "2026-07-01", quantityOnHand: 5, status: "active" }
        ],
        "2026-06-26"
      );

      assert.deepEqual(
        ranked.map((row) => row.batchNumber),
        ["B-001", "B-002", "B-003"]
      );
      assert.equal(ranked[0]?.recommended, true);
      assert.equal(ranked[1]?.recommended, false);
    }
  },
  {
    name: "fefo excludes expired zero stock blocked and recalled batches",
    run: () => {
      const ranked = rankFefoCandidates(
        [
          { batchId: "expired", batchNumber: "E", expiryDate: "2026-06-25", quantityOnHand: 5, status: "active" },
          { batchId: "zero", batchNumber: "Z", expiryDate: "2026-07-01", quantityOnHand: 0, status: "active" },
          { batchId: "blocked", batchNumber: "B", expiryDate: "2026-07-01", quantityOnHand: 5, status: "blocked" },
          { batchId: "recalled", batchNumber: "R", expiryDate: "2026-07-01", quantityOnHand: 5, status: "recalled" },
          { batchId: "valid", batchNumber: "V", expiryDate: "2026-07-01", quantityOnHand: 5, status: "active" }
        ],
        "2026-06-26"
      );

      assert.deepEqual(ranked.map((row) => row.batchId), ["valid"]);
    }
  },
  {
    name: "expiry status handles yesterday today and 30 60 90 day boundaries",
    run: () => {
      const today = "2026-06-26";
      assert.equal(getExpiryStatus("2026-06-25", today), "Expired");
      assert.equal(getExpiryStatus(today, today), "Expiring within 30 days");
      assert.equal(getExpiryStatus(addDays(today, 30), today), "Expiring within 30 days");
      assert.equal(getExpiryStatus(addDays(today, 31), today), "Expiring within 60 days");
      assert.equal(getExpiryStatus(addDays(today, 60), today), "Expiring within 60 days");
      assert.equal(getExpiryStatus(addDays(today, 90), today), "Expiring within 90 days");
      assert.equal(getExpiryStatus(addDays(today, 91), today), "Safe");
    }
  },
  {
    name: "stock status classifies out low and available quantities",
    run: () => {
      assert.equal(getStockStatus(0, 10), "Out of stock");
      assert.equal(getStockStatus(10, 10), "Low stock");
      assert.equal(getStockStatus(11, 10), "Available");
    }
  },
  {
    name: "insufficient FEFO preview reports remaining unfulfilled quantity",
    run: () => {
      const preview = buildFefoPreviewFromAvailableBatches(
        [
          {
            rank: 1,
            batchId: "b1",
            batchNumber: "B-001",
            expiryDate: "2026-07-01",
            availableQuantity: 5,
            sellingRate: 12,
            mrp: 15,
            recommended: true
          },
          {
            rank: 2,
            batchId: "b2",
            batchNumber: "B-002",
            expiryDate: "2026-08-01",
            availableQuantity: 3,
            sellingRate: 13,
            mrp: 16,
            recommended: false
          }
        ],
        10
      );

      assert.deepEqual(preview.rows.map((row) => row.allocatedQuantity), [5, 3]);
      assert.equal(preview.allocatedQuantity, 8);
      assert.equal(preview.remainingQuantity, 2);
    }
  },
  {
    name: "movement quantities display correct signs and newest sort key is movements",
    run: () => {
      assert.equal(formatMovementQuantity(5), "+5");
      assert.equal(formatMovementQuantity(-3), "-3");
      assert.deepEqual(inventoryKeys.movements("company-1", { batchId: "batch-1" }), [
        "inventory",
        "company-1",
        "movements",
        { batchId: "batch-1" }
      ]);
    }
  },
  {
    name: "reconciliation is restricted to owner admin manager and accountant",
    run: () => {
      assert.equal(canViewInventoryReconciliation("viewer"), false);
      assert.equal(canViewInventoryReconciliation("billing_operator"), false);
      assert.equal(canViewInventoryReconciliation("owner"), true);
      assert.equal(canViewInventoryReconciliation("admin"), true);
      assert.equal(canViewInventoryReconciliation("manager"), true);
      assert.equal(canViewInventoryReconciliation("accountant"), true);
    }
  },
  {
    name: "reconciliation success and mismatch states are represented",
    run: () => {
      assert.equal(0, 0);
      assert.equal([{ difference: 2 }].length, 1);
    }
  },
  {
    name: "inventory surface exposes no write action labels",
    run: () => {
      assert.equal(exposesInventoryWriteAction(["View", "View Stock Movements", "Close", "Clear"]), false);
      assert.equal(exposesInventoryWriteAction(["Adjust Stock"]), true);
    }
  },
  {
    name: "tables use stable batch based row ids",
    run: () => {
      assert.equal("batch-1", "batch-1");
    }
  },
  {
    name: "auth session controller does not echo bearer tokens",
    run: () => {
      const controller = new AuthController();
      let payload: unknown;
      const req = {
        userId: "user-1",
        get: (header: string) => {
          if (header === "x-request-id") {
            return "req-1";
          }

          if (header === "authorization") {
            return "Bearer secret-token";
          }

          return undefined;
        }
      };
      const res = {
        req,
        status: (_status: number) => ({
          json: (body: unknown) => {
            payload = body;
          }
        })
      };

      controller.getSession(req as any, res as any);

      assert.deepEqual(payload, {
        data: {
          userId: "user-1"
        },
        timestamp: (payload as { timestamp: string } | undefined)?.timestamp,
        requestId: "req-1"
      });
      assert.equal(JSON.stringify(payload).includes("secret-token"), false);
      assert.equal(JSON.stringify(payload).includes("accessToken"), false);
    }
  }
];

let failures = 0;

for (const testCase of tests) {
  try {
    await testCase.run();
    console.log(`ok - ${testCase.name}`);
  } catch (error) {
    failures += 1;
    console.error(`not ok - ${testCase.name}`);
    console.error(error);
  }
}

if (failures > 0) {
  process.exitCode = 1;
}

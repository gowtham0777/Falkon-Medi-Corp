import { RotateCcw, ReceiptText, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useBlocker, useBeforeUnload } from "react-router-dom";

import { useAuth } from "@/app/auth/AuthContext";
import { useCompany } from "@/app/company/CompanyContext";
import { useToast } from "@/app/toast/ToastContext";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { billingDraftStorageKey, loadBillingDraft, saveBillingDraft } from "@/features/billing/draftStorage";
import { BillingItemsTable } from "@/features/billing/components/BillingItemsTable";
import { InvoiceTotals } from "@/features/billing/components/InvoiceTotals";
import { CustomerSelector } from "@/features/billing/components/CustomerSelector";
import { InvoiceHeader } from "@/features/billing/components/InvoiceHeader";
import { InvoiceSuccessReceipt } from "@/features/billing/components/InvoiceSuccessReceipt";
import { PostInvoiceConfirmation } from "@/features/billing/components/PostInvoiceConfirmation";
import { ProductSearch } from "@/features/billing/components/ProductSearch";
import {
  clearBillingDraftItems,
  createEmptyBillingDraft,
  getBillingHeaderErrors,
  getBillingItemErrors,
  getBillingTaxMode,
  hasBillingDraftChanges,
  maskPostingKey,
  parseBillingNumber,
  todayIsoDate,
  type BillingCustomerSearchResult,
  type BillingDraft,
  type BillingFinancialYearRecord,
  type BillingProductSearchResult,
  type InvoicePostingState
} from "@/features/billing/types";
import {
  useBillingCustomerSummary,
  useBillingFinancialYears,
  useBillingInvoicePreview,
  useBillingInvoiceSettings
} from "@/features/billing/hooks";
import type { SalesInvoicePostingReceipt } from "@/services/sales/types";

function getSafeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "The request could not be completed. Please try again.";
}

function isOpenFinancialYear(year: BillingFinancialYearRecord | null): year is BillingFinancialYearRecord {
  return Boolean(year && !year.isClosed);
}

function isPostingActive(state: InvoicePostingState): boolean {
  return state === "confirming" || state === "revalidating" || state === "posting" || state === "loading_result";
}

export function BillingPage() {
  const { appUser, isAuthenticated } = useAuth();
  const { currentCompany, currentCompanyId } = useCompany();
  const { showToast } = useToast();
  const financialYearsQuery = useBillingFinancialYears();
  const invoiceSettingsQuery = useBillingInvoiceSettings();
  const [draft, setDraft] = useState<BillingDraft | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);
  const [leavePromptOpen, setLeavePromptOpen] = useState(false);
  const [clearPromptOpen, setClearPromptOpen] = useState(false);
  const [postConfirmOpen, setPostConfirmOpen] = useState(false);
  const [successReceiptOpen, setSuccessReceiptOpen] = useState(false);
  const [postingState, setPostingState] = useState<InvoicePostingState>("idle");
  const [postedInvoiceReceipt, setPostedInvoiceReceipt] = useState<SalesInvoicePostingReceipt | null>(null);
  const previousCompanyIdRef = useRef<string | null>(null);
  const postingCompanyIdRef = useRef<string | null>(null);
  const draftStorageKey = appUser && currentCompanyId ? billingDraftStorageKey(appUser.id, currentCompanyId) : null;
  const selectedCustomerQuery = useBillingCustomerSummary(draft?.customerId ?? null);
  const invoicePreviewQuery = useBillingInvoicePreview(draft, draft?.customerId ?? null);

  const financialYears = useMemo(() => financialYearsQuery.data ?? [], [financialYearsQuery.data]);
  const currentOpenFinancialYear = useMemo(
    () => financialYears.find((year) => year.isCurrent && !year.isClosed) ?? financialYears.find((year) => !year.isClosed) ?? null,
    [financialYears]
  );
  const currentOpenFinancialYearCode = currentOpenFinancialYear?.yearCode ?? "";
  const selectedFinancialYear = useMemo(
    () => financialYears.find((year) => year.yearCode === draft?.financialYear) ?? null,
    [draft?.financialYear, financialYears]
  );
  const selectedCustomer = selectedCustomerQuery.data ?? null;
  const invoicePreview = invoicePreviewQuery.data ?? null;
  const taxMode = getBillingTaxMode(currentCompany?.stateCode ?? null, selectedCustomer?.stateCode ?? null);
  const headerErrors = useMemo(
    () => (draft ? getBillingHeaderErrors({ invoiceDate: draft.invoiceDate, financialYear: selectedFinancialYear }) : []),
    [draft, selectedFinancialYear]
  );
  const itemErrors = useMemo(() => (draft ? getBillingItemErrors(draft.items) : []), [draft]);
  const hasUnsavedChanges = hasBillingDraftChanges(draft);
  const blockNavigation = useBlocker(hasUnsavedChanges);

  useBeforeUnload((event) => {
    if (!hasUnsavedChanges) {
      return;
    }

    event.preventDefault();
    // Browsers still require returnValue for the unload prompt behavior.
    // eslint-disable-next-line @typescript-eslint/no-deprecated
    event.returnValue = "";
  });

  useEffect(() => {
    if (blockNavigation.state === "blocked") {
      setLeavePromptOpen(true);
    }
  }, [blockNavigation.state]);

  useEffect(() => {
    if (!isAuthenticated || !appUser || !currentCompanyId) {
      previousCompanyIdRef.current = currentCompanyId;
      setDraft(null);
      setIsHydrated(true);
      return;
    }

    if (previousCompanyIdRef.current !== currentCompanyId) {
      previousCompanyIdRef.current = currentCompanyId;
    }

    if (!draftStorageKey || typeof window === "undefined") {
      setDraft(createEmptyBillingDraft(currentCompanyId, currentOpenFinancialYearCode, todayIsoDate()));
      setIsHydrated(true);
      return;
    }

    const restored = loadBillingDraft(window.localStorage, draftStorageKey);

    if (restored?.companyId === currentCompanyId) {
      setDraft(restored);
    } else {
      if (window.localStorage.getItem(draftStorageKey)) {
        showToast({
          title: "Restored billing draft discarded",
          description: "The saved draft could not be used safely for this company.",
          tone: "warning"
        });
      }

      setDraft(createEmptyBillingDraft(currentCompanyId, currentOpenFinancialYearCode, todayIsoDate()));
    }

    setIsHydrated(true);
  }, [appUser, currentCompanyId, currentOpenFinancialYearCode, draftStorageKey, isAuthenticated, showToast]);

  useEffect(() => {
    if (!currentCompanyId || previousCompanyIdRef.current === null || previousCompanyIdRef.current === currentCompanyId) {
      previousCompanyIdRef.current = currentCompanyId;
      return;
    }

    if (hasUnsavedChanges) {
      showToast({
        title: "Company changed",
        description: "The previous draft remains isolated under its original company.",
        tone: "warning"
      });
    }

    previousCompanyIdRef.current = currentCompanyId;
  }, [currentCompanyId, hasUnsavedChanges, showToast]);

  useEffect(() => {
    if (!currentCompanyId) {
      setPostConfirmOpen(false);
      setSuccessReceiptOpen(false);
      setPostedInvoiceReceipt(null);
      setPostingState("idle");
      postingCompanyIdRef.current = null;
      return;
    }

    if (postingCompanyIdRef.current && postingCompanyIdRef.current !== currentCompanyId) {
      setPostConfirmOpen(false);
      setSuccessReceiptOpen(false);
      setPostedInvoiceReceipt(null);
      setPostingState("error");
      showToast({
        title: "Company changed",
        description: "A posting result was discarded because the company changed.",
        tone: "warning"
      });
    }
  }, [currentCompanyId, showToast]);

  useEffect(() => {
    if (!draft || !isHydrated || !draftStorageKey || typeof window === "undefined") {
      return;
    }

    saveBillingDraft(window.localStorage, draftStorageKey, draft);
  }, [draft, draftStorageKey, isHydrated]);

  useEffect(() => {
    if (!draft || draft.financialYear || !currentOpenFinancialYearCode) {
      return;
    }

    setDraft((current) => (current ? { ...current, financialYear: currentOpenFinancialYearCode } : current));
  }, [currentOpenFinancialYearCode, draft]);

  useEffect(() => {
    if (financialYearsQuery.error instanceof Error) {
      showToast({
        title: "Financial years could not be loaded",
        description: getSafeError(financialYearsQuery.error),
        tone: "danger"
      });
    }
  }, [financialYearsQuery.error, showToast]);

  useEffect(() => {
    if (invoiceSettingsQuery.error instanceof Error) {
      showToast({
        title: "Invoice settings could not be loaded",
        description: getSafeError(invoiceSettingsQuery.error),
        tone: "danger"
      });
    }
  }, [invoiceSettingsQuery.error, showToast]);

  const resetDraft = (reason: "new" | "clear") => {
    if (!currentCompanyId) {
      return;
    }

    const nextDraft = createEmptyBillingDraft(currentCompanyId, currentOpenFinancialYear?.yearCode ?? "", todayIsoDate());
    setDraft(nextDraft);
    setPostConfirmOpen(false);
    setSuccessReceiptOpen(false);
    setPostedInvoiceReceipt(null);
    setPostingState("idle");

    showToast({
      title: reason === "new" ? "New billing draft" : "Billing draft cleared",
      description: "The local draft has been reset with a fresh posting key.",
      tone: "warning"
    });
  };

  const handleNewInvoice = () => {
    if (!isOpenFinancialYear(currentOpenFinancialYear)) {
      showToast({
        title: "Open financial year required",
        description: "Create or reopen an open financial year before starting billing.",
        tone: "danger"
      });
      return;
    }

    resetDraft("new");
  };

  const handleCompanySafeSelect = (customer: BillingCustomerSearchResult | null) => {
    setDraft((current) => (current ? { ...current, customerId: customer?.id ?? null } : current));
  };

  const handleAddProduct = (product: BillingProductSearchResult) => {
    if (!draft) {
      return;
    }

    if (product.availableQuantity <= 0) {
      showToast({
        title: "Out of stock",
        description: "This product cannot be added because there is no available stock.",
        tone: "warning"
      });
      return;
    }

    if (!product.hasActivePrice || product.currentSaleRate === null || product.mrp === null) {
      showToast({
        title: "No active price",
        description: "This product cannot be added until an active sale rate is available.",
        tone: "warning"
      });
      return;
    }

    setDraft((current) =>
      current
        ? ({
            ...current,
            items: current.items.some((item) => item.productId === product.id)
              ? current.items.map((item) =>
                  item.productId === product.id
                    ? {
                        ...item,
                        productName: product.name,
                        sku: product.sku,
                        hsnCode: product.hsnCode,
                        manufacturerName: product.manufacturerName,
                        categoryName: product.categoryName,
                        gstPercent: product.gstPercent,
                        unit: product.unit,
                        packSize: product.packSize,
                        availableQuantity: product.availableQuantity,
                        nearestExpiry: product.nearestExpiry,
                        saleRate: product.currentSaleRate,
                        mrp: product.mrp,
                        hasActivePrice: product.hasActivePrice,
                        stockStatus: product.stockStatus,
                        quantity: String(parseBillingNumber(item.quantity) + 1)
                      }
                    : item
                )
              : [
                  ...current.items,
                  {
                    id: product.id,
                    productId: product.id,
                    productName: product.name,
                    sku: product.sku,
                    hsnCode: product.hsnCode,
                    manufacturerName: product.manufacturerName,
                    categoryName: product.categoryName,
                    gstPercent: product.gstPercent,
                    unit: product.unit,
                    packSize: product.packSize,
                    availableQuantity: product.availableQuantity,
                    nearestExpiry: product.nearestExpiry,
                    saleRate: product.currentSaleRate,
                    mrp: product.mrp,
                    hasActivePrice: product.hasActivePrice,
                    stockStatus: product.stockStatus,
                    quantity: "1",
                    discountAmount: "0"
                  }
                ]
          } as BillingDraft)
        : current
    );
  };

  const handleClearItems = () => {
    if (!draft) {
      return;
    }

    setDraft((current) => (current ? clearBillingDraftItems(current) : current));
  };

  const handleClearDraftRequest = () => {
    if (!hasUnsavedChanges) {
      resetDraft("clear");
      return;
    }

    setClearPromptOpen(true);
  };

  const handleOpenPostConfirmation = () => {
    if (!canOpenPostConfirm) {
      showToast({
        title: "Invoice needs attention",
        description: invoicePreview?.blockingMessages[0] ?? "The invoice is not ready to post.",
        tone: "danger"
      });
      return;
    }

    setPostingState("confirming");
    setPostConfirmOpen(true);
  };

  const hasReadyPreview = Boolean(
    draft &&
      selectedCustomer &&
      currentCompanyId &&
      selectedFinancialYear &&
      !selectedFinancialYear.isClosed &&
      invoicePreview &&
      invoicePreview.isReadyForPosting &&
      headerErrors.length === 0 &&
      itemErrors.length === 0 &&
      invoicePreviewQuery.isSuccess &&
      !invoicePreviewQuery.isFetching
  );

  const postingLocked = isPostingActive(postingState) || successReceiptOpen;
  const canOpenPostConfirm = Boolean(
    isAuthenticated &&
      appUser &&
      currentCompanyId &&
      draft &&
      draft.items.length > 0 &&
      draft.customerId &&
      hasReadyPreview &&
      !postingLocked
  );

  const runPostInvoice = () => {
    setPostConfirmOpen(false);
    setPostingState("idle");
    showToast({
      title: "Billing editor upgrade required before posting",
      description: "Billing editor upgrade required before posting.",
      tone: "warning"
    });
  };

  const companyLabel = currentCompany?.tradeName ?? currentCompany?.legalName ?? "No company selected";
  const expectedPrefix = invoiceSettingsQuery.data?.defaultPrefix ?? null;
  const draftReady = Boolean(draft && currentCompanyId);
  const companyMissing = !currentCompanyId;
  const invoiceCreationDisabled = !isOpenFinancialYear(currentOpenFinancialYear) || !draftReady;
  const linePreviews = invoicePreview?.lines ?? {};
  const postButtonDisabled =
    true;

  if (companyMissing) {
    return (
      <div className="space-y-6">
        <PageHeader title="Billing" description="Select a company to start billing." />
        <EmptyState
          title="No company selected"
          description="Choose a company before creating billing drafts."
          action={
            <Button asChild>
              <Link to="/select-company">Select Company</Link>
            </Button>
          }
        />
      </div>
    );
  }

  if (!draft || !isHydrated) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Billing"
          description={`${companyLabel} | GSTIN ${currentCompany?.gstin ?? "-"} `}
        />
        <LoadingState label="Loading billing workspace" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Billing"
        description={`${companyLabel} | GSTIN ${currentCompany?.gstin ?? "-"} `}
          actions={
            <>
              <Button variant="secondary" onClick={handleNewInvoice} disabled={invoiceCreationDisabled || postingLocked}>
                <Plus className="size-4" aria-hidden="true" />
                New Invoice
              </Button>
              <Button variant="secondary" onClick={handleClearDraftRequest} disabled={postingLocked}>
                <RotateCcw className="size-4" aria-hidden="true" />
                Clear Draft
              </Button>
              <Button variant="primary" onClick={handleOpenPostConfirmation} disabled={postButtonDisabled}>
                Post Invoice
              </Button>
              <Button variant="ghost" disabled>
                <ReceiptText className="size-4" aria-hidden="true" />
                Invoice History
              </Button>
            </>
        }
      />

      {!isOpenFinancialYear(currentOpenFinancialYear) ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          No open financial year exists for this company. Create or reopen a financial year before posting invoices.
        </div>
      ) : null}

      {financialYearsQuery.error instanceof Error ? (
        <div className="rounded-2xl border border-danger bg-card p-4 text-sm text-danger">
          <p>{getSafeError(financialYearsQuery.error)}</p>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3"
            onClick={() => {
              void financialYearsQuery.refetch();
            }}
          >
            Retry financial years
          </Button>
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_360px]">
        <div className="space-y-6">
          <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Workspace summary</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Selected company and local draft state for this billing session.
                </p>
              </div>
              <StatusBadge tone={hasUnsavedChanges ? "warning" : "success"}>
                {hasUnsavedChanges ? "Unsaved changes" : "Saved locally"}
              </StatusBadge>
            </div>
            <div className="mt-4 grid gap-4 md:grid-cols-3">
              <div className="rounded-xl border border-border bg-muted/30 p-4">
                <p className="text-xs uppercase text-muted-foreground">Selected company</p>
                <p className="mt-1 font-medium text-foreground">{companyLabel}</p>
                <p className="text-xs text-muted-foreground">GSTIN {currentCompany?.gstin ?? "-"}</p>
              </div>
              <div className="rounded-xl border border-border bg-muted/30 p-4">
                <p className="text-xs uppercase text-muted-foreground">Posting key</p>
                <p className="mt-1 font-medium text-foreground">{maskPostingKey(draft.postingKey)}</p>
                <p className="text-xs text-muted-foreground">Draft identifier only</p>
              </div>
              <div className="rounded-xl border border-border bg-muted/30 p-4">
                <p className="text-xs uppercase text-muted-foreground">Status</p>
                <p className="mt-1 font-medium text-foreground">
                  {headerErrors.length || itemErrors.length ? "Needs attention" : "Ready for draft editing"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Final amounts are calculated by the database when posted.
                </p>
              </div>
            </div>
          </div>

          <InvoiceHeader
            companyTradeName={companyLabel}
            companyGstin={currentCompany?.gstin ?? "-"}
            invoiceDate={draft.invoiceDate}
            financialYears={financialYears}
            selectedFinancialYear={selectedFinancialYear}
            disabled={postingLocked}
            onInvoiceDateChange={(value) => {
              setDraft((current) => (current ? { ...current, invoiceDate: value } : current));
            }}
            onFinancialYearChange={(value) => {
              setDraft((current) => (current ? { ...current, financialYear: value } : current));
            }}
            postingKeyMasked={maskPostingKey(draft.postingKey)}
            expectedPrefix={expectedPrefix}
            taxMode={taxMode}
            selectedCustomerName={selectedCustomer?.name ?? null}
          />

          <CustomerSelector
            selectedCustomerId={draft.customerId}
            selectedCustomer={selectedCustomer}
            disabled={postingLocked}
            onSelectCustomer={(customer) => {
              handleCompanySafeSelect(customer);
            }}
          />

          <ProductSearch onAddProduct={handleAddProduct} disabled={postingLocked} />

          <BillingItemsTable
            items={draft.items}
            linePreviews={linePreviews}
            disabled={postingLocked}
            onQuantityChange={(itemId, value) => {
              setDraft((current) => (current ? { ...current, items: current.items.map((item) => (item.id === itemId ? { ...item, quantity: value } : item)) } : current));
            }}
            onDiscountChange={(itemId, value) => {
              setDraft((current) => (current ? { ...current, items: current.items.map((item) => (item.id === itemId ? { ...item, discountAmount: value } : item)) } : current));
            }}
            onRemoveItem={(itemId) => {
              setDraft((current) => (current ? { ...current, items: current.items.filter((item) => item.id !== itemId) } : current));
            }}
            onClearItems={handleClearItems}
          />
        </div>

        <div className="space-y-6">
          <InvoiceTotals
            preview={invoicePreview}
            isLoading={invoicePreviewQuery.isPending}
            error={invoicePreviewQuery.error instanceof Error ? invoicePreviewQuery.error : null}
            hasDraftItems={draft.items.length > 0}
            hasCustomerSelected={Boolean(draft.customerId)}
            onRetry={() => {
              void invoicePreviewQuery.refetch();
            }}
          />

          <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
            <h2 className="text-sm font-semibold text-foreground">Validation</h2>
            <div className="mt-3 space-y-2 text-sm">
              {invoicePreview?.isReadyForPosting ? (
                <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-green-800">
                  Draft checks passed. FEFO, GST, and price preview are all ready for the later posting phase.
                </div>
              ) : null}
              {invoicePreview?.blockingMessages.length ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-800">
                  {invoicePreview.blockingMessages.map((message) => (
                    <p key={message}>{message}</p>
                  ))}
                </div>
              ) : null}
              {headerErrors.length > 0 ? (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-800">
                  {headerErrors.map((error) => (
                    <p key={error}>{error}</p>
                  ))}
                </div>
              ) : null}
              {itemErrors.length > 0 ? (
                <div className="rounded-lg border border-danger/20 bg-danger/5 p-3 text-danger">
                  {itemErrors.slice(0, 8).map((error) => (
                    <p key={error}>{error}</p>
                  ))}
                </div>
              ) : null}
              {headerErrors.length === 0 && itemErrors.length === 0 && !invoicePreviewQuery.error ? (
                <div className="rounded-lg border border-green-200 bg-green-50 p-3 text-green-800">
                  Billing editor upgrade required before posting.
                </div>
              ) : null}
            </div>
          </section>
        </div>
      </div>

      <PostInvoiceConfirmation
        open={postConfirmOpen}
        onOpenChange={(open) => {
          setPostConfirmOpen(open);
          if (!open && postingState === "confirming") {
            setPostingState("idle");
          }
        }}
        customerName={selectedCustomer?.name ?? "No customer selected"}
        itemCount={draft.items.length}
        totalQuantity={invoicePreview?.totalAllocatedQuantity ?? 0}
        taxableAmount={invoicePreview?.taxableTotal ?? 0}
        cgstAmount={invoicePreview?.cgstTotal ?? 0}
        sgstAmount={invoicePreview?.sgstTotal ?? 0}
        igstAmount={invoicePreview?.igstTotal ?? 0}
        grandTotal={invoicePreview?.grandTotal ?? 0}
        onConfirm={() => {
          runPostInvoice();
        }}
      />

      <InvoiceSuccessReceipt
        open={successReceiptOpen}
        receipt={postedInvoiceReceipt}
        onOpenChange={(open) => {
          setSuccessReceiptOpen(open);
          if (!open) {
            setPostingState("idle");
          }
        }}
        onNewInvoice={() => {
          setSuccessReceiptOpen(false);
          setPostingState("idle");
        }}
        onViewDetails={() => {
          showToast({
            title: "Invoice details coming soon",
            description: "Invoice history and detail pages are deferred to a later phase.",
            tone: "warning"
          });
        }}
      />

      <ConfirmDialog
        open={leavePromptOpen}
        onOpenChange={(open) => {
          setLeavePromptOpen(open);
          if (!open) {
            blockNavigation.reset?.();
          }
        }}
        title="Leave billing workspace?"
        description="You have unsaved billing draft changes. Leaving now will keep the local draft in browser storage, but the current workspace state may change."
        confirmLabel="Leave page"
        cancelLabel="Stay here"
        onConfirm={() => {
          setLeavePromptOpen(false);
          blockNavigation.proceed?.();
        }}
      />

      <ConfirmDialog
        open={clearPromptOpen}
        onOpenChange={setClearPromptOpen}
        title="Clear billing draft?"
        description="This will reset the local draft and generate a new posting key."
        tone="danger"
        confirmLabel="Clear draft"
        cancelLabel="Keep draft"
        onConfirm={() => {
          setClearPromptOpen(false);
          resetDraft("clear");
        }}
      />
    </div>
  );
}

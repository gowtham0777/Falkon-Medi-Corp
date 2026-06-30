/* eslint-disable @typescript-eslint/restrict-template-expressions, @typescript-eslint/prefer-nullish-coalescing, @typescript-eslint/no-unnecessary-condition, @typescript-eslint/no-confusing-void-expression, @typescript-eslint/no-unused-vars, react-hooks/exhaustive-deps */
import { Plus, ReceiptText, RotateCcw, Save } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import { Link, useBlocker, useBeforeUnload, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/app/auth/AuthContext";
import { useCompany } from "@/app/company/CompanyContext";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input } from "@/components/ui/Input";
import { LoadingState } from "@/components/ui/LoadingState";
import { Modal } from "@/components/ui/Modal";
import { Textarea } from "@/components/ui/Textarea";
import { useToast } from "@/app/toast/ToastContext";
import { billingKeys } from "@/lib/queryKeys";
import { SalesReadService } from "@/services/sales/SalesReadService";
import { getSalesPostingErrorMessage } from "@/services/sales/errorMapping";
import { getSupabaseBrowserClient } from "@/services/supabase/client";
import type { SalesBatchOption, SalesGstRateOption, SalesInvoicePostingReceipt } from "@/services/sales/types";
import { SalesPostingService } from "@/services/sales/SalesPostingService";
import { useBillingBatches, useBillingCustomers, useBillingFinancialYears, useBillingGstRates, useBillingInvoiceSettings, useBillingProducts } from "@/features/billing/hooks";
import { amountToWords } from "@/features/billing/amountInWords";
import { clearBillingDraft, billingDraftStorageKey, loadBillingDraft, saveBillingDraft } from "@/features/billing/draftStorage";
import {
  buildBillingGstSummary,
  calculateBillingLine,
  calculateBillingTotals,
  getBillingTaxMode,
  isValidDiscount,
  isValidQuantity,
  parseInvoiceNumberInput,
  roundMoney
} from "@/features/billing/calculations";
import {
  createEmptyBillingDraft,
  hasBillingDraftChanges,
  maskPostingKey,
  todayIsoDate,
  type BillingCustomerSearchResult,
  type BillingDraft,
  type BillingDraftItem,
  type BillingFinancialYearRecord,
  type BillingProductSearchResult,
  type InvoicePostingState
} from "@/features/billing/types";
import type { CreateSalesInvoiceRequest, SalesInvoiceLineInput } from "@/services/sales/types";

interface EditableRowProps {
  row: BillingDraftItem;
  index: number;
  invoiceDate: string;
  gstRates: SalesGstRateOption[];
  lineTotal: ReturnType<typeof calculateBillingLine>;
  onChangeRow: (rowId: string, patch: Partial<BillingDraftItem>) => void;
  onSelectProduct: (rowId: string, product: BillingProductSearchResult) => void;
  onSelectBatch: (rowId: string, batch: SalesBatchOption) => void;
  onRemoveRow: (rowId: string) => void;
  onAdvance: (rowId: string) => void;
  registerProductInput: (rowId: string, node: HTMLInputElement | HTMLTextAreaElement | null) => void;
  onDropdownOpenChange: (rowId: string, open: boolean) => void;
}

interface CustomerPanelProps {
  draft: BillingDraft;
  customerSearch: string;
  onCustomerSearchChange: (value: string) => void;
  onSelectCustomer: (customer: BillingCustomerSearchResult) => void;
  onSnapshotChange: (patch: Partial<BillingDraft["customerSnapshot"]>) => void;
  customerInputRef: RefObject<HTMLInputElement | null>;
  customerOptions: BillingCustomerSearchResult[];
  customerDropdownOpen: boolean;
  setCustomerDropdownOpen: (open: boolean) => void;
  customerActiveIndex: number;
  setCustomerActiveIndex: Dispatch<SetStateAction<number>>;
  disabled: boolean;
}

const moneyFormatter = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function formatMoney(value: number): string {
  return moneyFormatter.format(roundMoney(value));
}

function formatInvoicePreviewNumber(prefix: string, sequence: number, padding: number): string {
  const normalizedPrefix = prefix.trim() || "INV";
  const normalizedPadding = Number.isFinite(padding) && padding > 0 ? Math.floor(padding) : 3;
  return `${normalizedPrefix}-${String(sequence).padStart(normalizedPadding, "0")}`;
}

function getStoredInvoiceSequence(storage: Storage, key: string): number {
  const raw = storage.getItem(key);
  const parsed = raw ? Number(raw) : 1;
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 1;
}

function createEmptyInvoiceRow(): BillingDraftItem {
  const rowId = crypto.randomUUID();
  return {
    id: rowId,
    rowId,
    productId: "",
    batchId: "",
    gstRateId: "",
    descriptionSnapshot: "",
    manufacturerSnapshot: "",
    hsnSnapshot: "",
    packSnapshot: "",
    batchNumber: "",
    expiryDate: "",
    availableQuantity: 0,
    quantity: "",
    saleRate: "",
    mrp: "",
    discountAmount: "0"
  };
}

function isBlankInvoiceRow(row: BillingDraftItem): boolean {
  return (
    !row.productId &&
    !row.batchId &&
    !row.gstRateId &&
    !row.descriptionSnapshot.trim() &&
    !row.manufacturerSnapshot.trim() &&
    !row.hsnSnapshot.trim() &&
    !row.packSnapshot.trim() &&
    !row.batchNumber.trim() &&
    !row.expiryDate.trim() &&
    !row.quantity.trim() &&
    !row.saleRate.trim() &&
    !row.mrp.trim() &&
    (!row.discountAmount.trim() || row.discountAmount.trim() === "0")
  );
}

function normalizeInvoiceRows(rows: BillingDraftItem[]): BillingDraftItem[] {
  const meaningfulRows = rows.filter((row) => !isBlankInvoiceRow(row));
  return meaningfulRows.length > 0 ? [...meaningfulRows, createEmptyInvoiceRow()] : [createEmptyInvoiceRow()];
}

function cloneDraftWithRows(draft: BillingDraft, rows: BillingDraftItem[]): BillingDraft {
  return {
    ...draft,
    items: normalizeInvoiceRows(rows)
  };
}

function createEmptyEditorDraft(companyId: string, financialYear: string, invoiceDate: string): BillingDraft {
  return cloneDraftWithRows(createEmptyBillingDraft(companyId, financialYear, invoiceDate), []);
}

function isOpenFinancialYear(year: BillingFinancialYearRecord | null): year is BillingFinancialYearRecord {
  return Boolean(year && !year.isClosed);
}

function getCustomerSnapshotDisplay(snapshot: BillingDraft["customerSnapshot"]): string {
  return [snapshot.code, snapshot.name, snapshot.billingAddress, snapshot.gstin, snapshot.stateCode, snapshot.phone]
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
    .join(" | ");
}

function toSaleLineInput(row: BillingDraftItem): SalesInvoiceLineInput {
  return {
    productId: row.productId,
    batchId: row.batchId,
    quantity: parseInvoiceNumberInput(row.quantity),
    saleRate: parseInvoiceNumberInput(row.saleRate),
    discountAmount: parseInvoiceNumberInput(row.discountAmount),
    gstRateId: row.gstRateId,
    descriptionSnapshot: row.descriptionSnapshot,
    manufacturerSnapshot: row.manufacturerSnapshot,
    hsnSnapshot: row.hsnSnapshot,
    packSnapshot: row.packSnapshot
  };
}

function getRowLabel(row: BillingDraftItem, index: number): string {
  return row.descriptionSnapshot.trim() || `Item ${index + 1}`;
}

function getErrorMessages(draft: BillingDraft, companyStateCode: string | null, financialYear: BillingFinancialYearRecord | null): string[] {
  const errors: string[] = [];

  if (!draft.customerId) {
    errors.push("Select a customer");
  }

  if (!draft.customerSnapshot.stateCode.trim()) {
    errors.push("Customer state code is missing");
  }

  if (!draft.invoiceDate) {
    errors.push("Select a valid invoice date");
  }

  if (!isOpenFinancialYear(financialYear)) {
    errors.push("Select an open financial year");
  }

  const taxMode = getBillingTaxMode(companyStateCode, draft.customerSnapshot.stateCode.trim() || null);
  const completeRows = draft.items.filter((row) => !isBlankInvoiceRow(row));

  if (completeRows.length === 0) {
    errors.push("Add at least one item");
  }

  for (const row of completeRows) {
    if (!row.productId) {
      errors.push(`${getRowLabel(row, draft.items.indexOf(row))}: Select a product`);
    }
    if (!row.batchId) {
      errors.push(`${getRowLabel(row, draft.items.indexOf(row))}: Select a batch`);
    }
    if (!row.gstRateId) {
      errors.push(`${getRowLabel(row, draft.items.indexOf(row))}: Select a GST rate`);
    }
    if (!isValidQuantity(row.quantity)) {
      errors.push(`${getRowLabel(row, draft.items.indexOf(row))}: Quantity must be greater than zero`);
    }
    if (!isValidDiscount(row.discountAmount)) {
      errors.push(`${getRowLabel(row, draft.items.indexOf(row))}: Discount cannot be negative`);
    }
    if (parseInvoiceNumberInput(row.quantity) > row.availableQuantity) {
      errors.push(`${getRowLabel(row, draft.items.indexOf(row))}: Quantity exceeds available stock`);
    }
    if (parseInvoiceNumberInput(row.saleRate) < 0) {
      errors.push(`${getRowLabel(row, draft.items.indexOf(row))}: Enter a valid selling rate`);
    }
    if (parseInvoiceNumberInput(row.discountAmount) > calculateBillingLine(row, taxMode, null).grossAmount) {
      errors.push(`${getRowLabel(row, draft.items.indexOf(row))}: Discount exceeds line value`);
    }
  }

  return errors;
}

export function BillingEditorPage() {
  const { appUser, isAuthenticated } = useAuth();
  const { currentCompany, currentCompanyId } = useCompany();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const financialYearsQuery = useBillingFinancialYears();
  const invoiceSettingsQuery = useBillingInvoiceSettings();
  const [draft, setDraft] = useState<BillingDraft | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const [customerActiveIndex, setCustomerActiveIndex] = useState(0);
  const [leavePromptOpen, setLeavePromptOpen] = useState(false);
  const [clearPromptOpen, setClearPromptOpen] = useState(false);
  const [postConfirmOpen, setPostConfirmOpen] = useState(false);
  const [successOpen, setSuccessOpen] = useState(false);
  const [postingState, setPostingState] = useState<InvoicePostingState>("idle");
  const [postedReceipt, setPostedReceipt] = useState<SalesInvoicePostingReceipt | null>(null);
  const [postingError, setPostingError] = useState<string | null>(null);
  const [openDropdowns, setOpenDropdowns] = useState<Record<string, boolean>>({});
  const [invoicePreviewSequence, setInvoicePreviewSequence] = useState(1);
  const customerInputRef = useRef<HTMLInputElement | null>(null);
  const productInputRefs = useRef<Record<string, HTMLInputElement | HTMLTextAreaElement | null>>({});
  const readService = useMemo(() => new SalesReadService(getSupabaseBrowserClient()), []);
  const postingService = useMemo(() => new SalesPostingService(getSupabaseBrowserClient()), []);
  const draftStorageKey = appUser && currentCompanyId ? billingDraftStorageKey(appUser.id, currentCompanyId) : null;
  const invoiceSequenceStorageKey = appUser && currentCompanyId ? `billing-invoice-sequence:${appUser.id}:${currentCompanyId}` : null;
  const financialYears = useMemo(() => financialYearsQuery.data ?? [], [financialYearsQuery.data]);
  const currentOpenFinancialYear = useMemo(
    () => financialYears.find((year) => year.isCurrent && !year.isClosed) ?? financialYears.find((year) => !year.isClosed) ?? null,
    [financialYears]
  );
  const selectedFinancialYear = useMemo(
    () => financialYears.find((year) => year.yearCode === draft?.financialYear) ?? null,
    [draft?.financialYear, financialYears]
  );
  const customerOptionsQuery = useBillingCustomers(customerSearch);
  const customerOptions = customerOptionsQuery.data ?? [];
  const gstRatesQuery = useBillingGstRates(draft?.invoiceDate ?? todayIsoDate());
  const gstRates = gstRatesQuery.data ?? [];
  const gstRateMap = useMemo(() => new Map(gstRates.map((rate) => [rate.id, rate])), [gstRates]);
  const gstRateLookup = useMemo(() => new Map(gstRates.map((rate) => [rate.id, rate])), [gstRates]);
  const companyStateCode = currentCompany?.stateCode ?? null;
  const taxMode = getBillingTaxMode(companyStateCode, draft?.customerSnapshot.stateCode.trim() || null);
  const meaningfulRows = useMemo(() => draft?.items.filter((row) => !isBlankInvoiceRow(row)) ?? [], [draft?.items]);
  const lineCalculations = useMemo(() => {
    const map = new Map<string, ReturnType<typeof calculateBillingLine>>();
    for (const row of meaningfulRows) {
      map.set(row.rowId, calculateBillingLine(row, taxMode, gstRateMap.get(row.gstRateId) ?? null));
    }
    return map;
  }, [gstRateMap, meaningfulRows, taxMode]);
  const totals = useMemo(() => calculateBillingTotals(meaningfulRows, taxMode, gstRateLookup), [gstRateLookup, meaningfulRows, taxMode]);
  const gstSummary = useMemo(() => buildBillingGstSummary(meaningfulRows, taxMode, gstRateLookup), [gstRateLookup, meaningfulRows, taxMode]);
  const headerErrors = useMemo(() => (draft ? getErrorMessages(draft, companyStateCode, selectedFinancialYear) : []), [companyStateCode, draft, selectedFinancialYear]);
  const hasUnsavedChanges = hasBillingDraftChanges(draft);
  const blocker = useBlocker(hasUnsavedChanges);
  const postingLocked = postingState === "posting" || postingState === "confirming" || successOpen;
  const companyLabel = currentCompany?.tradeName ?? currentCompany?.legalName ?? "No company selected";
  const companyExtras = currentCompany as unknown as {
    address?: string | null;
    phone?: string | null;
    email?: string | null;
    drugLicenseNumber?: string | null;
    drugLicenseNumber2?: string | null;
  };
  const customerErrors = [
    !draft?.customerId ? "Select a customer" : null,
    !draft?.customerSnapshot.stateCode.trim() ? "Customer state code is missing" : null
  ].filter((value): value is string => Boolean(value));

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
    if (blocker.state === "blocked") {
      setLeavePromptOpen(true);
    }
  }, [blocker.state]);

  useEffect(() => {
    if (!isAuthenticated || !appUser || !currentCompanyId) {
      setDraft(null);
      setIsHydrated(true);
      return;
    }

    if (!draftStorageKey || typeof window === "undefined") {
      setDraft(createEmptyEditorDraft(currentCompanyId, currentOpenFinancialYear?.yearCode ?? "", todayIsoDate()));
      setIsHydrated(true);
      return;
    }

    const restored = loadBillingDraft(window.localStorage, draftStorageKey);
    setDraft(restored?.companyId === currentCompanyId ? cloneDraftWithRows(restored, restored.items) : createEmptyEditorDraft(currentCompanyId, currentOpenFinancialYear?.yearCode ?? "", todayIsoDate()));
    setIsHydrated(true);
  }, [appUser, currentCompanyId, currentOpenFinancialYear?.yearCode, draftStorageKey, isAuthenticated]);

  useEffect(() => {
    if (!draft || !isHydrated || !draftStorageKey || typeof window === "undefined") {
      return;
    }

    saveBillingDraft(window.localStorage, draftStorageKey, draft);
  }, [draft, draftStorageKey, isHydrated]);

  useEffect(() => {
    if (!invoiceSequenceStorageKey || typeof window === "undefined") {
      setInvoicePreviewSequence(1);
      return;
    }

    setInvoicePreviewSequence(getStoredInvoiceSequence(window.localStorage, invoiceSequenceStorageKey));
  }, [invoiceSequenceStorageKey]);

  useEffect(() => {
    if (!invoiceSequenceStorageKey || typeof window === "undefined") {
      return;
    }

    window.localStorage.setItem(invoiceSequenceStorageKey, String(invoicePreviewSequence));
  }, [invoicePreviewSequence, invoiceSequenceStorageKey]);

  useEffect(() => {
    if (!currentCompanyId) {
      return;
    }

    const activeElement = document.activeElement as HTMLElement | null;
    const typingInsideInput = activeElement?.tagName === "INPUT" || activeElement?.tagName === "TEXTAREA" || activeElement?.tagName === "SELECT";

    const onKeyDown = (event: KeyboardEvent) => {
      const dropdownOpen = customerDropdownOpen || Object.values(openDropdowns).some(Boolean);
      if (event.key === "F2") {
        event.preventDefault();
        customerInputRef.current?.focus();
        return;
      }

      if (event.key === "F4") {
        event.preventDefault();
        const nextRow = meaningfulRows.find((row) => !row.productId) ?? meaningfulRows[0];
        const targetRowId = nextRow?.rowId ?? draft?.items[0]?.rowId;
        if (targetRowId) {
          productInputRefs.current[targetRowId]?.focus();
        }
        return;
      }

      if (event.key.toLowerCase() === "s" && event.ctrlKey) {
        event.preventDefault();
        if (draft && draftStorageKey && window.localStorage) {
          saveBillingDraft(window.localStorage, draftStorageKey, draft);
          showToast({ title: "Draft saved", description: "The local invoice draft was saved.", tone: "success" });
        }
        return;
      }

      if (event.key === "Enter" && event.ctrlKey && !dropdownOpen && !typingInsideInput) {
        event.preventDefault();
        if (canPostInvoice) {
          setPostConfirmOpen(true);
          setPostingState("confirming");
        }
      }

      if (event.key === "Escape") {
        setCustomerDropdownOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [customerDropdownOpen, currentCompanyId, draft, draftStorageKey, meaningfulRows, openDropdowns, showToast]);

  useEffect(() => {
    if (currentOpenFinancialYear && draft && !draft.financialYear) {
      setDraft((current) => (current ? { ...current, financialYear: currentOpenFinancialYear.yearCode } : current));
    }
  }, [currentOpenFinancialYear, draft]);

  useEffect(() => {
    if (financialYearsQuery.error instanceof Error) {
      showToast({
        title: "Financial years could not be loaded",
        description: financialYearsQuery.error.message,
        tone: "danger"
      });
    }
  }, [financialYearsQuery.error, showToast]);

  useEffect(() => {
    if (gstRatesQuery.error instanceof Error) {
      showToast({
        title: "GST rates could not be loaded",
        description: gstRatesQuery.error.message,
        tone: "danger"
      });
    }
  }, [gstRatesQuery.error, showToast]);

  useEffect(() => {
    if (invoiceSettingsQuery.error instanceof Error) {
      showToast({
        title: "Invoice settings could not be loaded",
        description: invoiceSettingsQuery.error.message,
        tone: "danger"
      });
    }
  }, [invoiceSettingsQuery.error, showToast]);

  const canPostInvoice = Boolean(
    draft &&
      currentCompanyId &&
      draft.customerId &&
      draft.customerSnapshot.stateCode.trim() &&
      selectedFinancialYear &&
      !selectedFinancialYear.isClosed &&
      meaningfulRows.length > 0 &&
      headerErrors.length === 0 &&
      meaningfulRows.every((row) =>
        Boolean(
          row.productId &&
            row.batchId &&
            row.gstRateId &&
            isValidQuantity(row.quantity) &&
            isValidDiscount(row.discountAmount) &&
            parseInvoiceNumberInput(row.quantity) <= row.availableQuantity &&
            parseInvoiceNumberInput(row.saleRate) >= 0 &&
            parseInvoiceNumberInput(row.discountAmount) <= calculateBillingLine(row, taxMode, null).grossAmount
        )
      )
  );

  const resetDraft = (mode: "new" | "clear") => {
    if (!currentCompanyId) {
      return;
    }

    const nextDraft = createEmptyEditorDraft(currentCompanyId, currentOpenFinancialYear?.yearCode ?? "", todayIsoDate());
    setDraft(nextDraft);
    setCustomerSearch("");
    setCustomerDropdownOpen(false);
    setCustomerActiveIndex(0);
    setPostConfirmOpen(false);
    setSuccessOpen(false);
    setPostedReceipt(null);
    setPostingError(null);
    setPostingState("idle");

    showToast({
      title: mode === "new" ? "New invoice started" : "Invoice cleared",
      description: mode === "new" ? "A fresh draft with a new posting key is ready." : "The local billing draft has been reset.",
      tone: "warning"
    });
  };

  const updateDraft = (updater: (current: BillingDraft) => BillingDraft) => {
    setDraft((current) => (current ? updater(current) : current));
  };

  const handleDropdownOpenChange = useCallback((rowId: string, open: boolean) => {
    setOpenDropdowns((current) => {
      if (current[rowId] === open) {
        return current;
      }

      return { ...current, [rowId]: open };
    });
  }, []);

  const handleCustomerSelect = (customer: BillingCustomerSearchResult) => {
    updateDraft((current) => ({
      ...current,
      customerId: customer.id,
      customerSnapshot: {
        code: customer.code,
        name: customer.name,
        billingAddress: customer.billingAddress ?? "",
        gstin: customer.gstin ?? "",
        stateCode: customer.stateCode ?? "",
        phone: customer.phone ?? ""
      }
    }));
    setCustomerSearch(customer.name);
    setCustomerDropdownOpen(false);
    setCustomerActiveIndex(0);
  };

  const handleSnapshotChange = (patch: Partial<BillingDraft["customerSnapshot"]>) => {
    updateDraft((current) => ({ ...current, customerSnapshot: { ...current.customerSnapshot, ...patch } }));
  };

  const handleSelectProduct = (rowId: string, product: BillingProductSearchResult) => {
    updateDraft((current) =>
      cloneDraftWithRows(
        current,
        current.items.map((row) =>
          row.rowId === rowId
            ? {
                ...row,
                id: row.id ?? row.rowId,
                productId: product.id,
                descriptionSnapshot: product.name,
                manufacturerSnapshot: product.manufacturerName ?? "",
                hsnSnapshot: product.hsnCode,
                packSnapshot: `${product.unit}${product.packSize ? ` / ${product.packSize}` : ""}`,
                batchId: "",
                batchNumber: "",
                expiryDate: "",
                availableQuantity: 0,
                quantity: row.quantity || "1",
                saleRate: product.currentSaleRate !== null ? product.currentSaleRate.toFixed(2) : "",
                mrp: product.mrp !== null ? product.mrp.toFixed(2) : "",
                discountAmount: row.discountAmount || "0",
                gstRateId: product.defaultGstRateId
              }
            : row
        )
      )
    );
  };

  const handleSelectBatch = (rowId: string, batch: SalesBatchOption) => {
    updateDraft((current) =>
      cloneDraftWithRows(
        current,
        current.items.map((row) =>
          row.rowId === rowId
            ? {
                ...row,
                batchId: batch.batchId,
                batchNumber: batch.batchNumber,
                expiryDate: batch.expiryDate,
                availableQuantity: batch.availableQuantity,
                saleRate: batch.suggestedSaleRate !== null ? batch.suggestedSaleRate.toFixed(2) : row.saleRate,
                mrp: batch.mrp !== null ? batch.mrp.toFixed(2) : row.mrp
              }
            : row
        )
      )
    );
  };

  const handleRowChange = (rowId: string, patch: Partial<BillingDraftItem>) => {
    updateDraft((current) =>
      cloneDraftWithRows(
        current,
        current.items.map((row) => (row.rowId === rowId ? { ...row, ...patch, id: row.id ?? row.rowId } : row))
      )
    );
  };

  const handleRemoveRow = (rowId: string) => {
    updateDraft((current) => cloneDraftWithRows(current, current.items.filter((row) => row.rowId !== rowId && row.id !== rowId)));
  };

  const handlePostInvoice = async () => {
    if (!draft || !currentCompanyId || !appUser) {
      return;
    }

    if (!canPostInvoice) {
      setPostingError("Unable to post invoice");
      showToast({
        title: "Unable to post invoice",
        description: "Review the invoice details and try again.",
        tone: "danger"
      });
      return;
    }

    setPostingState("posting");
    setPostingError(null);

    const payload: CreateSalesInvoiceRequest = {
      companyId: currentCompanyId,
      customerId: draft.customerId ?? "",
      invoiceDate: draft.invoiceDate,
      financialYear: draft.financialYear,
      createdBy: appUser.id,
      postingKey: draft.postingKey,
      items: meaningfulRows.map(toSaleLineInput)
    };

    try {
      const result = await postingService.createSalesInvoice(payload);
      const receipt = await readService.getPostedInvoiceReceipt(currentCompanyId, result.invoiceId);
      setPostedReceipt(receipt);
      setSuccessOpen(true);
      setPostConfirmOpen(false);
      setPostingState("success");
      setInvoicePreviewSequence((current) => current + 1);
      setDraft(createEmptyEditorDraft(currentCompanyId, currentOpenFinancialYear?.yearCode ?? "", todayIsoDate()));
      if (draftStorageKey && window.localStorage) {
        clearBillingDraft(window.localStorage, draftStorageKey);
      }
      await queryClient.invalidateQueries({ queryKey: billingKeys.all(currentCompanyId) });
      await queryClient.invalidateQueries({ queryKey: ["sales", currentCompanyId] });
      await queryClient.invalidateQueries({ queryKey: ["inventory", currentCompanyId] });
      showToast({
        title: "Invoice posted",
        description: `Invoice ${receipt.invoiceNumber} was posted successfully.`,
        tone: "success"
      });
    } catch (error) {
      setPostingState("error");
      setPostingError(getSalesPostingErrorMessage(error));
      setPostConfirmOpen(false);
      showToast({
        title: "Unable to post invoice",
        description: getSalesPostingErrorMessage(error),
        tone: "danger"
      });
    }
  };

  if (!currentCompanyId) {
    return (
      <div className="space-y-6">
        <PageHeader title="Billing" description="Select a company to start billing." />
        <EmptyState
          title="No company selected"
          description="Choose a company before creating an invoice."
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
        <PageHeader title="Billing" description={`${companyLabel} | GSTIN ${currentCompany?.gstin ?? "-"}`} />
        <LoadingState label="Loading invoice editor" />
      </div>
    );
  }

  const invoiceFooterWords = amountToWords(totals.netAmount);
  const lineArray = draft.items;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Billing"
        description={`${companyLabel} | GSTIN ${currentCompany?.gstin ?? "-"}`}
        actions={
          <>
            <Button variant="secondary" onClick={() => customerInputRef.current?.focus()}>
              F2 Customer
            </Button>
            <Button variant="secondary" onClick={() => resetDraft("new")} disabled={postingLocked}>
              <Plus className="size-4" aria-hidden="true" />
              New Invoice
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                if (!draftStorageKey || typeof window === "undefined") {
                  return;
                }
                saveBillingDraft(window.localStorage, draftStorageKey, draft);
                showToast({ title: "Draft saved", description: "The invoice draft was saved locally.", tone: "success" });
              }}
              disabled={postingLocked}
            >
              <Save className="size-4" aria-hidden="true" />
              Save Draft
            </Button>
            <Button variant="secondary" onClick={() => setClearPromptOpen(true)} disabled={postingLocked}>
              <RotateCcw className="size-4" aria-hidden="true" />
              Clear
            </Button>
            <Button variant="primary" onClick={() => setPostConfirmOpen(true)} disabled={!canPostInvoice || postingLocked}>
              Post Invoice
            </Button>
          </>
        }
      />

      {!isOpenFinancialYear(currentOpenFinancialYear) ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          No open financial year is available for this company.
        </div>
      ) : null}

      <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">Company Header</p>
                <h2 className="mt-1 text-lg font-semibold text-foreground">{companyLabel}</h2>
                <div className="mt-2 grid gap-1 text-sm text-muted-foreground">
                  <p>{companyExtras.address ?? "Address not configured"}</p>
                  <p>
                    GSTIN {currentCompany?.gstin ?? "-"} | State Code {currentCompany?.stateCode ?? "-"}
                  </p>
                  <p>Phone {companyExtras.phone ?? "-"}</p>
                  <p>Email {companyExtras.email ?? "-"}</p>
                  <p>Drug Licence {companyExtras.drugLicenseNumber ?? companyExtras.drugLicenseNumber2 ?? "-"}</p>
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/20 px-4 py-3 text-right text-xs text-muted-foreground">
                <p className="text-[11px] uppercase tracking-[0.2em]">Invoice No.</p>
                <p className="mt-1 text-xl font-semibold text-foreground">
                  {formatInvoicePreviewNumber(invoiceSettingsQuery.data?.defaultPrefix ?? "INV", invoicePreviewSequence, invoiceSettingsQuery.data?.defaultPadding ?? 3)}
                </p>
                <p className="mt-2">Preview only</p>
                <p>Posting key {maskPostingKey(draft.postingKey)}</p>
              </div>
            </div>
          </div>

          <div className="grid gap-3 rounded-xl border border-border bg-muted/20 p-4 text-sm">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-2">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Invoice Date</label>
                <Input
                  type="date"
                  value={draft.invoiceDate}
                  onChange={(event) => updateDraft((current) => ({ ...current, invoiceDate: event.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Financial Year</label>
                <select
                  className="erp-focus-ring h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground"
                  value={draft.financialYear}
                  onChange={(event) => updateDraft((current) => ({ ...current, financialYear: event.target.value }))}
                >
                  <option value="">Select year</option>
                  {financialYears.map((year) => (
                    <option key={year.id} value={year.yearCode}>
                      {year.yearCode}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-2">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Order Number</label>
                <Input value={draft.orderNumber} onChange={(event) => updateDraft((current) => ({ ...current, orderNumber: event.target.value }))} />
              </div>
              <div className="space-y-2">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Order Date</label>
                <Input type="date" value={draft.orderDate} onChange={(event) => updateDraft((current) => ({ ...current, orderDate: event.target.value }))} />
              </div>
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-2">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Delivery Challan Number</label>
                <Input
                  value={draft.deliveryChallanNumber}
                  onChange={(event) => updateDraft((current) => ({ ...current, deliveryChallanNumber: event.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Delivery Challan Date</label>
                <Input
                  type="date"
                  value={draft.deliveryChallanDate}
                  onChange={(event) => updateDraft((current) => ({ ...current, deliveryChallanDate: event.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Reference Number</label>
              <Input value={draft.referenceNumber} onChange={(event) => updateDraft((current) => ({ ...current, referenceNumber: event.target.value }))} />
            </div>
          </div>
        </div>
      </section>

      <CustomerAutocompletePanel
        draft={draft}
        customerSearch={customerSearch}
        onCustomerSearchChange={setCustomerSearch}
        onSelectCustomer={handleCustomerSelect}
        onSnapshotChange={handleSnapshotChange}
        customerInputRef={customerInputRef}
        customerOptions={customerOptions}
        customerDropdownOpen={customerDropdownOpen}
        setCustomerDropdownOpen={setCustomerDropdownOpen}
        customerActiveIndex={customerActiveIndex}
        setCustomerActiveIndex={setCustomerActiveIndex}
        disabled={postingLocked}
      />

      <section className="rounded-2xl border border-border bg-card shadow-sm">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Invoice Items</h2>
            <p className="text-xs text-muted-foreground">Edit the invoice directly. A blank row is always kept ready for the next item.</p>
          </div>
          <div className="text-xs text-muted-foreground">F4 focuses the current product row.</div>
        </div>
        <div className="relative overflow-x-auto overflow-y-visible">
          <table className="min-w-[1660px] w-full table-fixed border-separate border-spacing-0">
            <colgroup>
              <col className="w-10" />
              <col className="w-[500px]" />
              <col className="w-[110px]" />
              <col className="w-[220px]" />
              <col className="w-[110px]" />
              <col className="w-[95px]" />
              <col className="w-[180px]" />
              <col className="w-[120px]" />
              <col className="w-[140px]" />
              <col className="w-[120px]" />
              <col className="w-[110px]" />
              <col className="w-[110px]" />
              <col className="w-[150px]" />
              <col className="w-[82px]" />
            </colgroup>
            <thead className="sticky top-0 z-[1] bg-card">
              <tr className="text-left text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                <th className="border-b border-border px-3 py-2">S.No</th>
                <th className="border-b border-border px-3 py-2">Item Description</th>
                <th className="border-b border-border px-3 py-2">HSN Code</th>
                <th className="border-b border-border px-3 py-2">Batch</th>
                <th className="border-b border-border px-3 py-2">Expiry Date</th>
                <th className="border-b border-border px-3 py-2">Qty</th>
                <th className="border-b border-border px-3 py-2">Rate</th>
                <th className="border-b border-border px-3 py-2">Discount</th>
                <th className="border-b border-border px-3 py-2">GST</th>
                <th className="border-b border-border px-3 py-2">Taxable</th>
                <th className="border-b border-border px-3 py-2">CGST</th>
                <th className="border-b border-border px-3 py-2">SGST</th>
                <th className="border-b border-border px-3 py-2">Amount</th>
                <th className="border-b border-border px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {lineArray.map((row, index) => (
                  <EditableInvoiceRow
                  key={row.rowId}
                  row={row}
                  index={index}
                  invoiceDate={draft.invoiceDate}
                  gstRates={gstRates}
                  lineTotal={lineCalculations.get(row.rowId) ?? calculateBillingLine(row, taxMode, gstRateMap.get(row.gstRateId) ?? null)}
                  onChangeRow={handleRowChange}
                  onSelectProduct={handleSelectProduct}
                  onSelectBatch={handleSelectBatch}
                  onRemoveRow={handleRemoveRow}
                  onAdvance={(_rowId) => {
                    const nextEmpty = draft.items.find((item) => isBlankInvoiceRow(item));
                    if (nextEmpty) {
                      productInputRefs.current[nextEmpty.rowId]?.focus();
                      return;
                    }
                    const newRow = createEmptyInvoiceRow();
                    updateDraft((current) => ({ ...current, items: [...current.items.filter((item) => !isBlankInvoiceRow(item)), newRow] }));
                    requestAnimationFrame(() => productInputRefs.current[newRow.rowId]?.focus());
                  }}
                  registerProductInput={(rowId, node) => {
                    productInputRefs.current[rowId] = node;
                  }}
                  onDropdownOpenChange={handleDropdownOpenChange}
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid gap-4 xl:grid-cols-[1.3fr_0.9fr]">
        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <h2 className="text-sm font-semibold text-foreground">GST Summary</h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="py-2 pr-3">GST Rate</th>
                  <th className="py-2 pr-3">Taxable Value</th>
                  <th className="py-2 pr-3">CGST</th>
                  <th className="py-2 pr-3">SGST</th>
                </tr>
              </thead>
              <tbody>
                {gstSummary.length > 0 ? (
                  gstSummary.map((row) => (
                    <tr key={row.gstRateId} className="border-t border-border">
                      <td className="py-2 pr-3">{row.gstRateLabel}</td>
                      <td className="py-2 pr-3">{formatMoney(row.taxableAmount)}</td>
                      <td className="py-2 pr-3">{formatMoney(row.cgstAmount)}</td>
                      <td className="py-2 pr-3">{formatMoney(row.sgstAmount)}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td className="py-3 text-muted-foreground" colSpan={4}>
                      GST summary appears when item rows are added.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm">
          <h2 className="text-sm font-semibold text-foreground">Invoice Totals</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
            <div>Total Items</div>
            <div className="text-right font-medium">{totals.totalItems}</div>
            <div>Total Quantity</div>
            <div className="text-right font-medium">{formatMoney(totals.totalQuantity)}</div>
            <div>Goods Value</div>
            <div className="text-right font-medium">{formatMoney(totals.goodsValue)}</div>
            <div>Product Discount</div>
            <div className="text-right font-medium">{formatMoney(totals.productDiscount)}</div>
            <div>Taxable Value</div>
            <div className="text-right font-medium">{formatMoney(totals.taxableValue)}</div>
            <div>CGST</div>
            <div className="text-right font-medium">{formatMoney(totals.cgstAmount)}</div>
            <div>SGST</div>
            <div className="text-right font-medium">{formatMoney(totals.sgstAmount)}</div>
            <div>Total before round-off</div>
            <div className="text-right font-medium">{formatMoney(totals.totalBeforeRoundOff)}</div>
            <div>Round-off</div>
            <div className="text-right font-medium">{formatMoney(totals.roundOff)}</div>
            <div className="text-base font-semibold text-foreground">Net Amount</div>
            <div className="text-right text-base font-semibold text-foreground">{formatMoney(totals.netAmount)}</div>
          </div>
          <div className="mt-4 rounded-xl border border-border bg-muted/30 p-3 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">Amount in words</p>
            <p className="mt-1">{invoiceFooterWords}</p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-foreground">Validation</h2>
        <div className="mt-3 space-y-2 text-sm">
          {customerErrors.length ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
              {customerErrors.map((message, index) => (
                <p key={`customer-${index}-${message}`}>{message}</p>
              ))}
            </div>
          ) : null}
          {headerErrors.length ? (
            <div className="rounded-lg border border-danger/20 bg-danger/5 p-3 text-danger">
              {headerErrors.map((message, index) => (
                <p key={`header-${index}-${message}`}>{message}</p>
              ))}
            </div>
          ) : null}
          {postingError ? (
            <div className="rounded-lg border border-danger/20 bg-danger/5 p-3 text-danger">{postingError}</div>
          ) : null}
        </div>
      </section>

      <ConfirmDialog
        open={postConfirmOpen}
        onOpenChange={(open) => {
          setPostConfirmOpen(open);
          if (!open && postingState === "confirming") {
            setPostingState("idle");
          }
        }}
        title="Post invoice?"
        description={`Post ${meaningfulRows.length} item(s) for ${draft.customerSnapshot.name || "this customer"}?`}
        confirmLabel="Post Invoice"
        cancelLabel="Cancel"
        onConfirm={() => {
          void handlePostInvoice();
        }}
      />

      <Modal
        open={successOpen}
        onOpenChange={(open) => {
          setSuccessOpen(open);
          if (!open) {
            setPostingState("idle");
          }
        }}
        title="Invoice posted"
        description={postedReceipt ? `Invoice ${postedReceipt.invoiceNumber} was posted successfully.` : "Invoice posted successfully."}
        footer={
          <>
            <Button variant="secondary" onClick={() => resetDraft("new")}>
              New Invoice
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                if (postedReceipt) {
                  void navigate(`/sales/invoices/${postedReceipt.invoiceId}/print`);
                }
              }}
            >
              <ReceiptText className="size-4" aria-hidden="true" />
              View Invoice
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                if (postedReceipt) {
                  void navigate(`/sales/invoices/${postedReceipt.invoiceId}/print?autoPrint=1`);
                }
              }}
            >
              <ReceiptText className="size-4" aria-hidden="true" />
              Print Invoice
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>Total amount: {postedReceipt ? formatMoney(postedReceipt.totalAmount) : formatMoney(totals.netAmount)}</p>
          <p>Use View Invoice or Print Invoice for the authoritative A4 document.</p>
        </div>
      </Modal>

      <ConfirmDialog
        open={leavePromptOpen}
        onOpenChange={(open) => {
          setLeavePromptOpen(open);
          if (!open) {
            blocker.reset?.();
          }
        }}
        title="Leave billing workspace?"
        description="Unsaved billing changes are stored locally, but the current workspace view may change."
        confirmLabel="Leave page"
        cancelLabel="Stay here"
        onConfirm={() => {
          setLeavePromptOpen(false);
          blocker.proceed?.();
        }}
      />

      <ConfirmDialog
        open={clearPromptOpen}
        onOpenChange={setClearPromptOpen}
        title="Clear invoice?"
        description="This resets the current draft and generates a new posting key."
        tone="danger"
        confirmLabel="Clear"
        cancelLabel="Keep Editing"
        onConfirm={() => {
          setClearPromptOpen(false);
          resetDraft("clear");
        }}
      />
    </div>
  );
}

function CustomerAutocompletePanel({
  draft,
  customerSearch,
  onCustomerSearchChange,
  onSelectCustomer,
  onSnapshotChange,
  customerInputRef,
  customerOptions,
  customerDropdownOpen,
  setCustomerDropdownOpen,
  customerActiveIndex,
  setCustomerActiveIndex,
  disabled
}: CustomerPanelProps) {
  const customerSummary = getCustomerSnapshotDisplay(draft.customerSnapshot);

  return (
    <section className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="grid gap-4 xl:grid-cols-[1.1fr_1fr]">
        <div className="space-y-3">
          <div className="relative">
            <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Customer</label>
            <Input
              ref={customerInputRef}
              value={customerSearch}
              disabled={disabled}
              placeholder="Search customer name, code, GSTIN or phone"
              onFocus={() => setCustomerDropdownOpen(true)}
              onChange={(event) => {
                onCustomerSearchChange(event.target.value);
                setCustomerDropdownOpen(true);
                setCustomerActiveIndex(0);
              }}
              onKeyDown={(event) => {
                if (!customerDropdownOpen || customerOptions.length === 0) {
                  return;
                }

                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setCustomerActiveIndex((current) => Math.min(current + 1, customerOptions.length - 1));
                } else if (event.key === "ArrowUp") {
                  event.preventDefault();
                  setCustomerActiveIndex((current) => Math.max(current - 1, 0));
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  const selected = customerOptions[customerActiveIndex] ?? customerOptions[0];
                  if (selected) {
                    onSelectCustomer(selected);
                  }
                } else if (event.key === "Escape") {
                  setCustomerDropdownOpen(false);
                }
              }}
            />
            {customerDropdownOpen && customerOptions.length > 0 ? (
              <div className="absolute left-0 top-full z-50 mt-1 min-w-[34rem] max-w-[42rem] overflow-auto rounded-xl border border-border bg-card shadow-2xl">
                {customerOptions.map((customer, index) => (
                  <button
                    key={customer.id}
                    type="button"
                    className={`block w-full border-b border-border px-3 py-2 text-left text-sm last:border-b-0 ${
                      index === customerActiveIndex ? "bg-accent text-accent-foreground" : "hover:bg-muted"
                    }`}
                    onMouseEnter={() => setCustomerActiveIndex(index)}
                    onClick={() => onSelectCustomer(customer)}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-medium">{customer.name}</span>
                      <span className="text-xs opacity-80">{customer.code}</span>
                    </div>
                    <div className="mt-1 text-xs opacity-80">
                      {customer.gstin ?? "-"} | {customer.billingAddress || "No address"} | {customer.phone ?? "-"}
                    </div>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <p className="text-xs text-muted-foreground">Typing the first letter shows active customers immediately.</p>
          <div className="text-xs text-muted-foreground">Selected: {customerSummary || "No customer selected"}</div>
        </div>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          <div className="space-y-1">
            <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Customer Code</label>
            <Input value={draft.customerSnapshot.code} onChange={(event) => onSnapshotChange({ code: event.target.value })} />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Customer Name</label>
            <Input value={draft.customerSnapshot.name} onChange={(event) => onSnapshotChange({ name: event.target.value })} />
          </div>
          <div className="space-y-1 md:col-span-2 xl:col-span-1">
            <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">GSTIN</label>
            <Input value={draft.customerSnapshot.gstin} onChange={(event) => onSnapshotChange({ gstin: event.target.value })} />
          </div>
          <div className="space-y-1 md:col-span-2">
            <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Billing Address</label>
            <Textarea rows={2} value={draft.customerSnapshot.billingAddress} onChange={(event) => onSnapshotChange({ billingAddress: event.target.value })} />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">State Code</label>
            <Input value={draft.customerSnapshot.stateCode} onChange={(event) => onSnapshotChange({ stateCode: event.target.value })} />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Phone</label>
            <Input value={draft.customerSnapshot.phone} onChange={(event) => onSnapshotChange({ phone: event.target.value })} />
          </div>
        </div>
      </div>
    </section>
  );
}

function EditableInvoiceRow({
  row,
  index,
  invoiceDate,
  gstRates,
  lineTotal,
  onChangeRow,
  onSelectProduct,
  onSelectBatch,
  onRemoveRow,
  onAdvance,
  registerProductInput,
  onDropdownOpenChange
}: EditableRowProps) {
  const [productSearch, setProductSearch] = useState(row.descriptionSnapshot);
  const [productDropdownOpen, setProductDropdownOpen] = useState(false);
  const [productActiveIndex, setProductActiveIndex] = useState(0);
  const productQuery = useBillingProducts(productSearch);
  const batchQuery = useBillingBatches(row.productId || null, invoiceDate);
  const gstRateMap = useMemo(() => new Map(gstRates.map((rate) => [rate.id, rate])), [gstRates]);
  const quantityValid = isValidQuantity(row.quantity);
  const discountValid = isValidDiscount(row.discountAmount);
  const canRemove = index > 0 || !isBlankInvoiceRow(row);

  useEffect(() => {
    setProductSearch(row.descriptionSnapshot);
  }, [row.descriptionSnapshot]);

  useEffect(() => {
    onDropdownOpenChange(row.rowId, productDropdownOpen);
  }, [onDropdownOpenChange, productDropdownOpen, row.rowId]);

  const productOptions = productQuery.data ?? [];
  const gstMeta = gstRateMap.get(row.gstRateId) ?? null;
  const gstLabel = gstMeta ? `${gstMeta.ratePercent}%` : "Select GST";

  return (
    <tr className="border-t border-border align-top text-sm">
      <td className="border-b border-border px-3 py-2 text-xs text-muted-foreground">{index + 1}</td>
      <td className="border-b border-border px-3 py-2">
        <div className="relative z-10 space-y-2">
          <Textarea
            ref={(node) => registerProductInput(row.rowId, node)}
            value={row.descriptionSnapshot}
            placeholder="Search or edit product description"
            rows={2}
            className="!min-h-[3.25rem] resize-none !py-2 !leading-5"
            onFocus={() => setProductDropdownOpen(true)}
            onChange={(event) => {
              setProductSearch(event.target.value);
              setProductDropdownOpen(true);
              setProductActiveIndex(0);
              onChangeRow(row.rowId, { descriptionSnapshot: event.target.value });
            }}
            onKeyDown={(event) => {
              if (!productDropdownOpen || productOptions.length === 0) {
                if (event.key === "Enter") {
                  event.preventDefault();
                  onAdvance(row.rowId);
                }
                return;
              }

              if (event.key === "ArrowDown") {
                event.preventDefault();
                setProductActiveIndex((current) => Math.min(current + 1, productOptions.length - 1));
              } else if (event.key === "ArrowUp") {
                event.preventDefault();
                setProductActiveIndex((current) => Math.max(current - 1, 0));
              } else if (event.key === "Enter") {
                event.preventDefault();
                const selected = productOptions[productActiveIndex] ?? productOptions[0];
                if (selected) {
                  setProductDropdownOpen(false);
                  onSelectProduct(row.rowId, selected);
                  requestAnimationFrame(() => onAdvance(row.rowId));
                }
              } else if (event.key === "Escape") {
                setProductDropdownOpen(false);
              }
            }}
          />
          {productDropdownOpen ? (
            <div className="absolute left-0 right-0 top-[calc(3.25rem+0.5rem)] z-[80] max-h-72 overflow-auto rounded-xl border border-border bg-card shadow-2xl">
              {productOptions.length > 0 ? (
                productOptions.map((product, indexOption) => (
                  <button
                    key={product.id}
                    type="button"
                    className={`block w-full border-b border-border px-3 py-2 text-left text-sm last:border-b-0 ${
                      indexOption === productActiveIndex ? "bg-accent text-accent-foreground" : "hover:bg-muted"
                    }`}
                    onMouseEnter={() => setProductActiveIndex(indexOption)}
                    onClick={() => {
                      setProductDropdownOpen(false);
                      onSelectProduct(row.rowId, product);
                    }}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-medium">{product.name}</span>
                      <span className="text-xs opacity-80">{product.sku}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-2 text-xs opacity-80">
                      <span>Pack {product.packSize || product.unit}</span>
                      <span>HSN {product.hsnCode}</span>
                      <span>Stock {product.availableQuantity}</span>
                      <span>Expiry {product.nearestExpiry ?? "-"}</span>
                      <span>Rate {product.currentSaleRate !== null ? formatMoney(product.currentSaleRate) : "-"}</span>
                    </div>
                  </button>
                ))
              ) : (
                <div className="px-3 py-2 text-sm text-muted-foreground">No matching products found.</div>
              )}
            </div>
          ) : null}
          <div className="grid gap-2 pt-1">
            <Input
              value={row.packSnapshot}
              placeholder="Pack"
              onChange={(event) => onChangeRow(row.rowId, { packSnapshot: event.target.value })}
            />
            {row.sku ? <div className="text-xs text-muted-foreground">SKU: {row.sku}</div> : null}
          </div>
        </div>
      </td>
      <td className="border-b border-border px-3 py-2">
        <Input
          value={row.hsnSnapshot}
          onChange={(event) => onChangeRow(row.rowId, { hsnSnapshot: event.target.value })}
        />
      </td>
      <td className="border-b border-border px-3 py-2">
        <select
          className="erp-focus-ring h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground"
          value={row.batchId}
          onChange={(event) => {
            const selected = batchQuery.data?.find((batch) => batch.batchId === event.target.value);
            if (selected) {
              onSelectBatch(row.rowId, selected);
            }
          }}
        >
          <option value="">{batchQuery.isPending ? "Loading batches..." : "Select batch"}</option>
          {batchQuery.data?.map((batch) => (
            <option key={batch.batchId} value={batch.batchId}>
              {batch.batchNumber} | Exp {batch.expiryDate} | Stock {batch.availableQuantity} | Rate{" "}
              {batch.suggestedSaleRate !== null ? formatMoney(batch.suggestedSaleRate) : "-"}
            </option>
          ))}
        </select>
        <div className="mt-1 text-[11px] text-muted-foreground">
          {batchQuery.data?.length ? "Valid active batches only." : "No valid batches available for this product and date."}
        </div>
      </td>
      <td className="border-b border-border px-3 py-2 text-sm">{row.expiryDate || "-"}</td>
      <td className="border-b border-border px-3 py-2">
        <Input
          inputMode="decimal"
          value={row.quantity}
          onChange={(event) => onChangeRow(row.rowId, { quantity: event.target.value })}
        />
      </td>
      <td className="border-b border-border px-3 py-2">
        <Input
          inputMode="decimal"
          className="!min-w-[9.5rem] text-right tabular-nums"
          value={row.saleRate}
          onChange={(event) => onChangeRow(row.rowId, { saleRate: event.target.value })}
        />
      </td>
      <td className="border-b border-border px-3 py-2">
        <Input
          inputMode="decimal"
          className="text-right tabular-nums"
          value={row.discountAmount}
          onChange={(event) => onChangeRow(row.rowId, { discountAmount: event.target.value })}
        />
      </td>
      <td className="border-b border-border px-3 py-2">
        <select
          className="erp-focus-ring h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-foreground"
          value={row.gstRateId}
          onChange={(event) => onChangeRow(row.rowId, { gstRateId: event.target.value })}
        >
          <option value="">Select GST</option>
          {gstRates.map((rate) => (
            <option key={rate.id} value={rate.id}>
              {rate.ratePercent}%
            </option>
          ))}
        </select>
        <div className="mt-1 text-[11px] text-muted-foreground">{gstLabel}</div>
      </td>
      <td className="border-b border-border px-3 py-2 text-right">{formatMoney(lineTotal.taxableAmount)}</td>
      <td className="border-b border-border px-3 py-2 text-right">{formatMoney(lineTotal.cgstAmount)}</td>
      <td className="border-b border-border px-3 py-2 text-right">{formatMoney(lineTotal.sgstAmount)}</td>
      <td className="border-b border-border px-3 py-2 text-right font-medium">{formatMoney(lineTotal.totalAmount)}</td>
      <td className="border-b border-border px-3 py-2 text-right">
        <Button variant="ghost" size="sm" disabled={!canRemove} onClick={() => onRemoveRow(row.rowId)}>
          Remove
        </Button>
        <div className="mt-2 text-[11px] text-muted-foreground">
          {quantityValid ? null : "Quantity must be > 0"}
          {discountValid ? null : " Discount invalid"}
        </div>
      </td>
    </tr>
  );
}












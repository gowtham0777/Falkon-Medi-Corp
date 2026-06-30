import { useMutation, useQuery } from "@tanstack/react-query";

import { useCompany } from "@/app/company/CompanyContext";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { billingKeys } from "@/lib/queryKeys";
import { SalesReadService } from "@/services/sales/SalesReadService";
import { SalesPostingService } from "@/services/sales/SalesPostingService";
import type { CreateSalesInvoiceRequest, SalesInvoicePreview } from "@/services/sales/types";
import { getSupabaseBrowserClient } from "@/services/supabase/client";
import { buildBillingPreviewFingerprint, parseBillingNumber, type BillingDraft } from "@/features/billing/types";

const BILLING_STALE_TIME_MS = 20_000;
const NO_COMPANY_KEY = "no-company";

let readService: SalesReadService | null = null;
let postingService: SalesPostingService | null = null;

function getReadService(): SalesReadService {
  readService ??= new SalesReadService(getSupabaseBrowserClient());
  return readService;
}

function getPostingService(): SalesPostingService {
  postingService ??= new SalesPostingService(getSupabaseBrowserClient());
  return postingService;
}

export function useBillingFinancialYears() {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: billingKeys.financialYears(currentCompanyId ?? NO_COMPANY_KEY),
    queryFn: () => getReadService().listFinancialYears(currentCompanyId ?? ""),
    enabled: Boolean(currentCompanyId),
    staleTime: BILLING_STALE_TIME_MS
  });
}

export function useBillingInvoiceSettings() {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: billingKeys.invoiceSettings(currentCompanyId ?? NO_COMPANY_KEY),
    queryFn: () => getReadService().getInvoiceSettings(currentCompanyId ?? ""),
    enabled: Boolean(currentCompanyId),
    staleTime: BILLING_STALE_TIME_MS
  });
}

export function useCurrentInvoicePrefix() {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: billingKeys.currentInvoicePrefix(currentCompanyId ?? NO_COMPANY_KEY),
    queryFn: () => getReadService().getInvoiceSettings(currentCompanyId ?? ""),
    enabled: Boolean(currentCompanyId),
    staleTime: BILLING_STALE_TIME_MS,
    select: (settings) => settings?.defaultPrefix ?? null
  });
}

export function useBillingCustomers(search: string) {
  const { currentCompanyId } = useCompany();
  const debouncedSearch = useDebouncedValue(search, 250);
  const normalizedSearch = debouncedSearch.trim();
  const queryKey = normalizedSearch
    ? billingKeys.customerSearch(currentCompanyId ?? NO_COMPANY_KEY, normalizedSearch)
    : billingKeys.activeCustomers(currentCompanyId ?? NO_COMPANY_KEY);

  return useQuery({
    queryKey,
    queryFn: () => getReadService().searchCustomers(currentCompanyId ?? "", normalizedSearch, 10),
    enabled: Boolean(currentCompanyId),
    staleTime: BILLING_STALE_TIME_MS
  });
}

export function useBillingProducts(search: string) {
  const { currentCompanyId } = useCompany();
  const debouncedSearch = useDebouncedValue(search, 250);
  const normalizedSearch = debouncedSearch.trim();

  return useQuery({
    queryKey: billingKeys.productSearch(currentCompanyId ?? NO_COMPANY_KEY, normalizedSearch),
    queryFn: () => getReadService().searchProducts(currentCompanyId ?? "", normalizedSearch, 10),
    enabled: Boolean(currentCompanyId),
    staleTime: BILLING_STALE_TIME_MS
  });
}

export function useBillingCustomerSummary(customerId: string | null) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: billingKeys.customerBalance(currentCompanyId ?? NO_COMPANY_KEY, customerId ?? "no-customer"),
    queryFn: () => getReadService().getCustomerBillingSummary(currentCompanyId ?? "", customerId ?? ""),
    enabled: Boolean(currentCompanyId && customerId),
    staleTime: BILLING_STALE_TIME_MS
  });
}

export function useBillingProductSummary(productId: string | null) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: billingKeys.productAvailability(currentCompanyId ?? NO_COMPANY_KEY, productId ?? "no-product"),
    queryFn: () => getReadService().getProductBillingSummary(currentCompanyId ?? "", productId ?? ""),
    enabled: Boolean(currentCompanyId && productId),
    staleTime: BILLING_STALE_TIME_MS
  });
}

export function useBillingInvoicePreview(draft: BillingDraft | null, customerId: string | null) {
  const { currentCompanyId } = useCompany();
  const debouncedFingerprint = useDebouncedValue(buildBillingPreviewFingerprint(draft), 250);
  const enabled = Boolean(currentCompanyId && draft && customerId && draft.items.length > 0);

  return useQuery<SalesInvoicePreview>({
    queryKey: billingKeys.invoicePreview(currentCompanyId ?? NO_COMPANY_KEY, customerId ?? "no-customer", draft?.invoiceDate ?? "no-date", debouncedFingerprint),
    queryFn: () =>
      getReadService().previewSalesInvoice({
        companyId: currentCompanyId ?? "",
        customerId: customerId ?? "",
        invoiceDate: draft?.invoiceDate ?? "",
        items:
          draft?.items.map((item) => ({
            lineId: item.rowId,
            productId: item.productId,
            quantity: parseBillingNumber(item.quantity),
            discountAmount: parseBillingNumber(item.discountAmount)
          })) ?? []
      }),
    enabled,
    staleTime: BILLING_STALE_TIME_MS
  });
}

export function useBillingInvoicePosting() {
  return useMutation({
    mutationFn: (request: CreateSalesInvoiceRequest) => getPostingService().createSalesInvoice(request)
  });
}

export function useBillingBatches(productId: string | null, invoiceDate: string) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: billingKeys.productBatches(currentCompanyId ?? NO_COMPANY_KEY, productId ?? "no-product", invoiceDate),
    queryFn: () => getReadService().listBillableBatches(currentCompanyId ?? "", productId ?? "", invoiceDate),
    enabled: Boolean(currentCompanyId && productId && invoiceDate),
    staleTime: BILLING_STALE_TIME_MS
  });
}

export function useBillingGstRates(invoiceDate: string) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: billingKeys.gstRates(currentCompanyId ?? NO_COMPANY_KEY, invoiceDate),
    queryFn: () => getReadService().listActiveGstRates(currentCompanyId ?? "", invoiceDate),
    enabled: Boolean(currentCompanyId && invoiceDate),
    staleTime: BILLING_STALE_TIME_MS
  });
}

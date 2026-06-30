import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuth } from "@/app/auth/AuthContext";
import { useCompany } from "@/app/company/CompanyContext";
import { billingKeys, inventoryKeys, productKeys, purchaseKeys } from "@/lib/queryKeys";
import { BatchService } from "@/services/batches/BatchService";
import { PurchasePostingService } from "@/services/purchases/PurchasePostingService";
import { PurchaseReadService } from "@/services/purchases/PurchaseReadService";
import type { CancelPurchaseRequest, IngestPurchaseRequest, PurchaseListFilters } from "@/services/purchases/types";
import { SupplierService } from "@/services/suppliers/SupplierService";
import { ProductService } from "@/services/products/ProductService";
import { getSupabaseBrowserClient } from "@/services/supabase/client";

const PURCHASE_STALE_TIME_MS = 20_000;
const LOOKUP_STALE_TIME_MS = 30_000;
const NO_COMPANY_KEY = "no-company";

let readService: PurchaseReadService | null = null;
let postingService: PurchasePostingService | null = null;
let supplierService: SupplierService | null = null;
let productService: ProductService | null = null;
let batchService: BatchService | null = null;

function getReadService() {
  readService ??= new PurchaseReadService(getSupabaseBrowserClient());
  return readService;
}

function getPostingService() {
  postingService ??= new PurchasePostingService(getSupabaseBrowserClient());
  return postingService;
}

function getSupplierService() {
  supplierService ??= new SupplierService(getSupabaseBrowserClient());
  return supplierService;
}

function getProductService() {
  productService ??= new ProductService(getSupabaseBrowserClient());
  return productService;
}

function getBatchService() {
  batchService ??= new BatchService(getSupabaseBrowserClient());
  return batchService;
}

export function usePurchases(filters: Omit<PurchaseListFilters, "companyId">) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: purchaseKeys.list(currentCompanyId ?? NO_COMPANY_KEY, filters),
    queryFn: () => getReadService().listPurchases({ companyId: currentCompanyId ?? "", ...filters }),
    enabled: Boolean(currentCompanyId),
    staleTime: PURCHASE_STALE_TIME_MS
  });
}

export function usePurchaseDetail(purchaseId: string | null, enabled: boolean) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: purchaseKeys.detail(currentCompanyId ?? NO_COMPANY_KEY, purchaseId ?? "no-purchase"),
    queryFn: () => getReadService().getPurchaseDetail(currentCompanyId ?? "", purchaseId ?? ""),
    enabled: Boolean(currentCompanyId && purchaseId && enabled),
    staleTime: PURCHASE_STALE_TIME_MS
  });
}

export function useFinancialYears() {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: [...purchaseKeys.all(currentCompanyId ?? NO_COMPANY_KEY), "financial-years"] as const,
    queryFn: () => getReadService().listFinancialYears(currentCompanyId ?? ""),
    enabled: Boolean(currentCompanyId),
    staleTime: PURCHASE_STALE_TIME_MS
  });
}

export function useCompanyStateCode() {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: [...purchaseKeys.all(currentCompanyId ?? NO_COMPANY_KEY), "company-state"] as const,
    queryFn: () => getReadService().getCompanyStateCode(currentCompanyId ?? ""),
    enabled: Boolean(currentCompanyId),
    staleTime: PURCHASE_STALE_TIME_MS
  });
}

export function useSupplierSearch(search: string, limit = 20) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: [...purchaseKeys.all(currentCompanyId ?? NO_COMPANY_KEY), "supplier-search", search, limit] as const,
    queryFn: () => getSupplierService().listSuppliers({ companyId: currentCompanyId ?? "", search, status: "active", limit, offset: 0 }),
    enabled: Boolean(currentCompanyId && search.trim().length >= 1),
    staleTime: LOOKUP_STALE_TIME_MS
  });
}

export function useProductSearch(search: string, limit = 20) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: [...purchaseKeys.all(currentCompanyId ?? NO_COMPANY_KEY), "product-search", search, limit] as const,
    queryFn: () => getProductService().listProducts({ companyId: currentCompanyId ?? "", search, status: "active", limit, offset: 0 }),
    enabled: Boolean(currentCompanyId && search.trim().length >= 1),
    staleTime: LOOKUP_STALE_TIME_MS
  });
}

export function useProductBatches(productId: string | null) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: [...inventoryKeys.all(currentCompanyId ?? NO_COMPANY_KEY), "purchase-batches", productId ?? "no-product"] as const,
    queryFn: () => getBatchService().listProductBatches(currentCompanyId ?? "", productId ?? ""),
    enabled: Boolean(currentCompanyId && productId),
    staleTime: LOOKUP_STALE_TIME_MS
  });
}

export function usePostPurchase() {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();
  const { appUser } = useAuth();

  return useMutation({
    mutationFn: async (request: Omit<IngestPurchaseRequest, "companyId" | "createdBy">) =>
      getPostingService().ingestPurchase({
        ...request,
        companyId: currentCompanyId ?? "",
        createdBy: appUser?.id ?? ""
      }),
    onSuccess: async () => {
      if (currentCompanyId) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: purchaseKeys.all(currentCompanyId) }),
          queryClient.invalidateQueries({ queryKey: inventoryKeys.all(currentCompanyId) }),
          queryClient.invalidateQueries({ queryKey: productKeys.all(currentCompanyId) }),
          queryClient.invalidateQueries({ queryKey: billingKeys.all(currentCompanyId) })
        ]);
      }
    }
  });
}

export function useCancelPurchase() {
  const queryClient = useQueryClient();
  const { currentCompanyId } = useCompany();
  const { appUser } = useAuth();

  return useMutation({
    mutationFn: async (request: Omit<CancelPurchaseRequest, "companyId" | "cancelledBy">) =>
      getPostingService().cancelPurchase({
        ...request,
        companyId: currentCompanyId ?? "",
        cancelledBy: appUser?.id ?? ""
      }),
    onSuccess: async () => {
      if (currentCompanyId) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: purchaseKeys.all(currentCompanyId) }),
          queryClient.invalidateQueries({ queryKey: inventoryKeys.all(currentCompanyId) }),
          queryClient.invalidateQueries({ queryKey: billingKeys.all(currentCompanyId) })
        ]);
      }
    }
  });
}

import { useQuery } from "@tanstack/react-query";

import { useCompany } from "@/app/company/CompanyContext";
import { inventoryKeys } from "@/lib/queryKeys";
import { InventoryReadService } from "@/services/inventory/InventoryReadService";
import type { InventoryListFilters, StockMovementFilters } from "@/services/inventory/types";
import { getSupabaseBrowserClient } from "@/services/supabase/client";

const INVENTORY_STALE_TIME_MS = 20_000;
const RECONCILIATION_STALE_TIME_MS = 120_000;
const NO_COMPANY_KEY = "no-company";

let inventoryService: InventoryReadService | null = null;

function getInventoryService() {
  inventoryService ??= new InventoryReadService(getSupabaseBrowserClient());
  return inventoryService;
}

export function useCurrentInventory(filters: Omit<InventoryListFilters, "companyId">) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: inventoryKeys.list(currentCompanyId ?? NO_COMPANY_KEY, filters),
    queryFn: () => getInventoryService().listCurrentInventory({ companyId: currentCompanyId ?? "", ...filters }),
    enabled: Boolean(currentCompanyId),
    staleTime: INVENTORY_STALE_TIME_MS
  });
}

export function useInventoryOverview(lowStockThreshold: number) {
  const { currentCompanyId } = useCompany();
  const filters = { lowStockThreshold };

  return useQuery({
    queryKey: inventoryKeys.overview(currentCompanyId ?? NO_COMPANY_KEY, filters),
    queryFn: () => getInventoryService().getInventoryOverview({ companyId: currentCompanyId ?? "", ...filters }),
    enabled: Boolean(currentCompanyId),
    staleTime: INVENTORY_STALE_TIME_MS
  });
}

export function useBatchInventory(batchId: string | null) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: inventoryKeys.batch(currentCompanyId ?? NO_COMPANY_KEY, batchId ?? "no-batch"),
    queryFn: () => getInventoryService().getBatchInventory(currentCompanyId ?? "", batchId ?? ""),
    enabled: Boolean(currentCompanyId && batchId),
    staleTime: INVENTORY_STALE_TIME_MS
  });
}

export function useProductStockSummary(filters: Omit<InventoryListFilters, "companyId">) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: inventoryKeys.productSummary(currentCompanyId ?? NO_COMPANY_KEY, filters),
    queryFn: () => getInventoryService().getProductStockSummary({ companyId: currentCompanyId ?? "", ...filters }),
    enabled: Boolean(currentCompanyId),
    staleTime: INVENTORY_STALE_TIME_MS
  });
}

export function useFefoBatches(productId: string | null) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: inventoryKeys.fefo(currentCompanyId ?? NO_COMPANY_KEY, productId ?? "no-product"),
    queryFn: () => getInventoryService().listFefoBatches(currentCompanyId ?? "", productId ?? ""),
    enabled: Boolean(currentCompanyId && productId),
    staleTime: INVENTORY_STALE_TIME_MS
  });
}

export function useFefoPreview(productId: string | null, quantity: number) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: inventoryKeys.fefoPreview(currentCompanyId ?? NO_COMPANY_KEY, productId ?? "no-product", quantity),
    queryFn: () => getInventoryService().previewFefoAllocation({ companyId: currentCompanyId ?? "", productId: productId ?? "", quantity }),
    enabled: Boolean(currentCompanyId && productId && quantity > 0),
    staleTime: INVENTORY_STALE_TIME_MS,
    retry: false
  });
}

export function useBatchPriceHistory(batchId: string | null, enabled: boolean) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: inventoryKeys.priceHistory(currentCompanyId ?? NO_COMPANY_KEY, batchId ?? "no-batch"),
    queryFn: () => getInventoryService().listBatchPriceHistory(currentCompanyId ?? "", batchId ?? ""),
    enabled: Boolean(currentCompanyId && batchId && enabled),
    staleTime: INVENTORY_STALE_TIME_MS
  });
}

export function useExpiringBatches(filters: Omit<InventoryListFilters, "companyId">) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: inventoryKeys.expiring(currentCompanyId ?? NO_COMPANY_KEY, filters),
    queryFn: () => getInventoryService().listExpiringBatches({ companyId: currentCompanyId ?? "", ...filters }),
    enabled: Boolean(currentCompanyId),
    staleTime: INVENTORY_STALE_TIME_MS
  });
}

export function useStockMovements(filters: Omit<StockMovementFilters, "companyId">, enabled: boolean) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: inventoryKeys.movements(currentCompanyId ?? NO_COMPANY_KEY, filters),
    queryFn: () => getInventoryService().listStockMovements({ companyId: currentCompanyId ?? "", ...filters }),
    enabled: Boolean(currentCompanyId && enabled),
    staleTime: INVENTORY_STALE_TIME_MS
  });
}

export function useInventoryReconciliation(enabled: boolean) {
  const { currentCompanyId } = useCompany();

  return useQuery({
    queryKey: inventoryKeys.reconciliation(currentCompanyId ?? NO_COMPANY_KEY),
    queryFn: () => getInventoryService().getInventoryReconciliationStatus(currentCompanyId ?? ""),
    enabled: Boolean(currentCompanyId && enabled),
    staleTime: RECONCILIATION_STALE_TIME_MS
  });
}

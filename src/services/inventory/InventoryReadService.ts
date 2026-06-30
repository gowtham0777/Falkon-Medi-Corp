import { assertCompanyScope } from "@/services/core/companyScope";
import { ServiceError, invariant, mapPostgrestError } from "@/services/core/errors";
import { addDays, expiryStatusMatchesFilter, getExpiryStatus, toDateOnly } from "@/services/inventory/expiry";
import { buildFefoPreviewFromAvailableBatches, getStockStatus } from "@/services/inventory/logic";
import type {
  BatchPriceHistoryRecord,
  FefoBatchRecord,
  FefoPreviewResult,
  InventoryListFilters,
  InventoryOverview,
  InventoryRecord,
  InventoryReconciliationStatus,
  InventoryServiceContract,
  ProductStockSummaryRecord,
  StockMovementFilters,
  StockMovementRecord
} from "@/services/inventory/types";
import type { PagedResult } from "@/services/masterData/types";
import type { AppSupabaseClient } from "@/services/supabase/client";
import type {
  BatchPriceRow,
  BatchRow,
  FefoAvailableBatchRow,
  FefoSelectionRow,
  ProductCatalogRow,
  StockBalanceReconciliationRow
} from "@/services/supabase/database.types";

const currentInventoryProjection = "company_id, product_id, batch_id, quantity_on_hand, last_movement_at";
const batchProjection = "id, company_id, product_id, batch_number, manufacturing_date, expiry_date, status, created_at, updated_at";
const priceProjection = "id, company_id, batch_id, purchase_rate, sale_rate, mrp, effective_from, effective_to, created_at, updated_at";
const productProjection =
  "id, company_id, category_id, category_name, manufacturer_id, manufacturer_name, default_gst_rate_id, gst_percent, sku, name, hsn_code, unit, pack_size, requires_batch, status, updated_at, created_at";
const movementProjection =
  "id, company_id, product_id, batch_id, movement_type, movement_date, quantity_delta, source_document_type, source_document_id, source_document_item_id, reason, created_by, created_at, updated_at";

interface InventorySnapshot {
  company_id: string;
  product_id: string;
  batch_id: string;
  quantity_on_hand: number;
  last_movement_at: string | null;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function page<TItem>(items: TItem[], limit = 25, offset = 0): PagedResult<TItem> {
  const safeLimit = Math.min(Math.max(limit, 1), 100);
  const safeOffset = Math.max(offset, 0);
  return { items: items.slice(safeOffset, safeOffset + safeLimit), total: items.length };
}

function latestPrice(prices: BatchPriceRow[], batchId: string): BatchPriceRow | null {
  const now = new Date().toISOString();
  return (
    prices
      .filter((price) => price.batch_id === batchId && price.effective_from <= now && (price.effective_to === null || price.effective_to > now))
      .sort((left, right) => right.effective_from.localeCompare(left.effective_from))[0] ?? null
  );
}

function mapInventoryRow(stock: InventorySnapshot, product: ProductCatalogRow, batch: BatchRow, price: BatchPriceRow | null): InventoryRecord {
  return {
    id: `${stock.batch_id}:${stock.product_id}`,
    companyId: stock.company_id,
    productId: stock.product_id,
    batchId: stock.batch_id,
    productName: product.name,
    genericName: product.sku,
    manufacturerId: product.manufacturer_id,
    manufacturerName: product.manufacturer_name,
    categoryId: product.category_id,
    categoryName: product.category_name,
    hsnCode: product.hsn_code,
    gstPercent: product.gst_percent,
    batchNumber: batch.batch_number,
    manufacturingDate: batch.manufacturing_date,
    expiryDate: batch.expiry_date,
    batchStatus: batch.status,
    quantityOnHand: Math.max(stock.quantity_on_hand, 0),
    purchaseRate: price?.purchase_rate ?? null,
    sellingRate: price?.sale_rate ?? null,
    mrp: price?.mrp ?? null,
    priceEffectiveDate: price?.effective_from ?? null,
    lastMovementAt: stock.last_movement_at,
    createdAt: batch.created_at,
    updatedAt: batch.updated_at
  };
}

function searchMatches(record: InventoryRecord, search?: string): boolean {
  const term = search?.trim().toLowerCase();
  if (!term) {
    return true;
  }

  return [record.productName, record.genericName, record.batchNumber, record.hsnCode]
    .filter((value): value is string => typeof value === "string")
    .some((value) => value.toLowerCase().includes(term));
}

function expiryMatches(record: InventoryRecord, filter: InventoryListFilters["expiryFilter"], today: string): boolean {
  return expiryStatusMatchesFilter(getExpiryStatus(record.expiryDate, today), filter);
}

function stockMatches(record: InventoryRecord, filters: InventoryListFilters): boolean {
  const status = getStockStatus(record.quantityOnHand, filters.lowStockThreshold);
  return (
    !filters.stockFilter ||
    filters.stockFilter === "all" ||
    (filters.stockFilter === "in_stock" && status === "Available") ||
    (filters.stockFilter === "out_of_stock" && status === "Out of stock") ||
    (filters.stockFilter === "low_stock" && status === "Low stock")
  );
}

function sortInventory(items: InventoryRecord[], sort: InventoryListFilters["sort"]): InventoryRecord[] {
  return [...items].sort((left, right) => {
    if (sort === "expiry_asc") {
      return left.expiryDate.localeCompare(right.expiryDate) || left.batchNumber.localeCompare(right.batchNumber);
    }

    if (sort === "updated_desc") {
      return right.updatedAt.localeCompare(left.updatedAt) || left.productName.localeCompare(right.productName);
    }

    if (sort === "product_name") {
      return left.productName.localeCompare(right.productName) || left.batchNumber.localeCompare(right.batchNumber);
    }

    if (sort === "available_quantity") {
      return right.quantityOnHand - left.quantityOnHand || left.productName.localeCompare(right.productName);
    }

    return left.productName.localeCompare(right.productName) || left.expiryDate.localeCompare(right.expiryDate);
  });
}

export class InventoryReadService implements InventoryServiceContract {
  constructor(private readonly db: AppSupabaseClient) {}

  private async loadInventoryRecords(companyId: string): Promise<InventoryRecord[]> {
    assertCompanyScope(companyId);

    const stockResponse = await this.db
      .from("current_inventory")
      .select(currentInventoryProjection)
      .eq("company_id", companyId)
      .order("product_id")
      .limit(5000);

    if (stockResponse.error) {
      throw mapPostgrestError(stockResponse.error);
    }

    if (stockResponse.data.length === 0) {
      return [];
    }

    const productIds = unique(stockResponse.data.map((row) => row.product_id));
    const batchIds = unique(stockResponse.data.map((row) => row.batch_id));
    const [productResponse, batchResponse, priceResponse] = await Promise.all([
      this.db.from("product_catalog").select(productProjection).eq("company_id", companyId).in("id", productIds),
      this.db.from("batches").select(batchProjection).eq("company_id", companyId).in("id", batchIds),
      this.db.from("batch_prices").select(priceProjection).eq("company_id", companyId).in("batch_id", batchIds)
    ]);

    if (productResponse.error) {
      throw mapPostgrestError(productResponse.error);
    }

    if (batchResponse.error) {
      throw mapPostgrestError(batchResponse.error);
    }

    if (priceResponse.error) {
      throw mapPostgrestError(priceResponse.error);
    }

    const products = new Map(productResponse.data.map((row) => [row.id, row]));
    const batches = new Map(batchResponse.data.map((row) => [row.id, row]));

    return stockResponse.data.flatMap((stock) => {
      const product = products.get(stock.product_id);
      const batch = batches.get(stock.batch_id);
      return product && batch ? [mapInventoryRow(stock, product, batch, latestPrice(priceResponse.data, stock.batch_id))] : [];
    });
  }

  async listCurrentInventory(filters: InventoryListFilters): Promise<PagedResult<InventoryRecord>> {
    const today = toDateOnly(new Date());
    const rows = sortInventory(
      (await this.loadInventoryRecords(filters.companyId)).filter(
        (record) =>
          searchMatches(record, filters.search) &&
          (!filters.status || record.batchStatus === filters.status) &&
          (!filters.manufacturerId || record.manufacturerId === filters.manufacturerId) &&
          (!filters.categoryId || record.categoryId === filters.categoryId) &&
          expiryMatches(record, filters.expiryFilter, today) &&
          stockMatches(record, filters)
      ),
      filters.sort
    );

    return page(rows, filters.limit, filters.offset);
  }

  async getBatchInventory(companyId: string, batchId: string): Promise<InventoryRecord> {
    const record = (await this.loadInventoryRecords(companyId)).find((item) => item.batchId === batchId);
    if (!record) {
      throw new ServiceError("not_found", "Batch inventory was not found.");
    }
    return record;
  }

  async getProductStockSummary(filters: InventoryListFilters): Promise<PagedResult<ProductStockSummaryRecord>> {
    const today = toDateOnly(new Date());
    const soon = addDays(today, 30);
    const summaries = new Map<string, ProductStockSummaryRecord>();

    for (const record of await this.loadInventoryRecords(filters.companyId)) {
      if (
        !searchMatches(record, filters.search) ||
        (filters.manufacturerId && record.manufacturerId !== filters.manufacturerId) ||
        (filters.categoryId && record.categoryId !== filters.categoryId)
      ) {
        continue;
      }

      const summary =
        summaries.get(record.productId) ??
        ({
          productId: record.productId,
          productName: record.productName,
          manufacturerName: record.manufacturerName,
          categoryName: record.categoryName,
          totalQuantity: 0,
          activeBatchCount: 0,
          nearestExpiry: null,
          expiringQuantity: 0,
          status: "Out of Stock"
        } satisfies ProductStockSummaryRecord);

      summary.totalQuantity += record.quantityOnHand;

      if (record.batchStatus === "active" && record.quantityOnHand > 0) {
        summary.activeBatchCount += 1;
        summary.nearestExpiry = summary.nearestExpiry === null || record.expiryDate < summary.nearestExpiry ? record.expiryDate : summary.nearestExpiry;
      }

      if (record.expiryDate >= today && record.expiryDate <= soon) {
        summary.expiringQuantity += record.quantityOnHand;
      }

      summary.status =
        summary.totalQuantity === 0 ? "Out of Stock" : summary.totalQuantity <= (filters.lowStockThreshold ?? 10) ? "Low Stock" : "In Stock";
      summaries.set(record.productId, summary);
    }

    return page(
      [...summaries.values()].sort((left, right) => left.productName.localeCompare(right.productName)),
      filters.limit,
      filters.offset
    );
  }

  async listFefoBatches(companyId: string, productId: string): Promise<FefoBatchRecord[]> {
    assertCompanyScope(companyId);

    const { data, error } = await this.db
      .from("fefo_available_batches")
      .select("company_id, product_id, batch_id, batch_number, expiry_date, quantity_on_hand")
      .eq("company_id", companyId)
      .eq("product_id", productId)
      .gt("quantity_on_hand", 0)
      .order("expiry_date", { ascending: true })
      .order("batch_number", { ascending: true });

    if (error) {
      throw mapPostgrestError(error);
    }

    const batchIds = data.map((row: FefoAvailableBatchRow) => row.batch_id);
    const priceResponse =
      batchIds.length === 0
        ? { data: [] as BatchPriceRow[], error: null }
        : await this.db.from("batch_prices").select(priceProjection).eq("company_id", companyId).in("batch_id", batchIds);

    if (priceResponse.error) {
      throw mapPostgrestError(priceResponse.error);
    }

    return data.map((row: FefoAvailableBatchRow, index: number) => {
      const price = latestPrice(priceResponse.data, row.batch_id);
      return {
        rank: index + 1,
        batchId: row.batch_id,
        batchNumber: row.batch_number,
        expiryDate: row.expiry_date,
        availableQuantity: row.quantity_on_hand,
        sellingRate: price?.sale_rate ?? null,
        mrp: price?.mrp ?? null,
        recommended: index === 0
      };
    });
  }

  async previewFefoAllocation(request: { companyId: string; productId: string; quantity: number }): Promise<FefoPreviewResult> {
    assertCompanyScope(request.companyId);
    invariant(request.quantity > 0, "FEFO quantity must be greater than zero.");

    const pricesByBatchId = new Map<string, BatchPriceRow | null>();
    const attachPrices = async (rows: FefoSelectionRow[]): Promise<FefoPreviewResult> => {
      const batchIds = rows.map((row) => row.batch_id);
      const priceResponse =
        batchIds.length === 0
          ? { data: [] as BatchPriceRow[], error: null }
          : await this.db.from("batch_prices").select(priceProjection).eq("company_id", request.companyId).in("batch_id", batchIds);

      if (priceResponse.error) {
        throw mapPostgrestError(priceResponse.error);
      }

      for (const batchId of batchIds) {
        pricesByBatchId.set(batchId, latestPrice(priceResponse.data, batchId));
      }

      const previewRows = rows.map((row, index) => {
        const price = pricesByBatchId.get(row.batch_id) ?? null;
        return {
          rank: index + 1,
          batchId: row.batch_id,
          batchNumber: row.batch_number,
          expiryDate: row.expiry_date,
          availableQuantity: row.available_quantity,
          allocatedQuantity: row.allocated_quantity,
          sellingRate: price?.sale_rate ?? null,
          mrp: price?.mrp ?? null,
          recommended: index === 0
        };
      });

      return {
        requestedQuantity: request.quantity,
        allocatedQuantity: previewRows.reduce((sum, row) => sum + row.allocatedQuantity, 0),
        remainingQuantity: 0,
        rows: previewRows
      };
    };

    const { data, error } = await this.db.rpc("select_fefo_batches", {
      p_company_id: request.companyId,
      p_product_id: request.productId,
      p_required_quantity: request.quantity
    });

    if (!error) {
      return attachPrices(data);
    }

    const mappedError = mapPostgrestError(error);
    if (!mappedError.message.toLowerCase().includes("insufficient stock")) {
      throw mappedError;
    }

    return buildFefoPreviewFromAvailableBatches(await this.listFefoBatches(request.companyId, request.productId), request.quantity);
  }

  async listBatchPriceHistory(companyId: string, batchId: string): Promise<BatchPriceHistoryRecord[]> {
    assertCompanyScope(companyId);

    const { data, error } = await this.db
      .from("batch_prices")
      .select(priceProjection)
      .eq("company_id", companyId)
      .eq("batch_id", batchId)
      .order("effective_from", { ascending: false });

    if (error) {
      throw mapPostgrestError(error);
    }

    return data.map((row) => ({
      id: row.id,
      purchaseRate: row.purchase_rate,
      sellingRate: row.sale_rate,
      mrp: row.mrp,
      effectiveFrom: row.effective_from,
      effectiveTo: row.effective_to,
      createdAt: row.created_at
    }));
  }

  async getInventoryOverview(filters: Pick<InventoryListFilters, "companyId" | "lowStockThreshold">): Promise<InventoryOverview> {
    assertCompanyScope(filters.companyId);

    const [inventoryRows, productsResponse] = await Promise.all([
      this.loadInventoryRecords(filters.companyId),
      this.db
        .from("product_catalog")
        .select("id", { count: "exact", head: true })
        .eq("company_id", filters.companyId)
        .eq("status", "active")
    ]);

    if (productsResponse.error) {
      throw mapPostgrestError(productsResponse.error);
    }

    const today = toDateOnly(new Date());
    const productQuantities = new Map<string, number>();

    for (const record of inventoryRows) {
      productQuantities.set(record.productId, (productQuantities.get(record.productId) ?? 0) + record.quantityOnHand);
    }

    return {
      activeProductCount: productsResponse.count ?? 0,
      availableStockQuantity: inventoryRows.reduce((sum, row) => sum + row.quantityOnHand, 0),
      currentStockValue: inventoryRows.reduce((sum, row) => sum + row.quantityOnHand * (row.purchaseRate ?? 0), 0),
      lowStockProducts: [...productQuantities.values()].filter((quantity) => getStockStatus(quantity, filters.lowStockThreshold) === "Low stock").length,
      expiredBatches: inventoryRows.filter((row) => getExpiryStatus(row.expiryDate, today) === "Expired").length,
      expiringWithin30Days: inventoryRows.filter((row) => expiryStatusMatchesFilter(getExpiryStatus(row.expiryDate, today), "within_30")).length,
      expiringWithin60Days: inventoryRows.filter((row) => expiryStatusMatchesFilter(getExpiryStatus(row.expiryDate, today), "within_60")).length,
      expiringWithin90Days: inventoryRows.filter((row) => expiryStatusMatchesFilter(getExpiryStatus(row.expiryDate, today), "within_90")).length
    };
  }

  listExpiringBatches(filters: InventoryListFilters): Promise<PagedResult<InventoryRecord>> {
    return this.listCurrentInventory({ ...filters, expiryFilter: filters.expiryFilter ?? "within_30", sort: "expiry_asc" });
  }

  listExpiredBatches(filters: InventoryListFilters): Promise<PagedResult<InventoryRecord>> {
    return this.listCurrentInventory({ ...filters, expiryFilter: "expired", sort: "expiry_asc" });
  }

  listLowStock(filters: InventoryListFilters): Promise<PagedResult<InventoryRecord>> {
    return this.listCurrentInventory({ ...filters, stockFilter: "low_stock" });
  }

  async listStockMovements(filters: StockMovementFilters): Promise<PagedResult<StockMovementRecord>> {
    assertCompanyScope(filters.companyId);

    const offset = Math.max(filters.offset ?? 0, 0);
    const limit = Math.min(Math.max(filters.limit ?? 25, 1), 100);
    let query = this.db
      .from("stock_movements")
      .select(movementProjection, { count: "exact" })
      .eq("company_id", filters.companyId)
      .order("movement_date", { ascending: false })
      .range(offset, offset + limit - 1);

    if (filters.productId) {
      query = query.eq("product_id", filters.productId);
    }

    if (filters.batchId) {
      query = query.eq("batch_id", filters.batchId);
    }

    if (filters.movementType) {
      query = query.eq("movement_type", filters.movementType);
    }

    if (filters.sourceDocumentType) {
      query = query.eq("source_document_type", filters.sourceDocumentType);
    }

    if (filters.dateRange?.from) {
      query = query.gte("movement_date", filters.dateRange.from);
    }

    if (filters.dateRange?.to) {
      query = query.lte("movement_date", filters.dateRange.to);
    }

    const { data, error, count } = await query;
    if (error) {
      throw mapPostgrestError(error);
    }

    if (data.length === 0) {
      return { items: [], total: 0 };
    }

    const products = await this.db.from("product_catalog").select(productProjection).eq("company_id", filters.companyId).in("id", unique(data.map((row) => row.product_id)));
    const batches = await this.db.from("batches").select(batchProjection).eq("company_id", filters.companyId).in("id", unique(data.map((row) => row.batch_id)));

    if (products.error) {
      throw mapPostgrestError(products.error);
    }

    if (batches.error) {
      throw mapPostgrestError(batches.error);
    }

    const productMap = new Map(products.data.map((row) => [row.id, row.name]));
    const batchMap = new Map(batches.data.map((row) => [row.id, row.batch_number]));

    return {
      items: data.map((row) => ({
        id: row.id,
        productId: row.product_id,
        productName: productMap.get(row.product_id) ?? row.product_id,
        batchId: row.batch_id,
        batchNumber: batchMap.get(row.batch_id) ?? row.batch_id,
        movementType: row.movement_type,
        movementDate: row.movement_date,
        quantityDelta: row.quantity_delta,
        sourceDocumentType: row.source_document_type,
        sourceDocumentReference: row.source_document_id,
        reason: row.reason,
        userId: row.created_by
      })),
      total: count ?? data.length
    };
  }

  async getInventoryReconciliationStatus(companyId: string): Promise<InventoryReconciliationStatus> {
    assertCompanyScope(companyId);

    const { data, error } = await this.db
      .from("stock_balance_reconciliation")
      .select("company_id, product_id, batch_id, balance_quantity, movement_quantity, quantity_delta")
      .eq("company_id", companyId)
      .neq("quantity_delta", 0)
      .order("product_id")
      .limit(100);

    if (error) {
      throw mapPostgrestError(error);
    }

    if (data.length === 0) {
      return { checkedAt: new Date().toISOString(), totalMismatches: 0, items: [] };
    }

    const products = await this.db.from("product_catalog").select(productProjection).eq("company_id", companyId).in("id", unique(data.map((row) => row.product_id)));
    const batches = await this.db.from("batches").select(batchProjection).eq("company_id", companyId).in("id", unique(data.map((row) => row.batch_id)));

    if (products.error) {
      throw mapPostgrestError(products.error);
    }

    if (batches.error) {
      throw mapPostgrestError(batches.error);
    }

    const productMap = new Map(products.data.map((row) => [row.id, row.name]));
    const batchMap = new Map(batches.data.map((row) => [row.id, row.batch_number]));

    return {
      checkedAt: new Date().toISOString(),
      totalMismatches: data.length,
      items: data.map((row: StockBalanceReconciliationRow) => ({
        productId: row.product_id,
        productName: productMap.get(row.product_id) ?? row.product_id,
        batchId: row.batch_id,
        batchNumber: batchMap.get(row.batch_id) ?? row.batch_id,
        cachedStock: row.balance_quantity,
        movementDerivedStock: row.movement_quantity,
        difference: row.quantity_delta
      }))
    };
  }

  async planFefoConsumption(request: { companyId: string; productId: string; quantity: number }): Promise<FefoSelectionRow[]> {
    assertCompanyScope(request.companyId);
    invariant(request.quantity > 0, "FEFO quantity must be greater than zero.");

    const { data, error } = await this.db.rpc("select_fefo_batches", {
      p_company_id: request.companyId,
      p_product_id: request.productId,
      p_required_quantity: request.quantity
    });

    if (error) {
      throw mapPostgrestError(error);
    }

    return data;
  }
}

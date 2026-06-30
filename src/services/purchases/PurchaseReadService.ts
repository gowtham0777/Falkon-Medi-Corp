import { assertCompanyScope } from "@/services/core/companyScope";
import { unwrap, unwrapList } from "@/services/core/query";
import type { AppSupabaseClient } from "@/services/supabase/client";
import type { PurchaseItemRow, PurchaseRow } from "@/services/supabase/database.types";
import type {
  FinancialYearOption,
  PurchaseDetailRecord,
  PurchaseItemDetail,
  PurchaseListFilters,
  PurchaseListRecord,
  PurchaseTaxBreakdownRecord
} from "@/services/purchases/types";

const purchaseProjection =
  "id, company_id, supplier_id, purchase_number, supplier_invoice_number, supplier_invoice_date, financial_year, posting_key, status, subtotal_amount, discount_amount, taxable_amount, cgst_amount, sgst_amount, igst_amount, round_off_amount, total_amount, posted_at, cancelled_at, cancellation_reason, created_by, created_at, updated_at";

interface SupplierLookup {
  id: string;
  name: string;
  gstin: string | null;
  state_code: string;
  address: string;
}

interface ProductLookup {
  id: string;
  name: string;
  manufacturer_name: string | null;
  hsn_code: string;
  gst_percent: number;
}

interface BatchLookup {
  id: string;
  batch_number: string;
  manufacturing_date: string | null;
  expiry_date: string;
}

interface BatchPriceLookup {
  batch_id: string;
  sale_rate: number;
  mrp: number;
}

interface TaxBreakdownRow {
  id: string;
  gst_rate_id: string;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  is_reversal: boolean;
}

function byId<T extends { id: string }>(rows: T[]): Map<string, T> {
  return new Map(rows.map((row) => [row.id, row]));
}

function mapPurchase(row: PurchaseRow, supplier: SupplierLookup | undefined, itemCount: number): PurchaseListRecord {
  return {
    id: row.id,
    purchaseNumber: row.purchase_number,
    supplierInvoiceNumber: row.supplier_invoice_number,
    supplierInvoiceDate: row.supplier_invoice_date,
    postingDate: row.posted_at,
    financialYear: row.financial_year,
    supplierId: row.supplier_id,
    supplierName: supplier?.name ?? "-",
    itemCount,
    taxableAmount: row.taxable_amount,
    cgstAmount: row.cgst_amount,
    sgstAmount: row.sgst_amount,
    igstAmount: row.igst_amount,
    totalAmount: row.total_amount,
    status: row.status,
    createdBy: row.created_by,
    createdAt: row.created_at
  };
}

export class PurchaseReadService {
  constructor(private readonly db: AppSupabaseClient) {}

  async listPurchases({ companyId, search, status, supplierId, fromDate, toDate, limit = 25, offset = 0 }: PurchaseListFilters) {
    assertCompanyScope(companyId);

    let query = this.db
      .from("purchases")
      .select(purchaseProjection, { count: "exact" })
      .eq("company_id", companyId)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (status) {
      query = query.eq("status", status);
    }

    if (supplierId) {
      query = query.eq("supplier_id", supplierId);
    }

    if (fromDate) {
      query = query.gte("supplier_invoice_date", fromDate);
    }

    if (toDate) {
      query = query.lte("supplier_invoice_date", toDate);
    }

    if (search?.trim()) {
      const supplierIds = await this.findSupplierIds(companyId, search);
      const term = `%${search.trim()}%`;
      query = supplierIds.length
        ? query.or(`supplier_invoice_number.ilike.${term},purchase_number.ilike.${term},supplier_id.in.(${supplierIds.join(",")})`)
        : query.or(`supplier_invoice_number.ilike.${term},purchase_number.ilike.${term}`);
    }

    const { data, error, count } = await query;

    if (error) {
      throw error;
    }

    const purchaseRows = data;
    const supplierMap = await this.loadSupplierMap(companyId, purchaseRows.map((purchase) => purchase.supplier_id));
    const itemCounts = await this.loadItemCounts(companyId, purchaseRows.map((purchase) => purchase.id));

    return {
      items: purchaseRows.map((purchase) => mapPurchase(purchase, supplierMap.get(purchase.supplier_id), itemCounts.get(purchase.id) ?? 0)),
      total: count
    };
  }

  async getPurchaseDetail(companyId: string, purchaseId: string): Promise<PurchaseDetailRecord> {
    assertCompanyScope(companyId);

    const [purchase, company] = await Promise.all([
      unwrap(this.db.from("purchases").select(purchaseProjection).eq("company_id", companyId).eq("id", purchaseId).single()),
      unwrap(this.db.from("companies").select("legal_name, trade_name").eq("id", companyId).single())
    ]);

    const supplierMap = await this.loadSupplierMap(companyId, [purchase.supplier_id]);
    const supplier = supplierMap.get(purchase.supplier_id);
    const items = await this.loadItemDetails(companyId, purchase.id);
    const taxBreakdowns = await this.loadTaxBreakdowns(companyId, purchase.id);

    return {
      ...mapPurchase(purchase, supplier, items.length),
      companyName: company.trade_name ?? company.legal_name,
      supplierGstin: supplier?.gstin ?? null,
      supplierStateCode: supplier?.state_code ?? "-",
      supplierAddress: supplier?.address ?? "-",
      subtotalAmount: purchase.subtotal_amount,
      discountAmount: purchase.discount_amount,
      roundOffAmount: purchase.round_off_amount,
      postedAt: purchase.posted_at,
      cancelledAt: purchase.cancelled_at,
      cancellationReason: purchase.cancellation_reason,
      items,
      taxBreakdowns
    };
  }

  async listFinancialYears(companyId: string): Promise<FinancialYearOption[]> {
    assertCompanyScope(companyId);

    const rows = await unwrapList(
      this.db
        .from("financial_years")
        .select("id, year_code, starts_on, ends_on, is_current, is_closed")
        .eq("company_id", companyId)
        .order("starts_on", { ascending: false })
    );

    return rows.map((row) => ({
      id: row.id,
      yearCode: row.year_code,
      startsOn: row.starts_on,
      endsOn: row.ends_on,
      isCurrent: row.is_current,
      isClosed: row.is_closed
    }));
  }

  async getCompanyStateCode(companyId: string): Promise<string> {
    assertCompanyScope(companyId);

    const row = await unwrap(this.db.from("companies").select("state_code").eq("id", companyId).single());
    return row.state_code;
  }

  private async findSupplierIds(companyId: string, search: string): Promise<string[]> {
    const term = `%${search.trim()}%`;
    const rows = await unwrapList(
      this.db.from("suppliers").select("id").eq("company_id", companyId).or(`name.ilike.${term},gstin.ilike.${term},code.ilike.${term}`)
    );

    return rows.map((row) => row.id);
  }

  private async loadSupplierMap(companyId: string, supplierIds: string[]): Promise<Map<string, SupplierLookup>> {
    const ids = [...new Set(supplierIds)].filter(Boolean);

    if (ids.length === 0) {
      return new Map();
    }

    const rows = await unwrapList(
      this.db.from("suppliers").select("id, name, gstin, state_code, address").eq("company_id", companyId).in("id", ids)
    );

    return byId(rows);
  }

  private async loadItemCounts(companyId: string, purchaseIds: string[]): Promise<Map<string, number>> {
    const ids = [...new Set(purchaseIds)].filter(Boolean);

    if (ids.length === 0) {
      return new Map();
    }

    const rows = await unwrapList(this.db.from("purchase_items").select("purchase_id").eq("company_id", companyId).in("purchase_id", ids));
    const counts = new Map<string, number>();

    rows.forEach((row) => {
      counts.set(row.purchase_id, (counts.get(row.purchase_id) ?? 0) + 1);
    });

    return counts;
  }

  private async loadItemDetails(companyId: string, purchaseId: string): Promise<PurchaseItemDetail[]> {
    const items = await unwrapList(
      this.db
        .from("purchase_items")
        .select("*")
        .eq("company_id", companyId)
        .eq("purchase_id", purchaseId)
        .order("line_number")
    );

    const productMap = byId(
      await unwrapList(
        this.db
          .from("product_catalog")
          .select("id, name, manufacturer_name, hsn_code, gst_percent")
          .eq("company_id", companyId)
          .in("id", [...new Set(items.map((item) => item.product_id))])
      )
    ) as Map<string, ProductLookup>;
    const batchMap = byId(
      await unwrapList(
        this.db
          .from("batches")
          .select("id, batch_number, manufacturing_date, expiry_date")
          .eq("company_id", companyId)
          .in("id", [...new Set(items.map((item) => item.batch_id))])
      )
    ) as Map<string, BatchLookup>;
    const priceRows = await unwrapList(
      this.db
        .from("batch_prices")
        .select("batch_id, sale_rate, mrp")
        .eq("company_id", companyId)
        .in("batch_id", [...new Set(items.map((item) => item.batch_id))])
        .is("effective_to", null)
    );
    const priceMap = new Map<string, BatchPriceLookup>(priceRows.map((row) => [row.batch_id, row]));

    return items.map((item: PurchaseItemRow) => {
      const product = productMap.get(item.product_id);
      const batch = batchMap.get(item.batch_id);
      const price = priceMap.get(item.batch_id);

      return {
        id: item.id,
        productId: item.product_id,
        productName: product?.name ?? "-",
        manufacturerName: product?.manufacturer_name ?? null,
        hsnCode: product?.hsn_code ?? "-",
        gstPercent: product?.gst_percent ?? 0,
        batchNumber: batch?.batch_number ?? "-",
        manufacturingDate: batch?.manufacturing_date ?? null,
        expiryDate: batch?.expiry_date ?? "-",
        quantity: item.quantity,
        freeQuantity: item.free_quantity,
        purchaseRate: item.purchase_rate,
        saleRate: price?.sale_rate ?? null,
        mrp: price?.mrp ?? null,
        discountAmount: item.discount_amount,
        taxableAmount: item.taxable_amount,
        cgstAmount: item.cgst_amount,
        sgstAmount: item.sgst_amount,
        igstAmount: item.igst_amount,
        totalAmount: item.total_amount
      };
    });
  }

  private async loadTaxBreakdowns(companyId: string, purchaseId: string): Promise<PurchaseTaxBreakdownRecord[]> {
    const rows = (await unwrapList(
      this.db
        .from("purchase_tax_breakdowns")
        .select("id, gst_rate_id, taxable_amount, cgst_amount, sgst_amount, igst_amount, is_reversal")
        .eq("company_id", companyId)
        .eq("purchase_id", purchaseId)
        .order("is_reversal")
    )) as TaxBreakdownRow[];
    const gstMap = byId(
      await unwrapList(
        this.db.from("gst_rates").select("id, rate_percent").eq("company_id", companyId).in("id", [...new Set(rows.map((row) => row.gst_rate_id))])
      )
    );

    return rows.map((row) => ({
      id: row.id,
      gstRateId: row.gst_rate_id,
      gstPercent: gstMap.get(row.gst_rate_id)?.rate_percent ?? 0,
      taxableAmount: row.taxable_amount,
      cgstAmount: row.cgst_amount,
      sgstAmount: row.sgst_amount,
      igstAmount: row.igst_amount,
      isReversal: row.is_reversal
    }));
  }
}

import { assertCompanyScope } from "@/services/core/companyScope";
import { unwrap, unwrapList, unwrapMaybe } from "@/services/core/query";
import { getExpiryStatus } from "@/services/inventory/expiry";
import type { AppSupabaseClient } from "@/services/supabase/client";
import { CustomerService } from "@/services/customers/CustomerService";
import { InventoryReadService } from "@/services/inventory/InventoryReadService";
import type {
  BillingCustomerSearchResult,
  BillingFinancialYearRecord,
  BillingInvoiceSettingsRecord,
  BillingProductSearchResult
} from "@/features/billing/types";
import { getBillingTaxMode } from "@/features/billing/types";
import type { ProductRecord } from "@/services/products/types";
import { ProductService } from "@/services/products/ProductService";
import type { CustomerRecord } from "@/services/customers/types";
import { buildSalesInvoicePreview, buildSalesLinePreview } from "@/services/sales/preview";
import { roundMoney, validateSalesLine } from "@/services/sales/validation";
import type {
  SalesInvoicePostingReceipt,
  SalesInvoicePostingReceiptAllocation,
  SalesInvoicePostingReceiptLine,
  SalesInvoicePostingTaxBreakdown,
  SalesInvoicePreview,
  SalesLinePreview,
  SalesPriceHistoryRecord,
  SalesBatchOption,
  SalesGstRateOption
} from "@/services/sales/types";
import type {
  BatchPriceRow,
  BatchRow,
  CompanyRow,
  CustomerRow,
  GstRateRow,
  ProductCatalogRow,
  SalesInvoiceItemRow,
  SalesInvoiceLineRow,
  SalesInvoiceTaxBreakdownRow,
  SalesInvoiceRow
} from "@/services/supabase/database.types";

interface InvoiceSettingsRow {
  id: string;
  company_id: string;
  document_type: "sales_invoice";
  default_prefix: string;
  default_padding: number;
  reset_frequency: "financial_year" | "never";
  is_active: boolean;
}

interface FinancialYearRow {
  id: string;
  year_code: string;
  starts_on: string;
  ends_on: string;
  is_current: boolean;
  is_closed: boolean;
}

export class SalesReadService {
  private readonly customerService: CustomerService;
  private readonly productService: ProductService;
  private readonly inventoryService: InventoryReadService;

  constructor(private readonly db: AppSupabaseClient) {
    this.customerService = new CustomerService(db);
    this.productService = new ProductService(db);
    this.inventoryService = new InventoryReadService(db);
  }

  async listBillableBatches(companyId: string, productId: string, invoiceDate: string): Promise<SalesBatchOption[]> {
    assertCompanyScope(companyId);

    const [inventoryRows, batchRows] = await Promise.all([
      unwrapList<{ batch_id: string; quantity_on_hand: number }>(
        this.db
          .from("current_inventory")
          .select("batch_id, quantity_on_hand")
          .eq("company_id", companyId)
          .eq("product_id", productId)
          .gt("quantity_on_hand", 0)
      ),
      unwrapList<Pick<BatchRow, "id" | "batch_number" | "expiry_date" | "status" | "product_id">>(
        this.db.from("batches").select("id, batch_number, expiry_date, status, product_id").eq("company_id", companyId).eq("product_id", productId)
      )
    ]);

    const batchMap = new Map(batchRows.map((batch) => [batch.id, batch]));
    const batchIds = inventoryRows.map((row) => row.batch_id);
    const priceRows = batchIds.length
      ? await unwrapList<BatchPriceRow>(
          this.db
            .from("batch_prices")
            .select("id, company_id, batch_id, purchase_rate, sale_rate, mrp, effective_from, effective_to, created_at, updated_at")
            .eq("company_id", companyId)
            .in("batch_id", batchIds)
        )
      : [];

    const start = `${invoiceDate}T00:00:00.000Z`;
    const end = new Date(start);
    end.setUTCDate(end.getUTCDate() + 1);
    const endIso = end.toISOString();

    return inventoryRows
      .map((row) => {
        const batch = batchMap.get(row.batch_id);
        const price =
          priceRows
            .filter(
              (candidate) =>
                candidate.batch_id === row.batch_id &&
                candidate.effective_from < endIso &&
                (candidate.effective_to === null || candidate.effective_to > start)
            )
            .sort((left, right) => right.effective_from.localeCompare(left.effective_from))[0] ?? null;

        if (batch?.status !== "active" || batch.expiry_date < invoiceDate || row.quantity_on_hand <= 0) {
          return null;
        }

        return {
          batchId: batch.id,
          batchNumber: batch.batch_number,
          expiryDate: batch.expiry_date,
          availableQuantity: row.quantity_on_hand,
          suggestedSaleRate: price?.sale_rate ?? null,
          mrp: price?.mrp ?? null
        } satisfies SalesBatchOption;
      })
      .filter((value): value is SalesBatchOption => value !== null)
      .sort((left, right) => left.expiryDate.localeCompare(right.expiryDate) || left.batchNumber.localeCompare(right.batchNumber));
  }

  async listActiveGstRates(companyId: string, invoiceDate: string): Promise<SalesGstRateOption[]> {
    assertCompanyScope(companyId);

    const rows = await unwrapList<Pick<GstRateRow, "id" | "name" | "rate_percent" | "cgst_percent" | "sgst_percent" | "igst_percent" | "effective_from" | "effective_to">>(
      this.db
        .from("gst_rates")
        .select("id, name, rate_percent, cgst_percent, sgst_percent, igst_percent, effective_from, effective_to")
        .eq("company_id", companyId)
        .eq("is_active", true)
    );

    return rows
      .filter((row) => row.effective_from <= invoiceDate && (row.effective_to === null || row.effective_to >= invoiceDate))
      .map((row) => ({
        id: row.id,
        name: row.name,
        ratePercent: row.rate_percent,
        cgstPercent: row.cgst_percent,
        sgstPercent: row.sgst_percent,
        igstPercent: row.igst_percent
      }))
      .sort((left, right) => left.ratePercent - right.ratePercent || left.name.localeCompare(right.name));
  }

  async listFinancialYears(companyId: string): Promise<BillingFinancialYearRecord[]> {
    assertCompanyScope(companyId);

    const rows = await unwrapList(
      this.db
        .from("financial_years")
        .select("id, year_code, starts_on, ends_on, is_current, is_closed")
        .eq("company_id", companyId)
        .order("starts_on", { ascending: false })
    );

    return rows.map((row: FinancialYearRow) => ({
      id: row.id,
      yearCode: row.year_code,
      startsOn: row.starts_on,
      endsOn: row.ends_on,
      isCurrent: row.is_current,
      isClosed: row.is_closed
    }));
  }

  async getInvoiceSettings(companyId: string): Promise<BillingInvoiceSettingsRecord | null> {
    assertCompanyScope(companyId);

    const { data, error } = await this.db
      .from("invoice_settings")
      .select("id, company_id, document_type, default_prefix, default_padding, reset_frequency, is_active")
      .eq("company_id", companyId)
      .eq("document_type", "sales_invoice")
      .eq("is_active", true)
      .maybeSingle();

    if (error) {
      throw error;
    }

    if (!data) {
      return null;
    }

    const row = data as InvoiceSettingsRow;
    return {
      id: row.id,
      companyId: row.company_id,
      documentType: row.document_type,
      defaultPrefix: row.default_prefix,
      defaultPadding: row.default_padding,
      resetFrequency: row.reset_frequency,
      isActive: row.is_active
    };
  }

  async searchCustomers(companyId: string, search: string, limit = 10): Promise<BillingCustomerSearchResult[]> {
    assertCompanyScope(companyId);

    const result = await this.customerService.listCustomers({
      companyId,
      search,
      status: "active",
      limit,
      offset: 0
    });

    return Promise.all(
      result.items.map(async (customer) => ({
        ...customer,
        outstandingBalance: await this.customerService.getCustomerBalance(companyId, customer.id)
      }))
    );
  }

  async getCustomerBillingSummary(companyId: string, customerId: string): Promise<BillingCustomerSearchResult> {
    assertCompanyScope(companyId);

    const [customer, outstandingBalance] = await Promise.all([
      this.customerService.getCustomer(companyId, customerId),
      this.customerService.getCustomerBalance(companyId, customerId)
    ]);

    return this.toBillingCustomer(customer, outstandingBalance);
  }

  async searchProducts(companyId: string, search: string, limit = 10): Promise<BillingProductSearchResult[]> {
    assertCompanyScope(companyId);

    const products = await this.productService.listProducts({
      companyId,
      search,
      status: "active",
      limit,
      offset: 0
    });
    const summary = await this.inventoryService.getProductStockSummary({
      companyId,
      search,
      limit,
      offset: 0
    });

    const summaryMap = new Map(summary.items.map((item) => [item.productId, item]));

    return Promise.all(
      products.items.map(async (product) => {
        const productSummary = summaryMap.get(product.id) ?? null;
        const fefoBatches = await this.inventoryService.listFefoBatches(companyId, product.id);
        const pricedBatch = fefoBatches.find((batch) => batch.sellingRate !== null && batch.mrp !== null) ?? null;
        const nearestExpiry = productSummary?.nearestExpiry ?? fefoBatches[0]?.expiryDate ?? null;
        const availableQuantity = productSummary?.totalQuantity ?? 0;

        return {
          ...product,
          availableQuantity,
          nearestExpiry,
          currentSaleRate: pricedBatch?.sellingRate ?? null,
          mrp: pricedBatch?.mrp ?? null,
          hasActivePrice: pricedBatch !== null,
          stockStatus: availableQuantity <= 0 ? "Out of stock" : availableQuantity <= 10 ? "Low stock" : "Available",
          nearExpiry: nearestExpiry ? getExpiryStatus(nearestExpiry, new Date().toISOString().slice(0, 10)).startsWith("Expiring") : false
        };
      })
    );
  }

  async getProductBillingSummary(companyId: string, productId: string): Promise<BillingProductSearchResult> {
    assertCompanyScope(companyId);

    const [product, productSearchResult] = await Promise.all([
      this.productService.getProduct(companyId, productId),
      this.searchProducts(companyId, "", 50)
    ]);
    const match = productSearchResult.find((item) => item.id === productId);

    if (match) {
      return match;
    }

    const fefoBatches = await this.inventoryService.listFefoBatches(companyId, product.id);
    const pricedBatch = fefoBatches.find((batch) => batch.sellingRate !== null && batch.mrp !== null) ?? null;
    return this.toBillingProduct(product, 0, fefoBatches[0]?.expiryDate ?? null, pricedBatch?.sellingRate ?? null, pricedBatch?.mrp ?? null);
  }

  async previewSalesLine(request: {
    companyId: string;
    customerId: string;
    productId: string;
    invoiceDate: string;
    quantity: number;
    discountAmount: number;
  }): Promise<SalesLinePreview> {
    assertCompanyScope(request.companyId);

    const [companyStateCode, customer, product] = await Promise.all([
      this.getCompanyStateCode(request.companyId),
      this.customerService.getCustomer(request.companyId, request.customerId),
      this.productService.getProduct(request.companyId, request.productId)
    ]);

    const taxMode = getBillingTaxMode(companyStateCode, customer.stateCode);
    const hasValidTaxMode = taxMode !== "unknown";
    const quantityPrecisionValid = Math.abs(Math.round(request.quantity * 1000) - request.quantity * 1000) < 0.000001;
    const discountPrecisionValid = Math.abs(Math.round(request.discountAmount * 100) - request.discountAmount * 100) < 0.000001;
    const fefoPreview = await this.inventoryService.previewFefoAllocation({
      companyId: request.companyId,
      productId: request.productId,
      quantity: request.quantity
    });

    const allocationRows = fefoPreview.rows;
    const batchPrices = await this.loadInvoiceDateBatchPrices(
      request.companyId,
      allocationRows.map((row) => row.batchId),
      request.invoiceDate
    );
    const gstRate = await this.getEffectiveGstRate(request.companyId, product.defaultGstRateId, request.invoiceDate);
    const customerHistory = await this.listCustomerProductPriceHistory(request.companyId, request.customerId, request.productId, 5);
    const generalHistory = await this.listGeneralProductPriceHistory(request.companyId, request.productId, 5);

    const previewAllocations = allocationRows.map((row) => {
      const price = batchPrices.get(row.batchId) ?? null;
      return {
        batchId: row.batchId,
        batchNumber: row.batchNumber,
        expiryDate: row.expiryDate,
        availableQuantity: row.availableQuantity,
        allocatedQuantity: row.allocatedQuantity,
        saleRate: price?.sale_rate ?? null,
        mrp: price?.mrp ?? null,
        priceEffectiveFrom: price?.effective_from ?? null,
        priceEffectiveTo: price?.effective_to ?? null,
        isPriceValid: price !== null
      };
    });

    const subtotal = previewAllocations.reduce((sum, row) => roundMoney(sum + row.allocatedQuantity * (row.saleRate ?? 0)), 0);
    const hasPrice = previewAllocations.every((row) => row.isPriceValid);
    const hasValidGst = gstRate !== null;
    const quantityValid = request.quantity > 0;
    const discountValid = request.discountAmount >= 0 && request.discountAmount <= subtotal;
    const fullAllocation = fefoPreview.remainingQuantity === 0 && fefoPreview.allocatedQuantity >= request.quantity;

    const blockingMessages = validateSalesLine({
      quantity: request.quantity,
      discountAmount: request.discountAmount,
      requestedQuantity: request.quantity,
      allocatedQuantity: fefoPreview.allocatedQuantity,
      remainingQuantity: fefoPreview.remainingQuantity,
      hasActivePrice: hasPrice,
      hasValidGst: hasValidGst && hasValidTaxMode,
      isQuantityValid: quantityValid,
      isQuantityPrecisionValid: quantityPrecisionValid,
      isDiscountValid: discountValid,
      isDiscountPrecisionValid: discountPrecisionValid
    });

    const lineStatus =
      !quantityValid || !quantityPrecisionValid
        ? "invalid_quantity"
        : !discountValid || !discountPrecisionValid
          ? "invalid_discount"
          : !hasPrice
            ? "missing_price"
              : !hasValidGst || !hasValidTaxMode
                ? "invalid_gst"
                : !fullAllocation
                  ? "insufficient_stock"
                  : "ready";

    return buildSalesLinePreview({
      lineStatus,
      blockingMessages,
      requestedQuantity: request.quantity,
      discountAmount: request.discountAmount,
      gstRateId: gstRate?.id ?? null,
      gstPercent: gstRate ? (taxMode === "intra-state" ? gstRate.cgst_percent + gstRate.sgst_percent : gstRate.igst_percent) : null,
      gstRate: gstRate
        ? {
            id: gstRate.id,
            cgstPercent: gstRate.cgst_percent,
            sgstPercent: gstRate.sgst_percent,
            igstPercent: gstRate.igst_percent
          }
        : null,
      gstStateMode: taxMode,
      invoiceDate: request.invoiceDate,
      allocations: previewAllocations,
      customerHistory,
      generalHistory
    });
  }

  async previewSalesInvoice(request: {
    companyId: string;
    customerId: string;
    invoiceDate: string;
    items: { productId: string; quantity: number; discountAmount: number; lineId: string }[];
  }): Promise<SalesInvoicePreview> {
    assertCompanyScope(request.companyId);

    const lineEntries = await Promise.all(
      request.items.map(async (item) => {
        const linePreview = await this.previewSalesLine({
          companyId: request.companyId,
          customerId: request.customerId,
          productId: item.productId,
          invoiceDate: request.invoiceDate,
          quantity: item.quantity,
          discountAmount: item.discountAmount
        });

        return [item.lineId, linePreview] as const;
      })
    );

    return buildSalesInvoicePreview(Object.fromEntries(lineEntries));
  }

  async getPostedInvoiceReceipt(companyId: string, invoiceId: string): Promise<SalesInvoicePostingReceipt> {
    assertCompanyScope(companyId);

    const invoice = await this.getInvoice(companyId, invoiceId);
    const [customer, lines, items, taxBreakdowns] = await Promise.all([
      this.customerService.getCustomer(companyId, invoice.customer_id),
      unwrapList<
        Pick<
          SalesInvoiceLineRow,
          | "id"
          | "sales_invoice_id"
          | "product_id"
          | "gst_rate_id"
          | "line_number"
          | "requested_quantity"
          | "fulfilled_quantity"
          | "gross_amount"
          | "discount_amount"
          | "taxable_amount"
          | "cgst_amount"
          | "sgst_amount"
          | "igst_amount"
          | "total_amount"
          | "description_snapshot"
          | "manufacturer_snapshot"
          | "hsn_snapshot"
          | "pack_snapshot"
          | "batch_number_snapshot"
          | "expiry_date_snapshot"
          | "sale_rate_snapshot"
          | "mrp_snapshot"
          | "gst_rate_percent_snapshot"
        >
      >(
        this.db
          .from("sales_invoice_lines")
          .select("id, sales_invoice_id, product_id, gst_rate_id, line_number, requested_quantity, fulfilled_quantity, gross_amount, discount_amount, taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount, description_snapshot, manufacturer_snapshot, hsn_snapshot, pack_snapshot, batch_number_snapshot, expiry_date_snapshot, sale_rate_snapshot, mrp_snapshot, gst_rate_percent_snapshot")
          .eq("company_id", companyId)
          .eq("sales_invoice_id", invoiceId)
          .order("line_number")
      ),
      unwrapList<
        Pick<
          SalesInvoiceItemRow,
          | "sales_invoice_id"
          | "sales_invoice_line_id"
          | "product_id"
          | "batch_id"
          | "gst_rate_id"
          | "line_number"
          | "quantity"
          | "sale_rate"
          | "mrp"
          | "discount_amount"
          | "taxable_amount"
          | "cgst_amount"
          | "sgst_amount"
          | "igst_amount"
          | "total_amount"
          | "description_snapshot"
          | "manufacturer_snapshot"
          | "hsn_snapshot"
          | "pack_snapshot"
          | "batch_number_snapshot"
          | "expiry_date_snapshot"
          | "gst_rate_percent_snapshot"
        >
      >(
        this.db
          .from("sales_invoice_items")
          .select("sales_invoice_id, sales_invoice_line_id, product_id, batch_id, gst_rate_id, line_number, quantity, sale_rate, mrp, discount_amount, taxable_amount, cgst_amount, sgst_amount, igst_amount, total_amount, description_snapshot, manufacturer_snapshot, hsn_snapshot, pack_snapshot, batch_number_snapshot, expiry_date_snapshot, gst_rate_percent_snapshot")
          .eq("company_id", companyId)
          .eq("sales_invoice_id", invoiceId)
          .order("line_number")
      ),
      unwrapList<SalesInvoiceTaxBreakdownRow>(
        this.db
          .from("sales_invoice_tax_breakdowns")
          .select("id, company_id, sales_invoice_id, gst_rate_id, taxable_amount, cgst_amount, sgst_amount, igst_amount, is_reversal, created_at, updated_at")
          .eq("company_id", companyId)
          .eq("sales_invoice_id", invoiceId)
          .eq("is_reversal", false)
          .order("gst_rate_id")
      )
    ]);

    const productIds = [...new Set([...lines.map((line) => line.product_id), ...items.map((item) => item.product_id)])];
    const batchIds = [...new Set(items.map((item) => item.batch_id))];
    const gstRateIds = [...new Set([...lines.map((line) => line.gst_rate_id), ...taxBreakdowns.map((row) => row.gst_rate_id)])];

    const [products, batches, gstRates] = await Promise.all([
      productIds.length
        ? unwrapList<Pick<ProductCatalogRow, "id" | "sku" | "name">>(
            this.db.from("product_catalog").select("id, sku, name").eq("company_id", companyId).in("id", productIds)
          )
        : Promise.resolve([] as Pick<ProductCatalogRow, "id" | "sku" | "name">[]),
      batchIds.length
        ? unwrapList<Pick<BatchRow, "id" | "batch_number" | "expiry_date">>(
            this.db.from("batches").select("id, batch_number, expiry_date").eq("company_id", companyId).in("id", batchIds)
          )
        : Promise.resolve([] as Pick<BatchRow, "id" | "batch_number" | "expiry_date">[]),
      gstRateIds.length
        ? unwrapList<Pick<GstRateRow, "id" | "name">>(this.db.from("gst_rates").select("id, name").eq("company_id", companyId).in("id", gstRateIds))
        : Promise.resolve([] as Pick<GstRateRow, "id" | "name">[])
    ]);

    const productMap = new Map(products.map((product) => [product.id, product]));
    const batchMap = new Map(batches.map((batch) => [batch.id, batch]));
    const gstRateMap = new Map(gstRates.map((rate) => [rate.id, rate]));

    const receiptLines: SalesInvoicePostingReceiptLine[] = lines.map((line) => {
      const lineItems = items.filter((item) => item.sales_invoice_line_id === line.id || item.line_number === line.line_number);
      const product = productMap.get(line.product_id);

      return {
        lineNumber: line.line_number,
        productId: line.product_id,
        productName: line.description_snapshot ?? product?.name ?? line.product_id,
        sku: product?.sku ?? line.product_id,
        requestedQuantity: line.requested_quantity,
        fulfilledQuantity: line.fulfilled_quantity,
        gstRateId: line.gst_rate_id,
        descriptionSnapshot: line.description_snapshot ?? product?.name ?? line.product_id,
        manufacturerSnapshot: line.manufacturer_snapshot ?? "",
        hsnSnapshot: line.hsn_snapshot ?? "",
        packSnapshot: line.pack_snapshot ?? "",
        batchNumberSnapshot: line.batch_number_snapshot ?? "",
        expiryDateSnapshot: line.expiry_date_snapshot ?? "",
        saleRateSnapshot: line.sale_rate_snapshot ?? 0,
        mrpSnapshot: line.mrp_snapshot ?? 0,
        gstRatePercentSnapshot: line.gst_rate_percent_snapshot,
        grossAmount: line.gross_amount,
        discountAmount: line.discount_amount,
        taxableAmount: line.taxable_amount,
        cgstAmount: line.cgst_amount,
        sgstAmount: line.sgst_amount,
        igstAmount: line.igst_amount,
        totalAmount: line.total_amount,
        allocations: lineItems.map((item) => {
          const batch = batchMap.get(item.batch_id);
          return {
            lineNumber: item.line_number,
            batchId: item.batch_id,
            batchNumber: item.batch_number_snapshot ?? batch?.batch_number ?? item.batch_id,
            expiryDate: item.expiry_date_snapshot ?? batch?.expiry_date ?? "",
            quantity: item.quantity,
            saleRate: item.sale_rate,
            mrp: item.mrp,
            discountAmount: item.discount_amount,
            taxableAmount: item.taxable_amount,
            cgstAmount: item.cgst_amount,
            sgstAmount: item.sgst_amount,
            igstAmount: item.igst_amount,
            totalAmount: item.total_amount
          } satisfies SalesInvoicePostingReceiptAllocation;
        })
      } satisfies SalesInvoicePostingReceiptLine;
    });

    const receiptTaxBreakdowns: SalesInvoicePostingTaxBreakdown[] = taxBreakdowns.map((row) => {
      const gstRate = gstRateMap.get(row.gst_rate_id);
      return {
        gstRateId: row.gst_rate_id,
        gstRateName: gstRate?.name ?? null,
        taxableAmount: row.taxable_amount,
        cgstAmount: row.cgst_amount,
        sgstAmount: row.sgst_amount,
        igstAmount: row.igst_amount
      };
    });

    return {
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoice_number,
      invoiceDate: invoice.invoice_date,
      financialYear: invoice.financial_year,
      status: invoice.status,
      customerName: invoice.customer_name_snapshot ?? customer.name,
      customerCode: invoice.customer_code_snapshot ?? customer.code,
      gstin: invoice.customer_gstin_snapshot ?? customer.gstin,
      stateCode: invoice.customer_state_code_snapshot ?? customer.stateCode,
      billingAddress: invoice.customer_billing_address_snapshot ?? customer.billingAddress,
      phone: invoice.customer_phone_snapshot ?? customer.phone,
      createdAt: invoice.created_at,
      postedAt: invoice.posted_at,
      cancelledAt: invoice.cancelled_at,
      cancellationReason: invoice.cancellation_reason,
      subtotalAmount: invoice.subtotal_amount,
      discountAmount: invoice.discount_amount,
      taxableAmount: invoice.taxable_amount,
      cgstAmount: invoice.cgst_amount,
      sgstAmount: invoice.sgst_amount,
      igstAmount: invoice.igst_amount,
      roundOffAmount: invoice.round_off_amount,
      totalAmount: invoice.total_amount,
      itemCount: receiptLines.length,
      totalQuantity: items.reduce((sum, item) => roundMoney(sum + item.quantity), 0),
      lines: receiptLines,
      taxBreakdowns: receiptTaxBreakdowns
    };
  }

  private async getInvoice(companyId: string, invoiceId: string): Promise<SalesInvoiceRow> {
    assertCompanyScope(companyId);

    return unwrap(this.db.from("sales_invoices").select("*").eq("company_id", companyId).eq("id", invoiceId).single());
  }

  private toBillingCustomer(customer: CustomerRecord, outstandingBalance: number): BillingCustomerSearchResult {
    return {
      ...customer,
      outstandingBalance
    };
  }

  private getInvoiceDateWindow(invoiceDate: string): { start: string; end: string } {
    const start = `${invoiceDate}T00:00:00.000Z`;
    const next = new Date(`${invoiceDate}T00:00:00.000Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    return { start, end: next.toISOString() };
  }

  private async getCompanyStateCode(companyId: string): Promise<string | null> {
    const row = await unwrapMaybe<Pick<CompanyRow, "state_code"> | null>(
      this.db.from("companies").select("state_code").eq("id", companyId).maybeSingle()
    );
    return row?.state_code ?? null;
  }

  private async loadInvoiceDateBatchPrices(
    companyId: string,
    batchIds: string[],
    invoiceDate: string
  ): Promise<Map<string, BatchPriceRow | null>> {
    if (batchIds.length === 0) {
      return new Map<string, BatchPriceRow | null>();
    }

    const { start, end } = this.getInvoiceDateWindow(invoiceDate);
    const rows = await unwrapList<BatchPriceRow>(
      this.db.from("batch_prices").select("id, company_id, batch_id, purchase_rate, sale_rate, mrp, effective_from, effective_to, created_at, updated_at").eq("company_id", companyId).in("batch_id", batchIds)
    );
    const prices = new Map<string, BatchPriceRow | null>();

    for (const batchId of batchIds) {
      const match =
        rows
          .filter(
            (row) =>
              row.batch_id === batchId &&
              row.effective_from < end &&
              (row.effective_to === null || row.effective_to >= start)
          )
          .sort((left, right) => right.effective_from.localeCompare(left.effective_from))[0] ?? null;
      prices.set(batchId, match);
    }

    return prices;
  }

  private async getEffectiveGstRate(
    companyId: string,
    gstRateId: string,
    invoiceDate: string
  ): Promise<Pick<GstRateRow, "id" | "cgst_percent" | "sgst_percent" | "igst_percent" | "effective_from" | "effective_to"> | null> {
    const data = await unwrapMaybe<Pick<GstRateRow, "id" | "cgst_percent" | "sgst_percent" | "igst_percent" | "effective_from" | "effective_to"> | null>(
      this.db.from("gst_rates").select("id, company_id, cgst_percent, sgst_percent, igst_percent, effective_from, effective_to, is_active").eq("company_id", companyId).eq("id", gstRateId).eq("is_active", true).maybeSingle()
    );

    if (!data) {
      return null;
    }

    const { start, end } = this.getInvoiceDateWindow(invoiceDate);
    return data.effective_from < end && (data.effective_to === null || data.effective_to >= start) ? data : null;
  }

  private async listCustomerProductPriceHistory(
    companyId: string,
    customerId: string,
    productId: string,
    limit: number
  ): Promise<SalesPriceHistoryRecord[]> {
    const product = await this.productService.getProduct(companyId, productId);
    const invoices = await unwrapList<Pick<SalesInvoiceRow, "id" | "customer_id" | "invoice_number" | "invoice_date">>(
      this.db
        .from("sales_invoices")
        .select("id, company_id, customer_id, invoice_number, invoice_date, financial_year, status")
        .eq("company_id", companyId)
        .eq("customer_id", customerId)
        .eq("status", "posted")
        .order("invoice_date", { ascending: false })
        .limit(25)
    );

    return this.mapSalesHistory(companyId, productId, product.name, invoices, limit);
  }

  private async listGeneralProductPriceHistory(
    companyId: string,
    productId: string,
    limit: number
  ): Promise<SalesPriceHistoryRecord[]> {
    const product = await this.productService.getProduct(companyId, productId);
    const invoices = await unwrapList<Pick<SalesInvoiceRow, "id" | "customer_id" | "invoice_number" | "invoice_date">>(
      this.db
        .from("sales_invoices")
        .select("id, company_id, customer_id, invoice_number, invoice_date, financial_year, status")
        .eq("company_id", companyId)
        .eq("status", "posted")
        .order("invoice_date", { ascending: false })
        .limit(25)
    );

    return this.mapSalesHistory(companyId, productId, product.name, invoices, limit);
  }

  private async mapSalesHistory(
    companyId: string,
    productId: string,
    productName: string,
    invoices: Pick<SalesInvoiceRow, "id" | "customer_id" | "invoice_number" | "invoice_date">[],
    limit: number
  ): Promise<SalesPriceHistoryRecord[]> {
    const invoiceIds = invoices.map((invoice) => invoice.id);
    if (invoiceIds.length === 0) {
      return [];
    }

    const items = await unwrapList<Pick<SalesInvoiceItemRow, "id" | "sales_invoice_id" | "product_id" | "batch_id" | "quantity" | "sale_rate" | "discount_amount" | "total_amount">>(
      this.db
        .from("sales_invoice_items")
        .select("id, company_id, sales_invoice_id, product_id, batch_id, quantity, sale_rate, discount_amount, total_amount, created_at")
        .eq("company_id", companyId)
        .eq("product_id", productId)
        .in("sales_invoice_id", invoiceIds)
        .order("created_at", { ascending: false })
    );

    if (items.length === 0) {
      return [];
    }

    const batchIds = [...new Set(items.map((item) => item.batch_id))];
    const batches = batchIds.length
      ? await unwrapList<Pick<BatchRow, "id" | "batch_number">>(this.db.from("batches").select("id, batch_number").eq("company_id", companyId).in("id", batchIds))
      : [];
    const customerIds = [...new Set(invoices.map((invoice) => invoice.customer_id))];
    const customers = customerIds.length
      ? await unwrapList<Pick<CustomerRow, "id" | "name">>(this.db.from("customers").select("id, name").eq("company_id", companyId).in("id", customerIds))
      : [];

    const invoiceMap = new Map(invoices.map((invoice) => [invoice.id, invoice]));
    const batchMap = new Map(batches.map((batch) => [batch.id, batch.batch_number]));
    const customerMap = new Map(customers.map((customer) => [customer.id, customer.name]));

    return items.slice(0, limit).map((item) => {
      const invoice = invoiceMap.get(item.sales_invoice_id);
      return {
        invoiceId: invoice?.id ?? item.sales_invoice_id,
        invoiceNumber: invoice?.invoice_number ?? "-",
        invoiceDate: invoice?.invoice_date ?? "",
        customerId: invoice?.customer_id ?? "",
        customerName: customerMap.get(invoice?.customer_id ?? "") ?? "",
        productId: item.product_id,
        productName,
        batchId: item.batch_id,
        batchNumber: batchMap.get(item.batch_id) ?? null,
        quantity: item.quantity,
        saleRate: item.sale_rate,
        discountAmount: item.discount_amount,
        totalAmount: item.total_amount
      };
    });
  }

  private toBillingProduct(
    product: ProductRecord,
    availableQuantity: number,
    nearestExpiry: string | null,
    currentSaleRate: number | null,
    mrp: number | null
  ): BillingProductSearchResult {
    const stockStatus = availableQuantity <= 0 ? "Out of stock" : availableQuantity <= 10 ? "Low stock" : "Available";

    return {
      ...product,
      availableQuantity,
      nearestExpiry,
      currentSaleRate,
      mrp,
      hasActivePrice: currentSaleRate !== null && mrp !== null,
      stockStatus,
      nearExpiry: nearestExpiry ? getExpiryStatus(nearestExpiry, new Date().toISOString().slice(0, 10)).startsWith("Expiring") : false
    };
  }
}

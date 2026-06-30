import { assertCompanyScope } from "@/services/core/companyScope";
import { unwrapList, unwrapMaybe } from "@/services/core/query";
import type { AppSupabaseClient } from "@/services/supabase/client";
import type {
  FinancialYearRow,
  GstRateRow,
  InvoiceStatus,
  SalesInvoiceItemRow,
  SalesInvoiceTaxBreakdownRow
} from "@/services/supabase/database.types";
import { SalesReadService } from "@/services/sales/SalesReadService";
import { buildMonthSummaries, normalizeTaxableAmount, sortInvoicesForRegister } from "@/features/sales-history/summary";
import type {
  SalesHistoryFinancialYearRecord,
  SalesHistoryInvoiceDetails,
  SalesHistoryInvoiceRecord,
  SalesHistoryInvoiceStatus,
  SalesHistoryMonthSummary,
  SalesHistoryTaxBreakdownRecord
} from "@/features/sales-history/types";

interface MonthlyInvoiceRow {
  id: string;
  invoice_number: string;
  invoice_date: string;
  customer_name_snapshot: string | null;
  customer_gstin_snapshot: string | null;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  round_off_amount: number;
  total_amount: number;
  status: InvoiceStatus;
  posted_at: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
}

interface RateMeta {
  gstRateLabel: string;
  gstRatePercent: number | null;
  cgstPercent: number | null;
  sgstPercent: number | null;
  igstPercent: number | null;
}

export class SalesHistoryService {
  private readonly salesReadService: SalesReadService;

  constructor(private readonly db: AppSupabaseClient) {
    this.salesReadService = new SalesReadService(db);
  }

  async listFinancialYears(companyId: string): Promise<SalesHistoryFinancialYearRecord[]> {
    assertCompanyScope(companyId);

    const rows = await unwrapList<Pick<FinancialYearRow, "id" | "year_code" | "starts_on" | "ends_on" | "is_current" | "is_closed">>(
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

  async getMonthSummaries({
    companyId,
    financialYear
  }: {
    companyId: string;
    financialYear: string;
  }): Promise<SalesHistoryMonthSummary[]> {
    assertCompanyScope(companyId);

    const financialYearRow = await this.getFinancialYear(companyId, financialYear);
    if (!financialYearRow) {
      return buildMonthSummaries(financialYear, []);
    }

    const rows = await this.loadMonthlyInvoiceRows(companyId, financialYearRow.year_code, financialYearRow.starts_on, financialYearRow.ends_on);
    return buildMonthSummaries(financialYearRow.year_code, rows);
  }

  async listMonthlyInvoices({
    companyId,
    financialYear,
    startDate,
    endDate,
    filters
  }: {
    companyId: string;
    financialYear: string;
    startDate: string;
    endDate: string;
    filters?: {
      invoiceNumber?: string;
      customerName?: string;
      customerGstin?: string;
      status?: "all" | SalesHistoryInvoiceStatus;
    };
  }): Promise<SalesHistoryInvoiceRecord[]> {
    assertCompanyScope(companyId);

    const rows = await this.loadMonthlyInvoiceRows(companyId, financialYear, startDate, endDate);
    const normalizedInvoiceNumber = filters?.invoiceNumber?.trim().toLowerCase() ?? "";
    const normalizedCustomerName = filters?.customerName?.trim().toLowerCase() ?? "";
    const normalizedCustomerGstin = filters?.customerGstin?.trim().toLowerCase() ?? "";
    const statusFilter = filters?.status ?? "all";

    return sortInvoicesForRegister(
      rows.filter((row) => {
        if (statusFilter !== "all" && row.status !== statusFilter) {
          return false;
        }

        if (normalizedInvoiceNumber && !row.invoiceNumber.toLowerCase().includes(normalizedInvoiceNumber)) {
          return false;
        }

        if (normalizedCustomerName && !row.customerName.toLowerCase().includes(normalizedCustomerName)) {
          return false;
        }

        if (normalizedCustomerGstin && !(row.customerGstin?.toLowerCase() ?? "").includes(normalizedCustomerGstin)) {
          return false;
        }

        return true;
      })
    );
  }

  async getMonthlyTaxBreakdown({
    companyId,
    financialYear,
    startDate,
    endDate
  }: {
    companyId: string;
    financialYear: string;
    startDate: string;
    endDate: string;
  }): Promise<SalesHistoryTaxBreakdownRecord[]> {
    assertCompanyScope(companyId);

    const invoiceRows = await this.loadMonthlyInvoiceRows(companyId, financialYear, startDate, endDate);
    if (invoiceRows.length === 0) {
      return [];
    }

    const invoiceIds = invoiceRows.map((row) => row.invoiceId);
    const [breakdownRows, itemRows] = await Promise.all([
      unwrapList<Pick<SalesInvoiceTaxBreakdownRow, "sales_invoice_id" | "gst_rate_id" | "taxable_amount" | "cgst_amount" | "sgst_amount" | "igst_amount">>(
        this.db
          .from("sales_invoice_tax_breakdowns")
          .select("sales_invoice_id, gst_rate_id, taxable_amount, cgst_amount, sgst_amount, igst_amount")
          .eq("company_id", companyId)
          .in("sales_invoice_id", invoiceIds)
          .eq("is_reversal", false)
      ),
      unwrapList<Pick<SalesInvoiceItemRow, "sales_invoice_id" | "gst_rate_id" | "gst_rate_percent_snapshot">>(
        this.db
          .from("sales_invoice_items")
          .select("sales_invoice_id, gst_rate_id, gst_rate_percent_snapshot")
          .eq("company_id", companyId)
          .in("sales_invoice_id", invoiceIds)
      )
    ]);

    const invoiceMap = new Map(invoiceRows.map((row) => [row.invoiceId, row]));
    const rateMetaMap = new Map<string, RateMeta>();

    if (breakdownRows.length > 0) {
      const gstRateIds = [...new Set(breakdownRows.map((row) => row.gst_rate_id))];
      const gstRates = gstRateIds.length
        ? await unwrapList<Pick<GstRateRow, "id" | "name" | "rate_percent" | "cgst_percent" | "sgst_percent" | "igst_percent">>(
            this.db
              .from("gst_rates")
              .select("id, name, rate_percent, cgst_percent, sgst_percent, igst_percent")
              .eq("company_id", companyId)
              .in("id", gstRateIds)
          )
        : [];

      for (const gstRate of gstRates) {
        rateMetaMap.set(gstRate.id, {
          gstRateLabel: `${String(gstRate.rate_percent)}%`,
          gstRatePercent: gstRate.rate_percent,
          cgstPercent: gstRate.cgst_percent,
          sgstPercent: gstRate.sgst_percent,
          igstPercent: gstRate.igst_percent
        });
      }
    }

    const itemPercentMap = new Map<string, number>();
    for (const item of itemRows) {
      if (item.gst_rate_percent_snapshot !== null && !itemPercentMap.has(item.gst_rate_id)) {
        itemPercentMap.set(item.gst_rate_id, item.gst_rate_percent_snapshot);
      }
    }

    return breakdownRows
      .map((row) => {
        const invoice = invoiceMap.get(row.sales_invoice_id);
        const rateMeta: RateMeta =
          rateMetaMap.get(row.gst_rate_id) ?? {
            gstRateLabel: itemPercentMap.has(row.gst_rate_id)
              ? `${String(itemPercentMap.get(row.gst_rate_id) ?? "")}%`
              : row.gst_rate_id,
            gstRatePercent: itemPercentMap.get(row.gst_rate_id) ?? null,
            cgstPercent: null,
            sgstPercent: null,
            igstPercent: null
          };

        return {
          invoiceId: row.sales_invoice_id,
          invoiceNumber: invoice?.invoiceNumber ?? "",
          invoiceDate: invoice?.invoiceDate ?? "",
          customerName: invoice?.customerName ?? "",
          customerGstin: invoice?.customerGstin ?? null,
          status: invoice?.status ?? "posted",
          gstRateId: row.gst_rate_id,
          gstRateLabel: rateMeta.gstRateLabel,
          gstRatePercent: rateMeta.gstRatePercent,
          cgstPercent: rateMeta.cgstPercent,
          sgstPercent: rateMeta.sgstPercent,
          igstPercent: rateMeta.igstPercent,
          taxableAmount: normalizeTaxableAmount(row.taxable_amount),
          cgstAmount: normalizeTaxableAmount(row.cgst_amount),
          sgstAmount: normalizeTaxableAmount(row.sgst_amount),
          igstAmount: normalizeTaxableAmount(row.igst_amount)
        } satisfies SalesHistoryTaxBreakdownRecord;
      })
      .sort((left, right) => left.invoiceDate.localeCompare(right.invoiceDate) || left.invoiceNumber.localeCompare(right.invoiceNumber));
  }

  async getInvoiceDetails(companyId: string, invoiceId: string): Promise<SalesHistoryInvoiceDetails> {
    assertCompanyScope(companyId);
    return this.salesReadService.getPostedInvoiceReceipt(companyId, invoiceId);
  }

  private async getFinancialYear(companyId: string, financialYear: string): Promise<FinancialYearRow | null> {
    return unwrapMaybe<FinancialYearRow | null>(
      this.db
        .from("financial_years")
        .select("id, company_id, year_code, starts_on, ends_on, is_current, is_closed, closed_at, created_at, updated_at")
        .eq("company_id", companyId)
        .eq("year_code", financialYear)
        .maybeSingle()
    );
  }

  private async loadMonthlyInvoiceRows(
    companyId: string,
    financialYear: string,
    startDate: string,
    endDate: string
  ): Promise<SalesHistoryInvoiceRecord[]> {
    const rows = await unwrapList<MonthlyInvoiceRow>(
      this.db
        .from("sales_invoices")
        .select("id, invoice_number, invoice_date, customer_name_snapshot, customer_gstin_snapshot, taxable_amount, cgst_amount, sgst_amount, igst_amount, round_off_amount, total_amount, status, posted_at, cancelled_at, cancellation_reason")
        .eq("company_id", companyId)
        .eq("financial_year", financialYear)
        .in("status", ["posted", "cancelled"])
        .gte("invoice_date", startDate)
        .lt("invoice_date", endDate)
        .order("invoice_date", { ascending: true })
        .order("invoice_number", { ascending: true })
    );

    return rows.map((row) => ({
      invoiceId: row.id,
      invoiceNumber: row.invoice_number,
      invoiceDate: row.invoice_date,
      customerName: row.customer_name_snapshot ?? "",
      customerGstin: row.customer_gstin_snapshot ?? null,
      taxableAmount: normalizeTaxableAmount(row.taxable_amount),
      cgstAmount: normalizeTaxableAmount(row.cgst_amount),
      sgstAmount: normalizeTaxableAmount(row.sgst_amount),
      igstAmount: normalizeTaxableAmount(row.igst_amount),
      roundOffAmount: normalizeTaxableAmount(row.round_off_amount),
      netAmount: normalizeTaxableAmount(row.total_amount),
      status: row.status as SalesHistoryInvoiceStatus,
      postedAt: row.posted_at,
      cancelledAt: row.cancelled_at,
      cancellationReason: row.cancellation_reason
    }));
  }
}

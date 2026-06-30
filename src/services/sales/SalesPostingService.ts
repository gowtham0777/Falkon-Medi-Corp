import { assertCompanyScope } from "@/services/core/companyScope";
import { ServiceError } from "@/services/core/errors";
import type { AppSupabaseClient } from "@/services/supabase/client";
import type { CreateSalesInvoiceRequest, CreateSalesInvoiceResult } from "@/services/sales/types";
import { mapSalesPostingError } from "@/services/sales/errorMapping";

export class SalesPostingService {
  constructor(private readonly db: AppSupabaseClient) {}

  async createSalesInvoice(request: CreateSalesInvoiceRequest): Promise<CreateSalesInvoiceResult> {
    assertCompanyScope(request.companyId);

    try {
      const { data, error } = await this.db.rpc("create_sales_invoice_transaction", {
        p_company_id: request.companyId,
        p_customer_id: request.customerId,
        p_invoice_date: request.invoiceDate,
        p_financial_year: request.financialYear,
        p_items: request.items.map((item) => ({
          product_id: item.productId,
          batch_id: item.batchId,
          quantity: item.quantity,
          sale_rate: item.saleRate,
          discount_amount: item.discountAmount ?? 0,
          gst_rate_id: item.gstRateId,
          description_snapshot: item.descriptionSnapshot,
          manufacturer_snapshot: item.manufacturerSnapshot,
          hsn_snapshot: item.hsnSnapshot,
          pack_snapshot: item.packSnapshot
        })),
        p_created_by: request.createdBy,
        p_posting_key: request.postingKey
      });

      if (error) {
        throw mapSalesPostingError(error);
      }

      if (!data) {
        throw new ServiceError("database_error", "The database did not return a sales invoice ID.");
      }

      return { invoiceId: data };
    } catch (error) {
      throw mapSalesPostingError(error);
    }
  }
}

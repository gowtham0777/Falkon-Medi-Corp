import { assertCompanyScope, type CompanyScopedRequest } from "@/services/core/companyScope";
import { invariant } from "@/services/core/errors";
import { unwrap } from "@/services/core/query";
import type { AppSupabaseClient } from "@/services/supabase/client";

export type NumberingDocumentType = "sales_invoice" | "purchase" | "sales_return" | "purchase_return" | "payment";

/**
 * Request to reserve the next sequential document number.
 */
export interface ReserveInvoiceNumberRequest extends CompanyScopedRequest {
  documentType: NumberingDocumentType;
  financialYear: string;
}

/**
 * InvoiceNumberService provides sequential numbering for financial documents.
 *
 * Invoice numbering is controlled per company + document type + financial year.
 * Numbers are sequential, prefixed, and zero-padded.
 *
 * Example: Company X, sales_invoice, FY 2024-25
 * - Prefix: "SI"
 * - Padding: 5 (default)
 * - Generated numbers: SI00001, SI00002, SI00003, ...
 *
 * Why separate from document creation?
 * Numbers must be reserved before creation (shown to user for entry/preview).
 * If the user cancels, the number is still "used" (gap in sequence).
 * This prevents number reuse and ensures sequences are always incrementing.
 */
export class InvoiceNumberService {
  constructor(private readonly db: AppSupabaseClient) {}

  /**
   * Reserve the next sequential number for a document type in a financial year.
   *
   * Processing:
   * 1. Find or create the invoice_number_sequences row
   * 2. Increment next_number
   * 3. Format as: prefix + zero-padded next_number
   * 4. Return the formatted number
   *
   * Error cases:
   * - Financial year format is invalid (must be "YYYY-YY")
   * - Sequence row creation fails (unlikely)
   *
   * Thread safety:
   * The RPC uses pg_advisory_xact_lock to prevent concurrent increments
   * from generating duplicate numbers. Safe for concurrent sales.
   */
  async reserveNextNumber({
    companyId,
    documentType,
    financialYear
  }: ReserveInvoiceNumberRequest): Promise<string> {
    assertCompanyScope(companyId);
    invariant(/^\d{4}-\d{2}$/.test(financialYear), "Financial year must be in format YYYY-YY (e.g., 2024-25).");
    invariant(["sales_invoice", "purchase", "sales_return", "purchase_return", "payment"].includes(documentType), `Invalid document type: ${documentType}`);

    return unwrap(
      this.db.rpc("next_document_number", {
        target_company_id: companyId,
        target_document_type: documentType,
        target_financial_year: financialYear
      })
    );
  }
}

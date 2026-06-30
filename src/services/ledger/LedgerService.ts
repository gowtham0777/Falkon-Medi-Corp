import { assertCompanyScope } from "@/services/core/companyScope";
import type { DateRange } from "@/services/core/types";
import { unwrapList } from "@/services/core/query";
import type { AppSupabaseClient } from "@/services/supabase/client";
import type { CustomerLedgerEntryRow, SupplierLedgerEntryRow } from "@/services/supabase/database.types";

/**
 * LedgerService provides read-only access to party ledgers.
 *
 * Ledgers are the financial audit trail for customers and suppliers.
 * Every invoice, purchase, and payment creates ledger entries:
 * - Sales invoices → customer debits
 * - Purchases → supplier credits
 * - Payments → both sides settle
 *
 * Ledgers are immutable—only append-only. Balance is derived by summing
 * all debits and credits from opening balance.
 */
export class LedgerService {
  constructor(private readonly db: AppSupabaseClient) {}

  /**
   * Get customer ledger entries within a date range.
   * Entries are ordered chronologically (oldest first).
   *
   * Balance calculation (from any date):
   * opening_balance + sum(debit_amount - credit_amount) of entries up to that date
   */
  async getCustomerLedger(
    companyId: string,
    customerId: string,
    range: DateRange = {}
  ): Promise<CustomerLedgerEntryRow[]> {
    assertCompanyScope(companyId);

    let query = this.db
      .from("customer_ledger_entries")
      .select("*")
      .eq("company_id", companyId)
      .eq("customer_id", customerId)
      .order("entry_date", { ascending: true });

    if (range.from) {
      query = query.gte("entry_date", range.from);
    }

    if (range.to) {
      query = query.lte("entry_date", range.to);
    }

    return unwrapList(query);
  }

  /**
   * Get supplier ledger entries within a date range.
   * Entries are ordered chronologically (oldest first).
   *
   * Balance calculation (from any date):
   * opening_balance + sum(debit_amount - credit_amount) of entries up to that date
   *
   * Note: Supplier balance logic is reversed from customers:
   * - Debit = we owe (supplier credits reduce our payable)
   * - Credit = they owe (purchases increase our payable)
   */
  async getSupplierLedger(
    companyId: string,
    supplierId: string,
    range: DateRange = {}
  ): Promise<SupplierLedgerEntryRow[]> {
    assertCompanyScope(companyId);

    let query = this.db
      .from("supplier_ledger_entries")
      .select("*")
      .eq("company_id", companyId)
      .eq("supplier_id", supplierId)
      .order("entry_date", { ascending: true });

    if (range.from) {
      query = query.gte("entry_date", range.from);
    }

    if (range.to) {
      query = query.lte("entry_date", range.to);
    }

    return unwrapList(query);
  }

  /**
   * Get all ledger entries for a customer, aggregated by type.
   * Useful for analytics: total sales, returns, payments, adjustments.
   */
  async getCustomerLedgerSummary(
    companyId: string,
    customerId: string,
    range: DateRange = {}
  ): Promise<Record<string, { debit: number; credit: number }>> {
    const entries = await this.getCustomerLedger(companyId, customerId, range);

    const summary: Record<string, { debit: number; credit: number }> = {};

    for (const entry of entries) {
      const entrySummary = (summary[entry.entry_type] ??= { debit: 0, credit: 0 });
      entrySummary.debit += entry.debit_amount;
      entrySummary.credit += entry.credit_amount;
    }

    return summary;
  }

  /**
   * Get all ledger entries for a supplier, aggregated by type.
   * Useful for analytics: total purchases, returns, payments, adjustments.
   */
  async getSupplierLedgerSummary(
    companyId: string,
    supplierId: string,
    range: DateRange = {}
  ): Promise<Record<string, { debit: number; credit: number }>> {
    const entries = await this.getSupplierLedger(companyId, supplierId, range);

    const summary: Record<string, { debit: number; credit: number }> = {};

    for (const entry of entries) {
      const entrySummary = (summary[entry.entry_type] ??= { debit: 0, credit: 0 });
      entrySummary.debit += entry.debit_amount;
      entrySummary.credit += entry.credit_amount;
    }

    return summary;
  }

  /**
   * Calculate customer balance as of a specific date.
   * Returns: opening_balance + sum(debit - credit) up to that date.
   */
  async getCustomerBalanceAsOf(companyId: string, customerId: string, asOfDate: string): Promise<number> {
    assertCompanyScope(companyId);

    // Fetch ledger up to the date
    const entries = await this.getCustomerLedger(companyId, customerId, { to: asOfDate });

    // We need opening balance—fetch from customer master
    const { data: customer } = await this.db.from("customers").select("opening_balance").eq("id", customerId).single();

    if (!customer) {
      throw new Error("Customer not found.");
    }

    const ledgerBalance = entries.reduce((sum, entry) => {
      return sum + (entry.debit_amount - entry.credit_amount);
    }, 0);

    return customer.opening_balance + ledgerBalance;
  }

  /**
   * Calculate supplier balance as of a specific date.
   * Returns: opening_balance + sum(debit - credit) up to that date.
   */
  async getSupplierBalanceAsOf(companyId: string, supplierId: string, asOfDate: string): Promise<number> {
    assertCompanyScope(companyId);

    // Fetch ledger up to the date
    const entries = await this.getSupplierLedger(companyId, supplierId, { to: asOfDate });

    // We need opening balance—fetch from supplier master
    const { data: supplier } = await this.db.from("suppliers").select("opening_balance").eq("id", supplierId).single();

    if (!supplier) {
      throw new Error("Supplier not found.");
    }

    const ledgerBalance = entries.reduce((sum, entry) => {
      return sum + (entry.debit_amount - entry.credit_amount);
    }, 0);

    return supplier.opening_balance + ledgerBalance;
  }
}

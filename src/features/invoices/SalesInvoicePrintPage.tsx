import { ArrowLeft, Printer } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";

import { useCompany } from "@/app/company/CompanyContext";
import { companyKeys, salesKeys } from "@/lib/queryKeys";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { CompanyService } from "@/services/company/CompanyService";
import { isServiceError } from "@/services/core/errors";
import { SalesReadService } from "@/services/sales/SalesReadService";
import { getSupabaseBrowserClient } from "@/services/supabase/client";
import { buildSalesInvoiceDocumentViewModel } from "@/features/invoices/invoiceViewModel";
import { SalesInvoiceDocument } from "@/features/invoices/SalesInvoiceDocument";
import "@/features/invoices/print.css";

function getSafeErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return "Unable to load invoice.";
}

export function SalesInvoicePrintPage() {
  const { invoiceId = "" } = useParams();
  const [searchParams] = useSearchParams();
  const { currentCompanyId } = useCompany();
  const hasAutoPrintedRef = useRef(false);

  const db = useMemo(() => getSupabaseBrowserClient(), []);
  const salesReadService = useMemo(() => new SalesReadService(db), [db]);
  const companyService = useMemo(() => new CompanyService(db), [db]);
  const autoPrint = searchParams.get("autoPrint") === "1";

  const invoiceQuery = useQuery({
    queryKey: salesKeys.invoice(currentCompanyId ?? "no-company", invoiceId || "no-invoice"),
    queryFn: () => salesReadService.getPostedInvoiceReceipt(currentCompanyId ?? "", invoiceId),
    enabled: Boolean(currentCompanyId && invoiceId),
    staleTime: 20_000
  });

  const companyQuery = useQuery({
    queryKey: companyKeys.detail(currentCompanyId ?? "no-company"),
    queryFn: () => companyService.getCompany(currentCompanyId ?? ""),
    enabled: Boolean(currentCompanyId),
    staleTime: 20_000
  });

  const invoiceViewModel = useMemo(() => {
    if (!companyQuery.data || !invoiceQuery.data) {
      return null;
    }

    return buildSalesInvoiceDocumentViewModel({
      company: companyQuery.data,
      receipt: invoiceQuery.data
    });
  }, [companyQuery.data, invoiceQuery.data]);

  useEffect(() => {
    if (!autoPrint || !invoiceViewModel || hasAutoPrintedRef.current) {
      return;
    }

    hasAutoPrintedRef.current = true;
    const timer = window.setTimeout(() => {
      window.print();
    }, 150);

    return () => {
      window.clearTimeout(timer);
    };
  }, [autoPrint, invoiceViewModel]);

  const error = invoiceQuery.error ?? companyQuery.error ?? null;
  const handleBack = () => {
    window.location.assign("/billing");
  };
  const handlePrint = () => {
    window.print();
  };

  if (!currentCompanyId) {
    return (
      <div className="invoice-print-shell min-h-screen bg-neutral-200 p-4">
        <EmptyState
          title="No company selected"
          description="Select a company before opening an invoice."
          action={
            <Button asChild>
              <Link to="/select-company">Select Company</Link>
            </Button>
          }
        />
      </div>
    );
  }

  if (invoiceQuery.isPending || companyQuery.isPending) {
    return (
      <div className="invoice-print-shell min-h-screen bg-neutral-200 p-4">
        <LoadingState label="Loading invoice" />
      </div>
    );
  }

  if (error) {
    const serviceError = isServiceError(error) ? error : null;
    const description =
      serviceError?.code === "not_found"
        ? "The invoice was not found for this company."
        : serviceError?.code === "forbidden"
          ? "You do not have access to this invoice."
          : getSafeErrorMessage(error);

    return (
      <div className="invoice-print-shell min-h-screen bg-neutral-200 p-4">
        <div className="no-print mx-auto mb-4 flex max-w-[210mm] items-center justify-between">
          <Button variant="secondary" onClick={handleBack}>
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back
          </Button>
        </div>
        <EmptyState title="Invoice unavailable" description={description} />
      </div>
    );
  }

  if (!invoiceViewModel) {
    return (
      <div className="invoice-print-shell min-h-screen bg-neutral-200 p-4">
        <EmptyState title="Invoice unavailable" description="The invoice could not be prepared for printing." />
      </div>
    );
  }

  return (
    <div className="invoice-print-shell min-h-screen bg-neutral-200 p-4">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] items-center justify-between gap-3">
        <Button variant="secondary" onClick={handleBack}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back
        </Button>
        <div className="flex items-center gap-3">
          <StatusBadge tone={invoiceViewModel.header.status === "cancelled" ? "danger" : "success"}>{invoiceViewModel.header.status}</StatusBadge>
          <Button
            variant="primary"
            onClick={handlePrint}
          >
            <Printer className="size-4" aria-hidden="true" />
            Print
          </Button>
        </div>
      </div>

      <SalesInvoiceDocument invoice={invoiceViewModel} />
    </div>
  );
}

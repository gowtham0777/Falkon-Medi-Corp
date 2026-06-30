import { LogOut } from "lucide-react";

import { useAuth } from "@/app/auth/AuthContext";
import { useCompany } from "@/app/company/CompanyContext";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";
import { cn } from "@/lib/utils";

export function SelectCompanyPage() {
  const { signOut } = useAuth();
  const { availableCompanies, companyError, isCompanyLoading, setCurrentCompany } = useCompany();

  return (
    <main className="min-h-screen bg-background px-6 py-8">
      <div className="mx-auto flex w-full max-w-3xl items-center justify-between">
        <div>
          <p className="text-sm font-semibold text-primary">Medical Distribution ERP</p>
          <h1 className="mt-2 text-2xl font-semibold text-foreground">Choose Company</h1>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            void signOut();
          }}
        >
          <LogOut className="size-4" aria-hidden="true" />
          Logout
        </Button>
      </div>

      <section className="mx-auto mt-8 w-full max-w-3xl">
        {isCompanyLoading ? (
          <div className="rounded-lg border border-border bg-card">
            <LoadingState label="Loading company access" />
          </div>
        ) : companyError || availableCompanies.length === 0 ? (
          <EmptyState title="Access configuration required" description={companyError ?? "No company membership is available."} />
        ) : (
          <div className="overflow-hidden rounded-lg border border-border bg-card shadow-soft">
            {availableCompanies.map((company) => (
              <button
                key={company.companyId}
                type="button"
                className={cn(
                  "erp-focus-ring grid w-full grid-cols-[1fr_auto] gap-4 border-b border-border px-5 py-4 text-left transition-colors last:border-b-0 hover:bg-muted",
                  company.isDefaultCompany && "bg-accent/50"
                )}
                onClick={() => {
                  void setCurrentCompany(company.companyId);
                }}
              >
                <span>
                  <span className="block text-sm font-semibold text-foreground">{company.tradeName ?? company.legalName}</span>
                  <span className="mt-1 block text-sm text-muted-foreground">{company.legalName}</span>
                  <span className="mt-2 block text-xs text-muted-foreground">
                    GSTIN {company.gstin} · State {company.stateCode}
                  </span>
                </span>
                <span className="self-center rounded-md bg-muted px-2.5 py-1 text-xs font-medium capitalize text-muted-foreground">
                  {company.role.replaceAll("_", " ")}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

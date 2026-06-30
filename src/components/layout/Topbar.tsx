import { LogOut, PanelLeftOpen, Search } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { useAuth } from "@/app/auth/AuthContext";
import { useCompany } from "@/app/company/CompanyContext";
import { Button } from "@/components/ui/Button";
import { SearchBox } from "@/components/ui/SearchBox";

interface TopbarProps {
  sidebarCollapsed: boolean;
  onExpandSidebar: () => void;
}

export function Topbar({ sidebarCollapsed, onExpandSidebar }: TopbarProps) {
  const navigate = useNavigate();
  const { appUser, signOut } = useAuth();
  const { availableCompanies, currentCompany, currentCompanyId, setCurrentCompany } = useCompany();

  return (
    <header className="sticky top-0 z-10 flex h-16 items-center justify-between border-b border-border bg-background/95 px-8">
      <div className="flex items-center gap-3">
        {sidebarCollapsed ? (
          <Button
            variant="ghost"
            size="icon"
            title="Show sidebar"
            aria-label="Show sidebar"
            onClick={onExpandSidebar}
          >
            <PanelLeftOpen className="size-4" aria-hidden="true" />
          </Button>
        ) : null}
        <div className="mr-4 min-w-52">
          <p className="truncate text-sm font-semibold text-foreground">
            {currentCompany?.tradeName ?? currentCompany?.legalName ?? "No company selected"}
          </p>
          {currentCompany ? <p className="text-xs text-muted-foreground">GSTIN {currentCompany.gstin}</p> : null}
        </div>
        <Search className="size-4 text-muted-foreground" aria-hidden="true" />
        <SearchBox placeholder="Search workspace" className="w-[360px]" />
      </div>
      <div className="flex items-center gap-3">
        {availableCompanies.length > 1 ? (
          <select
            className="erp-focus-ring h-9 rounded-md border border-border bg-card px-3 text-sm text-foreground"
            value={currentCompanyId ?? ""}
            aria-label="Switch company"
            onChange={(event) => {
              void setCurrentCompany(event.target.value);
              void navigate("/billing", { replace: true });
            }}
          >
            {availableCompanies.map((company) => (
              <option key={company.companyId} value={company.companyId}>
                {company.tradeName ?? company.legalName}
              </option>
            ))}
          </select>
        ) : null}
        <div className="max-w-48 text-right">
          <p className="truncate text-sm font-medium text-foreground">{appUser?.full_name ?? "User"}</p>
          <p className="truncate text-xs text-muted-foreground">{appUser?.email}</p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          title="Logout"
          aria-label="Logout"
          onClick={() => {
            void signOut();
          }}
        >
          <LogOut className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </header>
  );
}

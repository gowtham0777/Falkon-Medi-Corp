import type { PropsWithChildren, ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";

import { useAuth } from "@/app/auth/AuthContext";
import { useCompany } from "@/app/company/CompanyContext";
import {
  resolveCompanySelectionRoute,
  resolvePublicOnlyRoute,
  resolveRequireAuthRoute,
  resolveRequireCompanyRoute,
  resolveRootRoute,
  type RouteDecision
} from "@/app/routes/routeResolution";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadingState } from "@/components/ui/LoadingState";

function FullPageLoading({ label }: { label: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6">
      <LoadingState label={label} />
    </main>
  );
}

function renderDecision(decision: RouteDecision, children?: ReactNode) {
  if (decision.type === "loading") {
    return <FullPageLoading label={decision.label} />;
  }

  if (decision.type === "redirect") {
    return <Navigate to={decision.to} replace />;
  }

  if (decision.type === "access-error") {
    return <AccessConfigurationPage />;
  }

  return children;
}

export function AccessConfigurationPage() {
  const { signOut } = useAuth();
  const { companyError } = useCompany();

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-6">
      <div className="w-full max-w-xl">
        <EmptyState
          title="Access configuration required"
          description={companyError ?? "Your account does not have an active company membership."}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                void signOut();
              }}
            >
              Sign out
            </Button>
          }
        />
      </div>
    </main>
  );
}

export function PublicOnlyRoute({ children }: PropsWithChildren) {
  const { isAuthenticated, isInitializing } = useAuth();
  const { currentCompany, isCompanyLoading, companyError } = useCompany();

  return renderDecision(
    resolvePublicOnlyRoute({
      isAuthenticated,
      isInitializing,
      currentCompanySelected: Boolean(currentCompany),
      isCompanyLoading,
      hasCompanyError: Boolean(companyError)
    }),
    children
  );
}

export function RequireAuthRoute({ children }: PropsWithChildren) {
  const location = useLocation();
  const { isAuthenticated, isInitializing } = useAuth();
  const decision = resolveRequireAuthRoute({ isAuthenticated, isInitializing });

  if (decision.type === "redirect" && decision.to === "/login") {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return renderDecision(decision, children);
}

export function RequireCompanySelectionRoute({ children }: PropsWithChildren) {
  const location = useLocation();
  const { isAuthenticated, isInitializing } = useAuth();
  const { availableCompanies, currentCompany, isCompanyLoading, companyError } = useCompany();
  const decision = resolveCompanySelectionRoute({
    isAuthenticated,
    isInitializing,
    currentCompanySelected: Boolean(currentCompany),
    isCompanyLoading,
    hasCompanyError: Boolean(companyError),
    availableCompanyCount: availableCompanies.length
  });

  if (decision.type === "redirect" && decision.to === "/login") {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return renderDecision(decision, children);
}

export function RequireCompanyRoute({ children }: PropsWithChildren) {
  const location = useLocation();
  const { isAuthenticated, isInitializing } = useAuth();
  const { currentCompany, isCompanyLoading, companyError } = useCompany();
  const decision = resolveRequireCompanyRoute({
    isAuthenticated,
    isInitializing,
    currentCompanySelected: Boolean(currentCompany),
    isCompanyLoading,
    hasCompanyError: Boolean(companyError)
  });

  if (decision.type === "redirect" && decision.to === "/login") {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  return renderDecision(decision, children);
}

export function RootRoute() {
  const { isAuthenticated, isInitializing } = useAuth();
  const { currentCompany, isCompanyLoading, companyError } = useCompany();

  return renderDecision(
    resolveRootRoute({
      isAuthenticated,
      isInitializing,
      currentCompanySelected: Boolean(currentCompany),
      isCompanyLoading,
      hasCompanyError: Boolean(companyError)
    })
  );
}

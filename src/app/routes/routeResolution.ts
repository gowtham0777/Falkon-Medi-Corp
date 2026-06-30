export type RouteDecision =
  | {
      type: "render";
    }
  | {
      type: "loading";
      label: "Restoring session" | "Loading company access";
    }
  | {
      type: "access-error";
    }
  | {
      type: "redirect";
      to: "/billing" | "/login" | "/select-company";
    };

export interface AuthRouteState {
  isAuthenticated: boolean;
  isInitializing: boolean;
}

export interface CompanyRouteState extends AuthRouteState {
  currentCompanySelected: boolean;
  isCompanyLoading: boolean;
  hasCompanyError: boolean;
}

export interface CompanySelectionRouteState extends CompanyRouteState {
  availableCompanyCount: number;
}

export function resolvePublicOnlyRoute(state: CompanyRouteState): RouteDecision {
  if (state.isInitializing) {
    return { type: "loading", label: "Restoring session" };
  }

  if (!state.isAuthenticated) {
    return { type: "render" };
  }

  if (state.isCompanyLoading) {
    return { type: "loading", label: "Loading company access" };
  }

  if (state.hasCompanyError || !state.currentCompanySelected) {
    return { type: "redirect", to: "/select-company" };
  }

  return { type: "redirect", to: "/billing" };
}

export function resolveRequireAuthRoute(state: AuthRouteState): RouteDecision {
  if (state.isInitializing) {
    return { type: "loading", label: "Restoring session" };
  }

  if (!state.isAuthenticated) {
    return { type: "redirect", to: "/login" };
  }

  return { type: "render" };
}

export function resolveRequireCompanyRoute(state: CompanyRouteState): RouteDecision {
  if (state.isInitializing) {
    return { type: "loading", label: "Restoring session" };
  }

  if (!state.isAuthenticated) {
    return { type: "redirect", to: "/login" };
  }

  if (state.isCompanyLoading) {
    return { type: "loading", label: "Loading company access" };
  }

  if (state.hasCompanyError) {
    return { type: "access-error" };
  }

  if (!state.currentCompanySelected) {
    return { type: "redirect", to: "/select-company" };
  }

  return { type: "render" };
}

export function resolveCompanySelectionRoute(state: CompanySelectionRouteState): RouteDecision {
  if (state.isInitializing) {
    return { type: "loading", label: "Restoring session" };
  }

  if (!state.isAuthenticated) {
    return { type: "redirect", to: "/login" };
  }

  if (state.isCompanyLoading) {
    return { type: "loading", label: "Loading company access" };
  }

  if (state.hasCompanyError || state.availableCompanyCount === 0) {
    return { type: "access-error" };
  }

  if (state.currentCompanySelected || state.availableCompanyCount === 1) {
    return { type: "redirect", to: "/billing" };
  }

  return { type: "render" };
}

export function resolveRootRoute(state: CompanyRouteState): RouteDecision {
  const decision = resolveRequireCompanyRoute(state);

  if (decision.type === "render") {
    return { type: "redirect", to: "/billing" };
  }

  if (decision.type === "access-error") {
    return { type: "redirect", to: "/select-company" };
  }

  return decision;
}

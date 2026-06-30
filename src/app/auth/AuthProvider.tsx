import { useCallback, useEffect, useMemo, useRef, useState, type PropsWithChildren } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";

import { AuthContext } from "@/app/auth/AuthContext";
import {
  AUTH_INIT_TIMEOUT_MS,
  createSubscriptionCleanup,
  logDevelopmentDiagnostic,
  resolveAuthState,
  restoreSession,
  withTimeout
} from "@/app/auth/authBootstrap";
import { clearPersistedCompanyId } from "@/app/company/companyStorage";
import { envConfigError } from "@/config/env";
import {
  cancelAuthenticatedQueries,
  cancelCompanyScopedQueries,
  removeAuthenticatedQueries,
  removeCompanyScopedQueries
} from "@/lib/queryIsolation";
import { ServiceError } from "@/services/core/errors";
import { AppUserService } from "@/services/auth/AppUserService";
import { AuthService } from "@/services/auth/AuthService";
import { getSupabaseBrowserClient } from "@/services/supabase/client";
import type { AppUserRow } from "@/services/supabase/database.types";

function toUserFacingError(error: unknown): string {
  if (error instanceof ServiceError) {
    return error.message;
  }

  return "Something went wrong. Please try again.";
}

export function AuthProvider({ children }: PropsWithChildren) {
  const queryClient = useQueryClient();
  const authOperationIdRef = useRef(0);
  const isMountedRef = useRef(false);
  const [session, setSession] = useState<Session | null>(null);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [appUser, setAppUser] = useState<AppUserRow | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [authError, setAuthError] = useState<string | null>(envConfigError);

  const services = useMemo(() => {
    if (envConfigError) {
      return null;
    }

    const db = getSupabaseBrowserClient();

    return {
      auth: new AuthService(db),
      appUsers: new AppUserService(db)
    };
  }, []);

  const clearAuthState = useCallback(() => {
    setSession(null);
    setAuthUser(null);
    setAppUser(null);
  }, []);

  const applyResolvedAuthState = useCallback((resolvedState: Awaited<ReturnType<typeof resolveAuthState>>) => {
    if (!resolvedState) {
      clearAuthState();
      return;
    }

    setSession(resolvedState.session);
    setAuthUser(resolvedState.authUser);
    setAppUser(resolvedState.appUser);
  }, [clearAuthState]);

  const isActiveOperation = useCallback((operationId: number) => {
    return isMountedRef.current && operationId === authOperationIdRef.current;
  }, []);

  const resetUnauthenticatedState = useCallback(async () => {
    await cancelCompanyScopedQueries(queryClient);
    await cancelAuthenticatedQueries(queryClient);
    clearPersistedCompanyId();
    clearAuthState();
    removeCompanyScopedQueries(queryClient);
    removeAuthenticatedQueries(queryClient);
  }, [clearAuthState, queryClient]);

  const handleAuthFailure = useCallback(
    async (operationId: number, error: unknown, options?: { clearRemoteSession?: boolean }) => {
      if (!isActiveOperation(operationId)) {
        return;
      }

      logDevelopmentDiagnostic("auth", error);
      setAuthError(toUserFacingError(error));
      await resetUnauthenticatedState();

      if (options?.clearRemoteSession && services) {
        void withTimeout(
          services.auth.signOut(),
          AUTH_INIT_TIMEOUT_MS,
          "Timed out while clearing the stored authentication session."
        ).catch((signOutError: unknown) => {
          logDevelopmentDiagnostic("auth-signout", signOutError);
        });
      }
    },
    [isActiveOperation, resetUnauthenticatedState, services]
  );

  const loadAuthState = useCallback(
    async (nextSession: Session | null, operationId: number) => {
      if (!services) {
        if (isActiveOperation(operationId)) {
          clearAuthState();
        }
        return;
      }

      if (!isActiveOperation(operationId)) {
        return;
      }

      const resolvedState = await resolveAuthState(services, nextSession, AUTH_INIT_TIMEOUT_MS);

      if (!isActiveOperation(operationId)) {
        return;
      }

      setAuthError(null);
      applyResolvedAuthState(resolvedState);
    },
    [applyResolvedAuthState, clearAuthState, isActiveOperation, services]
  );

  const signOut = useCallback(async () => {
    authOperationIdRef.current += 1;
    await resetUnauthenticatedState();

    try {
      if (services) {
        await withTimeout(services.auth.signOut(), AUTH_INIT_TIMEOUT_MS, "Timed out while signing out.");
      }
    } finally {
      clearAuthState();
    }
  }, [clearAuthState, resetUnauthenticatedState, services]);

  const refreshCurrentUser = useCallback(async () => {
    const operationId = (authOperationIdRef.current += 1);

    if (!session) {
      clearAuthState();
      return;
    }

    await loadAuthState(session, operationId);
  }, [clearAuthState, loadAuthState, session]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (!services) {
        throw new ServiceError("configuration_error", authError ?? "Supabase environment is not configured.");
      }

      const operationId = (authOperationIdRef.current += 1);
      setAuthError(null);

      try {
        const nextSession = await withTimeout(
          services.auth.signInWithPassword(email, password),
          AUTH_INIT_TIMEOUT_MS,
          "Timed out while signing in."
        );
        await loadAuthState(nextSession, operationId);
      } catch (error) {
        if (isActiveOperation(operationId)) {
          await handleAuthFailure(operationId, error, { clearRemoteSession: true });
        }

        const message = toUserFacingError(error);
        throw new ServiceError("unauthorized", message, error);
      }
    },
    [authError, handleAuthFailure, isActiveOperation, loadAuthState, services]
  );

  useEffect(() => {
    isMountedRef.current = true;
    setIsInitializing(true);

    if (!services) {
      setIsInitializing(false);
      return () => {
        isMountedRef.current = false;
        authOperationIdRef.current += 1;
      };
    }

    const activeServices = services;
    const initializeOperationId = (authOperationIdRef.current += 1);

    async function initializeAuth() {
      try {
        const restoredSession = await restoreSession(activeServices.auth, AUTH_INIT_TIMEOUT_MS);

        if (isActiveOperation(initializeOperationId)) {
          await loadAuthState(restoredSession, initializeOperationId);
        }
      } catch (error) {
        if (isActiveOperation(initializeOperationId)) {
          await handleAuthFailure(initializeOperationId, error, { clearRemoteSession: true });
        }
      } finally {
        if (isMountedRef.current) {
          setIsInitializing(false);
        }
      }
    }

    void initializeAuth();

    const subscription = activeServices.auth.subscribeToAuthChanges(({ session: changedSession }) => {
      const authChangeOperationId = (authOperationIdRef.current += 1);

      void loadAuthState(changedSession, authChangeOperationId).catch((error: unknown) => {
        if (isActiveOperation(authChangeOperationId)) {
          void handleAuthFailure(authChangeOperationId, error, { clearRemoteSession: true });
        }
      });
    });
    const cleanupSubscription = createSubscriptionCleanup(subscription);

    return () => {
      isMountedRef.current = false;
      authOperationIdRef.current += 1;
      cleanupSubscription();
    };
  }, [handleAuthFailure, isActiveOperation, loadAuthState, services]);

  const value = useMemo(
    () => ({
      session,
      authUser,
      appUser,
      isAuthenticated: Boolean(session && authUser && appUser),
      isInitializing,
      authError,
      signIn,
      signOut,
      refreshCurrentUser
    }),
    [appUser, authError, authUser, isInitializing, refreshCurrentUser, session, signIn, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

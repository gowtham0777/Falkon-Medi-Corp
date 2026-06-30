import type { Session, Subscription, User } from "@supabase/supabase-js";

import { ServiceError } from "../../services/core/errors.js";
import type { AppUserRow } from "../../services/supabase/database.types.js";

export const AUTH_INIT_TIMEOUT_MS = 8000;

export interface AuthBootstrapAuthClient {
  getCurrentAuthUser: () => Promise<User | null>;
  getSession: () => Promise<Session | null>;
  subscribeToAuthChanges: (...args: never[]) => Subscription;
}

export interface AuthBootstrapAppUserClient {
  getByAuthUserId: (authUserId: string) => Promise<AppUserRow>;
}

export interface AuthBootstrapServices {
  auth: AuthBootstrapAuthClient;
  appUsers: AuthBootstrapAppUserClient;
}

export interface ResolvedAuthState {
  session: Session;
  authUser: User;
  appUser: AppUserRow;
}

export async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return await new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = globalThis.setTimeout(() => {
      if (settled) {
        return;
      }

      settled = true;
      reject(new ServiceError("database_error", message));
    }, timeoutMs);

    void promise.then(
      (value) => {
        if (settled) {
          return;
        }

        settled = true;
        globalThis.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        if (settled) {
          return;
        }

        settled = true;
        globalThis.clearTimeout(timer);
        reject(error);
      }
    );
  });
}

export async function resolveAuthState(
  services: AuthBootstrapServices,
  session: Session | null,
  timeoutMs = AUTH_INIT_TIMEOUT_MS
): Promise<ResolvedAuthState | null> {
  if (!session) {
    return null;
  }

  const authUser = await withTimeout(
    services.auth.getCurrentAuthUser(),
    timeoutMs,
    "Timed out while restoring the signed-in user."
  );

  if (!authUser) {
    throw new ServiceError("unauthorized", "Authentication session expired. Please sign in again.");
  }

  const appUser = await withTimeout(
    services.appUsers.getByAuthUserId(authUser.id),
    timeoutMs,
    "Timed out while loading the application user profile."
  );

  return {
    session,
    authUser,
    appUser
  };
}

export async function restoreSession(
  auth: Pick<AuthBootstrapAuthClient, "getSession">,
  timeoutMs = AUTH_INIT_TIMEOUT_MS
): Promise<Session | null> {
  return await withTimeout(auth.getSession(), timeoutMs, "Timed out while restoring the Supabase session.");
}

export function createSubscriptionCleanup(subscription: Subscription): () => void {
  let isCleanedUp = false;

  return () => {
    if (isCleanedUp) {
      return;
    }

    isCleanedUp = true;
    subscription.unsubscribe();
  };
}

function redactSensitiveText(value: string): string {
  return value
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [redacted]")
    .replace(/(access[_-]?token|refresh[_-]?token|authorization|password)\s*[:=]\s*['"]?[^'"\s]+/gi, "$1=[redacted]");
}

function toDiagnosticPayload(error: unknown): unknown {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: redactSensitiveText(error.message),
      cause: error.cause ? toDiagnosticPayload(error.cause) : undefined
    };
  }

  if (typeof error === "string") {
    return redactSensitiveText(error);
  }

  return error;
}

export function logDevelopmentDiagnostic(scope: string, error: unknown): void {
  const isDevelopmentEnvironment = Boolean((import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV);

  if (!isDevelopmentEnvironment) {
    return;
  }

  console.error(`[${scope}]`, toDiagnosticPayload(error));
}

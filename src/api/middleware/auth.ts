import { createClient, type User } from "@supabase/supabase-js";
import type { Request, Response, NextFunction } from "express";
import { requireActiveAppUser } from "../../services/auth/AppUserService.js";
import { ServiceError } from "../../services/core/errors.js";
import type { AppUserRow, Database } from "../../services/supabase/database.types.js";

/**
 * Extended Express Request with API context.
 * Added by middleware.
 */
export interface ApiRequest extends Request {
  /**
   * Active application user ID derived from a verified JWT.
   */
  userId?: string;

  /**
   * Supabase auth user ID derived from a verified JWT.
   */
  authUserId?: string;

  /**
   * Active application user resolved from app_users.
   */
  appUser?: AppUserRow;

  /**
   * Company ID for the current request.
   * Must be provided in query, body, or path.
   */
  companyId?: string;

  /**
   * Request ID for tracing.
   * Generated per request.
   */
  requestId?: string;

  /**
   * Deferred auth error from middleware verification.
   */
  authError?: ServiceError;
}

type RequestScopedSupabaseClient = ReturnType<typeof createRequestSupabaseClient>;

interface ApiAuthDependencies {
  createRequestClient: (accessToken: string) => RequestScopedSupabaseClient;
  getVerifiedUser: (client: RequestScopedSupabaseClient, accessToken: string) => Promise<User>;
  getAppUser: (client: RequestScopedSupabaseClient, authUserId: string) => Promise<AppUserRow>;
}

function readServerSupabaseEnv() {
  const supabaseUrl = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL ?? "";
  const supabaseKey =
    process.env.SUPABASE_PUBLISHABLE_KEY ??
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ??
    process.env.SUPABASE_ANON_KEY ??
    process.env.VITE_SUPABASE_ANON_KEY ??
    "";

  if (!supabaseUrl || !supabaseKey) {
    throw new ServiceError(
      "configuration_error",
      "Server Supabase auth verification requires SUPABASE_URL/VITE_SUPABASE_URL and a publishable or anon key."
    );
  }

  return { supabaseUrl, supabaseKey };
}

function createRequestSupabaseClient(accessToken: string) {
  const env = readServerSupabaseEnv();

  return createClient<Database, "public">(env.supabaseUrl, env.supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    }
  });
}

async function getVerifiedUserFromSupabase(client: RequestScopedSupabaseClient, accessToken: string): Promise<User> {
  const { data, error } = await client.auth.getUser(accessToken);

  if (error) {
    throw new ServiceError("unauthorized", "Invalid or expired Supabase bearer token.", error);
  }

  return data.user;
}

async function getActiveAppUserFromSupabase(
  client: RequestScopedSupabaseClient,
  authUserId: string
): Promise<AppUserRow> {
  const { data, error } = await client.from("app_users").select("*").eq("auth_user_id", authUserId).maybeSingle();

  if (error) {
    throw new ServiceError("database_error", error.message, error);
  }

  return requireActiveAppUser(data);
}

const defaultApiAuthDependencies: ApiAuthDependencies = {
  createRequestClient: createRequestSupabaseClient,
  getVerifiedUser: getVerifiedUserFromSupabase,
  getAppUser: getActiveAppUserFromSupabase
};

export function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) {
    return null;
  }

  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  if (!match) {
    return null;
  }

  const token = match[1]?.trim();
  return token === "" ? null : (token ?? null);
}

export async function resolveApiAuth(
  authHeader: string | undefined,
  dependencies: ApiAuthDependencies = defaultApiAuthDependencies
): Promise<{ authUserId: string; appUser: AppUserRow } | null> {
  const accessToken = extractBearerToken(authHeader);

  if (!accessToken) {
    return null;
  }

  const client = dependencies.createRequestClient(accessToken);
  const authUser = await dependencies.getVerifiedUser(client, accessToken);
  const appUser = await dependencies.getAppUser(client, authUser.id);

  return {
    authUserId: authUser.id,
    appUser
  };
}

/**
 * Auth middleware.
 * Validates a Supabase bearer JWT and resolves the active app_users row.
 *
 * Usage: app.use(authMiddleware)
 */
export function authMiddleware(req: ApiRequest, _res: Response, next: NextFunction): void {
  // Generate request ID for tracing
  req.requestId = req.get("x-request-id") ?? `req-${String(Date.now())}-${Math.random().toString(36).slice(2, 11)}`;

  void resolveApiAuth(req.get("authorization"))
    .then((result) => {
      if (result) {
        req.authUserId = result.authUserId;
        req.appUser = result.appUser;
        req.userId = result.appUser.id;
      }

      next();
    })
    .catch((error: unknown) => {
      req.authError =
        error instanceof ServiceError
          ? error
          : new ServiceError("unauthorized", "Invalid or expired Supabase bearer token.", error);
      next();
    });
}

/**
 * Company scope middleware.
 * Validates that company_id is provided and non-empty.
 * Extracts from query, body, or path parameters.
 *
 * Usage: app.use(companyScopeMiddleware)
 *
 * The company_id can be provided via:
 * - Query: ?companyId=xyz
 * - Body: { companyId: "xyz", ... }
 * - Path: /api/companies/:companyId/...
 */
export function companyScopeMiddleware(req: ApiRequest, _res: Response, next: NextFunction): void {
  // Check query param first
  const queryCompanyId = req.query.companyId;
  if (queryCompanyId && typeof queryCompanyId === "string") {
    req.companyId = queryCompanyId;
    next();
    return;
  }

  // Check body (POST/PUT)
  const requestBody: unknown = req.body;
  if (requestBody != null && typeof requestBody === "object" && "companyId" in requestBody) {
    const bodyCompanyId = requestBody.companyId;
    if (typeof bodyCompanyId === "string" && bodyCompanyId) {
      req.companyId = bodyCompanyId;
      next();
      return;
    }
  }

  // Check path params (e.g., /api/companies/:companyId/...)
  const pathCompanyId = req.params.companyId;
  if (typeof pathCompanyId === "string" && pathCompanyId) {
    req.companyId = pathCompanyId;
    next();
    return;
  }

  // Company ID is required for most operations
  // Some endpoints (e.g., list all accessible companies) may skip this
  // Pass through; route handlers will check if needed
  next();
}

/**
 * Require company scope.
 * Throws if company_id is not provided.
 * Use for endpoints that require company context.
 *
 * Usage: app.get("/api/customers", requireCompanyScope, customerController.list)
 */
export function requireCompanyScope(req: ApiRequest, _res: Response, next: NextFunction): void {
  if (!req.companyId || req.companyId.trim() === "") {
    throw new ServiceError("bad_request", "companyId is required. Provide via query (?companyId=xyz), body, or path.");
  }
  next();
}

/**
 * Require authentication.
 * Throws if user_id is not provided.
 * Use for endpoints that require auth.
 *
 * Usage: app.get("/api/me", requireAuth, userController.getMe)
 */
export function requireAuth(req: ApiRequest, _res: Response, next: NextFunction): void {
  if (req.authError) {
    throw req.authError;
  }

  if (!req.userId || req.userId.trim() === "" || !req.authUserId || !req.appUser) {
    throw new ServiceError("unauthorized", "Authentication required. Provide a valid Supabase bearer token.");
  }
  next();
}

import type { PostgrestError } from "@supabase/supabase-js";

/**
 * Specific error codes for service layer exceptions.
 * Used by frontends to handle errors gracefully:
 * - "bad_request": Invalid input (400)
 * - "not_found": Resource missing (404)
 * - "conflict": Duplicate key or state conflict (409)
 * - "insufficient_stock": FEFO consumption failed (422)
 * - "forbidden": RLS policy denied access (403)
 * - "database_error": Generic database failure (500)
 * - "unauthorized": Authentication required (401)
 */
export type ServiceErrorCode =
  | "bad_request"
  | "not_found"
  | "conflict"
  | "insufficient_stock"
  | "forbidden"
  | "database_error"
  | "unauthorized"
  | "configuration_error";

/**
 * ServiceError wraps Postgrest errors with semantic codes.
 *
 * Example:
 * ```
 * try {
 *   await service.createCustomer(request);
 * } catch (err) {
 *   if (err instanceof ServiceError && err.code === "conflict") {
 *     // Show "Customer code already exists"
 *   }
 * }
 * ```
 */
export class ServiceError extends Error {
  constructor(
    public readonly code: ServiceErrorCode,
    message: string,
    public override readonly cause?: unknown
  ) {
    super(message);
    this.name = "ServiceError";
    Object.setPrototypeOf(this, ServiceError.prototype);
  }
}

/**
 * Map Postgrest errors to ServiceError with semantic codes.
 * Recognizes database constraint violations, RLS denials, and application-specific errors.
 */
export function mapPostgrestError(error: PostgrestError): ServiceError {
  const message = error.message || "Database request failed";
  const lowerMessage = message.toLowerCase();

  // Application-specific error messages (raised by RPC functions)
  if (lowerMessage.includes("insufficient stock")) {
    return new ServiceError("insufficient_stock", message, error);
  }

  // Database constraint violations
  if (lowerMessage.includes("duplicate key") || error.code === "23505") {
    return new ServiceError("conflict", message, error);
  }

  // Foreign key violations
  if (error.code === "23503") {
    return new ServiceError("bad_request", `Referenced record not found: ${message}`, error);
  }

  // Check constraint violations
  if (error.code === "23514") {
    return new ServiceError("bad_request", `Constraint violation: ${message}`, error);
  }

  // RLS policy denied
  if (error.code === "42501") {
    return new ServiceError("forbidden", "You do not have permission to access this resource.", error);
  }

  // No rows returned (single query)
  if (error.code === "PGRST116") {
    return new ServiceError("not_found", "Requested record was not found.", error);
  }

  // Authentication required
  if (error.code === "42501" || message.includes("unauthorized")) {
    return new ServiceError("unauthorized", "Authentication required.", error);
  }

  // Generic database error
  return new ServiceError("database_error", message, error);
}

/**
 * Runtime assertion with ServiceError on failure.
 * Use for input validation and business logic checks.
 *
 * Example:
 * ```
 * invariant(quantity > 0, "Quantity must be positive.");
 * ```
 */
export function invariant(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new ServiceError("bad_request", message);
  }
}

/**
 * Type guard for ServiceError.
 * Useful in catch blocks to distinguish from other errors.
 */
export function isServiceError(error: unknown): error is ServiceError {
  return error instanceof ServiceError;
}

import type { PostgrestError } from "@supabase/supabase-js";

import { ServiceError, isServiceError, mapPostgrestError } from "../core/errors.js";

function isPostgrestError(error: unknown): error is PostgrestError {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    "message" in error &&
    typeof error.message === "string"
  );
}

function hasConstraint(error: PostgrestError, constraint: string): boolean {
  return error.code === "23505" && error.message.toLowerCase().includes(constraint.toLowerCase());
}

export function normalizeMasterDataError(
  error: unknown,
  messages: {
    duplicate?: string;
    duplicateCode?: string;
    invalidReference?: string;
    overlap?: string;
    immutable?: string;
  } = {}
): ServiceError {
  if (isServiceError(error)) {
    return error;
  }

  if (!isPostgrestError(error)) {
    return new ServiceError("database_error", "The request could not be completed.", error);
  }

  const postgrestError = error;

  if (messages.duplicateCode && hasConstraint(postgrestError, "code")) {
    return new ServiceError("conflict", messages.duplicateCode, error);
  }

  if (messages.duplicate && postgrestError.code === "23505") {
    return new ServiceError("conflict", messages.duplicate, error);
  }

  if (messages.invalidReference && postgrestError.code === "23503") {
    return new ServiceError("bad_request", messages.invalidReference, error);
  }

  if (messages.overlap && postgrestError.code === "23P01") {
    return new ServiceError("conflict", messages.overlap, error);
  }

  if (messages.immutable && postgrestError.message.toLowerCase().includes("immutable")) {
    return new ServiceError("conflict", messages.immutable, error);
  }

  return mapPostgrestError(postgrestError);
}

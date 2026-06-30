import type { PostgrestResponse, PostgrestSingleResponse } from "@supabase/supabase-js";

import { mapPostgrestError, ServiceError } from "./errors.js";

/**
 * Unwrap a Postgrest single response, throwing on error or null.
 * Use for queries that must return exactly one row (e.g., .single()).
 *
 * Example:
 * ```
 * const customer = await unwrap(db.from("customers").select("*").eq("id", id).single());
 * ```
 */
export async function unwrap<TData>(request: PromiseLike<PostgrestSingleResponse<TData>>): Promise<TData> {
  const { data, error } = await request;

  if (error) {
    throw mapPostgrestError(error);
  }

  if (data === null) {
    throw new ServiceError("not_found", "Requested record was not found.");
  }

  return data;
}

/**
 * Unwrap a Postgrest single response, returning null on not-found.
 * Use for optional records (e.g., find by unique index, which may not exist).
 *
 * Example:
 * ```
 * const batch = await unwrapMaybe(db.from("batches").select("*").eq("id", id).single());
 * if (batch) {
 *   // process batch
 * }
 * ```
 */
export async function unwrapMaybe<TData>(request: PromiseLike<PostgrestSingleResponse<TData>>): Promise<TData | null> {
  const { data, error } = await request;

  if (error) {
    throw mapPostgrestError(error);
  }

  return data;
}

/**
 * Unwrap a Postgrest list response, throwing on error.
 * Returns empty array if no rows match (no null check).
 *
 * Example:
 * ```
 * const items = await unwrapList(db.from("items").select("*").eq("status", "active"));
 * ```
 */
export async function unwrapList<TData>(request: PromiseLike<PostgrestResponse<TData>>): Promise<TData[]> {
  const { data, error } = await request;

  if (error) {
    throw mapPostgrestError(error);
  }

  return data;
}

/**
 * Check if a query succeeded without unwrapping the result.
 * Useful for non-critical operations or side effects.
 */
export async function checkSuccess<TData>(request: PromiseLike<PostgrestResponse<TData>>): Promise<boolean> {
  const { error } = await request;
  return !error;
}

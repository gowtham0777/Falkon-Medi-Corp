import type { QueryClient } from "@tanstack/react-query";

import { isCompanyScopedQueryKey } from "./queryKeys.js";

function isAuthenticatedQueryKey(queryKey: readonly unknown[]): boolean {
  const [scope] = queryKey;
  return scope === "auth" || scope === "companies";
}

export async function cancelCompanyScopedQueries(queryClient: QueryClient): Promise<void> {
  await queryClient.cancelQueries({
    predicate: (query) => isCompanyScopedQueryKey(query.queryKey)
  });
}

export async function cancelAuthenticatedQueries(queryClient: QueryClient): Promise<void> {
  await queryClient.cancelQueries({
    predicate: (query) => isAuthenticatedQueryKey(query.queryKey)
  });
}

export function removeCompanyScopedQueries(queryClient: QueryClient): void {
  queryClient.removeQueries({
    predicate: (query) => isCompanyScopedQueryKey(query.queryKey)
  });
}

export function removeAuthenticatedQueries(queryClient: QueryClient): void {
  queryClient.removeQueries({
    predicate: (query) => isAuthenticatedQueryKey(query.queryKey)
  });
}

export async function cancelAndRemoveCompanyScopedQueries(queryClient: QueryClient): Promise<void> {
  await cancelCompanyScopedQueries(queryClient);
  removeCompanyScopedQueries(queryClient);
}

export async function cancelAndRemoveAuthenticatedQueries(queryClient: QueryClient): Promise<void> {
  await cancelAuthenticatedQueries(queryClient);
  removeAuthenticatedQueries(queryClient);
}

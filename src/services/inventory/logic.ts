import type { BatchStatus } from "../supabase/database.types.js";
import type { FefoBatchRecord, FefoPreviewResult, StockStatus } from "./types.js";

export interface FefoCandidate {
  batchId: string;
  batchNumber: string;
  expiryDate: string;
  quantityOnHand: number;
  status: BatchStatus;
}

export interface RankedFefoCandidate extends FefoCandidate {
  rank: number;
  recommended: boolean;
}

export function rankFefoCandidates(candidates: FefoCandidate[], today: string): RankedFefoCandidate[] {
  return candidates
    .filter((candidate) => candidate.quantityOnHand > 0)
    .filter((candidate) => candidate.expiryDate >= today)
    .filter((candidate) => candidate.status === "active")
    .sort((left, right) => left.expiryDate.localeCompare(right.expiryDate) || left.batchNumber.localeCompare(right.batchNumber))
    .map((candidate, index) => ({
      ...candidate,
      rank: index + 1,
      recommended: index === 0
    }));
}

export function formatMovementQuantity(value: number): string {
  return `${value > 0 ? "+" : ""}${String(value)}`;
}

export function getStockStatus(quantityOnHand: number, lowStockThreshold = 10): StockStatus {
  if (quantityOnHand <= 0) {
    return "Out of stock";
  }

  return quantityOnHand <= lowStockThreshold ? "Low stock" : "Available";
}

export function buildFefoPreviewFromAvailableBatches(
  batches: FefoBatchRecord[],
  requestedQuantity: number
): FefoPreviewResult {
  let remainingQuantity = requestedQuantity;

  const rows = batches
    .map((batch) => {
      const allocatedQuantity = Math.min(batch.availableQuantity, Math.max(remainingQuantity, 0));
      remainingQuantity -= allocatedQuantity;
      return { ...batch, allocatedQuantity };
    })
    .filter((batch) => batch.allocatedQuantity > 0);

  return {
    requestedQuantity,
    allocatedQuantity: requestedQuantity - Math.max(remainingQuantity, 0),
    remainingQuantity: Math.max(remainingQuantity, 0),
    rows
  };
}

export function exposesInventoryWriteAction(labels: string[]): boolean {
  const writeWords = ["add", "edit", "delete", "adjust stock", "save", "create", "update"];
  return labels.some((label) => writeWords.some((word) => label.trim().toLowerCase().includes(word)));
}

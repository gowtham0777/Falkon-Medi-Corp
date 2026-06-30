import type { ProductFormValues } from "./schema.js";
import { ServiceError } from "../../services/core/errors.js";

export type ProductReferenceField = "manufacturerId" | "categoryId";

export interface QuickCreateInput {
  name: string;
  code?: string;
}

export function isReferenceListEmpty(isLoading: boolean, itemCount: number): boolean {
  return !isLoading && itemCount === 0;
}

export function buildQuickCreatePayload(input: QuickCreateInput, companyId?: string) {
  return {
    companyId,
    name: input.name.trim(),
    code: input.code?.trim() ? input.code.trim() : null
  };
}

export function applyQuickCreatedReference(
  values: ProductFormValues,
  field: ProductReferenceField,
  createdId: string
): ProductFormValues {
  return {
    ...values,
    [field]: createdId
  };
}

export function duplicateQuickCreateMessage(kind: "manufacturer" | "category", error: unknown): string {
  if (error instanceof ServiceError) {
    return error.message;
  }

  return kind === "manufacturer"
    ? "A manufacturer with this name already exists for the current company."
    : "A category with this name already exists for the current company.";
}

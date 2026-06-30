import { ServiceError } from "@/services/core/errors";

function extractMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message.trim();
  }

  if (typeof error === "object" && error !== null) {
    const record = error as { message?: unknown; details?: unknown; hint?: unknown; cause?: unknown };
    if (typeof record.message === "string" && record.message.trim()) {
      return record.message.trim();
    }
    if (typeof record.details === "string" && record.details.trim()) {
      return record.details.trim();
    }
    if (typeof record.hint === "string" && record.hint.trim()) {
      return record.hint.trim();
    }
    if (record.cause) {
      return extractMessage(record.cause);
    }
  }

  return "";
}
function lowerMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message.toLowerCase();
  }

  return String(error).toLowerCase();
}

export function mapSalesPostingError(error: unknown): ServiceError {
  if (error instanceof ServiceError) {
    return error;
  }

  const message = lowerMessage(error);

  if (message.includes("insufficient stock")) {
    return new ServiceError("insufficient_stock", "Insufficient stock is available for one or more invoice lines.", error);
  }

  if (message.includes("selected batch") && message.includes("another company")) {
    return new ServiceError("bad_request", "The selected batch does not belong to the active company.", error);
  }

  if (message.includes("selected batch") && message.includes("selected product")) {
    return new ServiceError("bad_request", "The selected batch does not belong to the selected product.", error);
  }

  if (message.includes("selected batch") && message.includes("expired")) {
    return new ServiceError("bad_request", "The selected batch is expired for the invoice date.", error);
  }

  if (message.includes("selected batch") && message.includes("inactive")) {
    return new ServiceError("bad_request", "The selected batch is inactive and cannot be billed.", error);
  }

  if (message.includes("no active batch price") || message.includes("no valid price")) {
    return new ServiceError("bad_request", "No valid price is available for one or more invoice lines.", error);
  }

  if (message.includes("customer") && message.includes("inactive")) {
    return new ServiceError("bad_request", "The selected customer is invalid or inactive.", error);
  }

  if (message.includes("product") && message.includes("invalid")) {
    return new ServiceError("bad_request", "The selected product is invalid.", error);
  }

  if (message.includes("gst rate is required")) {
    return new ServiceError("bad_request", "Select a GST rate for each invoice line.", error);
  }

  if (message.includes("selected gst rate") && message.includes("another company")) {
    return new ServiceError("bad_request", "The selected GST rate does not belong to the active company.", error);
  }

  if (message.includes("selected gst rate") && message.includes("inactive")) {
    return new ServiceError("bad_request", "The selected GST rate is inactive.", error);
  }

  if (message.includes("selected gst rate") && message.includes("not effective")) {
    return new ServiceError("bad_request", "The selected GST rate is invalid for the invoice date.", error);
  }

  if (message.includes("batch selection is required")) {
    return new ServiceError("bad_request", "Select a batch for each invoice line.", error);
  }

  if (message.includes("sale rate is required")) {
    return new ServiceError("bad_request", "Enter a sale rate for each invoice line.", error);
  }

  if (message.includes("sale rate must be zero or greater")) {
    return new ServiceError("bad_request", "Sale rate must be zero or greater.", error);
  }

  if (message.includes("3 decimal places")) {
    return new ServiceError("bad_request", "Quantity must support up to 3 decimal places.", error);
  }

  if (message.includes("financial year") && message.includes("closed")) {
    return new ServiceError("bad_request", "The selected financial year is closed.", error);
  }

  if (message.includes("outside the selected financial year")) {
    return new ServiceError("bad_request", "Invoice date must be within the selected financial year.", error);
  }

  if (message.includes("posting key")) {
    return new ServiceError("bad_request", "Posting key is invalid or missing.", error);
  }

  if (message.includes("permission denied") || message.includes("forbidden")) {
    return new ServiceError("forbidden", "You do not have permission to post sales invoices.", error);
  }

  if (message.includes("duplicate") || message.includes("conflict")) {
    return new ServiceError("conflict", "A conflicting invoice posting was detected.", error);
  }

  void extractMessage(error);
  return new ServiceError("database_error", "Unable to complete invoice posting.", error);
}

export function getSalesPostingErrorMessage(error: unknown): string {
  return mapSalesPostingError(error).message;
}



import type { Request, Response, NextFunction } from "express";
import { ServiceError, type ServiceErrorCode } from "../../services/core/errors.js";

/**
 * HTTP status mapping for service errors.
 * Maps ServiceError codes to HTTP status codes and messages.
 */
const HTTP_STATUS_MAP: Record<ServiceErrorCode, { status: number; message: string }> = {
  bad_request: { status: 400, message: "Invalid request" },
  not_found: { status: 404, message: "Resource not found" },
  conflict: { status: 409, message: "Conflict (duplicate key or state conflict)" },
  insufficient_stock: { status: 422, message: "Insufficient stock for operation" },
  forbidden: { status: 403, message: "Access denied" },
  unauthorized: { status: 401, message: "Unauthorized" },
  configuration_error: { status: 500, message: "Application configuration error" },
  database_error: { status: 500, message: "Database error" }
};

/**
 * API error response shape.
 * Consistent error format across all endpoints.
 */
export interface ApiErrorResponse {
  error: {
    code: ServiceErrorCode;
    message: string;
    details?: string;
    timestamp: string;
    requestId?: string;
  };
}

/**
 * API success response shape.
 * Consistent success format across all endpoints.
 */
export interface ApiSuccessResponse {
  data: unknown;
  timestamp: string;
  requestId?: string;
}

/**
 * Paginated response shape.
 * For list operations that support pagination.
 */
export interface ApiPaginatedResponse {
  data: unknown[];
  pagination: {
    limit: number;
    offset: number;
    total?: number;
    hasMore?: boolean;
  };
  timestamp: string;
  requestId?: string;
}

/**
 * Error handler middleware.
 * Catches ServiceError and other exceptions, maps to HTTP responses.
 *
 * Usage: app.use(errorHandler)
 */
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  void _next;

  const requestId = req.get("x-request-id");

  // Handle ServiceError
  if (err instanceof ServiceError) {
    const serviceError = err;
    const { status, message } = HTTP_STATUS_MAP[serviceError.code];
    const response: ApiErrorResponse = {
      error: {
        code: serviceError.code,
        message,
        details: serviceError.message,
        timestamp: new Date().toISOString(),
        requestId
      }
    };
    res.status(status).json(response);
    return;
  }

  // Handle validation errors (from Zod or other)
  if (err instanceof Error && err.message.includes("Validation")) {
    const response: ApiErrorResponse = {
      error: {
        code: "bad_request",
        message: "Validation failed",
        details: err.message,
        timestamp: new Date().toISOString(),
        requestId
      }
    };
    res.status(400).json(response);
    return;
  }

  // Generic error
  console.error("Unhandled error:", err);
  const response: ApiErrorResponse = {
    error: {
      code: "database_error",
      message: "An unexpected error occurred",
      timestamp: new Date().toISOString(),
      requestId
    }
  };
  res.status(500).json(response);
}

/**
 * Success response helper.
 * Wraps data in consistent format.
 */
export function sendSuccess(res: Response, data: unknown, status = 200): void {
  const requestId = res.req.get("x-request-id");
  const response: ApiSuccessResponse = {
    data,
    timestamp: new Date().toISOString(),
    requestId
  };
  res.status(status).json(response);
}

/**
 * Paginated response helper.
 * Wraps list data with pagination metadata.
 */
export function sendPaginated(
  res: Response,
  data: unknown[],
  pagination: { limit: number; offset: number; total?: number },
  status = 200
): void {
  const requestId = res.req.get("x-request-id");
  const response: ApiPaginatedResponse = {
    data,
    pagination: {
      limit: pagination.limit,
      offset: pagination.offset,
      total: pagination.total,
      hasMore: pagination.total ? pagination.offset + pagination.limit < pagination.total : undefined
    },
    timestamp: new Date().toISOString(),
    requestId
  };
  res.status(status).json(response);
}

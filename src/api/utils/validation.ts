import type { Request, Response, NextFunction, RequestHandler } from "express";
import { ZodSchema, ZodError } from "zod";
import { ServiceError } from "@/services";

/**
 * Async error handler wrapper.
 * Catches errors from async route handlers and passes to error middleware.
 *
 * Usage:
 * router.get("/path", asyncHandler(async (req, res) => {
 *   const data = await service.getData();
 *   res.json(data);
 * }));
 */
export function asyncHandler(fn: RequestHandler): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/**
 * Query parameter validation middleware.
 * Validates req.query against schema.
 *
 * Usage:
 * router.get("/path", validateQuery(mySchema), handler)
 */
export function validateQuery(schema: ZodSchema): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      req.query = schema.parse(req.query);
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const message = err.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join("; ");
        throw new ServiceError("bad_request", `Query validation failed: ${message}`);
      }
      throw err;
    }
  };
}

/**
 * Body validation middleware.
 * Validates req.body against schema.
 *
 * Usage:
 * router.post("/path", validateBody(mySchema), handler)
 */
export function validateBody(schema: ZodSchema): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const message = err.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join("; ");
        throw new ServiceError("bad_request", `Body validation failed: ${message}`);
      }
      throw err;
    }
  };
}

/**
 * Path parameter validation middleware.
 * Validates req.params against schema.
 *
 * Usage:
 * router.get("/path/:id", validateParams(mySchema), handler)
 */
export function validateParams(schema: ZodSchema): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      req.params = schema.parse(req.params);
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const message = err.errors.map((e) => `${e.path.join(".")}: ${e.message}`).join("; ");
        throw new ServiceError("bad_request", `Path validation failed: ${message}`);
      }
      throw err;
    }
  };
}

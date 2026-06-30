import { Router } from "express";
import type { AppSupabaseClient } from "@/services/supabase/client";
import {
  AuthController,
  BatchController,
  CompanyController,
  CustomerController,
  InventoryController,
  LedgerController,
  ProductController,
  PurchaseController,
  ReportsController,
  SalesController,
  SupplierController
} from "@/api/controllers";
import { mountAuthRoutes } from "@/api/routes/auth";
import { mountBatchRoutes } from "@/api/routes/batches";
import { mountCompanyRoutes } from "@/api/routes/companies";
import { mountCustomerRoutes } from "@/api/routes/customers";
import { mountInventoryRoutes } from "@/api/routes/inventory";
import { mountLedgerRoutes } from "@/api/routes/ledger";
import { mountProductRoutes } from "@/api/routes/products";
import { mountPurchaseRoutes } from "@/api/routes/purchases";
import { mountReportRoutes } from "@/api/routes/reports";
import { mountSalesRoutes } from "@/api/routes/sales";
import { mountSupplierRoutes } from "@/api/routes/suppliers";

export function createApiRouter(db: AppSupabaseClient): Router {
  const router = Router();

  mountAuthRoutes(router, new AuthController());
  mountCompanyRoutes(router, new CompanyController(db));
  mountCustomerRoutes(router, new CustomerController(db));
  mountSupplierRoutes(router, new SupplierController(db));
  mountProductRoutes(router, new ProductController(db));
  mountBatchRoutes(router, new BatchController(db));
  mountInventoryRoutes(router, new InventoryController(db));
  mountPurchaseRoutes(router, new PurchaseController(db));
  mountSalesRoutes(router, new SalesController(db));
  mountLedgerRoutes(router, new LedgerController(db));
  mountReportRoutes(router, new ReportsController(db));

  return router;
}


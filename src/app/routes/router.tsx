import { createBrowserRouter } from "react-router-dom";

import { PublicOnlyRoute, RequireCompanyRoute, RequireCompanySelectionRoute, RootRoute } from "@/app/routes/guards";
import { AppLayout } from "@/components/layout/AppLayout";
import { PlaceholderPage } from "@/components/layout/PlaceholderPage";
import { mainNavigation } from "@/app/routes/navigation";
import { CategoriesPage } from "@/features/categories";
import { BillingEditorPage } from "@/features/billing/BillingEditorPage";
import { SelectCompanyPage } from "@/features/company/SelectCompanyPage";
import { CustomersPage } from "@/features/customers";
import { GstRatesPage } from "@/features/gst-rates";
import { InventoryPage } from "@/features/inventory";
import { SalesInvoicePrintPage } from "@/features/invoices/SalesInvoicePrintPage";
import { LoginPage } from "@/features/login/LoginPage";
import { ManufacturersPage } from "@/features/manufacturers";
import { ProductsPage } from "@/features/products";
import { PurchasesPage } from "@/features/purchases";
import { SalesHistoryMonthlySummaryPrintPage, SalesHistoryPage } from "@/features/sales-history";
import { SuppliersPage } from "@/features/suppliers";

const placeholderRoutes = mainNavigation
  .filter(
    (route) =>
      route.path !== "/billing" &&
      route.path !== "/sales-history" &&
      route.path !== "/products" &&
      route.path !== "/customers" &&
      route.path !== "/suppliers" &&
      route.path !== "/inventory" &&
      route.path !== "/purchases"
  )
  .map((route) => ({
    path: route.path,
    element: <PlaceholderPage title={route.title} description={route.description} />
  }));

export const router = createBrowserRouter([
  {
    path: "/",
    element: <RootRoute />
  },
  {
    element: (
      <RequireCompanyRoute>
        <AppLayout />
      </RequireCompanyRoute>
    ),
    children: [
      {
        path: "/billing",
        element: <BillingEditorPage />
      },
      {
        path: "/sales-history",
        element: <SalesHistoryPage />
      },
      {
        path: "/products",
        element: <ProductsPage />
      },
      {
        path: "/customers",
        element: <CustomersPage />
      },
      {
        path: "/suppliers",
        element: <SuppliersPage />
      },
      {
        path: "/manufacturers",
        element: <ManufacturersPage />
      },
      {
        path: "/categories",
        element: <CategoriesPage />
      },
      {
        path: "/gst-rates",
        element: <GstRatesPage />
      },
      {
        path: "/inventory",
        element: <InventoryPage />
      },
      {
        path: "/purchases",
        element: <PurchasesPage />
      },
      {
        path: "/reports",
        element: <PlaceholderPage title="Reports" description="Reports are deferred to a later phase." />
      },
      ...placeholderRoutes
    ]
  },
  {
    path: "/login",
    element: (
      <PublicOnlyRoute>
        <LoginPage />
      </PublicOnlyRoute>
    )
  },
  {
    path: "/select-company",
    element: (
      <RequireCompanySelectionRoute>
        <SelectCompanyPage />
      </RequireCompanySelectionRoute>
    )
  },
  {
    path: "/sales/invoices/:invoiceId/print",
    element: (
      <RequireCompanyRoute>
        <SalesInvoicePrintPage />
      </RequireCompanyRoute>
    )
  },
  {
    path: "/sales-history/summary/print",
    element: (
      <RequireCompanyRoute>
        <SalesHistoryMonthlySummaryPrintPage />
      </RequireCompanyRoute>
    )
  }
]);

import {
  Boxes,
  Building2,
  FileText,
  Package,
  ReceiptText,
  Settings,
  ShoppingCart,
  Users
} from "lucide-react";

import type { AppRoute } from "@/types/navigation";

export const mainNavigation: AppRoute[] = [
  {
    title: "Billing",
    path: "/billing",
    icon: ReceiptText,
    description: "Sales billing workspace"
  },
  {
    title: "Purchases",
    path: "/purchases",
    icon: ShoppingCart,
    description: "Purchase entry and stock receiving"
  },
  {
    title: "Sales History",
    path: "/sales-history",
    icon: FileText,
    description: "Monthly sales history and GST register"
  },
  {
    title: "Products",
    path: "/products",
    icon: Package,
    description: "Product catalog workspace placeholder"
  },
  {
    title: "Customers",
    path: "/customers",
    icon: Users,
    description: "Customer directory workspace placeholder"
  },
  {
    title: "Suppliers",
    path: "/suppliers",
    icon: Building2,
    description: "Supplier directory workspace placeholder"
  },
  {
    title: "Inventory",
    path: "/inventory",
    icon: Boxes,
    description: "Stock and batch workspace"
  },
  {
    title: "Settings",
    path: "/settings",
    icon: Settings,
    description: "Configuration workspace placeholder"
  }
];

export const utilityNavigation: AppRoute[] = [
  {
    title: "Login",
    path: "/login",
    icon: FileText,
    description: "Authentication screen placeholder"
  }
];

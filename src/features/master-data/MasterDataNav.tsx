import { Building2, Package, Percent, Shapes } from "lucide-react";
import { NavLink } from "react-router-dom";

import { cn } from "@/lib/utils";

const productMasterDataLinks = [
  { title: "Products", path: "/products", icon: Package },
  { title: "Manufacturers", path: "/manufacturers", icon: Building2 },
  { title: "Categories", path: "/categories", icon: Shapes },
  { title: "GST Rates", path: "/gst-rates", icon: Percent }
] as const;

export function MasterDataNav() {
  return (
    <nav className="flex flex-wrap items-center gap-2" aria-label="Product master data navigation">
      {productMasterDataLinks.map((link) => (
        <NavLink
          key={link.path}
          to={link.path}
          className={({ isActive }) =>
            cn(
              "erp-focus-ring inline-flex h-9 items-center gap-2 rounded-md border border-border bg-card px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
              isActive && "border-blue-200 bg-blue-50 text-blue-700"
            )
          }
        >
          <link.icon className="size-4" aria-hidden="true" />
          <span>{link.title}</span>
        </NavLink>
      ))}
    </nav>
  );
}

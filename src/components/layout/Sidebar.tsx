import { PanelLeftClose } from "lucide-react";
import { NavLink } from "react-router-dom";

import { mainNavigation } from "@/app/routes/navigation";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

interface SidebarProps {
  onCollapse: () => void;
}

export function Sidebar({ onCollapse }: SidebarProps) {
  return (
    <aside className="sticky top-0 z-30 flex h-screen flex-col border-r border-border bg-card px-4 py-5">
      <div className="flex items-start justify-between gap-3 px-3 pb-6">
        <div>
          <p className="text-sm font-semibold text-foreground">Medical Distribution ERP</p>
          <p className="mt-1 text-xs text-muted-foreground">Distribution workspace</p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          title="Hide sidebar"
          aria-label="Hide sidebar"
          onClick={onCollapse}
        >
          <PanelLeftClose className="size-4" aria-hidden="true" />
        </Button>
      </div>

      <nav className="flex flex-1 flex-col gap-1" aria-label="Primary navigation">
        {mainNavigation.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end
            className={({ isActive }) =>
              cn(
                "erp-focus-ring flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                isActive && "bg-accent text-accent-foreground"
              )
            }
          >
            <item.icon className="size-4" aria-hidden="true" />
            <span>{item.title}</span>
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}

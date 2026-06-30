import { useState } from "react";
import { Outlet } from "react-router-dom";

import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";

export function AppLayout() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  return (
    <div className="grid min-h-screen bg-background" style={{ gridTemplateColumns: sidebarCollapsed ? "1fr" : "280px 1fr" }}>
      {!sidebarCollapsed ? (
        <Sidebar
          onCollapse={() => {
            setSidebarCollapsed(true);
          }}
        />
      ) : null}
      <div className="relative z-0 min-w-0 overflow-x-hidden">
        <Topbar
          sidebarCollapsed={sidebarCollapsed}
          onExpandSidebar={() => {
            setSidebarCollapsed(false);
          }}
        />
        <main className="mx-auto w-full max-w-[1600px] px-8 py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

import { QueryClientProvider } from "@tanstack/react-query";
import type { PropsWithChildren } from "react";

import { AuthProvider } from "@/app/auth/AuthProvider";
import { CompanyProvider } from "@/app/company/CompanyProvider";
import { ToastProvider } from "@/app/toast/ToastProvider";
import { queryClient } from "@/lib/queryClient";

export function AppProviders({ children }: PropsWithChildren) {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <CompanyProvider>{children}</CompanyProvider>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

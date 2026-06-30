import { useEffect, useMemo, useState, type PropsWithChildren } from "react";

import { ToastContext, type ToastInput } from "@/app/toast/ToastContext";
import type { ToastRecord } from "@/app/toast/toast.types";
import { Toast } from "@/components/ui/Toast";

const TOAST_TIMEOUT_MS = 4000;

export function ToastProvider({ children }: PropsWithChildren) {
  const [toasts, setToasts] = useState<ToastRecord[]>([]);

  useEffect(() => {
    if (toasts.length === 0) {
      return undefined;
    }

    const timer = window.setTimeout(() => {
      setToasts((current) => current.slice(1));
    }, TOAST_TIMEOUT_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [toasts]);

  const value = useMemo(
    () => ({
      showToast(toast: ToastInput) {
        setToasts((current) => [
          ...current,
          {
            id: crypto.randomUUID(),
            title: toast.title,
            description: toast.description,
            tone: toast.tone ?? "neutral"
          }
        ]);
      }
    }),
    []
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed right-6 top-6 z-[100] flex w-full max-w-md flex-col gap-3">
        {toasts.map((toast) => (
          <div key={toast.id} className="pointer-events-auto">
            <Toast
              title={toast.title}
              description={toast.description}
              tone={toast.tone}
              onDismiss={() => {
                setToasts((current) => current.filter((item) => item.id !== toast.id));
              }}
            />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

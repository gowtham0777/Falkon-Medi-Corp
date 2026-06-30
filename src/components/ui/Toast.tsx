import { X } from "lucide-react";

import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface ToastProps {
  title: string;
  description?: string;
  tone?: "neutral" | "success" | "warning" | "danger" | "primary";
  onDismiss?: () => void;
}

export function Toast({ title, description, tone = "neutral", onDismiss }: ToastProps) {
  return (
    <div className="flex w-full max-w-md items-start gap-3 rounded-lg border border-border bg-card p-4 shadow-soft">
      <StatusBadge tone={tone}>{tone}</StatusBadge>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-foreground">{title}</p>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {onDismiss ? (
        <Button variant="ghost" size="icon" onClick={onDismiss} aria-label="Dismiss notification">
          <X className="size-4" aria-hidden="true" />
        </Button>
      ) : null}
    </div>
  );
}

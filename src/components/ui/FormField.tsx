import * as LabelPrimitive from "@radix-ui/react-label";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

interface FormFieldProps {
  label: string;
  htmlFor: string;
  children: ReactNode;
  error?: string;
  hint?: string;
  className?: string;
}

export function FormField({ label, htmlFor, children, error, hint, className }: FormFieldProps) {
  return (
    <div className={cn("space-y-2", className)}>
      <LabelPrimitive.Root htmlFor={htmlFor} className="text-sm font-medium text-foreground">
        {label}
      </LabelPrimitive.Root>
      {children}
      {error ? (
        <p className="text-sm text-danger">{error}</p>
      ) : hint ? (
        <p className="text-sm text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

import type { InputHTMLAttributes } from "react";

import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils";

type SearchBoxProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type">;

export function SearchBox({ className, ...props }: SearchBoxProps) {
  return (
    <Input
      type="search"
      className={cn("border-transparent bg-transparent px-0 shadow-none focus-visible:ring-0", className)}
      {...props}
    />
  );
}

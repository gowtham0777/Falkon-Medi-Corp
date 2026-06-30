import { zodResolver } from "@hookform/resolvers/zod";
import { useForm, type DefaultValues, type UseFormProps } from "react-hook-form";
import type { z, ZodTypeAny } from "zod/v3";

export function useZodForm<TSchema extends ZodTypeAny>(
  schema: TSchema,
  options?: Omit<UseFormProps<z.infer<TSchema>>, "resolver"> & {
    defaultValues?: DefaultValues<z.infer<TSchema>>;
  }
) {
  return useForm<z.infer<TSchema>>({
    mode: "onBlur",
    ...options,
    resolver: zodResolver(schema)
  });
}

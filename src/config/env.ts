import { z } from "zod/v3";

const envSchema = z
  .object({
    VITE_SUPABASE_URL: z.string().trim().min(1, "VITE_SUPABASE_URL is required").url("VITE_SUPABASE_URL must be a valid URL"),
    VITE_SUPABASE_ANON_KEY: z.string().trim().optional(),
    VITE_SUPABASE_PUBLISHABLE_KEY: z.string().trim().optional()
  })
  .superRefine((value, context) => {
    if (!value.VITE_SUPABASE_ANON_KEY && !value.VITE_SUPABASE_PUBLISHABLE_KEY) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["VITE_SUPABASE_ANON_KEY"],
        message: "VITE_SUPABASE_ANON_KEY or VITE_SUPABASE_PUBLISHABLE_KEY is required"
      });
    }
  });

export interface EnvConfig {
  VITE_SUPABASE_URL: string;
  VITE_SUPABASE_ANON_KEY: string;
}

const testEnv = (globalThis as { __TEST_ENV__?: Record<string, unknown> }).__TEST_ENV__ ?? {};
const processEnv = typeof process !== "undefined" ? (process.env as Record<string, string | undefined>) : {};
const rawEnv: Record<string, unknown> = {
  ...processEnv,
  ...testEnv,
  ...(typeof window === "undefined" ? {} : import.meta.env)
};

function readEnvValue(key: string): string {
  const value = rawEnv[key];
  return typeof value === "string" ? value : "";
}

const parsedEnv = envSchema.safeParse({
  VITE_SUPABASE_URL: readEnvValue("VITE_SUPABASE_URL"),
  VITE_SUPABASE_ANON_KEY: readEnvValue("VITE_SUPABASE_ANON_KEY"),
  VITE_SUPABASE_PUBLISHABLE_KEY: readEnvValue("VITE_SUPABASE_PUBLISHABLE_KEY")
});

export const envConfigError = parsedEnv.success
  ? null
  : parsedEnv.error.issues.map((issue) => issue.message).join(". ");

export function getEnvConfig(): EnvConfig {
  if (!parsedEnv.success) {
    throw new Error(`Supabase environment is not configured. ${envConfigError ?? "Required variables are missing."}`);
  }

  return {
    VITE_SUPABASE_URL: parsedEnv.data.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: parsedEnv.data.VITE_SUPABASE_ANON_KEY ?? parsedEnv.data.VITE_SUPABASE_PUBLISHABLE_KEY ?? ""
  };
}

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { getEnvConfig } from "@/config/env";
import type { Database } from "@/services/supabase/database.types";

export type AppSupabaseClient = SupabaseClient<Database, "public">;

let browserClient: AppSupabaseClient | null = null;

export function createSupabaseServiceClient(supabaseUrl: string, supabaseAnonKey: string): AppSupabaseClient {
  return createClient<Database, "public">(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  });
}

export function getSupabaseBrowserClient(): AppSupabaseClient {
  if (!browserClient) {
    const env = getEnvConfig();
    browserClient = createSupabaseServiceClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY);
  }

  return browserClient;
}

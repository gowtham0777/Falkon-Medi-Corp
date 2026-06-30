import type { SupabaseClient } from "@supabase/supabase-js";

import { ServiceError } from "../core/errors.js";
import { unwrapMaybe } from "../core/query.js";
import type { AppUserRow, Database } from "../supabase/database.types.js";

type AppUserSupabaseClient = SupabaseClient<Database, "public">;

export function requireActiveAppUser(appUser: AppUserRow | null): AppUserRow {
  if (!appUser) {
    throw new ServiceError("forbidden", "Your sign-in is not linked to an application user.");
  }

  if (appUser.status !== "active") {
    throw new ServiceError("forbidden", "Your application user is not active.");
  }

  return appUser;
}

export class AppUserService {
  constructor(private readonly db: AppUserSupabaseClient) {}

  async getByAuthUserId(authUserId: string): Promise<AppUserRow> {
    const appUser = await unwrapMaybe(this.db.from("app_users").select("*").eq("auth_user_id", authUserId).maybeSingle());

    return requireActiveAppUser(appUser);
  }
}

import type { AuthChangeEvent, AuthError, Session, Subscription, SupabaseClient, User } from "@supabase/supabase-js";

import { ServiceError } from "../core/errors.js";
import type { Database } from "../supabase/database.types.js";

type AuthSupabaseClient = SupabaseClient<Database, "public">;

export interface AuthChange {
  event: AuthChangeEvent;
  session: Session | null;
}

export type AuthChangeHandler = (change: AuthChange) => void;

interface PasswordSignInResult {
  user: User | null;
  session: Session | null;
}

export function requirePasswordSignInSession(data: PasswordSignInResult): Session {
  if (!data.user || !data.session) {
    throw new ServiceError("unauthorized", "Authentication failed. Please try again.");
  }

  return data.session;
}

function normalizeAuthError(error: AuthError): ServiceError {
  const message = error.message.toLowerCase();

  if (message.includes("invalid") || message.includes("credentials") || message.includes("login")) {
    return new ServiceError("unauthorized", "Invalid email or password.", error);
  }

  if (message.includes("network") || message.includes("fetch")) {
    return new ServiceError("database_error", "Unable to reach the authentication service. Please try again.", error);
  }

  return new ServiceError("unauthorized", "Authentication failed. Please try again.", error);
}

export class AuthService {
  constructor(private readonly db: AuthSupabaseClient) {}

  async signInWithPassword(email: string, password: string): Promise<Session> {
    const { data, error } = await this.db.auth.signInWithPassword({ email, password });

    if (error) {
      throw normalizeAuthError(error);
    }

    return requirePasswordSignInSession(data);
  }

  async signOut(): Promise<void> {
    const { error } = await this.db.auth.signOut();

    if (error) {
      throw normalizeAuthError(error);
    }
  }

  async getSession(): Promise<Session | null> {
    const { data, error } = await this.db.auth.getSession();

    if (error) {
      throw normalizeAuthError(error);
    }

    return data.session;
  }

  async getCurrentAuthUser(): Promise<User | null> {
    const { data, error } = await this.db.auth.getUser();

    if (error) {
      throw normalizeAuthError(error);
    }

    return data.user;
  }

  subscribeToAuthChanges(handler: AuthChangeHandler): Subscription {
    const {
      data: { subscription }
    } = this.db.auth.onAuthStateChange((event, session) => {
      handler({ event, session });
    });

    return subscription;
  }
}

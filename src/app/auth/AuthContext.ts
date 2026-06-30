import { createContext, useContext } from "react";
import type { Session, User } from "@supabase/supabase-js";

import type { AppUserRow } from "@/services/supabase/database.types";

export interface AuthContextValue {
  session: Session | null;
  authUser: User | null;
  appUser: AppUserRow | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  authError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshCurrentUser: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);

  if (!value) {
    throw new Error("useAuth must be used within AuthProvider.");
  }

  return value;
}

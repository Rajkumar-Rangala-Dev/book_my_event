"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, ApiError, tokens } from "./api";
import type { User } from "./types";

type AuthState = {
  user: User | null;
  loading: boolean;
  setSession: (access: string, refresh: string, user: User) => void;
  reload: () => Promise<User | null>;
  logout: () => void;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    if (!tokens.access && !tokens.refresh) {
      setUser(null);
      setLoading(false);
      return null;
    }
    try {
      const me = await api<User>("/me");
      setUser(me);
      return me;
    } catch (e) {
      // `api` already tried the refresh token, so a 401 here means the session is really over.
      // Network errors and server hiccups keep the stored tokens; the next reload tries again.
      if (e instanceof ApiError && e.status === 401) {
        tokens.clear();
        setUser(null);
      }
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  // Tokens live in localStorage, which only exists after mount, so the session is restored here.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from browser storage
    void reload();
  }, [reload]);

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      reload,
      setSession(access, refresh, u) {
        tokens.set(access, refresh);
        setUser(u);
      },
      logout() {
        tokens.clear();
        setUser(null);
      },
    }),
    [user, loading, reload],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

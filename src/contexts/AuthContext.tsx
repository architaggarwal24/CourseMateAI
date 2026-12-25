"use client";

// Who is signed in, and the account actions every screen shares. Accounts are Better Auth's
// (src/server/auth): sign-in, sign-up and codes go to /api/auth/* (src/lib/auth/auth-api.ts), and
// GET /api/v1/auth/me says who you are, with your plan and whether you are an admin.
import { claimStudyStorage, clearStudyStorage } from "@/lib/study/sessions";
import { createContext, useCallback, useContext, useEffect, useState, useRef } from "react";
import { useHUDStore } from "@/hooks/useHUD";
import { rawApi } from "@/lib/api";
import * as authApi from "@/lib/auth/auth-api";
import type { AuthFailure, SignInResult, SignUpForm } from "@/lib/auth/auth-api";
import { ROUTES } from "@/lib/routes";
import { toast } from "@/lib/toast";

export interface User {
  user_id: number;
  email: string;
  username?: string;
  full_name?: string;
  email_verified?: boolean;
  is_admin?: boolean;
  is_owner?: boolean;
  two_factor_enabled?: boolean;
  has_password?: boolean;
  /** Other ways this account signs in: "github", "google". */
  sign_in_providers?: string[];
  tier?: string;
  tier_name?: string;
  /** The Terms / Privacy Policy version accepted (null: not yet); the app asks while it isn't the current one. */
  terms_version?: string | null;
}

export type RegisterResult = { ok: true; signedIn: boolean } | { ok: false; failure: AuthFailure };

interface AuthContextType {
  user: User | null;
  loading: boolean;
  /** The sign-in check couldn't reach the server (offline): not the same as being signed out. */
  unreachable?: boolean;
  /** Re-reads who is signed in (after a code, a profile change, Google). */
  refresh: () => Promise<User | null>;
  login: (email: string, password: string) => Promise<SignInResult>;
  register: (form: SignUpForm) => Promise<RegisterResult>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [unreachable, setUnreachable] = useState(false);
  const setUserIdAsync = useHUDStore((s) => s.setUserIdAsync);

  const known = useRef<User | null>(null);
  const refresh = useCallback(async (): Promise<User | null> => {
    let next = known.current, answered = false;
    try {
      const { data, response } = await rawApi.GET("/auth/me");
      if (response.ok && data) next = data as unknown as User;
      else if (response.status === 401) next = null;
      answered = response.ok || response.status === 401;
    } catch { /* offline */ }
    // no answer (offline, or the server is failing) says nothing about who is signed in: whoever was, still is
    known.current = next;
    if (next) claimStudyStorage(String(next.user_id));   // another account's stored sessions never show
    setUser(next);
    setUnreachable(!answered);
    // One GET /hud at most: it shares the request AppShell started on mount (in parallel with /auth/me), and a
    // signed-out visitor gets the guest HUD without asking.
    try { await setUserIdAsync(next ? String(next.user_id) : "guest"); } catch { /* it fills in later */ }
    setLoading(false);
    return next;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function login(email: string, password: string): Promise<SignInResult> {
    const result = await authApi.signIn(email, password);
    if (result.status === "signed-in") await refresh();
    return result;
  }

  async function register(form: SignUpForm): Promise<RegisterResult> {
    const r = await authApi.signUp(form);
    if (r.ok && r.signedIn) await refresh();
    return r;
  }

  async function logout() {
    // The server must end the session, or its cookie would still sign this browser in. A 2xx, or a 401 (no session
    // left to end), counts as signed out. A network error or a server error is tried once more; if that fails too,
    // nothing is cleared and the person is told, so the screen never claims a sign-out that did not happen.
    const endSession = async () => {
      try {
        const { response } = await rawApi.POST("/auth/logout");
        return response.ok || response.status === 401;
      } catch { return false; }
    };
    if (!(await endSession()) && !(await endSession())) {
      toast.error("Couldn't sign you out: the server didn't answer. Check your connection and try again.");
      return;
    }
    clearStudyStorage();                        // what the account left in this browser stays with the account
    // A full page load to the landing page: every cached store starts empty, and the app frame never sees a
    // signed-out moment (it would send you to the login page instead).
    window.location.assign(ROUTES.home);
  }

  return (
    <AuthContext.Provider value={{ user, loading, unreachable, refresh, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}

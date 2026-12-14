"use client";

/**
 * Admin session context. The session itself is an HttpOnly cookie on the admin API's host;
 * nothing about it is kept in browser storage. This context only mirrors what the API reports,
 * signs out after the server's idle timeout, and offers step-up MFA when an action needs it.
 */
import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { ApiError } from "@/lib/api/types";
import { adminApi, ADMIN_SESSION_EXPIRED, type AdminPermission, type AdminSession } from "./index";

type State = { status: "loading" } | { status: "signed_out"; reason?: string } | { status: "signed_in"; session: AdminSession };

interface Ctx {
  state: State;
  session: AdminSession | null;
  can(p: AdminPermission): boolean;
  setSession(s: AdminSession | null, reason?: string): void;
  signOut(reason?: string): Promise<void>;
  /** Runs fn; if the API asks for step-up MFA, prompts for a code and retries once. */
  withStepUp<T>(fn: () => Promise<T>): Promise<T>;
  /** Set by the shell, which renders the code prompt. */
  registerStepUp(p: (() => Promise<boolean>) | null): void;
}

const C = React.createContext<Ctx | null>(null);

export function AdminSessionProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<State>({ status: "loading" });
  const prompt = React.useRef<(() => Promise<boolean>) | null>(null);
  const router = useRouter();
  const path = usePathname() ?? "";

  const setSession = React.useCallback((s: AdminSession | null, reason?: string) => setState(s ? { status: "signed_in", session: s } : { status: "signed_out", reason }), []);

  React.useEffect(() => {
    let live = true;
    adminApi.auth.session().then(
      (s) => live && setSession(s),
      () => live && setSession(null, "Couldn't reach the admin API."),
    );
    return () => {
      live = false;
    };
  }, [setSession]);

  const signOut = React.useCallback(
    async (reason?: string) => {
      try {
        await adminApi.auth.signOut();
      } finally {
        setSession(null, reason);
        router.push("/admin/login");
      }
    },
    [router, setSession],
  );

  React.useEffect(() => {
    const on = () => {
      setSession(null, "Your admin session ended. Sign in again.");
      router.push("/admin/login");
    };
    window.addEventListener(ADMIN_SESSION_EXPIRED, on);
    return () => window.removeEventListener(ADMIN_SESSION_EXPIRED, on);
  }, [router, setSession]);

  // Idle timeout mirrors the server's: the server also refuses requests after it.
  const session = state.status === "signed_in" ? state.session : null;
  React.useEffect(() => {
    if (!session) return;
    let last = Date.now();
    const bump = () => (last = Date.now());
    const evs = ["pointerdown", "keydown", "scroll"] as const;
    evs.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const t = window.setInterval(() => {
      if (Date.now() - last > session.idleTimeoutMinutes * 60_000 || Date.parse(session.expiresAt) < Date.now()) void signOut("You were signed out after inactivity.");
    }, 30_000);
    return () => {
      evs.forEach((e) => window.removeEventListener(e, bump));
      window.clearInterval(t);
    };
  }, [session, signOut]);

  React.useEffect(() => {
    if (state.status === "signed_out" && path.startsWith("/admin") && !path.startsWith("/admin/login")) router.replace("/admin/login");
  }, [state.status, path, router]);

  const withStepUp = React.useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      if (!(e instanceof ApiError) || e.code !== "step_up_required" || !prompt.current) throw e;
      const ok = await prompt.current();
      if (!ok) throw new ApiError("step_up_required", "Confirm with your authenticator code to continue.");
      return fn();
    }
  }, []);

  const value: Ctx = {
    state,
    session,
    can: (p) => !!session?.permissions.includes(p),
    setSession,
    signOut,
    withStepUp,
    registerStepUp: (p) => {
      prompt.current = p;
    },
  };
  return <C.Provider value={value}>{children}</C.Provider>;
}

export function useAdmin() {
  const c = React.useContext(C);
  if (!c) throw new Error("useAdmin must be used inside <AdminSessionProvider>");
  return c;
}

"use client";

import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import { useRouter } from "next/navigation";
import { api, ApiError, type OrgDetail, type OrgSummary, type Session } from "@/lib/api";
import { SESSION_EXPIRED_EVENT } from "@/lib/api/http";

/*
 * Session state lives in React memory only. The browser keeps no tokens: the
 * API's HttpOnly cookie is the session, and `me()` tells us who is signed in.
 */

type SessionState =
  | { status: "loading"; session: null }
  | { status: "signed_out"; session: null }
  | { status: "signed_in"; session: Session };

interface SessionCtx {
  state: SessionState;
  setSession(s: Session | null): void;
  refresh(): Promise<Session | null>;
}

const Ctx = React.createContext<SessionCtx | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [state, setState] = React.useState<SessionState>({ status: "loading", session: null });

  const setSession = React.useCallback((s: Session | null) => {
    setState(s ? { status: "signed_in", session: s } : { status: "signed_out", session: null });
  }, []);

  const refresh = React.useCallback(async () => {
    try {
      const s = await api.auth.me();
      setSession(s);
      return s;
    } catch {
      setSession(null);
      return null;
    }
  }, [setSession]);

  React.useEffect(() => {
    let live = true;
    api.auth.me().then(
      (s) => live && setSession(s),
      () => live && setSession(null),
    );
    return () => {
      live = false;
    };
  }, [setSession]);

  React.useEffect(() => {
    const onExpired = () => {
      setSession(null);
      router.push("/session-expired");
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [router, setSession]);

  return <Ctx.Provider value={{ state, setSession, refresh }}>{children}</Ctx.Provider>;
}

export function useSession() {
  const c = React.useContext(Ctx);
  if (!c) throw new Error("useSession must be used inside <SessionProvider>");
  return c;
}

/** Where to send someone right after they sign in or verify. */
export function landingPath(s: Session, next?: string | null): string {
  if (s.orgs.length === 0) return "/onboarding";
  if (next && next.startsWith("/app/")) {
    const slug = next.split("/")[2];
    if (s.orgs.some((o) => o.slug === slug)) return next; // never follow a next= into another tenant
  }
  return s.orgs.length === 1 ? `/app/${s.orgs[0]!.slug}` : "/select-org";
}

/* ---------- Organization context (tenant scope) ---------- */

interface OrgCtx {
  summary: OrgSummary;
  detail: OrgDetail | null;
  reload(): Promise<void>;
  setDetail(d: OrgDetail): void;
  /** manage: owner/admin (domains, integrations, team). edit: also editors (senders, contacts, lists). billing: owner. */
  can(action: "manage" | "billing" | "edit"): boolean;
}

const OrgContext = React.createContext<OrgCtx | null>(null);

/**
 * Scopes everything below to one organization. Children are keyed by org id,
 * so switching organizations unmounts every org-scoped component and its state.
 */
export function OrgProvider({ org, children }: { org: OrgSummary; children: React.ReactNode }) {
  const [detail, setDetail] = React.useState<OrgDetail | null>(null);
  const reload = React.useCallback(async () => {
    setDetail(await api.orgs.get(org.id));
  }, [org.id]);
  // The provider stays mounted when the organization changes, so drop the previous organization's detail.
  useOnChange([org.id], () => setDetail(null));
  React.useEffect(() => {
    let live = true;
    api.orgs.get(org.id).then(
      (d) => live && setDetail(d),
      (e) => {
        if (!(e instanceof ApiError && e.code === "session_expired")) throw e;
      },
    );
    return () => {
      live = false;
    };
  }, [org.id]);
  const can = (a: "manage" | "billing" | "edit") => (a === "billing" ? org.role === "owner" : a === "edit" ? org.role !== "viewer" : org.role === "owner" || org.role === "admin");
  return (
    <OrgContext.Provider value={{ summary: org, detail, reload, setDetail, can }}>
      <React.Fragment key={org.id}>{children}</React.Fragment>
    </OrgContext.Provider>
  );
}

export function useOrg() {
  const c = React.useContext(OrgContext);
  if (!c) throw new Error("useOrg must be used inside <OrgProvider>");
  return c;
}

/**
 * Admin API client. A separate service from the customer API:
 *  - its own host (NEXT_PUBLIC_ADMIN_API_URL), reachable only from Mailer's network or VPN;
 *  - its own HttpOnly session cookie and CSRF cookie, never shared with customer sessions;
 *  - RBAC, MFA, step-up and session limits enforced on every request by the server.
 * The console hides controls to match the session's permissions, but that is not access control.
 */
import { ApiError, type ApiErrorCode, type PlanId, type ProviderKey } from "@/lib/api/types";
import type {
  AbuseSignal,
  AccountStatus,
  AdminLoginResult,
  AdminOrgDetail,
  AdminOrgSummary,
  AdminOverview,
  AdminSession,
  AdminSessionRow,
  AdminUser,
  AuditEntry,
  AuditQuery,
  BillingAdjustment,
  BillingOps,
  FailedJob,
  GlobalSuppression,
  InternalNote,
  OrgHistoryEntry,
  OrgQuery,
  Page,
  ProviderOps,
  Reasoned,
  Restriction,
  RestrictionType,
  RolePermissionRow,
  SignalQuery,
  SuppressionCheck,
  SuppressionQuery,
  SuppressionReason,
} from "./types";

export interface AdminApi {
  mode: "http" | "demo";
  auth: {
    session(): Promise<AdminSession | null>;
    signIn(email: string, password: string): Promise<AdminLoginResult>;
    verifyMfa(challengeId: string, code: string): Promise<AdminSession>;
    /** Fresh MFA check for high-risk actions; valid for a short window set by the server. */
    stepUp(code: string): Promise<AdminSession>;
    signOut(): Promise<void>;
    sessions(): Promise<AdminSessionRow[]>;
    revokeSession(id: string, input: Reasoned): Promise<void>;
    roles(): Promise<RolePermissionRow[]>;
    /** Admin accounts, for filters. */
    admins(): Promise<AdminUser[]>;
  };
  overview(): Promise<AdminOverview>;
  orgs: {
    list(q: OrgQuery): Promise<Page<AdminOrgSummary>>;
    get(id: string): Promise<AdminOrgDetail>;
    history(id: string): Promise<OrgHistoryEntry[]>;
    /** Returns the unmasked owner email and records a pii.revealed audit entry. */
    revealOwnerEmail(id: string, input: Reasoned): Promise<string>;
    setStatus(id: string, input: Reasoned & { status: AccountStatus }): Promise<AdminOrgDetail>;
    addRestriction(id: string, input: Reasoned & { type: RestrictionType; provider?: ProviderKey; dailyCap?: number; expiresAt: string | null }): Promise<Restriction>;
    removeRestriction(id: string, restrictionId: string, input: Reasoned): Promise<void>;
    addNote(id: string, input: { body: string; pinned: boolean }): Promise<InternalNote>;
    review(id: string, input: Reasoned & { decision: "approved" | "rejected" | "needs_info"; dailyLimit?: number; messageToCustomer?: string }): Promise<AdminOrgDetail>;
  };
  providers: {
    ops(): Promise<ProviderOps>;
    retryJob(id: string, input: Reasoned): Promise<FailedJob>;
    discardJob(id: string, input: Reasoned): Promise<FailedJob>;
  };
  abuse: {
    signals(q: SignalQuery): Promise<Page<AbuseSignal> & { counts: Record<AbuseSignal["kind"], number> }>;
    acknowledge(id: string, input: Reasoned): Promise<AbuseSignal>;
    dismiss(id: string, input: Reasoned): Promise<AbuseSignal>;
  };
  suppressions: {
    list(q: SuppressionQuery): Promise<Page<GlobalSuppression>>;
    check(email: string): Promise<SuppressionCheck>;
    add(input: Reasoned & { email: string; reasonCode: SuppressionReason; scope: "global" | "organization"; orgId?: string }): Promise<GlobalSuppression>;
    requestRelease(id: string, input: Reasoned): Promise<GlobalSuppression>;
    /** A second admin approves a release request. Protected reasons need a super admin. */
    release(id: string, input: Reasoned): Promise<GlobalSuppression>;
    reveal(id: string, input: Reasoned): Promise<string>;
  };
  billing: {
    ops(): Promise<BillingOps>;
    refund(paymentId: string, input: Reasoned & { amountPaise: number }): Promise<BillingAdjustment>;
    creditNote(invoiceId: string, input: Reasoned & { amountPaise: number }): Promise<BillingAdjustment>;
    emailCredits(orgId: string, input: Reasoned & { emails: number }): Promise<BillingAdjustment>;
  };
  audit: {
    list(q: AuditQuery): Promise<Page<AuditEntry>>;
    exportCsv(q: Omit<AuditQuery, "page" | "pageSize">): Promise<Blob>;
  };
}

const ADMIN_URL = (process.env.NEXT_PUBLIC_ADMIN_API_URL ?? "https://admin-api.mailer.internal").replace(/\/$/, "");
export const ADMIN_SESSION_EXPIRED = "mailer-admin:session-expired";

function csrf() {
  if (typeof document === "undefined") return undefined;
  return document.cookie.split("; ").find((c) => c.startsWith("mailer_admin_csrf="))?.split("=")[1];
}
function qs(o: object) {
  const p = new URLSearchParams();
  Object.entries(o).forEach(([k, v]) => v !== undefined && v !== null && v !== "" && p.set(k, String(v)));
  const s = p.toString();
  return s ? `?${s}` : "";
}

async function req<T>(method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown, as: "json" | "blob" = "json"): Promise<T> {
  let res: Response;
  const key = (body as Partial<Reasoned> | undefined)?.idempotencyKey;
  try {
    res = await fetch(`${ADMIN_URL}/v1${path}`, {
      method,
      credentials: "include",
      headers: {
        Accept: "application/json",
        ...(body !== undefined && { "Content-Type": "application/json" }),
        ...(method !== "GET" && csrf() && { "X-CSRF-Token": csrf()! }),
        ...(key && { "Idempotency-Key": key }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new ApiError("network", "Couldn't reach the admin API. Check that you're on Mailer's network or VPN.");
  }
  if (res.status === 204) return undefined as T;
  if (as === "blob" && res.ok) return (await res.blob()) as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = (data?.error?.code as ApiErrorCode) ?? (res.status === 401 ? "session_expired" : res.status === 403 ? "forbidden" : "server");
    if (code === "session_expired" && typeof window !== "undefined") window.dispatchEvent(new Event(ADMIN_SESSION_EXPIRED));
    throw new ApiError(code, data?.error?.message ?? "Something went wrong.", data?.error?.fields);
  }
  return data as T;
}

export const httpAdminApi: AdminApi = {
  mode: "http",
  auth: {
    session: async () => {
      try {
        return await req<AdminSession>("GET", "/session");
      } catch (e) {
        if (e instanceof ApiError && (e.code === "session_expired" || e.code === "mfa_required")) return null;
        throw e;
      }
    },
    signIn: (email, password) => req("POST", "/session", { email, password }),
    verifyMfa: (challengeId, code) => req("POST", "/session/mfa", { challengeId, code }),
    stepUp: (code) => req("POST", "/session/step-up", { code }),
    signOut: () => req("DELETE", "/session"),
    sessions: () => req("GET", "/sessions"),
    revokeSession: (id, input) => req("POST", `/sessions/${id}/revoke`, input),
    roles: () => req("GET", "/roles"),
    admins: () => req("GET", "/admins"),
  },
  overview: () => req("GET", "/overview"),
  orgs: {
    list: (q) => req("GET", `/orgs${qs(q)}`),
    get: (id) => req("GET", `/orgs/${id}`),
    history: (id) => req("GET", `/orgs/${id}/history`),
    revealOwnerEmail: async (id, input) => (await req<{ email: string }>("POST", `/orgs/${id}/owner/reveal`, input)).email,
    setStatus: (id, input) => req("POST", `/orgs/${id}/status`, input),
    addRestriction: (id, input) => req("POST", `/orgs/${id}/restrictions`, input),
    removeRestriction: (id, rid, input) => req("POST", `/orgs/${id}/restrictions/${rid}/remove`, input),
    addNote: (id, input) => req("POST", `/orgs/${id}/notes`, input),
    review: (id, input) => req("POST", `/orgs/${id}/review`, input),
  },
  providers: {
    ops: () => req("GET", "/providers"),
    retryJob: (id, input) => req("POST", `/jobs/${id}/retry`, input),
    discardJob: (id, input) => req("POST", `/jobs/${id}/discard`, input),
  },
  abuse: {
    signals: (q) => req("GET", `/abuse/signals${qs(q)}`),
    acknowledge: (id, input) => req("POST", `/abuse/signals/${id}/acknowledge`, input),
    dismiss: (id, input) => req("POST", `/abuse/signals/${id}/dismiss`, input),
  },
  suppressions: {
    list: (q) => req("GET", `/suppressions${qs(q)}`),
    check: (email) => req("POST", "/suppressions/check", { email }),
    add: (input) => req("POST", "/suppressions", input),
    requestRelease: (id, input) => req("POST", `/suppressions/${id}/release-request`, input),
    release: (id, input) => req("POST", `/suppressions/${id}/release`, input),
    reveal: async (id, input) => (await req<{ email: string }>("POST", `/suppressions/${id}/reveal`, input)).email,
  },
  billing: {
    ops: () => req("GET", "/billing"),
    refund: (id, input) => req("POST", `/billing/payments/${id}/refunds`, input),
    creditNote: (id, input) => req("POST", `/billing/invoices/${id}/credit-notes`, input),
    emailCredits: (orgId, input) => req("POST", `/billing/orgs/${orgId}/email-credits`, input),
  },
  audit: {
    list: (q) => req("GET", `/audit${qs(q)}`),
    exportCsv: (q) => req("GET", `/audit/export${qs(q)}`, undefined, "blob"),
  },
};

export type { PlanId };

import type { MailerApi } from "./index";
import { ApiError, type ApiErrorCode } from "./types";

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "https://api.mailer.example").replace(/\/$/, "");

/** Fired when the API says the session has ended; the app routes to /session-expired. */
export const SESSION_EXPIRED_EVENT = "mailer:session-expired";

function csrfToken(): string | undefined {
  // Double-submit token: a non-HttpOnly cookie the API sets alongside the HttpOnly session cookie.
  if (typeof document === "undefined") return undefined;
  return document.cookie.split("; ").find((c) => c.startsWith("mailer_csrf="))?.split("=")[1];
}

/** Query string from defined, non-empty values. */
function qs(o: object) {
  const p = new URLSearchParams();
  Object.entries(o).forEach(([k, v]) => v !== undefined && v !== null && v !== "" && p.set(k, String(v)));
  return p.toString();
}

async function request<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown, orgId?: string, as: "json" | "blob" = "json"): Promise<T> {
  let res: Response;
  const form = typeof FormData !== "undefined" && body instanceof FormData;
  try {
    res = await fetch(`${API_URL}/v1${path}`, {
      method,
      credentials: "include", // session cookie travels with the request; never read by JS
      headers: {
        Accept: "application/json",
        ...(body !== undefined && !form && { "Content-Type": "application/json" }), // FormData sets its own multipart boundary
        ...(method !== "GET" && csrfToken() && { "X-CSRF-Token": csrfToken()! }),
        ...(orgId && { "X-Mailer-Org": orgId }),
      },
      body: body === undefined ? undefined : form ? (body as FormData) : JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    throw new ApiError("network", "We couldn't reach Mailer. Check your connection and try again.");
  }
  if (res.status === 204) return undefined as T;
  if (as === "blob" && res.ok) return (await res.blob()) as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = (data?.error?.code as ApiErrorCode) ?? (res.status === 401 ? "session_expired" : res.status === 403 ? "forbidden" : "server");
    if (code === "session_expired" && typeof window !== "undefined") window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
    throw new ApiError(code, data?.error?.message ?? "Something went wrong. Please try again.", data?.error?.fields, Number(res.headers.get("Retry-After")) || undefined);
  }
  return data as T;
}

export const httpApi: MailerApi = {
  mode: "http",
  auth: {
    me: async () => {
      try {
        return await request("GET", "/auth/session");
      } catch (e) {
        if (e instanceof ApiError && e.code === "session_expired") return null;
        throw e;
      }
    },
    signup: (input) => request("POST", "/auth/signup", input),
    login: (input) => request("POST", "/auth/login", input),
    verifyLoginOtp: (challengeId, code) => request("POST", "/auth/login/otp", { challengeId, code }),
    resendLoginOtp: (challengeId) => request("POST", "/auth/login/otp/resend", { challengeId }),
    verifyEmail: (email, code) => request("POST", "/auth/verify-email", { email, code }),
    resendVerification: (email) => request("POST", "/auth/verify-email/resend", { email }),
    forgotPassword: (email) => request("POST", "/auth/password/forgot", { email }),
    checkResetToken: (token) => request("POST", "/auth/password/check", { token }),
    resetPassword: (token, password) => request("POST", "/auth/password/reset", { token, password }),
    logout: () => request("POST", "/auth/logout"),
    googleStartUrl: (next) => `${API_URL}/v1/auth/google/start${next ? `?next=${encodeURIComponent(next)}` : ""}`,
  },
  orgs: {
    create: (input) => request("POST", "/orgs", input),
    list: () => request("GET", "/orgs"),
    get: (orgId) => request("GET", `/orgs/${orgId}`, undefined, orgId),
    updateProfile: (orgId, profile) => request("PATCH", `/orgs/${orgId}/profile`, profile, orgId),
    updateSettings: (orgId, settings) => request("PATCH", `/orgs/${orgId}/settings`, settings, orgId),
    members: (orgId) => request("GET", `/orgs/${orgId}/members`, undefined, orgId),
    invite: (orgId, email, role) => request("POST", `/orgs/${orgId}/members`, { email, role }, orgId),
    member: (orgId, id) => request("GET", `/orgs/${orgId}/members/${id}`, undefined, orgId),
    invitations: (orgId) => request("GET", `/orgs/${orgId}/invitations`, undefined, orgId),
    resendInvitation: (orgId, id) => request("POST", `/orgs/${orgId}/invitations/${id}/resend`, undefined, orgId),
    revokeInvitation: (orgId, id) => request("DELETE", `/orgs/${orgId}/invitations/${id}`, undefined, orgId),
    permissions: (orgId) => request("GET", `/orgs/${orgId}/permissions`, undefined, orgId),
    changeRole: (orgId, memberId, role) => request("PATCH", `/orgs/${orgId}/members/${memberId}`, { role }, orgId),
    removeMember: (orgId, memberId) => request("DELETE", `/orgs/${orgId}/members/${memberId}`, undefined, orgId),
  },
  workspace: {
    overview: (orgId, range) => request("GET", `/orgs/${orgId}/overview?range=${range}`, undefined, orgId),
    notifications: (orgId) => request("GET", `/orgs/${orgId}/notifications`, undefined, orgId),
    markNotificationsRead: (orgId, ids) => request("POST", `/orgs/${orgId}/notifications/read`, { ids }, orgId),
    notificationCentre: (orgId, q) => request("GET", `/orgs/${orgId}/notifications${qs(q)}`, undefined, orgId),
    markAllNotificationsRead: (orgId) => request("POST", `/orgs/${orgId}/notifications/read-all`, undefined, orgId),
    search: (orgId, q) => request("GET", `/orgs/${orgId}/search?q=${encodeURIComponent(q)}`, undefined, orgId),
    createTicket: (orgId, input) => request("POST", `/orgs/${orgId}/support/tickets`, input, orgId),
  },
  integrations: {
    overview: (orgId) => request("GET", `/orgs/${orgId}/integrations`, undefined, orgId),
    ses: (orgId) => request("GET", `/orgs/${orgId}/integrations/ses`, undefined, orgId),
    checkSes: (orgId) => request("POST", `/orgs/${orgId}/integrations/ses/check`, undefined, orgId),
    startAuthorization: (orgId, provider, input) => request("POST", `/orgs/${orgId}/integrations/${provider}/authorizations`, input, orgId),
    authorization: (orgId, id) => request("GET", `/orgs/${orgId}/integrations/authorizations/${id}`, undefined, orgId),
    selectZohoIdentity: (orgId, id, input) => request("POST", `/orgs/${orgId}/integrations/authorizations/${id}/zoho-identity`, input, orgId),
    cancelAuthorization: (orgId, id) => request("DELETE", `/orgs/${orgId}/integrations/authorizations/${id}`, undefined, orgId),
    checkConnection: (orgId, id) => request("POST", `/orgs/${orgId}/integrations/connections/${id}/check`, undefined, orgId),
    disconnect: (orgId, id) => request("DELETE", `/orgs/${orgId}/integrations/connections/${id}`, undefined, orgId),
  },
  domains: {
    list: (orgId) => request("GET", `/orgs/${orgId}/domains`, undefined, orgId),
    get: (orgId, id) => request("GET", `/orgs/${orgId}/domains/${id}`, undefined, orgId),
    add: (orgId, input) => request("POST", `/orgs/${orgId}/domains`, input, orgId),
    verify: (orgId, id) => request("POST", `/orgs/${orgId}/domains/${id}/verify`, undefined, orgId),
    history: (orgId, id) => request("GET", `/orgs/${orgId}/domains/${id}/checks`, undefined, orgId),
    removalImpact: (orgId, id) => request("GET", `/orgs/${orgId}/domains/${id}/removal-impact`, undefined, orgId),
    remove: (orgId, id) => request("DELETE", `/orgs/${orgId}/domains/${id}`, undefined, orgId),
  },
  senders: {
    list: (orgId) => request("GET", `/orgs/${orgId}/senders`, undefined, orgId),
    create: (orgId, input) => request("POST", `/orgs/${orgId}/senders`, input, orgId),
    update: (orgId, id, input) => request("PATCH", `/orgs/${orgId}/senders/${id}`, input, orgId),
    remove: (orgId, id) => request("DELETE", `/orgs/${orgId}/senders/${id}`, undefined, orgId),
  },
  contacts: {
    summary: (orgId) => request("GET", `/orgs/${orgId}/contacts/summary`, undefined, orgId),
    list: (orgId, q) => {
      const p = new URLSearchParams();
      Object.entries(q).forEach(([k, v]) => v !== undefined && v !== "" && p.set(k, String(v)));
      return request("GET", `/orgs/${orgId}/contacts?${p}`, undefined, orgId);
    },
    get: (orgId, id) => request("GET", `/orgs/${orgId}/contacts/${id}`, undefined, orgId),
    create: (orgId, input, consent) => request("POST", `/orgs/${orgId}/contacts`, { ...input, consent }, orgId),
    update: (orgId, id, input) => request("PATCH", `/orgs/${orgId}/contacts/${id}`, input, orgId),
    remove: (orgId, id) => request("DELETE", `/orgs/${orgId}/contacts/${id}`, undefined, orgId),
    recordConsent: (orgId, id, input) => request("POST", `/orgs/${orgId}/contacts/${id}/consent`, input, orgId),
    suppress: (orgId, id) => request("POST", `/orgs/${orgId}/contacts/${id}/suppression`, undefined, orgId),
    unsuppress: (orgId, id) => request("DELETE", `/orgs/${orgId}/contacts/${id}/suppression`, undefined, orgId),
    bulk: (orgId, selection, action) => request("POST", `/orgs/${orgId}/contacts/bulk`, { selection, ...action }, orgId),
  },
  lists: {
    list: (orgId) => request("GET", `/orgs/${orgId}/lists`, undefined, orgId),
    get: (orgId, id) => request("GET", `/orgs/${orgId}/lists/${id}`, undefined, orgId),
    create: (orgId, input) => request("POST", `/orgs/${orgId}/lists`, input, orgId),
    update: (orgId, id, input) => request("PATCH", `/orgs/${orgId}/lists/${id}`, input, orgId),
    remove: (orgId, id) => request("DELETE", `/orgs/${orgId}/lists/${id}`, undefined, orgId),
  },
  segments: {
    list: (orgId) => request("GET", `/orgs/${orgId}/segments`, undefined, orgId),
    get: (orgId, id) => request("GET", `/orgs/${orgId}/segments/${id}`, undefined, orgId),
    create: (orgId, input) => request("POST", `/orgs/${orgId}/segments`, input, orgId),
    update: (orgId, id, input) => request("PATCH", `/orgs/${orgId}/segments/${id}`, input, orgId),
    remove: (orgId, id) => request("DELETE", `/orgs/${orgId}/segments/${id}`, undefined, orgId),
    preview: (orgId, definition) => request("POST", `/orgs/${orgId}/segments/preview`, { definition }, orgId),
  },
  imports: {
    upload: (orgId, file) => {
      const f = new FormData();
      f.append("file", file);
      return request("POST", `/orgs/${orgId}/imports`, f, orgId);
    },
    validate: (orgId, id, config) => request("POST", `/orgs/${orgId}/imports/${id}/validate`, config, orgId),
    start: (orgId, id, config) => request("POST", `/orgs/${orgId}/imports/${id}/start`, config, orgId),
    get: (orgId, id) => request("GET", `/orgs/${orgId}/imports/${id}`, undefined, orgId),
    list: (orgId) => request("GET", `/orgs/${orgId}/imports`, undefined, orgId),
    errorReport: (orgId, id) => request("GET", `/orgs/${orgId}/imports/${id}/errors.csv`, undefined, orgId, "blob"),
  },
  templates: {
    list: (orgId, f) => {
      const p = new URLSearchParams();
      if (f?.q) p.set("q", f.q);
      if (f?.category) p.set("category", f.category);
      return request("GET", `/orgs/${orgId}/templates?${p}`, undefined, orgId);
    },
    get: (orgId, id) => request("GET", `/orgs/${orgId}/templates/${id}`, undefined, orgId),
    create: (orgId, input) => request("POST", `/orgs/${orgId}/templates`, input, orgId),
    update: (orgId, id, input, revision) => request("PATCH", `/orgs/${orgId}/templates/${id}`, { ...input, revision }, orgId),
    duplicate: (orgId, id) => request("POST", `/orgs/${orgId}/templates/${id}/duplicate`, undefined, orgId),
    remove: (orgId, id) => request("DELETE", `/orgs/${orgId}/templates/${id}`, undefined, orgId),
    importFile: (orgId, file) => {
      const f = new FormData();
      f.append("file", file);
      return request("POST", `/orgs/${orgId}/templates/import`, f, orgId);
    },
  },
  assets: {
    list: (orgId) => request("GET", `/orgs/${orgId}/assets`, undefined, orgId),
    upload: (orgId, file) => {
      const f = new FormData();
      f.append("file", file);
      return request("POST", `/orgs/${orgId}/assets`, f, orgId);
    },
    remove: (orgId, id) => request("DELETE", `/orgs/${orgId}/assets/${id}`, undefined, orgId),
  },
  campaigns: {
    list: (orgId, q) => {
      const p = new URLSearchParams();
      Object.entries(q).forEach(([k, v]) => v !== undefined && v !== "" && p.set(k, String(v)));
      return request("GET", `/orgs/${orgId}/campaigns?${p}`, undefined, orgId);
    },
    get: (orgId, id) => request("GET", `/orgs/${orgId}/campaigns/${id}`, undefined, orgId),
    create: (orgId, input) => request("POST", `/orgs/${orgId}/campaigns`, input, orgId),
    update: (orgId, id, patch, revision) => request("PATCH", `/orgs/${orgId}/campaigns/${id}`, { ...patch, revision }, orgId),
    duplicate: (orgId, id) => request("POST", `/orgs/${orgId}/campaigns/${id}/duplicate`, undefined, orgId),
    remove: (orgId, id) => request("DELETE", `/orgs/${orgId}/campaigns/${id}`, undefined, orgId),
    recipients: (orgId, audience) => request("POST", `/orgs/${orgId}/campaigns/recipients`, audience, orgId),
    sendingOptions: (orgId, id) => request("GET", `/orgs/${orgId}/campaigns/${id}/sending-options`, undefined, orgId),
    preflight: (orgId, id) => request("POST", `/orgs/${orgId}/campaigns/${id}/preflight`, undefined, orgId),
    testRecipients: (orgId) => request("GET", `/orgs/${orgId}/test-recipients`, undefined, orgId),
    sendTest: (orgId, id, recipients) => request("POST", `/orgs/${orgId}/campaigns/${id}/tests`, { recipients }, orgId),
    getTest: (orgId, id, testId) => request("GET", `/orgs/${orgId}/campaigns/${id}/tests/${testId}`, undefined, orgId),
    launch: (orgId, id, input) => request("POST", `/orgs/${orgId}/campaigns/${id}/launch`, input, orgId),
    unschedule: (orgId, id) => request("POST", `/orgs/${orgId}/campaigns/${id}/unschedule`, undefined, orgId),
    pause: (orgId, id) => request("POST", `/orgs/${orgId}/campaigns/${id}/pause`, undefined, orgId),
    resume: (orgId, id, idempotencyKey) => request("POST", `/orgs/${orgId}/campaigns/${id}/resume`, { idempotencyKey }, orgId),
    cancel: (orgId, id) => request("POST", `/orgs/${orgId}/campaigns/${id}/cancel`, undefined, orgId),
  },
  sending: {
    overview: (orgId) => request("GET", `/orgs/${orgId}/sending`, undefined, orgId),
    campaign: (orgId, id) => request("GET", `/orgs/${orgId}/campaigns/${id}/sending`, undefined, orgId),
    messages: (orgId, q) => request("GET", `/orgs/${orgId}/messages${qs(q)}`, undefined, orgId),
    message: (orgId, id) => request("GET", `/orgs/${orgId}/messages/${encodeURIComponent(id)}`, undefined, orgId),
    retryFailed: (orgId, id, input) => request("POST", `/orgs/${orgId}/campaigns/${id}/retries`, input, orgId),
    rules: (orgId) => request("GET", `/orgs/${orgId}/sending/rules`, undefined, orgId),
    exportMessages: (orgId, q) => request("GET", `/orgs/${orgId}/messages/export.csv${qs(q)}`, undefined, orgId, "blob"),
  },
  analytics: {
    overview: (orgId, q) => request("GET", `/orgs/${orgId}/analytics?${qs(q)}`, undefined, orgId),
    export: (orgId, q, format) => request("GET", `/orgs/${orgId}/analytics/export?${qs({ ...q, format })}`, undefined, orgId, "blob"),
    campaignReport: (orgId, id) => request("GET", `/orgs/${orgId}/campaigns/${id}/report`, undefined, orgId),
    campaignRecipients: (orgId, id, q) => request("GET", `/orgs/${orgId}/campaigns/${id}/report/recipients?${qs(q)}`, undefined, orgId),
    recipientEvents: (orgId, id, email) => request("GET", `/orgs/${orgId}/campaigns/${id}/report/recipients/${encodeURIComponent(email)}/events`, undefined, orgId),
    exportCampaign: (orgId, id, section, format) => request("GET", `/orgs/${orgId}/campaigns/${id}/report/export?${qs({ section, format })}`, undefined, orgId, "blob"),
    events: (orgId, q) => request("GET", `/orgs/${orgId}/events?${qs(q)}`, undefined, orgId),
    provider: (orgId, provider, range) => request("GET", `/orgs/${orgId}/analytics/providers/${provider}?${qs(range)}`, undefined, orgId),
    connectPostmaster: (orgId) => request("POST", `/orgs/${orgId}/postmaster/authorizations`, undefined, orgId),
  },
  tracking: {
    get: (orgId) => request("GET", `/orgs/${orgId}/tracking`, undefined, orgId),
    update: (orgId, input) => request("PATCH", `/orgs/${orgId}/tracking`, input, orgId),
  },
  deliverability: {
    overview: (orgId) => request("GET", `/orgs/${orgId}/deliverability`, undefined, orgId),
  },
  suppressions: {
    list: (orgId, q) => request("GET", `/orgs/${orgId}/suppressions?${qs(q)}`, undefined, orgId),
    get: (orgId, id) => request("GET", `/orgs/${orgId}/suppressions/${id}`, undefined, orgId),
    add: (orgId, input) => request("POST", `/orgs/${orgId}/suppressions`, input, orgId),
    review: (orgId, id, note) => request("POST", `/orgs/${orgId}/suppressions/${id}/reviews`, { note }, orgId),
    lift: (orgId, id, reason) => request("POST", `/orgs/${orgId}/suppressions/${id}/lift`, { reason }, orgId),
    export: (orgId, q) => request("GET", `/orgs/${orgId}/suppressions/export.csv?${qs(q)}`, undefined, orgId, "blob"),
  },
  alerts: {
    list: (orgId, q) => request("GET", `/orgs/${orgId}/alerts?${qs(q)}`, undefined, orgId),
    acknowledge: (orgId, id, note) => request("POST", `/orgs/${orgId}/alerts/${id}/acknowledge`, { note }, orgId),
  },
  billing: {
    createCheckout: (orgId, plan) => request("POST", `/orgs/${orgId}/billing/checkout`, { plan }, orgId),
    confirmPayment: (orgId, payload) => request("POST", `/orgs/${orgId}/billing/confirm`, payload, orgId),
    selectFree: (orgId) => request("POST", `/orgs/${orgId}/billing/free`, undefined, orgId),
    catalog: (orgId) => request("GET", `/orgs/${orgId}/billing/catalog`, undefined, orgId),
    subscription: (orgId) => request("GET", `/orgs/${orgId}/billing/subscription`, undefined, orgId),
    usage: (orgId) => request("GET", `/orgs/${orgId}/billing/usage`, undefined, orgId),
    previewChange: (orgId, input) => request("POST", `/orgs/${orgId}/billing/subscription/preview`, input, orgId),
    changePlan: (orgId, input) => request("POST", `/orgs/${orgId}/billing/subscription/change`, input, orgId),
    cancelSubscription: (orgId, input) => request("POST", `/orgs/${orgId}/billing/subscription/cancel`, input, orgId),
    keepSubscription: (orgId) => request("POST", `/orgs/${orgId}/billing/subscription/keep`, undefined, orgId),
    buyCredits: (orgId, input) => request("POST", `/orgs/${orgId}/billing/credits`, input, orgId),
    payment: (orgId, id) => request("GET", `/orgs/${orgId}/billing/payments/${id}`, undefined, orgId),
    payments: (orgId) => request("GET", `/orgs/${orgId}/billing/payments`, undefined, orgId),
    paymentMethods: (orgId) => request("GET", `/orgs/${orgId}/billing/payment-methods`, undefined, orgId),
    addPaymentMethod: (orgId) => request("POST", `/orgs/${orgId}/billing/payment-methods`, undefined, orgId),
    setDefaultPaymentMethod: (orgId, id) => request("POST", `/orgs/${orgId}/billing/payment-methods/${id}/default`, undefined, orgId),
    removePaymentMethod: (orgId, id) => request("DELETE", `/orgs/${orgId}/billing/payment-methods/${id}`, undefined, orgId),
    invoices: (orgId) => request("GET", `/orgs/${orgId}/billing/invoices`, undefined, orgId),
    downloadInvoice: (orgId, id) => request("GET", `/orgs/${orgId}/billing/invoices/${id}/pdf`, undefined, orgId, "blob"),
  },
  account: {
    profile: () => request("GET", "/me/account"),
    updateProfile: (input) => request("PATCH", "/me/account", input),
    changeEmail: (input) => request("POST", "/me/email", input),
    verifyEmailChange: (code) => request("POST", "/me/email/verify", { code }),
    cancelEmailChange: () => request("DELETE", "/me/email"),
    changePassword: (input) => request("POST", "/me/password", input),
    setEmailCode: (enabled, password) => request("POST", "/me/two-factor/email", { enabled, password }),
    startAuthenticator: () => request("POST", "/me/two-factor/totp"),
    sessions: () => request("GET", "/me/sessions"),
    revokeSession: (id) => request("DELETE", `/me/sessions/${id}`),
    revokeOtherSessions: () => request("POST", "/me/sessions/revoke-others"),
    notificationPrefs: () => request("GET", "/me/notification-preferences"),
    updateNotificationPrefs: (prefs) => request("PUT", "/me/notification-preferences", prefs),
    deletionCheck: () => request("GET", "/me/deletion-check"),
    deleteAccount: (input) => request("POST", "/me/delete", input),
  },
  privacy: {
    settings: (orgId) => request("GET", `/orgs/${orgId}/privacy`, undefined, orgId),
    updateSettings: (orgId, input) => request("PATCH", `/orgs/${orgId}/privacy`, input, orgId),
    acceptDpa: (orgId) => request("POST", `/orgs/${orgId}/privacy/dpa`, undefined, orgId),
    exports: (orgId) => request("GET", `/orgs/${orgId}/exports`, undefined, orgId),
    requestExport: (orgId, input) => request("POST", `/orgs/${orgId}/exports`, input, orgId),
    downloadExport: (orgId, id) => request("GET", `/orgs/${orgId}/exports/${id}/download`, undefined, orgId, "blob"),
    orgDeletionCheck: (orgId) => request("GET", `/orgs/${orgId}/deletion-check`, undefined, orgId),
    deleteOrg: (orgId, input) => request("POST", `/orgs/${orgId}/delete`, input, orgId),
  },
  support: {
    tickets: (orgId) => request("GET", `/orgs/${orgId}/support/tickets`, undefined, orgId),
    ticket: (orgId, id) => request("GET", `/orgs/${orgId}/support/tickets/${id}`, undefined, orgId),
    reply: (orgId, id, body) => request("POST", `/orgs/${orgId}/support/tickets/${id}/messages`, { body }, orgId),
    close: (orgId, id) => request("POST", `/orgs/${orgId}/support/tickets/${id}/close`, undefined, orgId),
  },
};

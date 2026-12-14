/**
 * DEMO INTEGRATIONS — in-memory stand-in for the Integrations API, used only when
 * NEXT_PUBLIC_API_MODE=demo and labelled "Demo" in the UI. No provider is contacted
 * and no token exists anywhere. The provider's consent screen is replaced by a
 * clearly labelled Mailer page where the reviewer chooses how the provider answers;
 * from there the attempt runs through the same callback screens the real API drives.
 *
 * Connection checks need a real provider, so they return `demo_unavailable`.
 */
import {
  ApiError,
  type AuthorizationAttempt,
  type AuthorizationErrorCode,
  type AuthorizationStep,
  type IntegrationsOverview,
  type MailboxConnection,
  type MailboxProvider,
  type ProviderStatus,
  type SesStatus,
  type StartAuthorizationInput,
  type StartAuthorizationResult,
  type ZohoDataCenterId,
} from "./types";
import { acmeDomains, gate, shape, type DemoOrgView } from "./demo-workspace";
import { authorizationSteps, permissions, summarizeProvider } from "../integrations";

const STEP_MS = 700;
const now = () => Date.now();
const iso = (msAgo: number) => new Date(now() - msAgo).toISOString();
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const scopesOf = (p: MailboxProvider) => permissions[p].filter((x) => !x.parameter).map((x) => x.scope);

/* ---------- Store ---------- */

interface DemoAttempt {
  orgId: string;
  slug: string;
  a: AuthorizationAttempt;
  outcome?: DemoConsentOutcome;
  stepIndex: number;
  stepStartedAt: number;
  chosen?: { accountId: string; address: string };
}

interface OrgStore {
  connections: MailboxConnection[];
}

const stores = new Map<string, OrgStore>();
const attempts = new Map<string, DemoAttempt>();

const seeded = (kind: string) => kind !== "new" && kind !== "no_provider";

function store(org: DemoOrgView): OrgStore {
  const { kind } = shape(org);
  const key = `${org.id}:${seeded(kind) && org.id === "org_acme" ? "seeded" : "empty"}`;
  let s = stores.get(key);
  if (!s) {
    s = { connections: key.endsWith("seeded") ? acmeConnections() : [] };
    stores.set(key, s);
  }
  return s;
}

const priya = { name: "Priya Sharma", email: "demo@mailer.example" };

function acmeConnections(): MailboxConnection[] {
  return [
    {
      id: "con_gmail_priya",
      provider: "gmail",
      email: "priya@acme.example",
      displayName: "Priya Sharma",
      status: "connected",
      grantedScopes: scopesOf("gmail"),
      workspace: true,
      sendingIdentity: "priya@acme.example",
      connectedAt: iso(21 * DAY),
      connectedBy: priya,
      lastCheck: { at: iso(12 * MIN), ok: true, message: "Token refreshed with Google" },
      lastSuccessfulCheckAt: iso(12 * MIN),
      lastSentAt: iso(2 * HOUR),
      sentToday: 1940,
    },
    {
      id: "con_gmail_events",
      provider: "gmail",
      email: "events@acme.example",
      status: "error",
      statusCode: "provider_unavailable",
      statusReason: "Google returned a temporary server error (HTTP 503) at the last check. Mailer retries automatically.",
      grantedScopes: scopesOf("gmail"),
      workspace: true,
      sendingIdentity: "events@acme.example",
      connectedAt: iso(9 * DAY),
      connectedBy: priya,
      lastCheck: { at: iso(9 * MIN), ok: false, message: "HTTP 503 from Google's token endpoint" },
      lastSuccessfulCheckAt: iso(70 * MIN),
      lastSentAt: iso(26 * HOUR),
      sentToday: 0,
    },
    {
      id: "con_gmail_support",
      provider: "gmail",
      email: "support@acme.example",
      status: "expired",
      statusCode: "invalid_grant",
      statusReason: "Google expired the stored access after a long period without use.",
      grantedScopes: scopesOf("gmail"),
      workspace: true,
      sendingIdentity: "support@acme.example",
      connectedAt: iso(240 * DAY),
      connectedBy: { name: "Rahul Mehta", email: "rahul@acme.example" },
      lastCheck: { at: iso(HOUR), ok: false, message: "invalid_grant: token expired or revoked" },
      lastSuccessfulCheckAt: iso(6 * DAY),
      lastSentAt: iso(180 * DAY),
      sentToday: 0,
    },
    {
      id: "con_ms_sales",
      provider: "microsoft",
      email: "sales@acme.example",
      displayName: "Acme Sales",
      status: "needs_reauth",
      statusCode: "interaction_required",
      statusReason: "Microsoft requires the account to sign in again after a password change.",
      grantedScopes: scopesOf("microsoft"),
      accountType: "work_school",
      sendingIdentity: "sales@acme.example",
      connectedAt: iso(62 * DAY),
      connectedBy: priya,
      lastCheck: { at: iso(35 * MIN), ok: false, message: "AADSTS50173: the grant expired after a credential change" },
      lastSuccessfulCheckAt: iso(DAY + 3 * HOUR),
      lastSentAt: iso(DAY + 4 * HOUR),
      sentToday: 0,
    },
    {
      id: "con_ms_ops",
      provider: "microsoft",
      email: "acme.ops@outlook.com",
      status: "revoked",
      statusCode: "consent_revoked",
      statusReason: "Access was removed in the Microsoft account's app permissions.",
      grantedScopes: scopesOf("microsoft"),
      accountType: "personal",
      sendingIdentity: "acme.ops@outlook.com",
      connectedAt: iso(30 * DAY),
      connectedBy: priya,
      lastCheck: { at: iso(2 * DAY), ok: false, message: "invalid_grant: consent revoked by the user" },
      lastSuccessfulCheckAt: iso(3 * DAY),
      lastSentAt: iso(4 * DAY),
      sentToday: 0,
    },
  ];
}

/* ---------- Demo-only: how the stand-in "provider" answers ---------- */

export type DemoOutcomeKind =
  | "approve"
  | "access_denied"
  | "scope_not_granted"
  | "admin_consent_required"
  | "admin_policy"
  | "unsupported_account"
  | "zoho_account_lookup_failed"
  | "zoho_no_sending_identity"
  | "provider_error";

export interface DemoConsentOutcome {
  kind: DemoOutcomeKind;
  email: string;
  /** Zoho: the data centre Zoho reports (`location`). */
  detectedDataCenter?: ZohoDataCenterId;
  /** Zoho: how many send-as addresses the account has. */
  zohoAddresses?: 1 | 2;
}

/** Errors the provider reports straight away vs. ones Mailer discovers at a later step. */
const failsAt: Partial<Record<DemoOutcomeKind, AuthorizationStep>> = {
  access_denied: "redirected",
  admin_consent_required: "redirected",
  admin_policy: "redirected",
  provider_error: "exchanging",
  unsupported_account: "identifying",
  zoho_account_lookup_failed: "retrieving_account",
  zoho_no_sending_identity: "selecting_identity",
  scope_not_granted: "verifying",
};

const providerErrorText: Partial<Record<DemoOutcomeKind, string>> = {
  access_denied: "error=access_denied",
  admin_consent_required: "AADSTS90094: admin approval required",
  admin_policy: "Error 400: admin_policy_enforced",
  provider_error: "HTTP 500 from the token endpoint",
};

export function demoAttemptFor(id: string): { a: AuthorizationAttempt; slug: string } | null {
  const x = attempts.get(id);
  return x ? { a: x.a, slug: x.slug } : null;
}

export function demoResolve(id: string, outcome: DemoConsentOutcome) {
  const x = attempts.get(id);
  if (!x || x.a.status !== "awaiting_user") return;
  x.outcome = outcome;
  x.a.status = "processing";
  x.a.step = "redirected";
  x.stepIndex = 0;
  x.stepStartedAt = now();
  if (x.a.provider === "zoho") x.a.detectedDataCenter = outcome.detectedDataCenter ?? x.a.dataCenter ?? "in";
}

/* ---------- Progression ---------- */

function zohoCandidates(o: DemoConsentOutcome) {
  const local = o.email.split("@")[0] ?? "you";
  const domain = o.email.split("@")[1] ?? "example.com";
  return [
    {
      accountId: "7845120000000008002",
      displayName: local,
      addresses: [
        { address: o.email, primary: true },
        ...(o.zohoAddresses === 2 ? [{ address: `hello@${domain}`, primary: false }] : []),
      ],
    },
  ];
}

function fail(x: DemoAttempt, code: AuthorizationErrorCode, step: AuthorizationStep) {
  x.a.status = "failed";
  x.a.step = step;
  x.a.error = { code, providerError: x.outcome ? providerErrorText[x.outcome.kind] : undefined };
}

function advance(x: DemoAttempt, org: DemoOrgView) {
  const a = x.a;
  if (a.status === "awaiting_user" && now() > new Date(a.expiresAt).getTime()) {
    a.status = "expired";
    a.error = { code: "state_invalid" };
  }
  if (a.status !== "processing" || !x.outcome) return;
  const steps = authorizationSteps(a.provider).map((s) => s.key);
  while (a.status === "processing" && now() - x.stepStartedAt >= STEP_MS) {
    const step = steps[x.stepIndex]!;
    const o = x.outcome;
    if (failsAt[o.kind] === step) return fail(x, o.kind as AuthorizationErrorCode, step);
    if (step === "identifying" || (step === "retrieving_account" && a.mode === "reconnect")) {
      if (a.mode === "reconnect" && a.expectedEmail && a.expectedEmail.toLowerCase() !== o.email.toLowerCase()) return fail(x, "account_mismatch", step);
    }
    if (step === "selecting_identity" && !x.chosen) {
      const c = zohoCandidates(o);
      if (c[0]!.addresses.length > 1) {
        a.status = "needs_selection";
        a.step = step;
        a.zohoAccounts = c;
        return;
      }
      x.chosen = { accountId: c[0]!.accountId, address: c[0]!.addresses[0]!.address };
    }
    x.stepIndex += 1;
    x.stepStartedAt += STEP_MS;
    if (x.stepIndex >= steps.length) return succeed(x, org);
    a.step = steps[x.stepIndex];
  }
}

function succeed(x: DemoAttempt, org: DemoOrgView) {
  const a = x.a;
  const o = x.outcome!;
  const s = store(org);
  const at = new Date().toISOString();
  const existing = s.connections.find((c) => c.provider === a.provider && c.email.toLowerCase() === o.email.toLowerCase());
  const base: MailboxConnection = {
    id: existing?.id ?? `con_${a.provider}_${now().toString(36)}`,
    provider: a.provider,
    email: o.email.toLowerCase(),
    status: "connected",
    grantedScopes: scopesOf(a.provider),
    accountType: a.provider === "microsoft" ? a.accountType ?? (o.email.endsWith("outlook.com") || o.email.endsWith("hotmail.com") ? "personal" : "work_school") : undefined,
    workspace: a.provider === "gmail" ? !o.email.endsWith("@gmail.com") : undefined,
    dataCenter: a.provider === "zoho" ? a.detectedDataCenter : undefined,
    zohoAccountId: a.provider === "zoho" ? x.chosen?.accountId : undefined,
    sendingIdentity: a.provider === "zoho" ? x.chosen?.address ?? o.email : o.email.toLowerCase(),
    connectedAt: existing?.connectedAt ?? at,
    connectedBy: existing?.connectedBy ?? priya,
    lastCheck: { at, ok: true, message: "Connection verified" },
    lastSuccessfulCheckAt: at,
    lastSentAt: existing?.lastSentAt,
    sentToday: existing?.sentToday ?? 0,
  };
  if (existing) Object.assign(existing, base, { statusCode: undefined, statusReason: undefined });
  else s.connections.push(base);
  a.status = "succeeded";
  a.step = undefined;
  a.reconnected = !!existing;
  a.connection = existing ?? base;
}

function attemptIn(org: DemoOrgView, id: string) {
  const x = attempts.get(id);
  if (!x || x.orgId !== org.id) throw new ApiError("not_found", "This connection attempt wasn't found in this organization.");
  advance(x, org);
  return x;
}

/* ---------- API surface (called from demo.ts after membership checks) ---------- */

export async function demoIntegrationsOverview(org: DemoOrgView): Promise<IntegrationsOverview> {
  const kind = await gate(org);
  const s = store(org);
  const pending = [...attempts.values()]
    .filter((x) => x.orgId === org.id)
    .map((x) => (advance(x, org), x.a))
    .filter((a) => a.status === "awaiting_user" || a.status === "processing" || a.status === "needs_selection");
  const ses = sesFor(org, kind);
  return {
    ses: {
      status: ses.status,
      statusReason: ses.statusReason,
      verifiedDomains: ses.identities.filter((i) => i.status === "verified").length,
      pendingDomains: ses.identities.filter((i) => i.status !== "verified").length,
      lastSuccessfulCheckAt: ses.infrastructure.lastSuccessfulCheckAt,
    },
    connections: s.connections.map((c) => ({ ...c })),
    pending: pending.map((a) => ({ ...a })),
    limits: { maxMailboxConnections: null },
    config: { zohoDataCenters: ["us", "eu", "in", "au", "jp", "ca", "sa"] },
  };
}

export async function demoSes(org: DemoOrgView, dailyCap: number | null): Promise<SesStatus> {
  const kind = await gate(org);
  return sesFor(org, kind, dailyCap);
}

function sesFor(org: DemoOrgView, kind: string, dailyCap: number | null = null): SesStatus {
  const hasDomains = org.id === "org_acme" && seeded(kind) && kind !== "no_domain";
  const identities = hasDomains
    ? acmeDomains().map((d) => ({
        domainId: d.id,
        domain: d.domain,
        status: d.state === "verified" ? ("verified" as const) : d.state === "failed" ? ("failed" as const) : ("pending" as const),
        dkim: d.state === "verified" ? ("success" as const) : d.state === "failed" ? ("failed" as const) : ("pending" as const),
        mailFrom: d.state === "verified" ? ("success" as const) : ("not_configured" as const),
      }))
    : [];
  const verified = identities.some((i) => i.status === "verified");
  const checked = iso(4 * MIN);
  return {
    status: verified ? "connected" : "not_connected",
    statusReason: verified ? undefined : "Verify a domain in Domain Management to start sending through Amazon SES.",
    infrastructure: {
      status: "operational",
      managedBy: "mailer",
      region: "ap-south-1",
      regionName: "Asia Pacific (Mumbai)",
      lastCheck: { at: checked, ok: true, message: "GetAccount succeeded" },
      lastSuccessfulCheckAt: checked,
    },
    account: { sendingEnabled: true, enforcementStatus: "HEALTHY", productionAccess: true },
    quota: {
      max24HourSend: 1_000_000,
      maxSendRate: 200,
      orgDailyLimit: dailyCap,
      orgSentToday: verified ? (kind === "low_quota" ? Math.round((dailyCap ?? 0) * 0.93) : 2_184) : 0,
    },
    identities,
    configurationSet: verified
      ? { name: `mailer-${org.id.replace(/^org_/, "")}`, status: "active", sendingEnabled: kind !== "restricted", reputationMetrics: true, tlsPolicy: "REQUIRE", lastCheckAt: checked }
      : null,
    eventDelivery: verified
      ? {
          status: "receiving",
          pipeline: "SES event destination → Amazon SNS → Amazon SQS → Mailer",
          eventTypes: ["Send", "Delivery", "Bounce", "Complaint", "Reject", "DeliveryDelay", "Open", "Click", "RenderingFailure"],
          lastEventAt: iso(40_000),
          backlog: 0,
        }
      : { status: "not_configured", pipeline: "SES event destination → Amazon SNS → Amazon SQS → Mailer", eventTypes: [] },
    suppression: {
      accountLevel: { enabled: true, reasons: ["BOUNCE", "COMPLAINT"] },
      configurationSet: "account_default",
      orgList: { count: verified ? 318 : 0 },
    },
  };
}

export async function demoStartAuthorization(
  org: DemoOrgView,
  slug: string,
  provider: MailboxProvider,
  input: StartAuthorizationInput,
  limit: number | null,
): Promise<StartAuthorizationResult> {
  await gate(org);
  const s = store(org);
  let expectedEmail: string | undefined;
  if (input.connectionId) {
    const c = s.connections.find((x) => x.id === input.connectionId && x.provider === provider);
    if (!c) throw new ApiError("not_found", "That connection no longer exists in this organization.");
    expectedEmail = c.email;
  } else if (limit !== null && s.connections.length >= limit) {
    throw new ApiError("limit_reached", "Your plan's connected-mailbox limit is reached. Disconnect a mailbox or change plan.");
  }
  // Zoho: without a data centre the API starts at accounts.zoho.com with Multi-DC enabled; Zoho returns
  // `location` and `accounts-server` in the callback, and those decide the token and Mail API hosts.
  const id = `auth_${now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const created = new Date();
  const a: AuthorizationAttempt = {
    id,
    provider,
    mode: input.connectionId ? "reconnect" : "connect",
    status: "awaiting_user",
    createdAt: created.toISOString(),
    expiresAt: new Date(created.getTime() + 10 * MIN).toISOString(),
    reconnectConnectionId: input.connectionId,
    expectedEmail,
    dataCenter: input.dataCenter,
    accountType: input.accountType,
  };
  attempts.set(id, { orgId: org.id, slug, a, stepIndex: 0, stepStartedAt: now() });
  await new Promise((r) => setTimeout(r, 500));
  // Production returns the provider's consent URL; demo sends the browser to the labelled stand-in page.
  return { authorizationId: id, authorizationUrl: `/app/${slug}/integrations/${provider}/demo-consent?authorization=${id}`, expiresAt: a.expiresAt };
}

export async function demoAuthorization(org: DemoOrgView, id: string) {
  await new Promise((r) => setTimeout(r, 150));
  return { ...attemptIn(org, id).a };
}

export async function demoSelectZoho(org: DemoOrgView, id: string, input: { accountId: string; address: string }) {
  const x = attemptIn(org, id);
  if (x.a.status !== "needs_selection") throw new ApiError("validation", "This attempt isn't waiting for an address.");
  const ok = x.a.zohoAccounts?.some((acc) => acc.accountId === input.accountId && acc.addresses.some((ad) => ad.address === input.address));
  if (!ok) throw new ApiError("validation", "Choose one of the addresses Zoho returned.", { address: "Choose an address" });
  x.chosen = input;
  x.a.status = "processing";
  x.a.zohoAccounts = undefined;
  x.stepStartedAt = now();
  await new Promise((r) => setTimeout(r, 200));
  return { ...x.a };
}

export async function demoCancel(org: DemoOrgView, id: string) {
  const x = attemptIn(org, id);
  if (x.a.status === "awaiting_user" || x.a.status === "processing" || x.a.status === "needs_selection") x.a.status = "cancelled";
  await new Promise((r) => setTimeout(r, 200));
}

export async function demoDisconnect(org: DemoOrgView, connectionId: string) {
  await new Promise((r) => setTimeout(r, 500));
  const s = store(org);
  const i = s.connections.findIndex((c) => c.id === connectionId);
  if (i < 0) throw new ApiError("not_found", "That connection no longer exists in this organization.");
  s.connections.splice(i, 1);
}

/** Dashboard provider tiles, derived from the same store so both screens agree. */
export function demoProviderStatuses(org: DemoOrgView, sentByProvider: Partial<Record<string, number>>): ProviderStatus[] {
  const { kind } = shape(org);
  const s = store(org);
  const ses = sesFor(org, kind);
  const verified = ses.identities.filter((i) => i.status === "verified");
  const pending = [...attempts.values()].filter((x) => x.orgId === org.id).map((x) => x.a);
  return [
    {
      provider: "ses",
      state: ses.status,
      identity: verified[0]?.domain,
      detail: verified.length ? `${verified.length} verified domain${verified.length > 1 ? "s" : ""} · production access` : "No verified domain yet",
      sentThisMonth: sentByProvider.ses ?? 0,
    },
    ...(["gmail", "microsoft", "zoho"] as const).map((p) => {
      const sum = summarizeProvider(p, s.connections, pending);
      const mine = s.connections.filter((c) => c.provider === p);
      const lead = mine.find((c) => c.status === "connected") ?? mine[0];
      return {
        provider: p,
        state: sum.status,
        identity: lead?.email,
        detail: sum.count ? `${sum.count} account${sum.count > 1 ? "s" : ""}${sum.attention ? ` · ${sum.attention} need${sum.attention > 1 ? "" : "s"} attention` : ""}` : "Not connected",
        sentThisMonth: sentByProvider[p] ?? 0,
        sentToday: mine.reduce((n, c) => n + c.sentToday, 0),
      } satisfies ProviderStatus;
    }),
  ];
}

/** Demo: current mailbox connections, for sender identities. */
export function demoConnectionsFor(org: DemoOrgView): MailboxConnection[] {
  return store(org).connections;
}

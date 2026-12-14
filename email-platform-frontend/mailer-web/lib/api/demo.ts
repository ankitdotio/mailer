/**
 * DEMO TRANSPORT — for walking through the UI without a backend.
 *
 * Everything lives in this module's memory and disappears on reload. No
 * account is created anywhere, nothing is sent, and nothing is written to
 * browser storage. The app shows a "Demo mode" banner whenever this is active.
 *
 * Deterministic test inputs (shown in the demo banner):
 *   - verification / OTP code 123456 is accepted, 000000 is "expired"
 *   - taken@mailer.example is already registered
 *   - demo@mailer.example / Demo#Pass2026 signs in (with an OTP step)
 */
import type { MailerApi } from "./index";
import { ApiError, type Invitation, type Member, type MemberDetail, type OrgDetail, type OrgSummary, type PermissionRow, type Session, type User } from "./types";
import * as ws from "./demo-workspace";
import * as di from "./demo-integrations";
import * as da from "./demo-audience";
import * as dc from "./demo-campaigns";
import * as dy from "./demo-analytics";
import * as dsn from "./demo-sending";
import * as dac from "./demo-account";
import { PLAN_CATALOG } from "@/lib/plan-config";

/** Actions that need the real API or an external provider are not faked in demo mode. */
async function unavailable(endpoint: string): Promise<never> {
  await wait(300);
  throw new ApiError("demo_unavailable", `Demo mode can't do this. It needs the Mailer API: ${endpoint}.`);
}

const wait = (ms = 450) => new Promise((r) => setTimeout(r, ms));
const DEMO_CODE = "123456";
const EXPIRED_CODE = "000000";
export const DEMO_RESET_TOKEN = "demo-reset-token";

interface DemoUser extends User {
  password: string; // demo memory only — never persisted
}

const users = new Map<string, DemoUser>();
const orgs = new Map<string, OrgDetail>();
const memberships = new Map<string, { userId: string; orgId: string; role: Member["role"] }[]>(); // orgId -> members
const invites = new Map<string, Invitation[]>();
const memberMeta = new Map<string, { joinedAt: string; lastActiveAt: string | null; invitedBy?: string }>();
let current: string | null = null; // signed-in user id
let otpChallenge: { id: string; userId: string } | null = null;

function seed() {
  const demo: DemoUser = { id: "u_demo", name: "Priya Sharma", email: "demo@mailer.example", emailVerified: true, otpEnabled: true, password: "Demo#Pass2026" };
  users.set(demo.email, demo);
  users.set("taken@mailer.example", { id: "u_taken", name: "Existing User", email: "taken@mailer.example", emailVerified: true, otpEnabled: false, password: "Taken#Pass2026" });
  const acme = newOrg("org_acme", "acme-retail", {
    name: "Acme Retail",
    website: "https://acme.example",
    industry: "ecommerce",
    country: "IN",
    gstin: "",
    monthlyVolume: "50k_250k",
    businessDescription: "Order updates and a monthly newsletter to customers who opted in at checkout.",
    address: "4th Floor, Sector 62, Noida 201309",
  });
  acme.status = "active";
  acme.plan = "growth";
  acme.settings.preferenceCentre = { enabled: true, listIds: ["lst_news", "lst_cust", "lst_web"] };
  acme.review = { state: "approved", dailyCap: 50000, submittedAt: "2026-10-02" };
  acme.checklist = { business_profile: true, plan: true, sending: true, sender: true, contacts: false, campaign: false };
  orgs.set(acme.id, acme);
  users.set("rahul@acme.example", { id: "u_rahul", name: "Rahul Mehta", email: "rahul@acme.example", emailVerified: true, otpEnabled: true, password: "Rahul#Pass2026" });
  users.set("neha@acme.example", { id: "u_neha", name: "Neha Iyer", email: "neha@acme.example", emailVerified: true, otpEnabled: false, password: "Neha#Pass2026" });
  memberships.set(acme.id, [
    { userId: demo.id, orgId: acme.id, role: "owner" },
    { userId: "u_rahul", orgId: acme.id, role: "admin" },
    { userId: "u_taken", orgId: acme.id, role: "editor" },
    { userId: "u_neha", orgId: acme.id, role: "viewer" },
  ]);
  const now = Date.now();
  memberMeta.set("org_acme:u_demo", { joinedAt: "2026-10-02T10:00:00+05:30", lastActiveAt: new Date(now).toISOString() });
  memberMeta.set("org_acme:u_rahul", { joinedAt: "2026-10-03T12:00:00+05:30", lastActiveAt: new Date(now - 3 * 3600_000).toISOString(), invitedBy: "Priya Sharma" });
  memberMeta.set("org_acme:u_taken", { joinedAt: "2026-10-09T15:20:00+05:30", lastActiveAt: new Date(now - 2 * 86_400_000).toISOString(), invitedBy: "Rahul Mehta" });
  memberMeta.set("org_acme:u_neha", { joinedAt: "2026-11-21T09:05:00+05:30", lastActiveAt: null, invitedBy: "Priya Sharma" });
  invites.set(acme.id, [
    { id: "inv_ops", email: "ops@acme.example", role: "editor", invitedBy: "Rahul Mehta", sentAt: new Date(now - 2 * 86_400_000).toISOString(), expiresAt: new Date(now + 5 * 86_400_000).toISOString(), status: "pending" },
    { id: "inv_old", email: "agency@brightlabs.example", role: "viewer", invitedBy: "Priya Sharma", sentAt: new Date(now - 12 * 86_400_000).toISOString(), expiresAt: new Date(now - 5 * 86_400_000).toISOString(), status: "expired" },
  ]);
}

function newOrg(id: string, slug: string, profile: OrgDetail["profile"]): OrgDetail {
  return {
    id,
    slug,
    name: profile.name,
    role: "owner",
    status: "under_review",
    plan: "free",
    profile,
    settings: { timezone: "Asia/Kolkata", defaultFromName: profile.name, defaultReplyTo: "", trackOpens: true, trackClicks: true, preferenceCentre: { enabled: false, listIds: [] } },
    checklist: { business_profile: false, plan: false, sending: false, sender: false, contacts: false, campaign: false },
    review: { state: "pending", dailyCap: 200, submittedAt: new Date().toISOString().slice(0, 10) },
    billing: {},
    createdAt: new Date().toISOString(),
  };
}

/**
 * Demo only: the organization behind a recipient link. Recipient pages have no Mailer session;
 * the real API resolves the organization from the signed token, never from client input.
 */
export function demoOrgForRecipient(id: string): OrgDetail | undefined {
  return orgs.get(id);
}

function profileComplete(p: OrgDetail["profile"]) {
  return !!(p.name && p.website && p.industry && p.country && p.monthlyVolume && p.businessDescription.length >= 30 && p.address);
}

function me(): DemoUser {
  const u = [...users.values()].find((x) => x.id === current);
  if (!u) throw new ApiError("session_expired", "Your session has ended. Please sign in again.");
  return u;
}

function orgsFor(userId: string): OrgSummary[] {
  return [...orgs.values()]
    .map((o) => {
      const m = memberships.get(o.id)?.find((x) => x.userId === userId);
      return m ? { id: o.id, slug: o.slug, name: o.name, role: m.role, status: o.status, plan: o.plan } : null;
    })
    .filter((x): x is OrgSummary => !!x);
}

function session(): Session {
  const u = me();
  const { password: _p, ...user } = u;
  return { user, orgs: orgsFor(u.id) };
}

/** Tenant isolation, enforced here as the real API must: no membership, no data. */
function orgFor(orgId: string): OrgDetail {
  const u = me();
  const o = orgs.get(orgId);
  const m = o && memberships.get(orgId)?.find((x) => x.userId === u.id);
  if (!o || !m) throw new ApiError("forbidden", "You don't have access to this organization.");
  return { ...o, role: m.role, checklist: { ...o.checklist, business_profile: profileComplete(o.profile) } };
}

function requireRole(orgId: string, roles: Member["role"][]) {
  const o = orgFor(orgId);
  if (!roles.includes(o.role)) throw new ApiError("forbidden", "Your role doesn't allow this. Ask an Owner or Admin.");
  return o;
}

const teamCount = (orgId: string) => (memberships.get(orgId) ?? []).length + (invites.get(orgId) ?? []).filter((i) => i.status === "pending").length;

function accountProfile() {
  const u = me();
  return dac.profile({ ...u, hasPassword: !!u.password });
}

function membersOf(orgId: string): MemberDetail[] {
  return (memberships.get(orgId) ?? []).map((m) => {
    const u = [...users.values()].find((x) => x.id === m.userId)!;
    const meta = memberMeta.get(`${orgId}:${m.userId}`);
    return { id: m.userId, name: u.name, email: u.email, role: m.role, status: "active", joinedAt: meta?.joinedAt ?? new Date().toISOString(), lastActiveAt: m.userId === current ? new Date().toISOString() : (meta?.lastActiveAt ?? null), twoFactor: u.otpEnabled, invitedBy: meta?.invitedBy };
  });
}

/** What each role may do. The API checks this on every request; the UI only displays it. */
const PERMISSIONS: PermissionRow[] = (
  [
    ["Campaigns", "View campaigns, reports and analytics", 1, 1, 1, 1],
    ["Campaigns", "Create, edit, schedule, send, pause and retry campaigns", 1, 1, 1, 0],
    ["Audience", "View contacts, lists and segments", 1, 1, 1, 1],
    ["Audience", "Add, import, edit and suppress contacts", 1, 1, 1, 0],
    ["Audience", "Export contacts", 1, 1, 0, 0],
    ["Templates", "Create and edit templates and assets", 1, 1, 1, 0],
    ["Sending", "Add and verify domains, connect or disconnect mailboxes", 1, 1, 0, 0],
    ["Sending", "Add and edit sender identities", 1, 1, 1, 0],
    ["Sending", "See provider message IDs", 1, 1, 0, 0],
    ["Team", "Invite members and change roles (not Owners)", 1, 1, 0, 0],
    ["Team", "Make or remove Owners", 1, 0, 0, 0],
    ["Organization", "Edit organization profile and sending defaults", 1, 1, 0, 0],
    ["Organization", "Privacy settings, data exports", 1, 1, 0, 0],
    ["Billing", "View plan, usage and invoices", 1, 1, 0, 0],
    ["Billing", "Change plan, payment methods, buy credits", 1, 0, 0, 0],
    ["Organization", "Delete the organization", 1, 0, 0, 0],
  ] as const
).map(([area, capability, o, a, e, v]) => ({ area, capability, roles: { owner: !!o, admin: !!a, editor: !!e, viewer: !!v } }));

function checkCode(code: string) {
  if (code === EXPIRED_CODE) throw new ApiError("code_expired", "This code has expired. Request a new one.");
  if (code !== DEMO_CODE) throw new ApiError("code_invalid", "That code isn't right. Check the email and try again.");
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 40) || "org";

seed();

/* ---------- Demo-only controls (used by the demo banner) ---------- */
export const demoControls = {
  expireSession() {
    current = null;
  },
  setScenario(orgId: string, s: ws.Scenario) {
    ws.setScenario(orgId, s);
    const o = orgs.get(orgId);
    if (!o) return;
    if (s === "restricted") o.status = "suspended";
    else if (o.status === "suspended") o.status = o.review.state === "approved" ? "active" : "under_review";
  },
  getScenario: ws.getScenario,
  approveReview(orgId: string) {
    const o = orgs.get(orgId);
    if (o) {
      o.status = "active";
      o.review = { ...o.review, state: "approved", dailyCap: 50000 };
    }
  },
  /** The labelled stand-in for the provider's consent screen reports the reviewer's choice here. */
  resolveAuthorization: di.demoResolve,
  authorizationFor: di.demoAttemptFor,
  /** Labelled "Simulate Amazon SES" panel on a domain: stands in for SES's verification result. */
  simulateDomain(orgId: string, domainId: string, outcome: "verified" | "failed" | "mismatch") {
    da.simulateDomain(requireRole(orgId, ["owner", "admin"]), domainId, outcome);
  },
  googleSignIn(): Session {
    current = "u_demo";
    return session();
  },
};

export const demoApi: MailerApi = {
  mode: "demo",
  auth: {
    async me() {
      await wait(150);
      return current ? session() : null;
    },
    async signup({ name, email, password }) {
      await wait();
      const key = email.trim().toLowerCase();
      if (users.has(key)) throw new ApiError("email_taken", "An account with this email already exists.", { email: "This email is already registered." });
      users.set(key, { id: `u_${users.size + 1}`, name: name.trim(), email: key, emailVerified: false, otpEnabled: false, password });
      return { email: key };
    },
    async login({ email, password }) {
      await wait();
      const u = users.get(email.trim().toLowerCase());
      if (!u || u.password !== password) throw new ApiError("invalid_credentials", "That email and password don't match. Check them and try again.");
      if (!u.emailVerified) return { status: "verification_required", email: u.email };
      if (u.otpEnabled) {
        otpChallenge = { id: `ch_${Date.now()}`, userId: u.id };
        return { status: "otp_required", challengeId: otpChallenge.id, emailHint: u.email.replace(/^(.).*(@.*)$/, "$1•••$2") };
      }
      current = u.id;
      return { status: "signed_in", session: session() };
    },
    async verifyLoginOtp(challengeId, code) {
      await wait();
      if (!otpChallenge || otpChallenge.id !== challengeId) throw new ApiError("code_expired", "This sign-in attempt has expired. Sign in again.");
      checkCode(code);
      current = otpChallenge.userId;
      otpChallenge = null;
      return session();
    },
    async resendLoginOtp() {
      await wait();
    },
    async verifyEmail(email, code) {
      await wait();
      const u = users.get(email.trim().toLowerCase());
      if (!u) throw new ApiError("not_found", "We couldn't find that sign-up. Start again.");
      checkCode(code);
      u.emailVerified = true;
      current = u.id;
      return session();
    },
    async resendVerification() {
      await wait();
    },
    async forgotPassword() {
      await wait(); // same response whether or not the email exists
    },
    async checkResetToken(token) {
      await wait(250);
      if (token !== DEMO_RESET_TOKEN) throw new ApiError("token_expired", "This reset link has expired or was already used.");
      return { email: "demo@mailer.example" };
    },
    async resetPassword(token, password) {
      await wait();
      if (token !== DEMO_RESET_TOKEN) throw new ApiError("token_expired", "This reset link has expired or was already used.");
      users.get("demo@mailer.example")!.password = password;
    },
    async logout() {
      await wait(200);
      current = null;
    },
    googleStartUrl(next) {
      return `/auth/google/callback?demo=1${next ? `&next=${encodeURIComponent(next)}` : ""}`;
    },
  },
  orgs: {
    async create({ profile, policies }) {
      await wait(700);
      const u = me();
      if (!policies.terms || !policies.privacy || !policies.antiSpam) throw new ApiError("validation", "Accept all three policies to continue.");
      let slug = slugify(profile.name);
      while ([...orgs.values()].some((o) => o.slug === slug)) slug = `${slug}-${Math.floor(Math.random() * 90 + 10)}`;
      const o = newOrg(`org_${Date.now()}`, slug, profile);
      orgs.set(o.id, o);
      memberships.set(o.id, [{ userId: u.id, orgId: o.id, role: "owner" }]);
      return orgsFor(u.id).find((x) => x.id === o.id)!;
    },
    async list() {
      await wait(200);
      return orgsFor(me().id);
    },
    async get(orgId) {
      await wait(250);
      return orgFor(orgId);
    },
    async updateProfile(orgId, profile) {
      await wait();
      requireRole(orgId, ["owner", "admin"]);
      const o = orgs.get(orgId)!;
      o.profile = profile;
      o.name = profile.name;
      return orgFor(orgId);
    },
    async updateSettings(orgId, settings) {
      await wait();
      requireRole(orgId, ["owner", "admin"]);
      orgs.get(orgId)!.settings = settings;
      return orgFor(orgId);
    },
    async members(orgId) {
      await wait(300);
      orgFor(orgId);
      return membersOf(orgId);
    },
    async member(orgId, memberId) {
      await wait(250);
      orgFor(orgId);
      const m = membersOf(orgId).find((x) => x.id === memberId);
      if (!m) throw new ApiError("not_found", "That person isn't a member of this organization.");
      return m;
    },
    async invitations(orgId) {
      await wait(250);
      orgFor(orgId);
      return structuredClone(invites.get(orgId) ?? []);
    },
    async invite(orgId, email, role) {
      await wait();
      const o = requireRole(orgId, ["owner", "admin"]);
      const key = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(key)) throw new ApiError("validation", "Enter a valid email address.", { email: "Enter a valid email address." });
      if (role === "owner" && o.role !== "owner") throw new ApiError("forbidden", "Only Owners can invite another Owner.");
      if (membersOf(orgId).some((m) => m.email === key)) throw new ApiError("validation", "This person is already a member.", { email: "Already a member." });
      if ((invites.get(orgId) ?? []).some((i) => i.email === key && i.status === "pending")) throw new ApiError("validation", "There's already a pending invitation for this address.", { email: "Already invited. Resend it from the list instead." });
      const limit = dac.teamLimit(o);
      const used = membersOf(orgId).length + (invites.get(orgId) ?? []).filter((i) => i.status === "pending").length;
      if (limit !== null && used >= limit) throw new ApiError("limit_reached", `Your plan allows ${limit} team members, including pending invitations. Upgrade or remove someone first.`);
      const inv: Invitation = { id: `inv_${Date.now()}`, email: key, role, invitedBy: me().name, sentAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(), status: "pending" };
      invites.set(orgId, [inv, ...(invites.get(orgId) ?? []).filter((i) => i.email !== key)]);
      return { id: inv.id, name: key.split("@")[0]!, email: key, role, status: "invited" };
    },
    async resendInvitation(orgId, id) {
      await wait();
      requireRole(orgId, ["owner", "admin"]);
      const inv = invites.get(orgId)?.find((i) => i.id === id);
      if (!inv) throw new ApiError("not_found", "That invitation no longer exists.");
      Object.assign(inv, { sentAt: new Date().toISOString(), expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(), status: "pending" });
      return structuredClone(inv);
    },
    async revokeInvitation(orgId, id) {
      await wait();
      requireRole(orgId, ["owner", "admin"]);
      invites.set(orgId, (invites.get(orgId) ?? []).filter((i) => i.id !== id));
    },
    async changeRole(orgId, memberId, role) {
      await wait();
      const o = requireRole(orgId, ["owner", "admin"]);
      const list = memberships.get(orgId) ?? [];
      const m = list.find((x) => x.userId === memberId);
      if (!m) throw new ApiError("not_found", "That person isn't a member of this organization.");
      if ((m.role === "owner" || role === "owner") && o.role !== "owner") throw new ApiError("forbidden", "Only Owners can make someone an Owner or change an Owner's role.");
      if (m.role === "owner" && role !== "owner" && list.filter((x) => x.role === "owner").length === 1) throw new ApiError("validation", "Every organization needs at least one Owner. Make someone else an Owner first.");
      m.role = role;
      return membersOf(orgId).find((x) => x.id === memberId)!;
    },
    async removeMember(orgId, memberId) {
      await wait();
      const o = requireRole(orgId, ["owner", "admin"]);
      if (memberId === me().id) throw new ApiError("validation", "You can't remove yourself. Ask another Owner, or delete your account from Personal settings.");
      const list = memberships.get(orgId) ?? [];
      const m = list.find((x) => x.userId === memberId);
      if (!m) throw new ApiError("not_found", "That person isn't a member of this organization.");
      if (m.role === "owner" && o.role !== "owner") throw new ApiError("forbidden", "Only Owners can remove an Owner.");
      if (m.role === "owner" && list.filter((x) => x.role === "owner").length === 1) throw new ApiError("validation", "Every organization needs at least one Owner.");
      memberships.set(orgId, list.filter((x) => x.userId !== memberId));
    },
    async permissions(orgId) {
      await wait(200);
      orgFor(orgId);
      return PERMISSIONS;
    },
  },
  workspace: {
    async overview(orgId, range) {
      const o = orgFor(orgId);
      const ov = await ws.demoOverview(o, range);
      if (ov.domains.items.length || ws.getScenario(o.id) !== "no_domain") {
        const items = da.domainRows(o);
        ov.domains = { verified: items.filter((d) => d.state === "verified").length, pending: items.filter((d) => d.state === "pending").length, issues: items.filter((d) => d.state === "failed").length, items };
      }
      if (ov.recentCampaigns.length) ov.recentCampaigns = dc.recentRows(o);
      if (ov.totals.sent) {
        // Dashboard figures come from the same demo message history as Analytics.
        const f = dy.dashboardFigures(o, range);
        Object.assign(ov, { totals: { ...f.totals, complaints: f.totals.complaints }, previous: f.previous, series: f.series });
        ov.usage = { ...ov.usage, used: ws.demoUsage(o).used, byProvider: f.byProvider };
      }
      const sent = Object.fromEntries(ov.usage.byProvider.map((b) => [b.provider, b.used]));
      return { ...ov, providers: di.demoProviderStatuses(o, sent) };
    },
    async notifications(orgId) {
      await wait(200);
      const o = orgFor(orgId);
      // The bell shows the same items as the notification centre, newest first.
      return (await dac.notificationCentre(o, o.slug, ws.demoNotifications(o, o.slug), { page: 1, pageSize: 50 })).items;
    },
    async markNotificationsRead(orgId, ids) {
      await wait(100);
      dac.markRead(orgFor(orgId), ids);
      ws.markRead(orgId, ids);
    },
    search: async (orgId, q) => {
      const o = orgFor(orgId);
      const base = (await ws.demoSearch(o, o.slug, q)).filter((r) => r.kind !== "domain" && r.kind !== "campaign");
      const camps = q.trim() ? dc.searchCampaigns(o, q).slice(0, 6).map((c) => ({ kind: "campaign" as const, title: c.name, subtitle: `Campaign · ${c.state}`, href: `/app/${o.slug}/campaigns/${c.id}${c.state === "draft" ? "/edit" : ""}` })) : [];
      const t = q.trim().toLowerCase();
      const doms = da.domainRows(o).filter((d) => d.domain.includes(t)).map((d) => ({ kind: "domain" as const, title: d.domain, subtitle: `Domain · ${d.state}`, href: `/app/${o.slug}/domains/${d.id}` }));
      return [...base, ...camps, ...doms];
    },
    createTicket: (orgId, input) => dac.createTicket(orgFor(orgId), me(), input),
    notificationCentre: (orgId, q) => {
      const o = orgFor(orgId);
      return dac.notificationCentre(o, o.slug, ws.demoNotifications(o, o.slug), q);
    },
    markAllNotificationsRead: (orgId) => {
      const o = orgFor(orgId);
      const base = ws.demoNotifications(o, o.slug);
      ws.markRead(orgId, base.map((n) => n.id));
      return dac.markAllRead(o, o.slug, base);
    },
  },
  integrations: {
    overview: (orgId) => di.demoIntegrationsOverview(orgFor(orgId)),
    ses(orgId) {
      const o = orgFor(orgId);
      return di.demoSes(o, o.review.state === "approved" ? o.review.dailyCap : null).then((x) => ({ ...x, identities: da.sesIdentities(o) }));
    },
    // A check calls AWS for real, so demo mode names the endpoint instead of pretending.
    checkSes: async () => unavailable("POST /v1/orgs/:org/integrations/ses/check (reads SES GetAccount, the configuration set and the event pipeline)"),
    startAuthorization(orgId, provider, input) {
      const o = requireRole(orgId, ["owner", "admin"]);
      return di.demoStartAuthorization(o, o.slug, provider, input, null);
    },
    authorization: (orgId, id) => di.demoAuthorization(orgFor(orgId), id),
    selectZohoIdentity: (orgId, id, input) => di.demoSelectZoho(requireRole(orgId, ["owner", "admin"]), id, input),
    cancelAuthorization: (orgId, id) => di.demoCancel(requireRole(orgId, ["owner", "admin"]), id),
    checkConnection: async () => unavailable("POST /v1/orgs/:org/integrations/connections/:id/check (refreshes the token with the provider)"),
    disconnect: (orgId, id) => di.demoDisconnect(requireRole(orgId, ["owner", "admin"]), id),
  },
  domains: {
    list: (orgId) => da.listDomains(orgFor(orgId)),
    get: (orgId, id) => da.getDomain(orgFor(orgId), id),
    add: (orgId, input) => da.addDomain(requireRole(orgId, ["owner", "admin"]), input),
    verify: (orgId, id) => da.verifyDomain(requireRole(orgId, ["owner", "admin"]), id),
    history: (orgId, id) => da.domainHistory(orgFor(orgId), id),
    removalImpact: (orgId, id) => da.domainRemovalImpact(orgFor(orgId), id),
    remove: (orgId, id) => da.removeDomain(requireRole(orgId, ["owner", "admin"]), id),
  },
  senders: {
    list: (orgId) => da.listSenders(orgFor(orgId)),
    create: (orgId, input) => da.createSender(requireRole(orgId, ["owner", "admin", "editor"]), input),
    update: (orgId, id, input) => da.updateSender(requireRole(orgId, ["owner", "admin", "editor"]), id, input),
    remove: (orgId, id) => da.removeSender(requireRole(orgId, ["owner", "admin", "editor"]), id),
  },
  contacts: {
    summary: (orgId) => da.contactsSummary(orgFor(orgId)),
    list: (orgId, q) => da.listContacts(orgFor(orgId), q),
    get: (orgId, id) => da.getContact(orgFor(orgId), id),
    create: (orgId, input, consent) => da.createContact(requireRole(orgId, ["owner", "admin", "editor"]), me(), input, consent),
    update: (orgId, id, input) => da.updateContact(requireRole(orgId, ["owner", "admin", "editor"]), me(), id, input),
    remove: (orgId, id) => da.removeContact(requireRole(orgId, ["owner", "admin", "editor"]), id),
    recordConsent: (orgId, id, input) => da.recordConsent(requireRole(orgId, ["owner", "admin", "editor"]), me(), id, input),
    suppress: (orgId, id) => da.suppress(requireRole(orgId, ["owner", "admin", "editor"]), me(), id),
    unsuppress: (orgId, id) => da.unsuppress(requireRole(orgId, ["owner", "admin", "editor"]), me(), id),
    bulk: (orgId, sel, action) => da.bulkContacts(requireRole(orgId, ["owner", "admin", "editor"]), me(), sel, action),
  },
  lists: {
    list: (orgId) => da.listLists(orgFor(orgId)),
    get: (orgId, id) => da.getList(orgFor(orgId), id),
    create: (orgId, input) => da.createList(requireRole(orgId, ["owner", "admin", "editor"]), input),
    update: (orgId, id, input) => da.updateList(requireRole(orgId, ["owner", "admin", "editor"]), id, input),
    remove: (orgId, id) => da.removeList(requireRole(orgId, ["owner", "admin", "editor"]), id),
  },
  segments: {
    list: (orgId) => da.listSegments(orgFor(orgId)),
    get: (orgId, id) => da.getSegment(orgFor(orgId), id),
    create: (orgId, input) => da.createSegment(requireRole(orgId, ["owner", "admin", "editor"]), input),
    update: (orgId, id, input) => da.updateSegment(requireRole(orgId, ["owner", "admin", "editor"]), id, input),
    remove: (orgId, id) => da.removeSegment(requireRole(orgId, ["owner", "admin", "editor"]), id),
    preview: (orgId, def) => da.previewSegment(orgFor(orgId), def),
  },
  imports: {
    upload: (orgId, file) => da.uploadImport(requireRole(orgId, ["owner", "admin", "editor"]), file),
    validate: (orgId, id, cfg) => da.validateImport(requireRole(orgId, ["owner", "admin", "editor"]), id, cfg),
    start: (orgId, id, cfg) => da.startImport(requireRole(orgId, ["owner", "admin", "editor"]), me(), id, cfg),
    get: (orgId, id) => da.getImport(orgFor(orgId), id),
    list: (orgId) => da.listImports(orgFor(orgId)),
    errorReport: (orgId, id) => da.importErrorReport(orgFor(orgId), id),
  },
  templates: {
    list: (orgId, f) => dc.listTemplates(orgFor(orgId), f),
    get: (orgId, id) => dc.getTemplate(orgFor(orgId), id),
    create: (orgId, input) => dc.createTemplate(requireRole(orgId, ["owner", "admin", "editor"]), me().name, input),
    update: (orgId, id, input, rev) => dc.updateTemplate(requireRole(orgId, ["owner", "admin", "editor"]), me().name, id, input, rev),
    duplicate: (orgId, id) => dc.duplicateTemplate(requireRole(orgId, ["owner", "admin", "editor"]), me().name, id),
    remove: (orgId, id) => dc.removeTemplate(requireRole(orgId, ["owner", "admin", "editor"]), id),
    importFile: (orgId, file) => dc.importFile(requireRole(orgId, ["owner", "admin", "editor"]), file),
  },
  assets: {
    list: (orgId) => dc.listAssets(orgFor(orgId)),
    upload: (orgId, file) => dc.uploadAsset(requireRole(orgId, ["owner", "admin", "editor"]), file),
    remove: (orgId, id) => dc.removeAsset(requireRole(orgId, ["owner", "admin", "editor"]), id),
  },
  campaigns: {
    list: (orgId, q) => dc.listCampaigns(orgFor(orgId), q),
    get: (orgId, id) => dc.getCampaign(orgFor(orgId), id),
    create: (orgId, input) => dc.createCampaign(requireRole(orgId, ["owner", "admin", "editor"]), me().name, input),
    update: (orgId, id, patch, rev) => dc.updateCampaign(requireRole(orgId, ["owner", "admin", "editor"]), me().name, id, patch, rev),
    duplicate: (orgId, id) => dc.duplicateCampaign(requireRole(orgId, ["owner", "admin", "editor"]), me().name, id),
    remove: (orgId, id) => dc.removeCampaign(requireRole(orgId, ["owner", "admin", "editor"]), id),
    recipients: (orgId, audience) => dc.campaignRecipients(orgFor(orgId), audience),
    sendingOptions: (orgId, id) => dc.campaignSendingOptions(orgFor(orgId), id),
    preflight: (orgId, id) => dc.campaignPreflight(orgFor(orgId), id),
    async testRecipients(orgId) {
      await wait(200);
      orgFor(orgId);
      const ids = (memberships.get(orgId) ?? []).map((m) => m.userId);
      return [...users.values()].filter((u) => ids.includes(u.id)).map((u) => ({ email: u.email, source: "member" as const }));
    },
    sendTest: async (orgId, id) => {
      requireRole(orgId, ["owner", "admin", "editor"]);
      const c = await dc.getCampaign(orgFor(orgId), id);
      return unavailable(`POST /v1/orgs/:org/campaigns/:id/tests (sends through ${c.provider ? { ses: "Amazon SES", gmail: "Gmail", microsoft: "Microsoft Outlook", zoho: "Zoho Mail" }[c.provider] : "the campaign's provider"} and reports the provider's message id). Demo mode doesn't send email`);
    },
    getTest: async () => {
      throw new ApiError("not_found", "That test send doesn't exist.");
    },
    launch: (orgId, id, input) => dc.launch(requireRole(orgId, ["owner", "admin", "editor"]), me().name, id, input),
    unschedule: (orgId, id) => dc.unschedule(requireRole(orgId, ["owner", "admin", "editor"]), me().name, id),
    pause: (orgId, id) => dc.pause(requireRole(orgId, ["owner", "admin", "editor"]), me().name, id),
    resume: (orgId, id, key) => dc.resume(requireRole(orgId, ["owner", "admin", "editor"]), me().name, id, key),
    cancel: (orgId, id) => dc.cancel(requireRole(orgId, ["owner", "admin", "editor"]), me().name, id),
  },
  analytics: {
    overview: (orgId, q) => dy.overview(orgFor(orgId), q),
    export: async (orgId, q, format) => {
      await wait(400);
      return dy.exportOverview(orgFor(orgId), q, format);
    },
    campaignReport: (orgId, id) => dy.campaignReport(orgFor(orgId), id),
    campaignRecipients: (orgId, id, q) => dy.campaignRecipients(orgFor(orgId), id, q),
    recipientEvents: (orgId, id, email) => dy.recipientEvents(orgFor(orgId), id, email),
    exportCampaign: (orgId, id, section, format) => dy.exportCampaign(orgFor(orgId), id, section, format),
    events: (orgId, q) => dy.listEvents(orgFor(orgId), q),
    provider: (orgId, provider, range) => {
      const o = orgFor(orgId);
      return dy.providerAnalytics(o, o.slug, provider, range);
    },
    connectPostmaster: (orgId) => {
      requireRole(orgId, ["owner", "admin"]);
      return dy.connectPostmaster();
    },
  },
  tracking: {
    get: (orgId) => dy.getTracking(orgFor(orgId)),
    update: (orgId, input) => dy.updateTracking(requireRole(orgId, ["owner", "admin"]), me(), input),
  },
  deliverability: {
    overview: (orgId) => {
      const o = orgFor(orgId);
      return dy.deliverability(o, o.slug);
    },
  },
  suppressions: {
    list: (orgId, q) => dy.listSuppressions(orgFor(orgId), q),
    get: (orgId, id) => dy.getSuppression(orgFor(orgId), id),
    add: (orgId, input) => dy.addSuppressions(requireRole(orgId, ["owner", "admin", "editor"]), me(), input),
    review: (orgId, id, note) => dy.reviewSuppression(requireRole(orgId, ["owner", "admin", "editor"]), me(), id, note),
    lift: (orgId, id, reason) => dy.liftSuppression(requireRole(orgId, ["owner", "admin", "editor"]), me(), id, reason),
    export: async (orgId, q) => {
      await wait(400);
      return dy.exportSuppressions(orgFor(orgId), q);
    },
  },
  sending: {
    overview: (orgId) => {
      const o = orgFor(orgId);
      return dsn.overview(o, o.slug);
    },
    campaign: (orgId, id) => {
      const o = orgFor(orgId);
      return dsn.campaignSending(o, o.slug, id);
    },
    messages: (orgId, q) => {
      const o = orgFor(orgId);
      return dsn.listMessages(o, o.role, q);
    },
    message: (orgId, id) => {
      const o = orgFor(orgId);
      return dsn.getMessage(o, o.role, id);
    },
    retryFailed: (orgId, id, input) => {
      const o = requireRole(orgId, ["owner", "admin", "editor"]);
      return dsn.retryFailed(o, me(), o.slug, id, input);
    },
    rules: () => dsn.rules(),
    exportMessages: async (orgId, q) => {
      const o = orgFor(orgId);
      await wait(400);
      return dsn.exportMessages(o, o.role, q);
    },
  },
  alerts: {
    list: (orgId, q) => {
      const o = orgFor(orgId);
      return dy.listAlerts(o, o.slug, q);
    },
    acknowledge: (orgId, id, note) => {
      const o = requireRole(orgId, ["owner", "admin", "editor"]);
      return dy.acknowledgeAlert(o, o.slug, me(), id, note);
    },
  },
  billing: {
    async createCheckout(orgId, plan) {
      await wait();
      requireRole(orgId, ["owner"]);
      const price = PLAN_CATALOG.plans.find((p) => p.id === plan)?.prices.monthly ?? 0;
      return { orderId: `order_demo_${plan}_${Date.now()}`, amountPaise: Math.round(price * 1.18), currency: "INR", keyId: "rzp_demo" };
    },
    async confirmPayment(orgId, { orderId, signature }) {
      await wait(800);
      const o = orgs.get(orgId)!;
      requireRole(orgId, ["owner"]);
      if (!orderId.startsWith("order_demo_plan_") && !orderId.startsWith("order_demo_credits_")) {
        // Onboarding's first purchase.
        if (signature !== "demo_ok") {
          o.billing.lastPayment = { status: "failed", at: new Date().toISOString(), reason: "The bank declined the payment." };
          throw new ApiError("payment_failed", "Your payment didn't go through. The bank declined it. No money was taken.");
        }
        o.plan = orderId.split("_")[2] as OrgDetail["plan"];
        o.checklist.plan = true;
        o.billing.lastPayment = { status: "succeeded", at: new Date().toISOString() };
        dac.recordFirstPlan(orgFor(orgId), o.plan);
        return orgFor(orgId);
      }
      try {
        const plan = dac.settleOrder(orgFor(orgId), orderId, signature);
        if (plan) {
          o.plan = plan;
          o.checklist.plan = true;
        }
        o.billing.lastPayment = { status: "succeeded", at: new Date().toISOString() };
      } catch (e) {
        if (e instanceof ApiError && e.code === "payment_failed") o.billing.lastPayment = { status: "failed", at: new Date().toISOString(), reason: e.message };
        throw e;
      }
      return orgFor(orgId);
    },
    async selectFree(orgId) {
      await wait();
      requireRole(orgId, ["owner"]);
      const o = orgs.get(orgId)!;
      o.plan = "free";
      o.checklist.plan = true;
      dac.onPlanFree(orgFor(orgId));
      return orgFor(orgId);
    },
    catalog: (orgId) => dac.catalog(orgFor(orgId)),
    subscription: (orgId) => dac.subscription(requireRole(orgId, ["owner", "admin"])),
    usage: (orgId) => dac.usage(orgFor(orgId), teamCount(orgId)),
    previewChange: (orgId, input) => dac.previewChange(requireRole(orgId, ["owner"]), teamCount(orgId), input),
    changePlan: (orgId, input) => dac.changePlan(requireRole(orgId, ["owner"]), teamCount(orgId), input),
    cancelSubscription: (orgId, input) => dac.cancelSubscription(requireRole(orgId, ["owner"]), input.reason),
    keepSubscription: (orgId) => dac.keepSubscription(requireRole(orgId, ["owner"])),
    buyCredits: (orgId, input) => dac.buyCredits(requireRole(orgId, ["owner"]), input),
    payment: (orgId, id) => dac.payment(requireRole(orgId, ["owner", "admin"]), id),
    payments: (orgId) => dac.payments(requireRole(orgId, ["owner", "admin"])),
    paymentMethods: (orgId) => dac.paymentMethods(requireRole(orgId, ["owner", "admin"])),
    addPaymentMethod: (orgId) => (requireRole(orgId, ["owner"]), dac.addPaymentMethod()),
    setDefaultPaymentMethod: (orgId, id) => dac.setDefaultMethod(requireRole(orgId, ["owner"]), id),
    removePaymentMethod: (orgId, id) => dac.removeMethod(requireRole(orgId, ["owner"]), id),
    invoices: (orgId) => dac.invoices(requireRole(orgId, ["owner", "admin"])),
    downloadInvoice: (orgId) => (requireRole(orgId, ["owner", "admin"]), dac.downloadInvoice()),
  },
  account: {
    async profile() {
      await wait(250);
      return accountProfile();
    },
    async updateProfile({ name, language }) {
      await wait();
      const u = me();
      if (name.trim().length < 2) throw new ApiError("validation", "Enter your name.", { name: "Enter your name." });
      dac.setLanguage(u, language);
      u.name = name.trim();
      return accountProfile();
    },
    async changeEmail({ email, password }) {
      await wait();
      const u = me();
      const key = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(key)) throw new ApiError("validation", "Enter a valid email address.", { email: "Enter a valid email address." });
      if (key === u.email) throw new ApiError("validation", "That's already your email address.", { email: "That's your current address." });
      if (users.has(key)) throw new ApiError("email_taken", "Another account uses that address.", { email: "Another account uses this address." });
      if (u.password !== password) throw new ApiError("invalid_credentials", "Your password is incorrect.", { password: "Incorrect password." });
      dac.startEmailChange(u, key);
      return accountProfile();
    },
    async verifyEmailChange(code) {
      await wait();
      checkCode(code);
      const u = me();
      const next = dac.finishEmailChange(u);
      users.delete(u.email);
      u.email = next;
      users.set(next, u);
      return accountProfile();
    },
    async cancelEmailChange() {
      await wait(250);
      dac.cancelEmailChange(me());
      return accountProfile();
    },
    async changePassword({ current: cur, next }) {
      await wait();
      const u = me();
      if (u.password !== cur) throw new ApiError("invalid_credentials", "Your current password is incorrect.", { current: "Incorrect password." });
      if (next === cur) throw new ApiError("validation", "Choose a password you haven't used here.", { next: "Use a different password." });
      if (next.length < 10 || !/[A-Za-z]/.test(next) || !/\d/.test(next) || next.toLowerCase().includes(u.email.split("@")[0]!.toLowerCase())) throw new ApiError("validation", "Choose a stronger password.", { next: "Choose a stronger password that meets all four rules." });
      u.password = next;
      dac.passwordChanged(u);
    },
    async setEmailCode(enabled, password) {
      await wait();
      const u = me();
      if (u.password !== password) throw new ApiError("invalid_credentials", "Your password is incorrect.", { password: "Incorrect password." });
      u.otpEnabled = enabled;
      return accountProfile();
    },
    async startAuthenticator() {
      await wait();
      throw new ApiError("demo_unavailable", "Authenticator app setup needs the Mailer API (POST /v1/me/two-factor/totp): the secret and recovery codes are generated and stored there. Nothing was changed.");
    },
    sessions: () => dac.sessions(me()),
    revokeSession: (id) => dac.revokeSession(me(), id),
    revokeOtherSessions: () => dac.revokeOthers(me()),
    notificationPrefs: () => dac.prefs(me()),
    updateNotificationPrefs: (p) => dac.updatePrefs(me(), p),
    async deletionCheck() {
      await wait(300);
      const u = me();
      const blockers = orgsFor(u.id)
        .filter((o) => o.role === "owner")
        .filter((o) => (memberships.get(o.id) ?? []).filter((m) => m.role === "owner").length === 1)
        .map((o) => {
          const others = (memberships.get(o.id) ?? []).length - 1;
          return others
            ? { text: `You're the only Owner of ${o.name}, which has ${others} other member${others > 1 ? "s" : ""}. Make someone else an Owner, or delete the organization.`, href: `/app/${o.slug}/team` }
            : { text: `You're the only member of ${o.name}. Delete the organization first.`, href: `/app/${o.slug}/settings/privacy` };
        });
      return { blockers, graceDays: 14, effects: ["You're signed out everywhere and can't sign in again.", "You're removed from every organization. Organizations and their data stay with their other members.", "Your name stays on records you created, such as campaigns, so your team's history stays accurate.", "After 14 days your account can't be restored."] };
    },
    async deleteAccount({ password, confirm }) {
      await wait();
      const u = me();
      if (confirm !== "DELETE") throw new ApiError("validation", "Type DELETE to confirm.", { confirm: "Type DELETE in capitals." });
      if (u.password !== password) throw new ApiError("invalid_credentials", "Your password is incorrect.", { password: "Incorrect password." });
      const check = await demoApi.account.deletionCheck();
      if (check.blockers.length) throw new ApiError("validation", check.blockers[0]!.text);
      throw new ApiError("demo_unavailable", "Deleting an account needs the Mailer API (POST /v1/me/delete). Nothing was deleted.");
    },
  },
  privacy: {
    settings: (orgId) => dac.privacySettings(orgFor(orgId)),
    updateSettings: (orgId, input) => dac.updatePrivacy(requireRole(orgId, ["owner", "admin"]), input),
    acceptDpa: (orgId) => dac.acceptDpa(requireRole(orgId, ["owner"]), me()),
    exports: (orgId) => dac.listExports(requireRole(orgId, ["owner", "admin"])),
    requestExport: (orgId, input) => dac.requestExport(requireRole(orgId, ["owner", "admin"]), me(), input),
    downloadExport: (orgId, id) => dac.downloadExport(requireRole(orgId, ["owner", "admin"]), id),
    orgDeletionCheck: (orgId) => dac.orgDeletionCheck(requireRole(orgId, ["owner"])),
    async deleteOrg(orgId, { confirmName, password }) {
      await wait();
      const o = requireRole(orgId, ["owner"]);
      if (confirmName.trim() !== o.name) throw new ApiError("validation", "Type the organization's name exactly.", { confirmName: `Type ${o.name}` });
      if (me().password !== password) throw new ApiError("invalid_credentials", "Your password is incorrect.", { password: "Incorrect password." });
      const check = await dac.orgDeletionCheck(o);
      if (check.blockers.length) throw new ApiError("validation", check.blockers[0]!.text);
      throw new ApiError("demo_unavailable", "Deleting an organization needs the Mailer API (POST /v1/orgs/:org/delete). Nothing was deleted.");
    },
  },
  support: {
    tickets: (orgId) => dac.listTickets(orgFor(orgId)),
    ticket: (orgId, id) => dac.getTicket(orgFor(orgId), id),
    reply: (orgId, id, body) => dac.replyTicket(orgFor(orgId), me(), id, body),
    close: (orgId, id) => dac.closeTicket(orgFor(orgId), id),
  },
};

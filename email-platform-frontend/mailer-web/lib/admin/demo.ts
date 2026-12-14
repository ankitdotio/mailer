/**
 * Demo transport for the admin console. An in-memory, seeded store labelled "Demo data" in the UI.
 * It applies the rules the real admin API must enforce: role permissions, MFA at sign-in,
 * step-up for high-risk actions, mandatory reasons, idempotency keys and an audit record for every
 * attempt (allowed or denied). Session state lives in memory only, never in browser storage.
 */
import { ApiError, type ProviderKey } from "@/lib/api/types";
import { PLAN_CATALOG, planById } from "@/lib/plan-config";
import type { AdminApi } from "./api";
import { kindName, reasonName, restrictionLabel, roleName, statusName } from "./labels";
import type {
  AbusePolicy,
  AbuseSignal,
  AccountStatus,
  AdminInvoice,
  AdminOrgDetail,
  AdminOrgSummary,
  AdminPayment,
  AdminPermission,
  AdminRole,
  AdminSession,
  AdminSessionRow,
  AdminUser,
  AuditAction,
  AuditEntry,
  BillingAdjustment,
  FailedJob,
  GlobalSuppression,
  Incident,
  InternalNote,
  OrgHistoryEntry,
  ProviderOps,
  Reasoned,
  Restriction,
  RolePermissionRow,
  SignalKind,
  SubscriptionState,
  SuppressionReason,
} from "./types";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NOW = Date.now();
const iso = (t: number) => new Date(t).toISOString();
const wait = (ms = 300) => new Promise((r) => setTimeout(r, ms));

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rng(seed: string) {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const maskEmail = (e: string) => {
  const [u, d] = e.split("@");
  return `${u![0]}${"•".repeat(Math.min(5, Math.max(3, u!.length - 1)))}@${d}`;
};

/* ================================================================== */
/* Admins, roles, permissions                                          */
/* ================================================================== */

const ADMINS: (AdminUser & { password: string })[] = [
  { id: "adm_meera", name: "Meera Nair", email: "meera.nair@mailer.example", role: "super_admin", password: "Admin#Pass2026" },
  { id: "adm_arjun", name: "Arjun Rao", email: "arjun.rao@mailer.example", role: "operations", password: "Admin#Pass2026" },
  { id: "adm_kavya", name: "Kavya Menon", email: "kavya.menon@mailer.example", role: "trust_safety", password: "Admin#Pass2026" },
  { id: "adm_sanjay", name: "Sanjay Gupta", email: "sanjay.gupta@mailer.example", role: "billing", password: "Admin#Pass2026" },
  { id: "adm_divya", name: "Divya Shah", email: "divya.shah@mailer.example", role: "support", password: "Admin#Pass2026" },
];
export const DEMO_ADMINS = ADMINS.map(({ password: _p, ...a }) => a);
const pub = (a: AdminUser): AdminUser => ({ id: a.id, name: a.name, email: a.email, role: a.role });

const PERMS: { permission: AdminPermission; label: string; roles: AdminRole[]; stepUp: boolean }[] = [
  { permission: "orgs.view", label: "View organizations, usage and history", roles: ["super_admin", "operations", "trust_safety", "billing", "support"], stepUp: false },
  { permission: "orgs.notes", label: "Add internal notes", roles: ["super_admin", "operations", "trust_safety", "billing", "support"], stepUp: false },
  { permission: "review.decide", label: "Approve, reject or request information in account review", roles: ["super_admin", "trust_safety"], stepUp: true },
  { permission: "orgs.restrict", label: "Apply and remove sending restrictions", roles: ["super_admin", "trust_safety"], stepUp: true },
  { permission: "orgs.status", label: "Change account status (suspend, reactivate, close)", roles: ["super_admin", "trust_safety"], stepUp: true },
  { permission: "abuse.act", label: "Acknowledge and dismiss abuse signals", roles: ["super_admin", "trust_safety"], stepUp: false },
  { permission: "suppressions.manage", label: "Add suppressions, request and approve releases", roles: ["super_admin", "trust_safety"], stepUp: true },
  { permission: "suppressions.release_protected", label: "Release complaint, spam-trap and legal suppressions", roles: ["super_admin"], stepUp: true },
  { permission: "pii.reveal", label: "Reveal masked email addresses", roles: ["super_admin", "trust_safety", "support"], stepUp: false },
  { permission: "providers.operate", label: "Retry or discard failed jobs", roles: ["super_admin", "operations"], stepUp: false },
  { permission: "billing.view", label: "View subscriptions, payments and invoices", roles: ["super_admin", "billing", "support"], stepUp: false },
  { permission: "billing.adjust", label: "Issue credit notes and adjust email credits", roles: ["super_admin", "billing"], stepUp: true },
  { permission: "billing.refund", label: "Refund payments through Razorpay", roles: ["super_admin", "billing"], stepUp: true },
  { permission: "audit.view", label: "View and export the audit log", roles: ["super_admin", "trust_safety", "operations", "billing", "support"], stepUp: false },
  { permission: "admins.manage", label: "Revoke other admins' sessions", roles: ["super_admin"], stepUp: true },
];
const permsFor = (r: AdminRole) => PERMS.filter((p) => p.roles.includes(r)).map((p) => p.permission);

/* ================================================================== */
/* Session                                                             */
/* ================================================================== */

let session: (AdminSession & { id: string }) | null = null;
let challenge: { id: string; admin: AdminUser; attempts: number } | null = null;
const STEP_UP_MS = 5 * MIN;
const MFA_CODE = "123456";

function me(): AdminSession & { id: string } {
  if (!session) throw new ApiError("session_expired", "Your admin session has ended. Sign in again.");
  if (Date.parse(session.expiresAt) < Date.now()) {
    session = null;
    throw new ApiError("session_expired", "Your admin session reached its time limit. Sign in again.");
  }
  return session;
}

/** Throws forbidden (and audits the denial) unless the session holds the permission. */
function need(p: AdminPermission, what: string, org?: { id: string; name: string } | null) {
  const s = me();
  if (!s.permissions.includes(p)) {
    audit("access.denied", `Denied: ${what}`, org ?? null, null, { permission: p }, "denied");
    throw new ApiError("forbidden", `Your role (${roleName[s.admin.role]}) can't ${what}. The admin API refused the request.`);
  }
  if (PERMS.find((x) => x.permission === p)?.stepUp) {
    if (!s.stepUpValidUntil || Date.parse(s.stepUpValidUntil) < Date.now()) throw new ApiError("step_up_required", "Confirm it's you with your authenticator code to continue.");
  }
}

function reasoned(input: Reasoned) {
  if (!input.reason || input.reason.trim().length < 10) throw new ApiError("validation", "Give a reason of at least 10 characters. It's stored in the audit log.", { reason: "At least 10 characters." });
  if (!input.idempotencyKey) throw new ApiError("validation", "Missing idempotency key.");
}
const done = new Map<string, unknown>();
async function once<T>(key: string, fn: () => T | Promise<T>): Promise<T> {
  if (done.has(key)) return done.get(key) as T;
  const r = await fn();
  done.set(key, r);
  return r;
}

/* ================================================================== */
/* Audit                                                               */
/* ================================================================== */

const auditLog: AuditEntry[] = [];
let auditSeq = 1000;
function audit(action: AuditAction, summary: string, org: { id: string; name: string } | null, reason: string | null, details: AuditEntry["details"] = {}, result: AuditEntry["result"] = "success", at = Date.now(), who?: AdminUser): AuditEntry {
  const a = who ?? session?.admin ?? ADMINS[0]!;
  const e: AuditEntry = { id: `aud_${++auditSeq}`, at: iso(at), admin: pub(a), action, summary, orgId: org?.id ?? null, orgName: org?.name ?? null, reason, details, result, ip: "10.20.•.•", sessionId: session?.id ?? "ses_seed" };
  auditLog.unshift(e);
  return e;
}

/* ================================================================== */
/* Organizations                                                       */
/* ================================================================== */

interface Org {
  s: AdminOrgSummary;
  d: Omit<AdminOrgDetail, keyof AdminOrgSummary>;
  ownerEmailFull: string;
  history: OrgHistoryEntry[];
}
const orgs: Org[] = [];
const INDUSTRIES = ["E-commerce / D2C", "SaaS", "Education", "Travel", "Financial services", "Healthcare", "Media", "Food and beverage", "Real estate", "Non-profit"];
const NAMES = ["Pinecrest Books", "Monsoon Apparel", "Tarang Music", "Vistara Homes", "Greenleaf Organics", "Coral Dental", "Pixel Forge", "Udaan Logistics", "Chai Point Cafe", "Sahyadri Treks", "Northwind Analytics", "Bluepeak Fitness", "Lotus Wellness", "Kite Robotics", "Mango Mobile", "Riverbend School", "Spice Route Exports", "Aarna Jewels", "Halo Insurance Brokers", "Zenith Coworking", "Indigo Craft", "Peppermint Kids", "Atlas Recruit", "Neem Skincare", "Brightpath Tutors", "Copperline Hardware", "Ember Candles", "Fable Studio", "Granite Legal", "Harbor Shipping", "Ivy Events", "Juno Pets", "Kairos Clinics", "Lantern Books"];
const OWNER_FIRST = ["Aditi", "Rohan", "Sneha", "Vikram", "Ishaan", "Pooja", "Karan", "Ananya", "Farhan", "Lakshmi", "Nikhil", "Tanvi"];
const OWNER_LAST = ["Kapoor", "Iyer", "Banerjee", "Reddy", "Joshi", "Khan", "Pillai", "Desai", "Chatterjee", "Bose"];

interface Seed {
  id: string;
  name: string;
  plan: AdminOrgSummary["plan"];
  sub: SubscriptionState;
  status: AccountStatus;
  review: AdminOrgSummary["review"];
  risk: AdminOrgSummary["risk"];
  industry: string;
  providers: ProviderKey[];
  sent30d: number;
  bounce: number;
  complaint: number;
  ageDays: number;
  website?: string;
  checks?: AdminOrgDetail["business"]["checks"];
  useCase?: string;
  volume?: string;
  source?: string;
}

const NOTABLE: Seed[] = [
  { id: "org_acme", name: "Acme Retail", plan: "growth", sub: "active", status: "active", review: "approved", risk: "low", industry: "E-commerce / D2C", providers: ["ses", "gmail", "microsoft"], sent30d: 412_380, bounce: 0.011, complaint: 0.0004, ageDays: 63, website: "acme.example" },
  { id: "org_brightcart", name: "BrightCart", plan: "free", sub: "none", status: "under_review", review: "pending", risk: "low", industry: "E-commerce / D2C", providers: ["ses"], sent30d: 0, bounce: 0, complaint: 0, ageDays: 1, website: "brightcart.in", useCase: "Order confirmations and a monthly newsletter to customers who opted in at checkout.", volume: "Under 10,000", source: "Checkout opt-in on brightcart.in" },
  { id: "org_lumen", name: "Lumen Health Labs", plan: "starter", sub: "active", status: "under_review", review: "needs_info", risk: "elevated", industry: "Healthcare", providers: ["ses", "microsoft"], sent30d: 1_840, bounce: 0.018, complaint: 0, ageDays: 6, website: "lumenlabs.example", useCase: "Lab report ready notifications and seasonal health check-up offers.", volume: "10,000–50,000", source: "Patients registered at collection centres", checks: [
    { label: "Website reachable", result: "pass", detail: "lumenlabs.example responded with HTTP 200." },
    { label: "Sending domain matches website", result: "pass", detail: "Domain reports.lumenlabs.example is a subdomain of the website." },
    { label: "GSTIN status", result: "pass", detail: "Active, legal name matches." },
    { label: "Consent source", result: "warn", detail: "Marketing consent at collection centres isn't evidenced. Information requested." },
    { label: "Health data in content", result: "warn", detail: "Customer declared lab results in email bodies. Policy needs links, not results." },
  ] },
  { id: "org_quickloans", name: "QuickLoans Express", plan: "starter", sub: "active", status: "under_review", review: "pending", risk: "high", industry: "Financial services", providers: ["ses"], sent30d: 0, bounce: 0, complaint: 0, ageDays: 2, website: "quickloans-xpress.example", useCase: "Instant loan offers to a purchased list of salaried professionals.", volume: "Over 5,00,000", source: "Purchased from a data vendor", checks: [
    { label: "Website reachable", result: "warn", detail: "Domain registered 9 days ago; site is a single landing page." },
    { label: "Sending domain matches website", result: "pass", detail: "offers.quickloans-xpress.example" },
    { label: "GSTIN status", result: "fail", detail: "GSTIN doesn't match the legal name provided." },
    { label: "Consent source", result: "fail", detail: "Purchased lists aren't allowed under Mailer's acceptable use policy." },
    { label: "Signup email", result: "warn", detail: "Owner signed up with a free mailbox address." },
  ] },
  { id: "org_nimbus", name: "Nimbus Travel", plan: "growth", sub: "active", status: "restricted", review: "approved", risk: "high", industry: "Travel", providers: ["ses", "gmail"], sent30d: 186_220, bounce: 0.061, complaint: 0.0012, ageDays: 140, website: "nimbustravel.example" },
  { id: "org_promoblast", name: "PromoBlast Media", plan: "starter", sub: "past_due", status: "suspended", review: "approved", risk: "high", industry: "Media", providers: ["ses", "zoho"], sent30d: 58_400, bounce: 0.034, complaint: 0.0042, ageDays: 88, website: "promoblast.example" },
  { id: "org_saffron", name: "Saffron Foods", plan: "growth", sub: "active", status: "active", review: "approved", risk: "low", industry: "Food and beverage", providers: ["ses", "gmail", "zoho"], sent30d: 233_910, bounce: 0.009, complaint: 0.0003, ageDays: 210, website: "saffronfoods.example" },
  { id: "org_orbit", name: "Orbit SaaS", plan: "scale", sub: "active", status: "active", review: "approved", risk: "low", industry: "SaaS", providers: ["ses", "microsoft"], sent30d: 1_284_000, bounce: 0.006, complaint: 0.0002, ageDays: 400, website: "orbitsaas.example" },
  { id: "org_kirana", name: "Kirana Connect", plan: "starter", sub: "past_due", status: "active", review: "approved", risk: "low", industry: "E-commerce / D2C", providers: ["gmail"], sent30d: 12_480, bounce: 0.014, complaint: 0.0005, ageDays: 95, website: "kiranaconnect.example" },
  { id: "org_eduspark", name: "EduSpark Academy", plan: "growth", sub: "active", status: "active", review: "approved", risk: "elevated", industry: "Education", providers: ["ses", "gmail"], sent30d: 96_300, bounce: 0.022, complaint: 0.0009, ageDays: 180, website: "eduspark.example" },
];

function buildOrgs() {
  const seeds: Seed[] = [...NOTABLE];
  NAMES.forEach((name, i) => {
    const r = rng(name);
    const plan = (["free", "starter", "starter", "growth", "growth", "scale"] as const)[Math.floor(r() * 6)]!;
    const providers: ProviderKey[] = ["ses"];
    if (r() > 0.4) providers.push("gmail");
    if (r() > 0.6) providers.push("microsoft");
    if (r() > 0.8) providers.push("zoho");
    const pending = i % 11 === 3;
    seeds.push({
      id: `org_${name.toLowerCase().replace(/[^a-z]+/g, "_")}`,
      name,
      plan,
      sub: plan === "free" ? "none" : r() > 0.93 ? "past_due" : r() > 0.95 ? "cancelled" : "active",
      status: pending ? "under_review" : "active",
      review: pending ? "pending" : "approved",
      risk: r() > 0.88 ? "elevated" : "low",
      industry: INDUSTRIES[Math.floor(r() * INDUSTRIES.length)]!,
      providers,
      sent30d: pending ? 0 : Math.round((plan === "free" ? 1500 : plan === "starter" ? 14000 : plan === "growth" ? 70000 : 420000) * (0.4 + r())),
      bounce: pending ? 0 : 0.004 + r() * 0.016,
      complaint: pending ? 0 : r() * 0.0007,
      ageDays: pending ? 1 + Math.floor(r() * 4) : 20 + Math.floor(r() * 360),
    });
  });
  for (const sd of seeds) orgs.push(makeOrg(sd));
}

function makeOrg(sd: Seed): Org {
  const r = rng(sd.id);
  const first = OWNER_FIRST[Math.floor(r() * OWNER_FIRST.length)]!;
  const last = OWNER_LAST[Math.floor(r() * OWNER_LAST.length)]!;
  const domain = sd.website ?? `${sd.name.toLowerCase().replace(/[^a-z]+/g, "")}.example`;
  const ownerEmailFull = sd.id === "org_acme" ? "demo@mailer.example" : sd.id === "org_quickloans" ? "quickloans.owner@gmail.example" : `${first.toLowerCase()}@${domain}`;
  const ownerName = sd.id === "org_acme" ? "Priya Sharma" : `${first} ${last}`;
  const created = NOW - sd.ageDays * DAY;
  const plan = planById(sd.plan)!;
  const price = plan.prices.monthly;
  const accounts: Record<ProviderKey, string> = { ses: `mail.${domain}`, gmail: `marketing@${domain}`, microsoft: `sales@${domain}`, zoho: `news@${domain}` };
  const labels: string[] = [];
  const sent: number[] = [];
  const bounced: number[] = [];
  const complaints: number[] = [];
  for (let i = 29; i >= 0; i--) {
    const t = NOW - i * DAY;
    labels.push(new Date(t).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }));
    const spike = sd.id === "org_eduspark" && i < 2 ? 4.5 : sd.id === "org_nimbus" && i < 6 && i > 1 ? 1.8 : 1;
    const v = sd.sent30d === 0 || (sd.id === "org_nimbus" && i < 2) ? 0 : Math.round((sd.sent30d / 30) * (0.55 + r() * 0.9) * spike);
    sent.push(v);
    const b = sd.id === "org_nimbus" && i < 7 ? sd.bounce * 1.6 : sd.bounce;
    bounced.push(Math.round(v * b * (0.7 + r() * 0.6)));
    complaints.push(Math.round(v * sd.complaint * (0.5 + r())));
  }
  const sentToday = sent[sent.length - 1]!;
  const status = (p: ProviderKey): AdminOrgDetail["connections"][number]["status"] => (sd.id === "org_acme" && p === "microsoft" ? "needs_reauth" : sd.id === "org_kirana" && p === "gmail" ? "expired" : "connected");
  const perm: Record<ProviderKey, string[]> = { ses: ["Sending identity (Mailer's AWS account)"], gmail: ["Send email on your behalf", "See your email address"], microsoft: ["Send mail as you", "Sign you in and read your profile", "Maintain access"], zoho: ["Read account details", "Create messages"] };
  const bounceRate = sd.sent30d ? sd.bounce : null;
  const complaintRate = sd.sent30d ? sd.complaint : null;
  const restrictionList: Restriction[] = [];
  if (sd.id === "org_nimbus") restrictionList.push({ id: "rst_nimbus_cap", type: "daily_cap", dailyCap: 5_000, reason: "Bounce rate 6.1% over 7 days after importing an old list. Capped while they clean it.", appliedBy: "Kavya Menon", appliedAt: iso(NOW - 2 * DAY), expiresAt: iso(NOW + 5 * DAY) });
  if (sd.id === "org_promoblast") restrictionList.push({ id: "rst_promo_pause", type: "pause_all", reason: "Complaint rate 0.42% across SES and Zoho; recipients report never signing up.", appliedBy: "Kavya Menon", appliedAt: iso(NOW - 4 * DAY), expiresAt: null });
  if (sd.id === "org_eduspark") restrictionList.push({ id: "rst_edu_mkt", type: "block_provider", provider: "gmail", reason: "Marketing through a personal Gmail mailbox exceeded what the account owner declared.", appliedBy: "Meera Nair", appliedAt: iso(NOW - 9 * DAY), expiresAt: iso(NOW + 21 * DAY) });
  const notes: InternalNote[] = [];
  if (sd.id === "org_nimbus") notes.push({ id: "nt_n1", author: "Kavya Menon", body: "Spoke to their ops lead. They imported a 2019 list. Asked them to run it through re-permission before lifting the cap.", at: iso(NOW - 2 * DAY + 3 * HOUR), pinned: true });
  if (sd.id === "org_lumen") notes.push({ id: "nt_l1", author: "Kavya Menon", body: "Requested consent form sample and a template without lab values. Waiting on the customer.", at: iso(NOW - 3 * DAY), pinned: true });
  if (sd.id === "org_acme") notes.push({ id: "nt_a1", author: "Divya Shah", body: "Customer asked about Outlook reauth prompts; pointed them to Integrations. No action needed from us.", at: iso(NOW - 1 * DAY), pinned: false });
  const reviewer = sd.review === "approved" ? "Kavya Menon" : null;
  const sum: AdminOrgSummary = {
    id: sd.id,
    name: sd.name,
    slug: sd.id.replace(/^org_/, "").replace(/_/g, "-"),
    plan: sd.plan,
    subscription: sd.sub,
    status: sd.status,
    review: sd.review,
    risk: sd.risk,
    country: "India",
    industry: sd.industry,
    createdAt: iso(created),
    ownerName,
    ownerEmail: maskEmail(ownerEmailFull),
    sent30d: sd.sent30d,
    bounceRate,
    complaintRate,
    providers: sd.providers,
    openSignals: 0,
    restrictions: restrictionList.length,
  };
  const d: Org["d"] = {
    business: {
      legalName: `${sd.name} Private Limited`,
      website: `https://${domain}`,
      industry: sd.industry,
      country: "India",
      gstin: sd.id === "org_brightcart" ? null : `29${"ABCDE".slice(0, 5)}${String(1000 + Math.floor(r() * 8999))}F1Z${Math.floor(r() * 9)}`,
      address: `${10 + Math.floor(r() * 200)}, ${["MG Road, Bengaluru", "Bandra West, Mumbai", "Sector 62, Noida", "Anna Salai, Chennai", "Banjara Hills, Hyderabad"][Math.floor(r() * 5)]}`,
      expectedMonthlyVolume: sd.volume ?? (sd.plan === "scale" ? "Over 5,00,000" : sd.plan === "growth" ? "50,000–1,00,000" : "10,000–50,000"),
      useCase: sd.useCase ?? "Newsletters, product updates and transactional email to customers who signed up on the website.",
      contactSource: sd.source ?? "Website sign-up forms and customer accounts",
      checks: sd.checks ?? [
        { label: "Website reachable", result: "pass", detail: `${domain} responded with HTTP 200.` },
        { label: "Sending domain matches website", result: "pass", detail: `mail.${domain}` },
        { label: "GSTIN status", result: sd.id === "org_brightcart" ? "pending" : "pass", detail: sd.id === "org_brightcart" ? "No GSTIN provided (allowed below the registration threshold)." : "Active, legal name matches." },
        { label: "Consent source", result: "pass", detail: "Self-declared opt-in at sign-up." },
      ],
      submittedAt: iso(created + HOUR),
    },
    owner: { name: ownerName, email: maskEmail(ownerEmailFull), emailVerified: true, mfaEnabled: r() > 0.5 || sd.id === "org_acme", signedUpAt: iso(created), lastSignInAt: iso(NOW - Math.floor(r() * 3 * DAY)), members: 1 + Math.floor(r() * 6) },
    billing: { plan: sd.plan, interval: "monthly", status: sd.sub, mrrPaise: price && sd.sub !== "none" && sd.sub !== "cancelled" ? price : null, nextBillingDate: sd.sub === "active" || sd.sub === "past_due" ? iso(NOW + Math.floor(r() * 28) * DAY) : null, credits: sd.id === "org_acme" ? 5000 : 0, lastPayment: null },
    usage: {
      period: { start: iso(NOW - 16 * DAY), end: iso(NOW + 14 * DAY) },
      emails: { used: Math.round(sd.sent30d * 0.55), limit: plan.limits.emailsPerMonth },
      contacts: { used: Math.round((plan.limits.contacts ?? 50_000) * (0.2 + r() * 0.6)), limit: plan.limits.contacts },
      dailyLimit: sd.review === "approved" ? (sd.plan === "scale" ? 200_000 : sd.plan === "growth" ? 50_000 : 10_000) : null,
      sentToday,
      routes: sd.providers.map((p) => ({ provider: p, account: accounts[p], sentToday: p === "ses" ? Math.round(sentToday * 0.8) : Math.round(sentToday * 0.2 / Math.max(1, sd.providers.length - 1)), sent30d: p === "ses" ? Math.round(sd.sent30d * 0.8) : Math.round((sd.sent30d * 0.2) / Math.max(1, sd.providers.length - 1)), providerDailyLimit: p === "gmail" ? 2_000 : p === "microsoft" ? 10_000 : p === "zoho" ? null : 200_000, basis: p === "ses" ? "Shared Mailer SES quota" : p === "zoho" ? "Zoho doesn't publish a fixed limit for this plan" : "Provider's published mailbox limit" })),
      series: { labels, sent, bounced, complaints },
    },
    connections: sd.providers.map((p, i) => ({ id: `con_${sd.id}_${p}`, provider: p, account: accounts[p], status: status(p), permissions: perm[p], connectedAt: iso(created + (i + 1) * DAY), lastCheckAt: iso(NOW - Math.floor(r() * 6) * HOUR), lastError: status(p) === "needs_reauth" ? "invalid_grant: AADSTS50173 password changed" : status(p) === "expired" ? "invalid_grant: token expired after inactivity" : null })),
    domains: [
      { id: `dom_${sd.id}_1`, domain: `mail.${domain}`, status: sd.review === "pending" ? "pending" : "verified", dkim: sd.review === "pending" ? "pending" : "pass", spf: "pass", dmarc: r() > 0.3 ? "pass" : "not_set", verifiedAt: sd.review === "pending" ? null : iso(created + DAY), lastCheckedAt: iso(NOW - 2 * HOUR) },
      ...(r() > 0.6 || sd.id === "org_acme" ? [{ id: `dom_${sd.id}_2`, domain: `news.${domain}`, status: "failed" as const, dkim: "fail" as const, spf: "pass" as const, dmarc: "not_set" as const, verifiedAt: null, lastCheckedAt: iso(NOW - 5 * HOUR) }] : []),
    ],
    restrictionList,
    notes,
    reviewDecision: reviewer ? { decision: "approved", by: reviewer, at: iso(created + 20 * HOUR), reason: "Business verified; opt-in source acceptable.", dailyLimit: sd.plan === "scale" ? 200_000 : sd.plan === "growth" ? 50_000 : 10_000 } : null,
  };
  const history: OrgHistoryEntry[] = [
    { id: `h_${sd.id}_1`, at: iso(created), kind: "customer", actor: ownerName, summary: "Organization created", reason: null },
    { id: `h_${sd.id}_2`, at: iso(created + HOUR), kind: "customer", actor: ownerName, summary: "Submitted business details for review", reason: null },
  ];
  if (reviewer) history.push({ id: `h_${sd.id}_3`, at: iso(created + 20 * HOUR), kind: "admin", actor: reviewer, summary: `Review approved with a daily limit of ${d.usage.dailyLimit?.toLocaleString("en-IN")}`, reason: "Business verified; opt-in source acceptable." });
  if (d.domains[0]!.verifiedAt) history.push({ id: `h_${sd.id}_4`, at: d.domains[0]!.verifiedAt, kind: "system", actor: "Amazon SES", summary: `${d.domains[0]!.domain} verified`, reason: null });
  if (sd.plan !== "free") history.push({ id: `h_${sd.id}_5`, at: iso(created + 2 * DAY), kind: "customer", actor: ownerName, summary: `Subscribed to ${plan.name}`, reason: null });
  for (const x of restrictionList) history.push({ id: `h_${x.id}`, at: x.appliedAt, kind: "admin", actor: x.appliedBy, summary: `Restriction applied: ${restrictionLabel(x)}`, reason: x.reason });
  return { s: sum, d, ownerEmailFull, history };
}

const orgById = (id: string) => {
  const o = orgs.find((x) => x.s.id === id);
  if (!o) throw new ApiError("not_found", "No organization with that ID.");
  return o;
};
const ref = (o: Org) => ({ id: o.s.id, name: o.s.name });

/* ================================================================== */
/* Abuse signals                                                       */
/* ================================================================== */

const POLICY: AbusePolicy = { bounce: { warning: 0.02, critical: 0.05 }, complaint: { warning: 0.001, critical: 0.003 }, unsubscribe: { warning: 0.01 }, volumeSpikeMultiplier: 3, minimumVolume: 500, placeholder: true };
const signals: AbuseSignal[] = [];
function seedSignals() {
  const pct = (n: number, d = 2) => `${(n * 100).toFixed(d)}%`;
  const add = (o: string, kind: SignalKind, severity: AbuseSignal["severity"], value: string, threshold: string, detail: string, ago: number, status: AbuseSignal["status"] = "open", provider: ProviderKey | null = null, handledBy: string | null = null) => {
    const org = orgById(o);
    signals.push({ id: `sig_${signals.length + 1}`, orgId: o, orgName: org.s.name, kind, severity, value, threshold, window: kind === "volume_spike" ? "24 hours vs 14-day median" : "7 days", detail, provider, detectedAt: iso(NOW - ago), status, handledBy });
  };
  add("org_nimbus", "bounce_rate", "critical", "6.10%", `≥ ${pct(POLICY.bounce.critical, 0)}`, "Hard bounces concentrated on addresses last mailed in 2019. 71% of bounces are 'mailbox does not exist'.", 2 * DAY + HOUR, "actioned", "ses", "Kavya Menon");
  add("org_promoblast", "complaint_rate", "critical", "0.42%", `≥ ${pct(POLICY.complaint.critical, 1)}`, "Complaints from Gmail and Yahoo users through SES feedback loops; Zoho route shows similar unsubscribe surge.", 4 * DAY, "actioned", null, "Kavya Menon");
  add("org_eduspark", "volume_spike", "warning", "4.5× median", `≥ ${POLICY.volumeSpikeMultiplier}×`, "43,100 emails in 24 hours against a 14-day median of 9,600. New list 'Webinar leads Nov' used.", 5 * HOUR);
  add("org_eduspark", "unsubscribe_spike", "warning", "1.6%", `≥ ${pct(POLICY.unsubscribe.warning, 0)}`, "Unsubscribes from the 'Webinar leads Nov' campaign. Recipients may not expect these emails.", 4 * HOUR);
  add("org_quickloans", "suspicious_pattern", "critical", "Purchased list declared", "Policy", "Account declared a purchased data-vendor list in review. Sending is blocked until review completes.", 2 * DAY - 2 * HOUR);
  add("org_saffron", "bounce_rate", "warning", "2.3%", `≥ ${pct(POLICY.bounce.warning, 0)}`, "Temporary rise after a contact import on 25 Nov; back under 2% since.", 9 * DAY, "dismissed", "ses", "Kavya Menon");
  add("org_kirana", "suppression_issue", "warning", "212 sends to suppressed addresses blocked", "Any", "Their API integration keeps retrying addresses that are suppressed. Mailer blocked every one before routing; customer should clean their list.", 20 * HOUR, "open", "gmail");
  add("org_lumen", "suspicious_pattern", "warning", "Sensitive content", "Policy", "Template contains lab values (hemoglobin, glucose). Policy needs a secure link instead.", 3 * DAY, "acknowledged", null, "Kavya Menon");
  add("org_acme", "complaint_rate", "warning", "0.11%", `≥ ${pct(POLICY.complaint.warning, 1)}`, "Single campaign 'Cyber week — final hours' on Microsoft route; overall rate 0.04%.", 6 * DAY, "dismissed", "microsoft", "Kavya Menon");
  add("org_pinecrest_books", "unsubscribe_spike", "warning", "1.2%", `≥ ${pct(POLICY.unsubscribe.warning, 0)}`, "Higher unsubscribes after doubling send frequency.", 30 * HOUR);
  add("org_monsoon_apparel", "volume_spike", "warning", "3.4× median", `≥ ${POLICY.volumeSpikeMultiplier}×`, "Seasonal sale; list and engagement look normal.", 26 * HOUR, "acknowledged", null, "Kavya Menon");
  for (const sg of signals) if (sg.status === "open" || sg.status === "acknowledged") orgById(sg.orgId).s.openSignals++;
}

/* ================================================================== */
/* Suppressions                                                        */
/* ================================================================== */

const suppressions: (GlobalSuppression & { full: string })[] = [];
function seedSuppressions() {
  const domains = ["gmail.example", "yahoo.example", "outlook.example", "rediffmail.example", "hotmail.example"];
  const reasons: SuppressionReason[] = ["hard_bounce", "hard_bounce", "hard_bounce", "unsubscribe", "unsubscribe", "complaint", "invalid_address", "spam_trap", "legal_request", "manual"];
  const src: Record<SuppressionReason, string[]> = {
    hard_bounce: ["Amazon SES bounce (5.1.1)", "Gmail API: 550 5.1.1 user unknown", "Microsoft Graph: 550 5.1.10 recipient not found", "Zoho Mail: 550 no such user"],
    complaint: ["Amazon SES feedback loop", "Gmail Postmaster complaint report", "Microsoft JMRP"],
    unsubscribe: ["One-click unsubscribe (RFC 8058)", "Unsubscribe page"],
    spam_trap: ["Spamhaus listing review"],
    invalid_address: ["Syntax check on import"],
    legal_request: ["Data subject erasure request"],
    manual: ["Added by admin"],
  };
  const r = rng("suppressions");
  for (let i = 0; i < 64; i++) {
    const reason = reasons[Math.floor(r() * reasons.length)]!;
    const user = `${["ravi", "meena", "arun", "sara", "deepak", "nisha", "omkar", "preeti", "tushar", "zoya"][i % 10]}.${["k", "s", "m", "p", "r"][Math.floor(r() * 5)]}${Math.floor(r() * 90) + 10}`;
    const full = `${user}@${domains[Math.floor(r() * domains.length)]}`;
    const scoped = reason === "unsubscribe" || reason === "manual";
    const org = scoped ? orgs[Math.floor(r() * 12)]! : null;
    const at = NOW - Math.floor(r() * 90) * DAY - Math.floor(r() * DAY);
    const protectedR = reason === "complaint" || reason === "spam_trap" || reason === "legal_request";
    const s = src[reason];
    const status: GlobalSuppression["status"] = i === 5 || i === 17 ? "release_requested" : i === 9 ? "released" : "active";
    const history: GlobalSuppression["history"] = [{ at: iso(at), by: reason === "manual" ? "Kavya Menon" : "System", action: "Suppressed", reason: s[Math.floor(r() * s.length)]! }];
    if (status !== "active") history.push({ at: iso(at + 3 * DAY), by: "Divya Shah", action: "Release requested", reason: "Customer confirmed the mailbox now exists and the recipient re-subscribed through a double opt-in form." });
    if (status === "released") history.push({ at: iso(at + 4 * DAY), by: "Kavya Menon", action: "Released", reason: "Checked double opt-in record; bounce was during a mailbox migration." });
    suppressions.push({ id: `sup_${1000 + i}`, full, email: maskEmail(full), reason, source: history[0]!.reason, scope: scoped ? "organization" : "global", orgId: org?.s.id ?? null, orgName: org?.s.name ?? null, createdAt: iso(at), status, protected: protectedR, history });
  }
  suppressions.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/* ================================================================== */
/* Providers                                                           */
/* ================================================================== */

const jobs: FailedJob[] = [];
function seedJobs() {
  const j = (type: FailedJob["type"], org: string | null, provider: ProviderKey | null, error: string, attempts: number, ago: number, retryable = true) => {
    const o = org ? orgById(org) : null;
    jobs.push({ id: `job_${jobs.length + 101}`, type, orgId: o?.s.id ?? null, orgName: o?.s.name ?? null, provider, error, attempts, failedAt: iso(NOW - ago), retryable, status: "failed" });
  };
  j("send_batch", "org_saffron", "gmail", "429 rateLimitExceeded after 5 attempts; Retry-After 3600s", 5, 40 * MIN);
  j("connection_check", "org_acme", "microsoft", "invalid_grant (AADSTS50173): customer must reconnect", 3, 2 * HOUR, false);
  j("event_ingest", null, "ses", "SQS message malformed: missing mail.messageId", 3, 3 * HOUR, false);
  j("send_batch", "org_pinecrest_books", "zoho", "503 Service Unavailable from mail.zoho.in", 4, 55 * MIN);
  j("webhook_delivery", "org_orbit", null, "Customer endpoint returned 502 for 6 hours", 12, 4 * HOUR);
  j("domain_check", "org_brightcart", "ses", "DNS lookup timed out (SERVFAIL from authoritative server)", 3, 6 * HOUR);
  j("import", "org_eduspark", null, "Row 4,812: file encoding not UTF-8", 1, 20 * HOUR, false);
  j("export", "org_monsoon_apparel", null, "S3 PutObject AccessDenied on export bucket", 3, 9 * HOUR);
}

const incidents: Incident[] = [
  { id: "inc_31", provider: "zoho", title: "Elevated 5xx errors from Zoho Mail India data centre", status: "monitoring", impact: "minor", source: "internal_monitoring", startedAt: iso(NOW - 3 * HOUR), resolvedAt: null, affectedOrgs: 6, updates: [
    { at: iso(NOW - 3 * HOUR), text: "Zoho send API error rate rose to 7% on mail.zoho.in. Retries succeeding after backoff.", by: "Arjun Rao" },
    { at: iso(NOW - 70 * MIN), text: "Error rate back under 2%. Monitoring.", by: "Arjun Rao" },
  ] },
  { id: "inc_30", provider: "gmail", title: "Gmail API per-user rate limits hit by one tenant", status: "identified", impact: "minor", source: "internal_monitoring", startedAt: iso(NOW - 50 * MIN), resolvedAt: null, affectedOrgs: 1, updates: [{ at: iso(NOW - 45 * MIN), text: "Saffron Foods sending above Gmail's per-user rate. Mailer is honouring Retry-After; no action needed on our side.", by: "Arjun Rao" }] },
  { id: "inc_28", provider: "ses", title: "Amazon SES ap-south-1 increased API latency", status: "resolved", impact: "minor", source: "aws_health", startedAt: iso(NOW - 3 * DAY), resolvedAt: iso(NOW - 3 * DAY + 2 * HOUR), affectedOrgs: 0, updates: [{ at: iso(NOW - 3 * DAY), text: "AWS Health reported increased SendEmail latency in ap-south-1. Queue drained within SLA.", by: "System" }] },
  { id: "inc_26", provider: "microsoft", title: "Microsoft Graph sendMail returning 503 for some tenants", status: "resolved", impact: "major", source: "provider_status", startedAt: iso(NOW - 8 * DAY), resolvedAt: iso(NOW - 8 * DAY + 5 * HOUR), affectedOrgs: 14, updates: [{ at: iso(NOW - 8 * DAY), text: "Microsoft 365 service health advisory EX-71xxxx. Sends retried automatically.", by: "Arjun Rao" }] },
];

function providerOps(): ProviderOps {
  const hours: string[] = [];
  for (let i = 23; i >= 0; i--) hours.push(new Date(NOW - i * HOUR).toLocaleTimeString("en-IN", { hour: "numeric", timeZone: "Asia/Kolkata" }));
  const series = (seed: string, base: number, bump?: [number, number]) => hours.map((_, i) => Math.round(base * (0.6 + rng(seed + i)() * 0.8) * (bump && i >= bump[0] && i <= bump[1] ? 4 : 1)));
  const conns = (p: ProviderKey) => {
    const all = orgs.flatMap((o) => o.d.connections.filter((c) => c.provider === p));
    return { total: all.length, healthy: all.filter((c) => c.status === "connected").length, needsAttention: all.filter((c) => c.status !== "connected").length };
  };
  return {
    health: [
      { provider: "ses", state: "operational", source: "AWS Health API and SES account status; Mailer's own send results", checkedAt: iso(NOW - 2 * MIN), sent1h: 61_240, errorRate1h: 0.0008, throttled1h: 0, latencyP95Ms: 182, sesAccount: { sendingEnabled: true, enforcementStatus: "HEALTHY", maxSendRate: 200, max24HourSend: 2_000_000, sentLast24h: 1_148_320 } },
      { provider: "gmail", state: "degraded", source: "Mailer's observed Gmail API results (Google doesn't publish per-API status for gmail.send)", checkedAt: iso(NOW - MIN), sent1h: 3_910, errorRate1h: 0.021, throttled1h: 412, latencyP95Ms: 640, connections: conns("gmail"), oauthErrorRate24h: 0.034, note: "One tenant is over Gmail's per-user rate; Retry-After honoured." },
      { provider: "microsoft", state: "operational", source: "Microsoft 365 service health and Mailer's observed Graph results", checkedAt: iso(NOW - 3 * MIN), sent1h: 2_270, errorRate1h: 0.004, throttled1h: 6, latencyP95Ms: 910, connections: conns("microsoft"), oauthErrorRate24h: 0.051, note: "OAuth failures are mostly password changes needing customer reauthorization." },
      { provider: "zoho", state: "degraded", source: "Mailer's observed Zoho Mail API results per data centre", checkedAt: iso(NOW - MIN), sent1h: 840, errorRate1h: 0.018, throttled1h: 22, latencyP95Ms: 1_430, connections: conns("zoho"), oauthErrorRate24h: 0.012, note: "India data centre recovering; see incident." },
    ],
    oauth: {
      labels: hours,
      attempts: { gmail: series("ga", 22), microsoft: series("ma", 14), zoho: series("za", 5) },
      failures: { gmail: series("gf", 0.8, [15, 17]), microsoft: series("mf", 0.7), zoho: series("zf", 0.1) },
    },
    errorCodes: [
      { provider: "gmail", code: "429 rateLimitExceeded", kind: "throttled", count1h: 412, count24h: 1_940 },
      { provider: "gmail", code: "invalid_grant", kind: "auth", count1h: 3, count24h: 41 },
      { provider: "microsoft", code: "AADSTS50173 (password changed)", kind: "auth", count1h: 2, count24h: 28 },
      { provider: "microsoft", code: "429 ApplicationThrottled", kind: "throttled", count1h: 6, count24h: 60 },
      { provider: "microsoft", code: "ErrorSendAsDenied", kind: "config", count1h: 0, count24h: 5 },
      { provider: "zoho", code: "503 Service Unavailable", kind: "temporary", count1h: 15, count24h: 310 },
      { provider: "zoho", code: "INVALID_OAUTHTOKEN", kind: "auth", count1h: 1, count24h: 9 },
      { provider: "ses", code: "Throttling: Maximum sending rate exceeded", kind: "throttled", count1h: 0, count24h: 12 },
      { provider: "ses", code: "MessageRejected: Email address is not verified", kind: "config", count1h: 2, count24h: 17 },
    ],
    throttling: [
      { provider: "gmail", account: "marketing@saffronfoods.example", org: "Saffron Foods", orgId: "org_saffron", retryAfterSec: 3_600, since: iso(NOW - 48 * MIN), queued: 1_820 },
      { provider: "microsoft", account: "sales@orbitsaas.example", org: "Orbit SaaS", orgId: "org_orbit", retryAfterSec: 120, since: iso(NOW - 6 * MIN), queued: 64 },
      { provider: "zoho", account: "news@pinecrestbooks.example", org: "Pinecrest Books", orgId: "org_pinecrest_books", retryAfterSec: null, since: iso(NOW - 55 * MIN), queued: 310 },
    ],
    incidents,
    queues: [
      { name: "send.ses", description: "Messages waiting for Amazon SES", depth: 3_420, oldestAgeSec: 14, consumers: 12, inFlight: 600, dlqDepth: 0, state: "healthy" },
      { name: "send.gmail", description: "Messages waiting for Gmail API", depth: 2_410, oldestAgeSec: 2_880, consumers: 4, inFlight: 40, dlqDepth: 3, state: "backlogged" },
      { name: "send.microsoft", description: "Messages waiting for Microsoft Graph", depth: 180, oldestAgeSec: 95, consumers: 4, inFlight: 32, dlqDepth: 0, state: "healthy" },
      { name: "send.zoho", description: "Messages waiting for Zoho Mail API", depth: 640, oldestAgeSec: 1_320, consumers: 2, inFlight: 10, dlqDepth: 1, state: "backlogged" },
      { name: "events.ingest", description: "Provider events (SES SNS→SQS, polling results)", depth: 210, oldestAgeSec: 8, consumers: 6, inFlight: 120, dlqDepth: 1, state: "healthy" },
      { name: "domains.check", description: "Domain verification checks", depth: 12, oldestAgeSec: 40, consumers: 2, inFlight: 4, dlqDepth: 0, state: "healthy" },
      { name: "webhooks.deliver", description: "Customer webhook deliveries", depth: 940, oldestAgeSec: 4 * 3600, consumers: 3, inFlight: 0, dlqDepth: 22, state: "stalled" },
    ],
    failedJobs: jobs,
  };
}

/* ================================================================== */
/* Billing                                                             */
/* ================================================================== */

const payments: AdminPayment[] = [];
const invoices: AdminInvoice[] = [];
const adjustments: BillingAdjustment[] = [];
function seedBilling() {
  let n = 120;
  for (const o of orgs) {
    const price = planById(o.s.plan)!.prices.monthly;
    if (!price || o.s.subscription === "none") continue;
    const months = Math.min(4, Math.max(1, Math.floor((NOW - Date.parse(o.s.createdAt)) / (30 * DAY))));
    for (let m = 0; m < months; m++) {
      const at = NOW - (m * 30 + 4 + (hash(o.s.id) % 20)) * DAY;
      const total = Math.round(price * 1.18);
      const failed = (o.s.subscription === "past_due" && m === 0) || (o.s.id === "org_acme" && m === 2 && false);
      n++;
      const num = `MLR/2026-27/${String(n).padStart(4, "0")}`;
      if (!failed) invoices.push({ id: `inv_${n}`, number: num, orgId: o.s.id, orgName: o.s.name, issuedAt: iso(at), totalPaise: total, gstPaise: total - price, status: "paid", gstin: o.d.business.gstin });
      const p: AdminPayment = { id: `pay_${n}`, orgId: o.s.id, orgName: o.s.name, razorpayPaymentId: `pay_R${n}${o.s.id.slice(4, 8)}x9`, amountPaise: total, refundedPaise: 0, method: hash(o.s.id + m) % 3 === 0 ? "UPI" : "Card •••• " + String(1000 + (hash(o.s.id) % 8999)), description: `${planById(o.s.plan)!.name} plan, monthly`, status: failed ? "failed" : "succeeded", failureReason: failed ? "Card declined by issuing bank" : null, at: iso(at), invoiceNumber: failed ? null : num };
      payments.push(p);
      if (m === 0 && !o.d.billing.lastPayment) o.d.billing.lastPayment = p;
    }
  }
  const pend = payments.find((p) => p.orgId === "org_saffron")!;
  payments.push({ ...pend, id: "pay_pending1", razorpayPaymentId: "pay_RpendUPI01", status: "pending", at: iso(NOW - 25 * MIN), method: "UPI", description: "Email credits (pack price placeholder)", invoiceNumber: null, amountPaise: 118_000 });
  payments.sort((a, b) => b.at.localeCompare(a.at));
  invoices.sort((a, b) => b.issuedAt.localeCompare(a.issuedAt));
  const nimbusPay = payments.find((p) => p.orgId === "org_nimbus" && p.status === "succeeded")!;
  nimbusPay.refundedPaise = 100_000;
  nimbusPay.status = "partially_refunded";
  adjustments.push({ id: "adj_1", kind: "refund", orgId: "org_nimbus", orgName: "Nimbus Travel", amountPaise: 100_000, emails: null, paymentId: nimbusPay.id, invoiceNumber: nimbusPay.invoiceNumber, reason: "Goodwill for 3 days of capped sending caused by our delayed review.", requestedBy: "Sanjay Gupta", requestedAt: iso(NOW - DAY), status: "processed", razorpayRefundId: "rfnd_Q8xYz12", auditId: "aud_seed_r1" });
  adjustments.push({ id: "adj_2", kind: "email_credits", orgId: "org_acme", orgName: "Acme Retail", amountPaise: null, emails: 5000, paymentId: null, invoiceNumber: null, reason: "Compensation for the Microsoft Graph outage on 26 Nov (sends delayed 5 hours).", requestedBy: "Sanjay Gupta", requestedAt: iso(NOW - 7 * DAY), status: "processed", razorpayRefundId: null, auditId: "aud_seed_r2" });
}

/* ================================================================== */
/* Seed audit history                                                  */
/* ================================================================== */

function seedAudit() {
  const by = (id: string) => ADMINS.find((a) => a.id === id)!;
  const o = (id: string) => ref(orgById(id));
  const rows: [number, string, AuditAction, string, { id: string; name: string } | null, string | null, AuditEntry["details"], AuditEntry["result"]?][] = [
    [14 * DAY, "adm_kavya", "review.approved", "Approved review with daily limit 50,000", o("org_saffron"), "Business verified; opt-in source acceptable.", { dailyLimit: 50000 }],
    [9 * DAY, "adm_meera", "org.restriction_applied", "Blocked sending through Gmail", o("org_eduspark"), "Marketing through a personal Gmail mailbox exceeded what the account owner declared.", { type: "block_provider", provider: "gmail", expires: "in 21 days" }],
    [9 * DAY - HOUR, "adm_kavya", "signal.dismissed", "Dismissed bounce-rate warning", o("org_saffron"), "Temporary spike after import; trend back under 2%.", { signal: "sig_6" }],
    [8 * DAY, "adm_arjun", "job.retried", "Retried 14 send batches after Microsoft outage", null, "Microsoft 365 advisory resolved; retry stuck batches.", { jobs: 14, provider: "microsoft" }],
    [7 * DAY, "adm_sanjay", "billing.email_credits_adjusted", "Added 5,000 email credits", o("org_acme"), "Compensation for the Microsoft Graph outage on 26 Nov (sends delayed 5 hours).", { emails: 5000 }],
    [6 * DAY, "adm_kavya", "signal.dismissed", "Dismissed complaint-rate warning", o("org_acme"), "Single campaign on Microsoft route; overall rate well under policy.", { signal: "sig_9" }],
    [5 * DAY, "adm_divya", "access.denied", "Denied: refund payments", o("org_kirana"), null, { permission: "billing.refund" }, "denied"],
    [4 * DAY, "adm_kavya", "org.restriction_applied", "Paused all sending", o("org_promoblast"), "Complaint rate 0.42% across SES and Zoho; recipients report never signing up.", { type: "pause_all" }],
    [4 * DAY - 10 * MIN, "adm_kavya", "org.status_changed", "Status changed from Active to Suspended", o("org_promoblast"), "Complaint rate 0.42% across SES and Zoho; recipients report never signing up.", { from: "active", to: "suspended" }],
    [3 * DAY, "adm_kavya", "review.info_requested", "Requested more information", o("org_lumen"), "Need evidence of marketing consent and a template without lab values.", {}],
    [2 * DAY, "adm_kavya", "org.restriction_applied", "Applied a daily cap of 5,000 emails", o("org_nimbus"), "Bounce rate 6.1% over 7 days after importing an old list. Capped while they clean it.", { type: "daily_cap", dailyCap: 5000, expires: "in 7 days" }],
    [2 * DAY - HOUR, "adm_kavya", "org.status_changed", "Status changed from Active to Restricted", o("org_nimbus"), "Bounce rate 6.1% over 7 days.", { from: "active", to: "restricted" }],
    [DAY + 2 * HOUR, "adm_divya", "pii.revealed", "Revealed owner email", o("org_kirana"), "Customer called support; verifying identity before discussing a failed payment.", { field: "owner.email" }],
    [DAY, "adm_sanjay", "billing.refund_requested", "Refund of ₹1,000.00 requested through Razorpay", o("org_nimbus"), "Goodwill for 3 days of capped sending caused by our delayed review.", { amount: "₹1,000.00", razorpayRefund: "rfnd_Q8xYz12", status: "processed" }],
    [20 * HOUR, "adm_arjun", "access.denied", "Denied: change account status", o("org_eduspark"), null, { permission: "orgs.status" }, "denied"],
    [5 * HOUR, "adm_meera", "admin.sign_in", "Signed in with authenticator app", null, null, { mfa: "totp" }],
    [3 * HOUR, "adm_arjun", "admin.sign_in", "Signed in with security key", null, null, { mfa: "webauthn" }],
    [2 * HOUR + 20 * MIN, "adm_divya", "admin.sign_in_failed", "Sign-in failed: wrong authenticator code", null, null, { attempts: 1 }, "failed"],
  ];
  for (const [ago, a, action, summary, org, reason, details, result] of rows.sort((x, y) => x[0] - y[0]).reverse()) {
    // oldest first so unshift leaves newest on top
    audit(action, summary, org, reason, details, result ?? "success", NOW - ago, by(a));
  }
}

let seeded = false;
function seed() {
  if (seeded) return;
  seeded = true;
  buildOrgs();
  seedSignals();
  seedSuppressions();
  seedJobs();
  seedBilling();
  seedAudit();
}

/* ================================================================== */
/* API                                                                 */
/* ================================================================== */

const pageOf = <T,>(all: T[], page: number, pageSize: number) => ({ items: all.slice((page - 1) * pageSize, page * pageSize), total: all.length });
const riskRank = { high: 0, elevated: 1, low: 2 } as const;
function detail(o: Org): AdminOrgDetail {
  return { ...o.s, ...o.d, restrictions: o.d.restrictionList.length };
}

export const demoAdminApi: AdminApi = {
  mode: "demo",
  auth: {
    async session() {
      seed();
      await wait(150);
      return session && Date.parse(session.expiresAt) > Date.now() ? session : null;
    },
    async signIn(email, password) {
      seed();
      await wait(500);
      const a = ADMINS.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
      if (!a || a.password !== password) {
        if (a) audit("admin.sign_in_failed", "Sign-in failed: wrong password", null, null, { email: a.email }, "failed", Date.now(), a);
        throw new ApiError("invalid_credentials", "That email and password don't match an admin account.");
      }
      challenge = { id: `ch_${Date.now()}`, admin: pub(a), attempts: 0 };
      return { mfaRequired: true, challengeId: challenge.id, method: "totp" };
    },
    async verifyMfa(id, code) {
      await wait(400);
      if (!challenge || challenge.id !== id) throw new ApiError("code_expired", "This sign-in has expired. Start again.");
      if (code.trim() !== MFA_CODE) {
        challenge.attempts++;
        audit("admin.sign_in_failed", "Sign-in failed: wrong authenticator code", null, null, { attempts: challenge.attempts }, "failed", Date.now(), challenge.admin);
        if (challenge.attempts >= 5) {
          challenge = null;
          throw new ApiError("rate_limited", "Too many wrong codes. Start sign-in again.");
        }
        throw new ApiError("code_invalid", "That code isn't right. Check your authenticator app.");
      }
      const now = Date.now();
      session = { id: `ses_${now}`, admin: challenge.admin, permissions: permsFor(challenge.admin.role), mfa: { method: "totp", verifiedAt: iso(now) }, stepUpValidUntil: null, expiresAt: iso(now + 8 * HOUR), idleTimeoutMinutes: 30, ip: "10.20.4.17" };
      challenge = null;
      audit("admin.sign_in", "Signed in with authenticator app", null, null, { mfa: "totp" });
      return session;
    },
    async stepUp(code) {
      await wait(350);
      const s = me();
      if (code.trim() !== MFA_CODE) {
        audit("admin.step_up", "Step-up check failed", null, null, {}, "failed");
        throw new ApiError("code_invalid", "That code isn't right.");
      }
      s.stepUpValidUntil = iso(Date.now() + STEP_UP_MS);
      audit("admin.step_up", "Confirmed identity for high-risk actions (5 minutes)", null, null, { method: "totp" });
      return s;
    },
    async signOut() {
      await wait(150);
      session = null;
    },
    async sessions() {
      await wait();
      const s = me();
      const rows: AdminSessionRow[] = [
        { id: s.id, admin: s.admin, ip: s.ip, userAgent: "Chrome 131 on macOS", startedAt: s.mfa.verifiedAt, lastActiveAt: iso(Date.now()), current: true },
        ...ADMINS.filter((a) => a.id !== s.admin.id).slice(0, 3).map((a, i) => ({ id: `ses_other_${a.id}`, admin: pub(a), ip: `10.20.${i + 5}.${30 + i}`, userAgent: i === 1 ? "Firefox 133 on Windows" : "Chrome 131 on Windows", startedAt: iso(NOW - (i + 2) * HOUR), lastActiveAt: iso(NOW - (i + 1) * 7 * MIN), current: false })),
      ];
      return rows.filter((r) => !revoked.has(r.id));
    },
    async revokeSession(id, input) {
      await wait();
      reasoned(input);
      need("admins.manage", "revoke other admins' sessions");
      await once(input.idempotencyKey, () => {
        revoked.add(id);
        audit("admin.session_revoked", "Revoked an admin session", null, input.reason, { session: id });
      });
    },
    async admins() {
      await wait(100);
      me();
      return ADMINS.map(pub);
    },
    async roles(): Promise<RolePermissionRow[]> {
      await wait(150);
      me();
      return PERMS.map((p) => ({ permission: p.permission, label: p.label, stepUp: p.stepUp, roles: { super_admin: p.roles.includes("super_admin"), operations: p.roles.includes("operations"), trust_safety: p.roles.includes("trust_safety"), billing: p.roles.includes("billing"), support: p.roles.includes("support") } }));
    },
  },

  async overview() {
    seed();
    await wait();
    me();
    const all = orgs.map((o) => o.s);
    const byProvider: Record<ProviderKey, number[]> = { ses: [], gmail: [], microsoft: [], zoho: [] };
    const labels = orgs[0]!.d.usage.series.labels;
    labels.forEach((_, i) => {
      (["ses", "gmail", "microsoft", "zoho"] as ProviderKey[]).forEach((p) => {
        byProvider[p].push(
          orgs.reduce((t, o) => {
            if (!o.s.providers.includes(p)) return t;
            const v = o.d.usage.series.sent[i]!;
            const share = p === "ses" ? 0.8 : 0.2 / Math.max(1, o.s.providers.length - 1);
            return t + Math.round(v * (o.s.providers.length === 1 ? 1 : share));
          }, 0),
        );
      });
    });
    const sentDay = labels.map((_, i) => orgs.reduce((t, o) => t + o.d.usage.series.sent[i]!, 0));
    const bDay = labels.map((_, i) => orgs.reduce((t, o) => t + o.d.usage.series.bounced[i]!, 0));
    const cDay = labels.map((_, i) => orgs.reduce((t, o) => t + o.d.usage.series.complaints[i]!, 0));
    const total = sentDay.reduce((a, b) => a + b, 0);
    const subs = { none: 0, active: 0, pending: 0, past_due: 0, cancelled: 0 } as Record<SubscriptionState, number>;
    all.forEach((o) => subs[o.subscription]++);
    const ops = providerOps();
    return {
      generatedAt: iso(Date.now()),
      orgs: { total: all.length, active: all.filter((o) => o.status === "active").length, underReview: all.filter((o) => o.status === "under_review").length, restricted: all.filter((o) => o.status === "restricted").length, suspended: all.filter((o) => o.status === "suspended").length, newThisWeek: all.filter((o) => Date.parse(o.createdAt) > NOW - 7 * DAY).length },
      plans: PLAN_CATALOG.plans.map((p) => ({ plan: p.id, count: all.filter((o) => o.plan === p.id).length })),
      subscriptions: subs,
      volume: { labels, byProvider, total30d: total, prev30d: Math.round(total * 0.87) },
      providerErrors: ops.health.map((h) => ({ provider: h.provider, errors24h: ops.errorCodes.filter((e) => e.provider === h.provider).reduce((t, e) => t + e.count24h, 0), rate24h: h.errorRate1h ?? 0, topCode: ops.errorCodes.filter((e) => e.provider === h.provider).sort((a, b) => b.count24h - a.count24h)[0]?.code ?? null })),
      rates: { labels, bounce: sentDay.map((s, i) => (s >= POLICY.minimumVolume ? bDay[i]! / s : null)), complaint: sentDay.map((s, i) => (s >= POLICY.minimumVolume ? cDay[i]! / s : null)) },
      policy: POLICY,
      reviewQueue: all.filter((o) => o.review === "pending" || o.review === "needs_info").sort((a, b) => riskRank[a.risk] - riskRank[b.risk] || a.createdAt.localeCompare(b.createdAt)),
      openSignals: signals.filter((s) => s.status === "open").length,
      openIncidents: incidents.filter((i) => i.status !== "resolved").length,
      failedJobs: jobs.filter((j) => j.status === "failed").length,
    };
  },

  orgs: {
    async list(q) {
      seed();
      await wait();
      need("orgs.view", "view organizations");
      const t = q.q?.trim().toLowerCase();
      let l = orgs.map((o) => o.s).filter((o) => (!t || o.name.toLowerCase().includes(t) || o.id.includes(t) || o.slug.includes(t) || o.ownerName.toLowerCase().includes(t)) && (!q.status || o.status === q.status) && (!q.plan || o.plan === q.plan) && (!q.review || o.review === q.review) && (!q.risk || o.risk === q.risk) && (!q.provider || o.providers.includes(q.provider)));
      const s = q.sort ?? "created";
      l = [...l].sort((a, b) => (s === "volume" ? b.sent30d - a.sent30d : s === "risk" ? riskRank[a.risk] - riskRank[b.risk] || b.openSignals - a.openSignals : s === "name" ? a.name.localeCompare(b.name) : b.createdAt.localeCompare(a.createdAt)));
      return pageOf(l, q.page, q.pageSize);
    },
    async get(id) {
      seed();
      await wait();
      need("orgs.view", "view organizations");
      return detail(orgById(id));
    },
    async history(id) {
      await wait(200);
      need("orgs.view", "view organizations");
      const o = orgById(id);
      const adminRows: OrgHistoryEntry[] = auditLog.filter((a) => a.orgId === id && a.result === "success" && !o.history.some((h) => h.summary === a.summary && h.at === a.at)).map((a) => ({ id: a.id, at: a.at, kind: "admin", actor: a.admin.name, summary: a.summary, reason: a.reason }));
      return [...o.history.filter((h) => h.kind !== "admin"), ...adminRows].sort((a, b) => b.at.localeCompare(a.at));
    },
    async revealOwnerEmail(id, input) {
      await wait(250);
      reasoned(input);
      const o = orgById(id);
      need("pii.reveal", "reveal masked email addresses", ref(o));
      return once(input.idempotencyKey, () => {
        audit("pii.revealed", "Revealed owner email", ref(o), input.reason, { field: "owner.email" });
        return o.ownerEmailFull;
      });
    },
    async setStatus(id, input) {
      await wait(400);
      reasoned(input);
      const o = orgById(id);
      need("orgs.status", "change account status", ref(o));
      if (input.status === o.s.status) throw new ApiError("validation", "The account already has that status.");
      if (input.status === "active" && o.s.review !== "approved") throw new ApiError("validation", "Approve the account review before activating it.");
      return once(input.idempotencyKey, () => {
        const from = o.s.status;
        o.s.status = input.status;
        audit("org.status_changed", `Status changed from ${statusName[from]} to ${statusName[input.status]}`, ref(o), input.reason, { from, to: input.status });
        return detail(o);
      });
    },
    async addRestriction(id, input) {
      await wait(400);
      reasoned(input);
      const o = orgById(id);
      need("orgs.restrict", "apply sending restrictions", ref(o));
      if (input.type === "daily_cap" && (!input.dailyCap || input.dailyCap < 1)) throw new ApiError("validation", "Enter a daily cap.", { dailyCap: "Enter a whole number above 0." });
      if (input.type === "block_provider" && !input.provider) throw new ApiError("validation", "Choose a provider.", { provider: "Choose a provider." });
      if (o.d.restrictionList.some((r) => r.type === input.type && r.provider === input.provider)) throw new ApiError("conflict", "That restriction is already in place. Remove it first to change it.");
      return once(input.idempotencyKey, () => {
        const x: Restriction = { id: `rst_${Date.now()}`, type: input.type, provider: input.provider, dailyCap: input.dailyCap, reason: input.reason.trim(), appliedBy: me().admin.name, appliedAt: iso(Date.now()), expiresAt: input.expiresAt };
        o.d.restrictionList.push(x);
        o.s.restrictions = o.d.restrictionList.length;
        audit("org.restriction_applied", `Restriction applied: ${restrictionLabel(x)}`, ref(o), input.reason, { type: x.type, provider: x.provider ?? null, dailyCap: x.dailyCap ?? null, expiresAt: x.expiresAt });
        if (o.s.status === "active") {
          o.s.status = "restricted";
          audit("org.status_changed", "Status changed from Active to Restricted", ref(o), input.reason, { from: "active", to: "restricted", cause: "restriction" });
        }
        return x;
      });
    },
    async removeRestriction(id, rid, input) {
      await wait(350);
      reasoned(input);
      const o = orgById(id);
      need("orgs.restrict", "remove sending restrictions", ref(o));
      await once(input.idempotencyKey, () => {
        const x = o.d.restrictionList.find((r) => r.id === rid);
        if (!x) throw new ApiError("not_found", "That restriction was already removed.");
        o.d.restrictionList = o.d.restrictionList.filter((r) => r.id !== rid);
        o.s.restrictions = o.d.restrictionList.length;
        audit("org.restriction_removed", `Restriction removed: ${restrictionLabel(x)}`, ref(o), input.reason, { type: x.type });
        if (!o.d.restrictionList.length && o.s.status === "restricted") {
          o.s.status = "active";
          audit("org.status_changed", "Status changed from Restricted to Active", ref(o), input.reason, { from: "restricted", to: "active", cause: "last restriction removed" });
        }
      });
    },
    async addNote(id, input) {
      await wait(250);
      const o = orgById(id);
      need("orgs.notes", "add internal notes", ref(o));
      if (input.body.trim().length < 3) throw new ApiError("validation", "Write a note first.", { body: "Write a note first." });
      const n: InternalNote = { id: `nt_${Date.now()}`, author: me().admin.name, body: input.body.trim(), at: iso(Date.now()), pinned: input.pinned };
      o.d.notes.unshift(n);
      audit("org.note_added", input.pinned ? "Added a pinned internal note" : "Added an internal note", ref(o), null, { length: n.body.length });
      return n;
    },
    async review(id, input) {
      await wait(450);
      reasoned(input);
      const o = orgById(id);
      need("review.decide", "decide account reviews", ref(o));
      if (o.s.review === "approved" || o.s.review === "rejected") throw new ApiError("conflict", "This review is already decided. Change the account status instead.");
      if (input.decision === "approved" && (!input.dailyLimit || input.dailyLimit < 1)) throw new ApiError("validation", "Set the daily sending limit for this account.", { dailyLimit: "Enter a whole number above 0." });
      if (input.decision === "needs_info" && !input.messageToCustomer?.trim()) throw new ApiError("validation", "Tell the customer what you need.", { messageToCustomer: "Required when requesting information." });
      return once(input.idempotencyKey, () => {
        o.s.review = input.decision;
        o.d.reviewDecision = { decision: input.decision, by: me().admin.name, at: iso(Date.now()), reason: input.reason.trim(), dailyLimit: input.dailyLimit ?? null };
        if (input.decision === "approved") {
          o.d.usage.dailyLimit = input.dailyLimit!;
          if (o.s.status === "under_review") o.s.status = "active";
          audit("review.approved", `Approved review with daily limit ${input.dailyLimit!.toLocaleString("en-IN")}`, ref(o), input.reason, { dailyLimit: input.dailyLimit! });
        } else if (input.decision === "rejected") {
          o.s.status = "suspended";
          audit("review.rejected", "Rejected review; account suspended", ref(o), input.reason, { messageToCustomer: input.messageToCustomer ?? null });
        } else {
          audit("review.info_requested", "Requested more information", ref(o), input.reason, { messageToCustomer: input.messageToCustomer! });
        }
        return detail(o);
      });
    },
  },

  providers: {
    async ops() {
      seed();
      await wait(400);
      me();
      return providerOps();
    },
    async retryJob(id, input) {
      await wait(350);
      reasoned(input);
      const j = jobs.find((x) => x.id === id);
      if (!j) throw new ApiError("not_found", "No such job.");
      need("providers.operate", "retry failed jobs", j.orgId ? { id: j.orgId, name: j.orgName! } : null);
      if (!j.retryable) throw new ApiError("validation", "This failure can't be fixed by retrying. It needs a customer or configuration change first.");
      return once(input.idempotencyKey, () => {
        j.status = "retry_queued";
        audit("job.retried", `Queued retry of ${j.type} job ${j.id}`, j.orgId ? { id: j.orgId, name: j.orgName! } : null, input.reason, { job: j.id, type: j.type, provider: j.provider });
        return j;
      });
    },
    async discardJob(id, input) {
      await wait(350);
      reasoned(input);
      const j = jobs.find((x) => x.id === id);
      if (!j) throw new ApiError("not_found", "No such job.");
      need("providers.operate", "discard failed jobs", j.orgId ? { id: j.orgId, name: j.orgName! } : null);
      return once(input.idempotencyKey, () => {
        j.status = "discarded";
        audit("job.discarded", `Discarded ${j.type} job ${j.id}`, j.orgId ? { id: j.orgId, name: j.orgName! } : null, input.reason, { job: j.id, type: j.type });
        return j;
      });
    },
  },

  abuse: {
    async signals(q) {
      seed();
      await wait();
      need("orgs.view", "view abuse signals");
      const l = signals.filter((s) => (!q.kind || s.kind === q.kind) && (!q.status || s.status === q.status) && (!q.severity || s.severity === q.severity)).sort((a, b) => (a.status === "open" ? 0 : 1) - (b.status === "open" ? 0 : 1) || (a.severity === "critical" ? 0 : 1) - (b.severity === "critical" ? 0 : 1) || b.detectedAt.localeCompare(a.detectedAt));
      const counts = { bounce_rate: 0, complaint_rate: 0, suspicious_pattern: 0, volume_spike: 0, unsubscribe_spike: 0, suppression_issue: 0 } as Record<SignalKind, number>;
      signals.filter((s) => s.status === "open").forEach((s) => counts[s.kind]++);
      return { ...pageOf(l, q.page, q.pageSize), counts };
    },
    async acknowledge(id, input) {
      await wait(300);
      reasoned(input);
      const s = signals.find((x) => x.id === id)!;
      need("abuse.act", "act on abuse signals", { id: s.orgId, name: s.orgName });
      return once(input.idempotencyKey, () => {
        s.status = "acknowledged";
        s.handledBy = me().admin.name;
        audit("signal.acknowledged", `Acknowledged ${kindName[s.kind].toLowerCase()} signal`, { id: s.orgId, name: s.orgName }, input.reason, { signal: s.id, value: s.value });
        return s;
      });
    },
    async dismiss(id, input) {
      await wait(300);
      reasoned(input);
      const s = signals.find((x) => x.id === id)!;
      need("abuse.act", "act on abuse signals", { id: s.orgId, name: s.orgName });
      return once(input.idempotencyKey, () => {
        if (s.status === "open" || s.status === "acknowledged") orgById(s.orgId).s.openSignals = Math.max(0, orgById(s.orgId).s.openSignals - 1);
        s.status = "dismissed";
        s.handledBy = me().admin.name;
        audit("signal.dismissed", `Dismissed ${kindName[s.kind].toLowerCase()} signal`, { id: s.orgId, name: s.orgName }, input.reason, { signal: s.id, value: s.value });
        return s;
      });
    },
  },

  suppressions: {
    async list(q) {
      seed();
      await wait();
      need("orgs.view", "view suppressions");
      const t = q.q?.trim().toLowerCase();
      const l = suppressions.filter((s) => (!t || s.full.toLowerCase() === t || s.full.toLowerCase().split("@")[1] === t.replace(/^@/, "") || s.id === t || (s.orgName ?? "").toLowerCase().includes(t)) && (!q.reason || s.reason === q.reason) && (!q.status || s.status === q.status) && (!q.scope || s.scope === q.scope));
      return pageOf(l.map(({ full: _f, ...x }) => x), q.page, q.pageSize);
    },
    async check(email) {
      await wait(300);
      need("orgs.view", "check suppressions");
      const e = email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new ApiError("validation", "Enter a full email address.", { email: "Enter a full email address." });
      const m = suppressions.filter((s) => s.full.toLowerCase() === e && s.status !== "released");
      const blocked = m.some((s) => s.scope === "global");
      return { email: maskEmail(e), blocked, routes: (["ses", "gmail", "microsoft", "zoho"] as ProviderKey[]).map((p) => ({ provider: p, blocked })), matches: m.map((s) => ({ id: s.id, reason: s.reason, scope: s.scope, orgName: s.orgName })) };
    },
    async add(input) {
      await wait(350);
      reasoned(input);
      need("suppressions.manage", "add suppressions");
      const e = input.email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new ApiError("validation", "Enter a full email address.", { email: "Enter a full email address." });
      if (input.scope === "organization" && !input.orgId) throw new ApiError("validation", "Choose the organization.", { orgId: "Choose the organization." });
      if (suppressions.some((s) => s.full === e && s.status !== "released" && s.scope === input.scope && s.orgId === (input.orgId ?? null))) throw new ApiError("conflict", "That address is already suppressed with this scope.");
      return once(input.idempotencyKey, () => {
        const org = input.orgId ? orgById(input.orgId) : null;
        const why = input.reason.trim();
        const s = { id: `sup_${Date.now()}`, full: e, email: maskEmail(e), reason: input.reasonCode, source: "Added by admin", scope: input.scope, orgId: org?.s.id ?? null, orgName: org?.s.name ?? null, createdAt: iso(Date.now()), status: "active" as const, protected: input.reasonCode === "complaint" || input.reasonCode === "spam_trap" || input.reasonCode === "legal_request", history: [{ at: iso(Date.now()), by: me().admin.name, action: "Suppressed", reason: why }] };
        suppressions.unshift(s);
        audit("suppression.added", `Suppressed ${s.email} (${input.scope})`, org ? ref(org) : null, input.reason, { suppression: s.id, reasonCode: input.reasonCode, scope: input.scope });
        const { full: _f, ...out } = s;
        return out;
      });
    },
    async requestRelease(id, input) {
      await wait(300);
      reasoned(input);
      const s = suppressions.find((x) => x.id === id)!;
      need("suppressions.manage", "request suppression releases", s.orgId ? { id: s.orgId, name: s.orgName! } : null);
      if (s.status !== "active") throw new ApiError("conflict", "A release is already requested or done.");
      return once(input.idempotencyKey, () => {
        s.status = "release_requested";
        s.history.push({ at: iso(Date.now()), by: me().admin.name, action: "Release requested", reason: input.reason.trim() });
        audit("suppression.release_requested", `Requested release of ${s.email}`, s.orgId ? { id: s.orgId, name: s.orgName! } : null, input.reason, { suppression: s.id, reasonCode: s.reason });
        const { full: _f, ...out } = s;
        return out;
      });
    },
    async release(id, input) {
      await wait(350);
      reasoned(input);
      const s = suppressions.find((x) => x.id === id)!;
      const org = s.orgId ? { id: s.orgId, name: s.orgName! } : null;
      if (s.protected) need("suppressions.release_protected", `release ${reasonName[s.reason].toLowerCase()} suppressions`, org);
      else need("suppressions.manage", "release suppressions", org);
      if (s.status !== "release_requested") throw new ApiError("conflict", "Request a release first. A second admin approves it.");
      const requester = [...s.history].reverse().find((h) => h.action === "Release requested")?.by;
      if (requester === me().admin.name) {
        audit("access.denied", "Denied: approve own release request", org, null, { suppression: s.id, rule: "two-person" }, "denied");
        throw new ApiError("forbidden", "You requested this release. A different admin has to approve it.");
      }
      return once(input.idempotencyKey, () => {
        s.status = "released";
        s.history.push({ at: iso(Date.now()), by: me().admin.name, action: "Released", reason: input.reason.trim() });
        audit("suppression.released", `Released ${s.email}`, org, input.reason, { suppression: s.id, reasonCode: s.reason, requestedBy: requester ?? null });
        const { full: _f, ...out } = s;
        return out;
      });
    },
    async reveal(id, input) {
      await wait(250);
      reasoned(input);
      const s = suppressions.find((x) => x.id === id)!;
      need("pii.reveal", "reveal masked email addresses", s.orgId ? { id: s.orgId, name: s.orgName! } : null);
      return once(input.idempotencyKey, () => {
        audit("pii.revealed", `Revealed suppressed address ${s.id}`, s.orgId ? { id: s.orgId, name: s.orgName! } : null, input.reason, { suppression: s.id });
        return s.full;
      });
    },
  },

  billing: {
    async ops() {
      seed();
      await wait();
      need("billing.view", "view billing");
      const subs = orgs.filter((o) => o.s.subscription !== "none").map((o) => ({ orgId: o.s.id, orgName: o.s.name, plan: o.s.plan, interval: o.d.billing.interval, status: o.s.subscription, mrrPaise: o.d.billing.mrrPaise, nextBillingDate: o.d.billing.nextBillingDate, cancelAtPeriodEnd: o.s.subscription === "cancelled" }));
      return {
        totals: {
          mrrPaise: subs.filter((s) => s.status === "active" || s.status === "past_due").reduce((t, s) => t + (s.mrrPaise ?? 0), 0),
          activeSubscriptions: subs.filter((s) => s.status === "active").length,
          pastDue: subs.filter((s) => s.status === "past_due").length,
          failedPayments30d: payments.filter((p) => p.status === "failed" && Date.parse(p.at) > NOW - 30 * DAY).length,
          refunds30dPaise: adjustments.filter((a) => a.kind === "refund" && Date.parse(a.requestedAt) > NOW - 30 * DAY).reduce((t, a) => t + (a.amountPaise ?? 0), 0),
        },
        subscriptions: subs,
        payments,
        invoices,
        adjustments,
      };
    },
    async refund(paymentId, input) {
      await wait(500);
      reasoned(input);
      const p = payments.find((x) => x.id === paymentId);
      if (!p) throw new ApiError("not_found", "No such payment.");
      need("billing.refund", "refund payments", { id: p.orgId, name: p.orgName });
      if (p.status !== "succeeded" && p.status !== "partially_refunded") throw new ApiError("validation", "Only successful payments can be refunded.");
      const left = p.amountPaise - p.refundedPaise;
      if (!Number.isInteger(input.amountPaise) || input.amountPaise < 100 || input.amountPaise > left) throw new ApiError("validation", `Enter an amount between ₹1.00 and ₹${(left / 100).toFixed(2)}.`, { amount: `Up to ₹${(left / 100).toFixed(2)} can be refunded.` });
      return once(input.idempotencyKey, () => {
        const a = audit("billing.refund_requested", `Refund of ₹${(input.amountPaise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 })} requested through Razorpay`, { id: p.orgId, name: p.orgName }, input.reason, { payment: p.id, razorpayPayment: p.razorpayPaymentId, amountPaise: input.amountPaise, status: "pending" });
        const adj: BillingAdjustment = { id: `adj_${Date.now()}`, kind: "refund", orgId: p.orgId, orgName: p.orgName, amountPaise: input.amountPaise, emails: null, paymentId: p.id, invoiceNumber: p.invoiceNumber, reason: input.reason.trim(), requestedBy: me().admin.name, requestedAt: iso(Date.now()), status: "pending", razorpayRefundId: null, auditId: a.id };
        adjustments.unshift(adj);
        return adj;
      });
    },
    async creditNote(invoiceId, input) {
      await wait(450);
      reasoned(input);
      const inv = invoices.find((x) => x.id === invoiceId);
      if (!inv) throw new ApiError("not_found", "No such invoice.");
      need("billing.adjust", "issue credit notes", { id: inv.orgId, name: inv.orgName });
      if (!Number.isInteger(input.amountPaise) || input.amountPaise < 100 || input.amountPaise > inv.totalPaise) throw new ApiError("validation", `Enter an amount up to ₹${(inv.totalPaise / 100).toFixed(2)}.`, { amount: `Up to the invoice total.` });
      return once(input.idempotencyKey, () => {
        const a = audit("billing.credit_note_issued", `Credit note of ₹${(input.amountPaise / 100).toFixed(2)} against ${inv.number}`, { id: inv.orgId, name: inv.orgName }, input.reason, { invoice: inv.number, amountPaise: input.amountPaise });
        if (input.amountPaise === inv.totalPaise) inv.status = "credited";
        const adj: BillingAdjustment = { id: `adj_${Date.now()}`, kind: "credit_note", orgId: inv.orgId, orgName: inv.orgName, amountPaise: input.amountPaise, emails: null, paymentId: null, invoiceNumber: inv.number, reason: input.reason.trim(), requestedBy: me().admin.name, requestedAt: iso(Date.now()), status: "processed", razorpayRefundId: null, auditId: a.id };
        adjustments.unshift(adj);
        return adj;
      });
    },
    async emailCredits(orgId, input) {
      await wait(400);
      reasoned(input);
      const o = orgById(orgId);
      need("billing.adjust", "adjust email credits", ref(o));
      if (!Number.isInteger(input.emails) || input.emails === 0 || Math.abs(input.emails) > 1_000_000) throw new ApiError("validation", "Enter a whole number of emails (negative to remove), up to 10,00,000.", { emails: "Whole number, not zero." });
      if (o.d.billing.credits + input.emails < 0) throw new ApiError("validation", `The organization only has ${o.d.billing.credits.toLocaleString("en-IN")} credits.`, { emails: "Can't go below zero." });
      return once(input.idempotencyKey, () => {
        o.d.billing.credits += input.emails;
        const a = audit("billing.email_credits_adjusted", `${input.emails > 0 ? "Added" : "Removed"} ${Math.abs(input.emails).toLocaleString("en-IN")} email credits`, ref(o), input.reason, { emails: input.emails, balance: o.d.billing.credits });
        const adj: BillingAdjustment = { id: `adj_${Date.now()}`, kind: "email_credits", orgId: o.s.id, orgName: o.s.name, amountPaise: null, emails: input.emails, paymentId: null, invoiceNumber: null, reason: input.reason.trim(), requestedBy: me().admin.name, requestedAt: iso(Date.now()), status: "processed", razorpayRefundId: null, auditId: a.id };
        adjustments.unshift(adj);
        return adj;
      });
    },
  },

  audit: {
    async list(q) {
      seed();
      await wait();
      need("audit.view", "view the audit log");
      const t = q.q?.trim().toLowerCase();
      const l = auditLog.filter((a) => (!t || a.summary.toLowerCase().includes(t) || (a.reason ?? "").toLowerCase().includes(t) || (a.orgName ?? "").toLowerCase().includes(t) || a.id === t) && (!q.adminId || a.admin.id === q.adminId) && (!q.action || a.action === q.action) && (!q.orgId || a.orgId === q.orgId) && (!q.result || a.result === q.result) && (!q.from || a.at >= q.from) && (!q.to || a.at <= q.to));
      return pageOf(l, q.page, q.pageSize);
    },
    async exportCsv(q) {
      const { items } = await demoAdminApi.audit.list({ ...q, page: 1, pageSize: 10_000 });
      const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const rows = [["id", "at", "admin", "role", "action", "summary", "organization", "reason", "result", "details"], ...items.map((a) => [a.id, a.at, a.admin.email, a.admin.role, a.action, a.summary, a.orgName ?? "", a.reason ?? "", a.result, JSON.stringify(a.details)])];
      return new Blob([rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv" });
    },
  },
};

const revoked = new Set<string>();

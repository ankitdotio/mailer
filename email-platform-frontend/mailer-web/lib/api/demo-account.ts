/**
 * Demo transport for account management: billing, personal account, privacy, notifications
 * and support. Prices and limits come from lib/plan-config.ts (placeholders). Nothing here
 * charges money: payments resolve only through the labelled demo checkout.
 */
import { ApiError } from "./types";
import type {
  AccountProfile,
  BillingInterval,
  Campaign,
  CheckoutResult,
  DataExport,
  DeletionCheck,
  ExportPart,
  Invoice,
  NotificationCategory,
  NotificationItem,
  NotificationPage,
  NotificationPrefs,
  NotificationQuery,
  OrgDetail,
  Payment,
  PaymentMethod,
  PlanCatalog,
  PlanChangePreview,
  PlanChangeResult,
  PlanId,
  PrivacySettings,
  ProviderUsage,
  Subscription,
  SupportTicket,
  SupportTicketInput,
  UsageSummary,
  UserSession,
} from "./types";
import { PLAN_CATALOG, planById, rupees } from "@/lib/plan-config";
import { contactRecords, domainsFor } from "./demo-audience";
import { campaignsFor, sendingOptions } from "./demo-campaigns";
import { demoConnectionsFor } from "./demo-integrations";
import { demoUsage, gate, shape } from "./demo-workspace";

type Org = OrgDetail;
type Actor = { id: string; name: string; email: string };
const DAY = 86_400_000;
const wait = (ms = 350) => new Promise((r) => setTimeout(r, ms));
const unavailable = (endpoint: string, what: string): never => {
  throw new ApiError("demo_unavailable", `${what} needs the Mailer API (${endpoint}). Nothing was changed.`);
};
const GST = 0.18;
const iso = (t: number) => new Date(t).toISOString();
/** Calendar date in India, where Mailer bills. */
const dateOnly = (t: number) => new Date(t + 5.5 * 3600_000).toISOString().slice(0, 10);

/* ================================================================== */
/* Billing                                                             */
/* ================================================================== */

interface BillingState {
  sub: Subscription;
  methods: PaymentMethod[];
  payments: Payment[];
  invoices: Invoice[];
  credits: number;
  /** Orders created by checkout, by Razorpay order id. */
  orders: Map<string, { kind: "plan" | "credits" | "method"; plan?: PlanId; interval?: BillingInterval; packId?: string; amountPaise: number; key: string }>;
  keys: Map<string, CheckoutResult>;
}
const billing = new Map<string, BillingState>();

const priceOf = (plan: PlanId, interval: BillingInterval) => planById(plan)?.prices[interval] ?? null;
const withGst = (p: number) => Math.round(p * (1 + GST));

function billingFor(org: Org): BillingState {
  let b = billing.get(org.id);
  if (b) return b;
  const paid = org.plan !== "free" && org.checklist.plan;
  const now = Date.now();
  const start = Date.parse("2026-11-18T00:00:00+05:30");
  const end = Date.parse("2026-12-18T00:00:00+05:30");
  const methods: PaymentMethod[] = paid
    ? [
        { id: "tok_visa", type: "card", label: "Visa •••• 4417", expires: "08/2028", isDefault: true },
        { id: "tok_upi", type: "upi", label: "UPI · priya@okhdfc", expires: null, isDefault: false },
      ]
    : [];
  const price = priceOf(org.plan, "monthly") ?? 0;
  const invoices: Invoice[] = [];
  const payments: Payment[] = [];
  if (paid && price > 0) {
    const months = [
      { s: "2026-11-18", e: "2026-12-17", n: 11 },
      { s: "2026-10-18", e: "2026-11-17", n: 10 },
      { s: "2026-09-18", e: "2026-10-17", n: 9 },
    ];
    for (const m of months) {
      const inv: Invoice = { id: `inv_${m.n}`, number: `MLR/2026-27/${String(m.n).padStart(4, "0")}`, issuedAt: `${m.s}T09:30:00+05:30`, period: { start: m.s, end: m.e }, description: `${planById(org.plan)!.name} plan, monthly`, subtotalPaise: price, gstPaise: withGst(price) - price, totalPaise: withGst(price), status: "paid", gstin: org.profile.gstin || null };
      invoices.push(inv);
      payments.push({ id: `pay_${m.n}`, razorpayPaymentId: `pay_Q${m.n}x7Kd2LmN`, at: `${m.s}T09:31:00+05:30`, amountPaise: inv.totalPaise, description: inv.description, method: m.n === 9 ? "UPI · priya@okhdfc" : "Visa •••• 4417", status: "succeeded", invoiceId: inv.id });
      if (m.n === 9) payments.push({ id: "pay_9f", razorpayPaymentId: "pay_Q9fA1bZq0T", at: `${m.s}T09:28:00+05:30`, amountPaise: inv.totalPaise, description: inv.description, method: "Visa •••• 4417", status: "failed", failureReason: "The bank declined the card (insufficient funds). No money was taken.", invoiceId: null });
    }
  }
  b = {
    sub: {
      plan: org.plan,
      interval: "monthly",
      status: paid && price > 0 ? "active" : "none",
      currentPeriodStart: paid ? iso(start) : null,
      currentPeriodEnd: paid ? iso(end) : null,
      nextBillingDate: paid && price > 0 ? dateOnly(end) : null,
      cancelAtPeriodEnd: false,
      scheduledChange: null,
      paymentMethod: methods.find((m) => m.isDefault) ?? null,
      lastPayment: payments[0] ?? null,
    },
    methods,
    payments,
    invoices,
    credits: paid ? 5000 : 0,
    orders: new Map(),
    keys: new Map(),
  };
  void now;
  billing.set(org.id, b);
  return b;
}

export async function catalog(org: Org): Promise<PlanCatalog> {
  await gate(org);
  return structuredClone(PLAN_CATALOG);
}

export async function subscription(org: Org): Promise<Subscription> {
  await gate(org);
  const b = billingFor(org);
  b.sub.plan = org.plan;
  return structuredClone(b.sub);
}

function providerUsage(org: Org): ProviderUsage[] {
  const stub = { ...(campaignsFor(org)[0] ?? ({} as Campaign)), provider: "gmail", type: "outreach", audience: { listIds: [], segmentIds: [] } } as Campaign;
  const out: ProviderUsage[] = [];
  for (const o of sendingOptions(org, stub)) {
    if (o.route.capacityScope === "shared") {
      const a = o.accounts.find((x) => x.status === "ready");
      if (a) out.push({ provider: o.provider, account: o.accounts.filter((x) => x.status === "ready").map((x) => x.label).join(", "), sentToday: a.capacity.sentToday, dailyLimit: a.capacity.dailyLimit, basis: a.capacity.basis });
    } else for (const a of o.accounts) out.push({ provider: o.provider, account: a.label, sentToday: a.capacity.sentToday, dailyLimit: a.capacity.dailyLimit, basis: a.capacity.basis });
  }
  return out;
}

export async function usage(org: Org, teamCount: number): Promise<UsageSummary> {
  await gate(org);
  const b = billingFor(org);
  const plan = planById(org.plan)!;
  const u = demoUsage(org);
  const limit = plan.limits.emailsPerMonth;
  const used = Math.min(u.used, limit ?? u.used);
  const ceiling = limit === null ? null : limit + b.credits;
  const quotaState = ceiling === null ? "ok" : u.used >= ceiling ? "exceeded" : u.used >= ceiling * 0.9 ? "low" : "ok";
  const conns = demoConnectionsFor(org);
  return {
    // The monthly email allowance follows the billing period; Free resets on the calendar month.
    period: b.sub.currentPeriodStart && b.sub.currentPeriodEnd ? { start: dateOnly(Date.parse(b.sub.currentPeriodStart)), end: dateOnly(Date.parse(b.sub.currentPeriodEnd) - DAY) } : { start: "2026-12-01", end: "2026-12-31" },
    emails: { used, limit },
    contacts: { used: contactRecords(org).length, limit: plan.limits.contacts },
    teamMembers: { used: teamCount, limit: plan.limits.teamMembers },
    sendingDomains: { used: domainsFor(org).length, limit: plan.limits.sendingDomains },
    mailboxes: { used: conns.length, limit: plan.limits.mailboxes },
    credits: { balance: b.credits, expiring: b.credits ? { amount: b.credits, at: "2027-03-31" } : null },
    quotaState,
    providers: shape(org).active ? providerUsage(org) : [],
    orgDailyLimit: { sentToday: shape(org).active ? 2184 : 0, limit: org.review.state === "approved" ? org.review.dailyCap : null },
  };
}

const rank = (p: PlanId) => ["free", "starter", "growth", "scale"].indexOf(p);

export async function previewChange(org: Org, teamCount: number, input: { plan: PlanId; interval: BillingInterval }): Promise<PlanChangePreview> {
  await wait(400);
  const b = billingFor(org);
  const target = planById(input.plan);
  if (!target) throw new ApiError("validation", "That plan doesn't exist.");
  const current = b.sub;
  const blockers: string[] = [];
  const notes: string[] = [];
  if (target.contactSales) blockers.push("Scale is set up with our sales team. Contact sales to agree limits and pricing.");
  const price = target.prices[input.interval];
  if (!target.contactSales && price === null) blockers.push(`${input.interval === "annual" ? "Annual" : "Monthly"} billing isn't available for ${target.name} yet.`);
  if (input.plan === current.plan && input.interval === current.interval) return { kind: "same", effective: "now", effectiveAt: null, amountDuePaise: null, blockers: [], notes: ["This is your current plan."] };
  const up = rank(input.plan) > rank(current.plan) || (input.plan === current.plan && input.interval === "annual");
  const kind = input.plan === current.plan ? "interval_change" : up ? "upgrade" : "downgrade";
  if (kind === "downgrade") {
    const u = await usage(org, teamCount);
    const over = (label: string, m: { used: number; limit: number | null }, lim: number | null) => {
      if (lim !== null && m.used > lim) blockers.push(`You have ${m.used.toLocaleString("en-IN")} ${label}; ${target.name} allows ${lim.toLocaleString("en-IN")}. Reduce them first.`);
    };
    over("contacts", u.contacts, target.limits.contacts);
    over("team members (including invitations)", u.teamMembers, target.limits.teamMembers);
    over("sending domains", u.sendingDomains, target.limits.sendingDomains);
    over("connected mailboxes", u.mailboxes, target.limits.mailboxes);
    notes.push(`You keep ${planById(current.plan)!.name} until ${current.currentPeriodEnd ? new Date(current.currentPeriodEnd).toLocaleDateString("en-IN", { dateStyle: "medium" }) : "the end of the period"}; ${target.name} starts then. No refund is issued for the current period.`);
    if (input.plan === "free") notes.push("Your subscription ends then and no further payments are taken.");
    return { kind, effective: "period_end", effectiveAt: current.currentPeriodEnd, amountDuePaise: null, blockers, notes };
  }
  // Upgrade: charge the prorated difference now (computed here as the API would).
  const curPrice = current.status === "active" ? (priceOf(current.plan, current.interval) ?? 0) : 0;
  let due: number | null = null;
  if (price !== null) {
    const startT = current.currentPeriodStart ? Date.parse(current.currentPeriodStart) : Date.now();
    const endT = current.currentPeriodEnd ? Date.parse(current.currentPeriodEnd) : Date.now() + 30 * DAY;
    const left = current.status === "active" ? Math.max(0, Math.min(1, (endT - Date.now()) / (endT - startT))) : 1;
    due = current.status === "active" && input.interval === current.interval ? withGst(Math.round((price - curPrice) * left)) : withGst(price);
    notes.push(current.status === "active" && input.interval === current.interval ? `You pay the difference for the rest of this period now, including GST. From ${current.nextBillingDate ? new Date(current.nextBillingDate).toLocaleDateString("en-IN", { dateStyle: "medium" }) : "the next billing date"} you pay the full ${target.name} price.` : `You pay the first ${input.interval === "annual" ? "year" : "month"} now, including GST.`);
  }
  notes.push("New limits apply as soon as Razorpay confirms the payment.");
  return { kind, effective: "now", effectiveAt: null, amountDuePaise: due, blockers, notes };
}

function newOrder(b: BillingState, key: string, rec: { kind: "plan" | "credits" | "method"; plan?: PlanId; interval?: BillingInterval; packId?: string; amountPaise: number }): CheckoutResult {
  const hit = b.keys.get(key);
  if (hit) return hit;
  const orderId = `order_demo_${rec.kind}_${Date.now().toString(36)}`;
  b.orders.set(orderId, { ...rec, key });
  const res: CheckoutResult = { orderId, amountPaise: rec.amountPaise, currency: "INR", keyId: "rzp_demo" };
  b.keys.set(key, res);
  return res;
}

export async function changePlan(org: Org, teamCount: number, input: { plan: PlanId; interval: BillingInterval; idempotencyKey: string }): Promise<PlanChangeResult> {
  const p = await previewChange(org, teamCount, input);
  if (p.kind === "same") throw new ApiError("validation", "You're already on this plan.");
  if (p.blockers.length) throw new ApiError("validation", p.blockers[0]!);
  const b = billingFor(org);
  if (p.effective === "period_end") {
    b.sub.scheduledChange = { plan: input.plan, interval: input.interval, effectiveAt: b.sub.currentPeriodEnd ?? iso(Date.now()) };
    if (input.plan === "free") b.sub.cancelAtPeriodEnd = true;
    return { kind: "scheduled", subscription: structuredClone(b.sub) };
  }
  if (!p.amountDuePaise) {
    b.sub.plan = input.plan;
    b.sub.interval = input.interval;
    return { kind: "applied", subscription: structuredClone(b.sub) };
  }
  return { kind: "checkout", checkout: newOrder(b, input.idempotencyKey, { kind: "plan", plan: input.plan, interval: input.interval, amountPaise: p.amountDuePaise }) };
}

export async function cancelSubscription(org: Org, reason: string): Promise<Subscription> {
  await wait();
  const b = billingFor(org);
  if (b.sub.status !== "active") throw new ApiError("validation", "There's no active subscription to cancel.");
  if (!reason.trim()) throw new ApiError("validation", "Tell us why you're cancelling.", { reason: "Choose a reason." });
  b.sub.cancelAtPeriodEnd = true;
  b.sub.scheduledChange = { plan: "free", interval: "monthly", effectiveAt: b.sub.currentPeriodEnd! };
  return structuredClone(b.sub);
}

export async function keepSubscription(org: Org): Promise<Subscription> {
  await wait();
  const b = billingFor(org);
  b.sub.cancelAtPeriodEnd = false;
  b.sub.scheduledChange = null;
  return structuredClone(b.sub);
}

export async function buyCredits(org: Org, input: { packId: string; idempotencyKey: string }): Promise<CheckoutResult> {
  await wait();
  const pack = PLAN_CATALOG.creditPacks.find((p) => p.id === input.packId);
  if (!pack) throw new ApiError("validation", "That credit pack doesn't exist.");
  if (pack.pricePaise === null) throw new ApiError("validation", "Credit pack prices aren't configured yet, so packs can't be bought.");
  return newOrder(billingFor(org), input.idempotencyKey, { kind: "credits", packId: pack.id, amountPaise: withGst(pack.pricePaise) });
}

export async function addPaymentMethod(): Promise<CheckoutResult> {
  await wait();
  return unavailable("POST /v1/orgs/:org/billing/payment-methods", "Saving a card, UPI or e-mandate in Razorpay");
}

/**
 * Settles a demo order. signature: "demo_ok" | "demo_fail" | "demo_pending".
 * Returns the plan to activate, if any. Throws payment_failed / payment_pending.
 */
export function settleOrder(org: Org, orderId: string, signature: string): PlanId | null {
  const b = billingFor(org);
  const o = b.orders.get(orderId);
  if (!o) return null;
  const at = iso(Date.now());
  const desc = o.kind === "plan" ? `${planById(o.plan!)!.name} plan, ${o.interval}` : `Email credits · ${PLAN_CATALOG.creditPacks.find((p) => p.id === o.packId)?.emails.toLocaleString("en-IN")} emails`;
  const payId = `pay_demo_${Date.now().toString(36)}`;
  if (signature === "demo_fail") {
    b.payments.unshift({ id: payId, razorpayPaymentId: payId, at, amountPaise: o.amountPaise, description: desc, method: "Visa •••• 4417", status: "failed", failureReason: "The bank declined the payment. No money was taken.", invoiceId: null });
    b.sub.lastPayment = b.payments[0]!;
    throw new ApiError("payment_failed", "The bank declined the payment. No money was taken. Your plan hasn't changed.");
  }
  if (signature === "demo_pending") {
    b.payments.unshift({ id: payId, razorpayPaymentId: payId, at, amountPaise: o.amountPaise, description: desc, method: "UPI · priya@okhdfc", status: "pending", invoiceId: null });
    b.sub.lastPayment = b.payments[0]!;
    throw new ApiError("payment_pending", `Razorpay hasn't confirmed this UPI payment yet (${payId}). Nothing changes until it does. In this demo it stays pending.`);
  }
  const n = b.invoices.length + 12;
  const inv: Invoice = { id: `inv_${n}`, number: `MLR/2026-27/${String(n).padStart(4, "0")}`, issuedAt: at, period: null, description: desc, subtotalPaise: Math.round(o.amountPaise / (1 + GST)), gstPaise: o.amountPaise - Math.round(o.amountPaise / (1 + GST)), totalPaise: o.amountPaise, status: "paid", gstin: org.profile.gstin || null };
  b.invoices.unshift(inv);
  b.payments.unshift({ id: payId, razorpayPaymentId: payId, at, amountPaise: o.amountPaise, description: desc, method: "Visa •••• 4417", status: "succeeded", invoiceId: inv.id });
  b.sub.lastPayment = b.payments[0]!;
  b.orders.delete(orderId);
  if (o.kind === "credits") {
    b.credits += PLAN_CATALOG.creditPacks.find((p) => p.id === o.packId)!.emails;
    return null;
  }
  const start = Date.now();
  if (b.sub.status !== "active") {
    b.sub.currentPeriodStart = iso(start);
    b.sub.currentPeriodEnd = iso(start + (o.interval === "annual" ? 365 : 30) * DAY);
    b.sub.nextBillingDate = dateOnly(start + (o.interval === "annual" ? 365 : 30) * DAY);
  }
  b.sub.status = "active";
  b.sub.plan = o.plan!;
  b.sub.interval = o.interval!;
  b.sub.cancelAtPeriodEnd = false;
  b.sub.scheduledChange = null;
  if (!b.methods.length) b.methods.push({ id: "tok_visa", type: "card", label: "Visa •••• 4417", expires: "08/2028", isDefault: true });
  b.sub.paymentMethod = b.methods.find((m) => m.isDefault) ?? null;
  return o.plan!;
}

/** Onboarding's first plan purchase goes through the older checkout; record it here too. */
export function recordFirstPlan(org: Org, plan: PlanId) {
  const b = billingFor(org);
  if (b.sub.status === "active") return;
  const price = priceOf(plan, "monthly");
  if (!price) return;
  const key = `onboarding_${plan}_${Date.now()}`;
  const ck = newOrder(b, key, { kind: "plan", plan, interval: "monthly", amountPaise: withGst(price) });
  settleOrder(org, ck.orderId, "demo_ok");
}

export function onPlanFree(org: Org) {
  const b = billingFor(org);
  b.sub = { ...b.sub, plan: "free", status: "none", nextBillingDate: null, cancelAtPeriodEnd: false, scheduledChange: null, currentPeriodStart: null, currentPeriodEnd: null };
}

export async function payment(org: Org, id: string): Promise<Payment> {
  await wait(300);
  const p = billingFor(org).payments.find((x) => x.id === id);
  if (!p) throw new ApiError("not_found", "That payment isn't on this organization's records.");
  return structuredClone(p);
}
export async function payments(org: Org): Promise<Payment[]> {
  await gate(org);
  return structuredClone(billingFor(org).payments);
}
export async function paymentMethods(org: Org): Promise<PaymentMethod[]> {
  await gate(org);
  return structuredClone(billingFor(org).methods);
}
export async function setDefaultMethod(org: Org, id: string): Promise<PaymentMethod[]> {
  await wait();
  const b = billingFor(org);
  if (!b.methods.some((m) => m.id === id)) throw new ApiError("not_found", "That payment method isn't saved.");
  b.methods.forEach((m) => (m.isDefault = m.id === id));
  b.sub.paymentMethod = b.methods.find((m) => m.isDefault) ?? null;
  return structuredClone(b.methods);
}
export async function removeMethod(org: Org, id: string): Promise<PaymentMethod[]> {
  await wait();
  const b = billingFor(org);
  const m = b.methods.find((x) => x.id === id);
  if (!m) throw new ApiError("not_found", "That payment method isn't saved.");
  if (m.isDefault && b.sub.status === "active" && !b.sub.cancelAtPeriodEnd) throw new ApiError("validation", "This is the default method for your active subscription. Make another method the default first.");
  b.methods = b.methods.filter((x) => x.id !== id);
  return structuredClone(b.methods);
}
export async function invoices(org: Org): Promise<Invoice[]> {
  await gate(org);
  return structuredClone(billingFor(org).invoices);
}
export async function downloadInvoice(): Promise<Blob> {
  await wait(500);
  return unavailable("GET /v1/orgs/:org/billing/invoices/:id/pdf", "GST invoice PDFs are generated by the billing service, so downloading one");
}

export function formatAmount(paise: number) {
  return rupees(paise);
}

export const teamLimit = (org: Org) => planById(org.plan)?.limits.teamMembers ?? null;

/* ================================================================== */
/* Personal account                                                    */
/* ================================================================== */

interface AccountState {
  language: string;
  pendingEmail: { email: string } | null;
  sessions: UserSession[];
  prefs: NotificationPrefs;
  passwordSetAt: string;
}
const accounts = new Map<string, AccountState>();
const LANGS = [
  { code: "en-IN", label: "English (India)", available: true },
  { code: "hi-IN", label: "हिन्दी (Hindi)", available: false },
];

const CATEGORY_LABEL: Record<NotificationCategory, [string, string]> = {
  quota: ["Usage and quota", "When email usage is running low or a limit is reached."],
  payment: ["Payments and invoices", "Failed or pending payments, new invoices, renewals."],
  campaign: ["Campaign updates", "Campaigns finishing, pausing, failing or partly sending."],
  provider: ["Provider connections", "A mailbox needs reconnecting or a provider returns errors."],
  domain: ["Domain verification", "Domains verifying, failing or losing DNS records."],
  deliverability: ["Deliverability alerts", "Bounce and complaint alerts raised by Mailer."],
  account_review: ["Account review", "Review decisions and sending-limit changes."],
  team: ["Team", "Invitations accepted and role changes."],
};

function accountFor(u: Actor): AccountState {
  let a = accounts.get(u.id);
  if (a) return a;
  const now = Date.now();
  a = {
    language: "en-IN",
    pendingEmail: null,
    passwordSetAt: "2026-09-12T10:00:00+05:30",
    sessions: [
      { id: "ses_cur", device: "Mac", browser: "Chrome 131", location: "Noida, IN (approximate)", ip: "103.21.xx.xx", signedInAt: iso(now - 2 * DAY), lastActiveAt: iso(now), current: true },
      { id: "ses_ios", device: "iPhone", browser: "Safari", location: "Noida, IN (approximate)", ip: "49.36.xx.xx", signedInAt: iso(now - 6 * DAY), lastActiveAt: iso(now - 5 * 3600_000), current: false },
      { id: "ses_win", device: "Windows PC", browser: "Edge 130", location: "Mumbai, IN (approximate)", ip: "182.70.xx.xx", signedInAt: iso(now - 19 * DAY), lastActiveAt: iso(now - 9 * DAY), current: false },
    ],
    prefs: {
      categories: (Object.keys(CATEGORY_LABEL) as NotificationCategory[]).map((k) => ({ key: k, label: CATEGORY_LABEL[k][0], description: CATEGORY_LABEL[k][1], email: k !== "team" && k !== "campaign", inApp: true, locked: k === "payment" })),
    },
  };
  accounts.set(u.id, a);
  return a;
}

export function profile(u: Actor & { otpEnabled: boolean; hasPassword: boolean }): AccountProfile {
  const a = accountFor(u);
  return { name: u.name, email: u.email, pendingEmail: a.pendingEmail?.email ?? null, language: a.language, languages: LANGS, twoFactor: { emailCode: u.otpEnabled, authenticatorApp: false }, passwordSetAt: u.hasPassword ? a.passwordSetAt : null, hasPassword: u.hasPassword };
}

export function setLanguage(u: Actor, code: string) {
  const l = LANGS.find((x) => x.code === code);
  if (!l) throw new ApiError("validation", "That language isn't supported.", { language: "Choose a listed language." });
  if (!l.available) throw new ApiError("validation", `${l.label} isn't available yet.`, { language: "Not available yet." });
  accountFor(u).language = code;
}

export function startEmailChange(u: Actor, email: string) {
  accountFor(u).pendingEmail = { email };
}
export function finishEmailChange(u: Actor): string {
  const a = accountFor(u);
  const e = a.pendingEmail?.email;
  if (!e) throw new ApiError("validation", "There's no email change waiting for verification.");
  a.pendingEmail = null;
  return e;
}
export function cancelEmailChange(u: Actor) {
  accountFor(u).pendingEmail = null;
}
export function passwordChanged(u: Actor) {
  const a = accountFor(u);
  a.passwordSetAt = iso(Date.now());
  a.sessions = a.sessions.filter((s) => s.current);
}

export async function sessions(u: Actor) {
  await wait(250);
  return structuredClone(accountFor(u).sessions);
}
export async function revokeSession(u: Actor, id: string) {
  await wait();
  const a = accountFor(u);
  const s = a.sessions.find((x) => x.id === id);
  if (!s) throw new ApiError("not_found", "That session has already ended.");
  if (s.current) throw new ApiError("validation", "To end this session, sign out.");
  a.sessions = a.sessions.filter((x) => x.id !== id);
  return structuredClone(a.sessions);
}
export async function revokeOthers(u: Actor) {
  await wait();
  const a = accountFor(u);
  a.sessions = a.sessions.filter((x) => x.current);
  return structuredClone(a.sessions);
}
export async function prefs(u: Actor) {
  await wait(250);
  return structuredClone(accountFor(u).prefs);
}
export async function updatePrefs(u: Actor, next: NotificationPrefs) {
  await wait();
  const a = accountFor(u);
  a.prefs.categories = a.prefs.categories.map((c) => {
    const n = next.categories.find((x) => x.key === c.key);
    if (!n) return c;
    return c.locked ? { ...c, inApp: n.inApp } : { ...c, email: n.email, inApp: n.inApp };
  });
  return structuredClone(a.prefs);
}

/* ================================================================== */
/* Privacy, exports and deletion                                       */
/* ================================================================== */

const privacy = new Map<string, PrivacySettings>();
const exportsByOrg = new Map<string, DataExport[]>();
const exportKeys = new Map<string, DataExport>();

function privacyFor(org: Org): PrivacySettings {
  let p = privacy.get(org.id);
  if (!p) {
    p = { consentRequired: true, doubleOptIn: false, eventRetentionDays: 30, anonymizeIp: true, dpa: org.id === "org_acme" ? { accepted: true, at: "2026-10-02T11:00:00+05:30", by: "Priya Sharma", version: "2026-09" } : { accepted: false, at: null, by: null, version: "2026-09" } };
    privacy.set(org.id, p);
  }
  return p;
}
export async function privacySettings(org: Org) {
  await gate(org);
  return structuredClone(privacyFor(org));
}
export async function updatePrivacy(org: Org, input: Omit<PrivacySettings, "consentRequired" | "dpa">) {
  await wait();
  if (![30, 90, 365].includes(input.eventRetentionDays)) throw new ApiError("validation", "Choose 30, 90 or 365 days.", { eventRetentionDays: "Choose a listed period." });
  Object.assign(privacyFor(org), { doubleOptIn: !!input.doubleOptIn, eventRetentionDays: input.eventRetentionDays, anonymizeIp: !!input.anonymizeIp });
  return structuredClone(privacyFor(org));
}
export async function acceptDpa(org: Org, actor: Actor) {
  await wait();
  privacyFor(org).dpa = { accepted: true, at: iso(Date.now()), by: actor.name, version: "2026-09" };
  return structuredClone(privacyFor(org));
}

function exportsFor(org: Org): DataExport[] {
  let l = exportsByOrg.get(org.id);
  if (!l) {
    const now = Date.now();
    l = shape(org).active
      ? [
          { id: "exp_2", scope: "organization", parts: ["contacts", "suppressions"], status: "ready", requestedBy: "Priya Sharma", requestedAt: iso(now - 2 * DAY), readyAt: iso(now - 2 * DAY + 600_000), expiresAt: iso(now + 5 * DAY), sizeBytes: 48_213 },
          { id: "exp_1", scope: "organization", parts: ["contacts", "campaigns", "templates", "message_events", "suppressions", "team", "billing", "lists"], status: "expired", requestedBy: "Rahul Mehta", requestedAt: iso(now - 40 * DAY), readyAt: iso(now - 40 * DAY + 1800_000), expiresAt: iso(now - 33 * DAY), sizeBytes: 9_412_880 },
        ]
      : [];
    exportsByOrg.set(org.id, l);
  }
  return l;
}
export async function listExports(org: Org) {
  await gate(org);
  return structuredClone(exportsFor(org));
}
export async function requestExport(org: Org, actor: Actor, input: { scope: DataExport["scope"]; parts: ExportPart[]; idempotencyKey: string }) {
  await wait(450);
  const k = `${org.id}:${input.idempotencyKey}`;
  const seen = exportKeys.get(k);
  if (seen) return structuredClone(seen);
  if (!input.parts.length) throw new ApiError("validation", "Choose at least one kind of data.", { parts: "Choose at least one." });
  const l = exportsFor(org);
  if (l.some((e) => e.status === "queued" || e.status === "running")) throw new ApiError("conflict", "An export is already being prepared. Wait for it to finish.");
  const e: DataExport = { id: `exp_${Date.now().toString(36)}`, scope: input.scope, parts: input.parts, status: "queued", requestedBy: actor.name, requestedAt: iso(Date.now()), readyAt: null, expiresAt: null, sizeBytes: null };
  l.unshift(e);
  exportKeys.set(k, e);
  return structuredClone(e);
}
export async function downloadExport(org: Org, id: string): Promise<Blob> {
  await wait(500);
  const e = exportsFor(org).find((x) => x.id === id);
  if (!e) throw new ApiError("not_found", "That export doesn't exist.");
  if (e.status !== "ready") throw new ApiError("validation", e.status === "expired" ? "This export has expired. Request a new one." : "This export isn't ready yet.");
  const rows = contactRecords(org).map((c) => [c.email, c.firstName ?? "", c.lastName ?? "", c.status, c.consent.status].map((v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(","));
  return new Blob([["email,first_name,last_name,status,consent", ...rows].join("\n")], { type: "text/csv" });
}

export async function orgDeletionCheck(org: Org): Promise<DeletionCheck> {
  await wait(300);
  const b = billingFor(org);
  const blockers: DeletionCheck["blockers"] = [];
  const base = `/app/${org.slug}`;
  if (b.sub.status === "active" && !b.sub.cancelAtPeriodEnd) blockers.push({ text: "The subscription is active. Cancel it first; Mailer doesn't delete an organization that's still being billed.", href: `${base}/billing` });
  const live = campaignsFor(org).filter((c) => ["scheduled", "queued", "sending", "paused"].includes(c.state));
  if (live.length) blockers.push({ text: `${live.length} campaign${live.length > 1 ? "s are" : " is"} scheduled, queued, sending or paused. Cancel ${live.length > 1 ? "them" : "it"} first.`, href: `${base}/campaigns` });
  return {
    blockers,
    graceDays: 30,
    effects: [
      "Every member loses access immediately.",
      "Mailbox connections are revoked at the provider and stored tokens are deleted.",
      "SES identities for your domains are deleted, so their senders stop working.",
      "Contacts, campaigns, templates, message records and exports are deleted after 30 days. Until then an Owner can ask support to restore the organization.",
      "Invoices are kept for as long as Indian tax law requires, without the rest of your data.",
    ],
  };
}

/* ================================================================== */
/* Notification centre                                                 */
/* ================================================================== */

const read = new Map<string, Set<string>>();

function centreItems(org: Org, slug: string, base: NotificationItem[]): (NotificationItem & { category: NotificationCategory })[] {
  const { kind } = shape(org);
  const b = `/app/${slug}`;
  const u = demoUsage(org);
  const extra: (NotificationItem & { category: NotificationCategory })[] = [];
  if (kind === "low_quota") extra.push({ id: "c_quota", category: "quota", kind: "warning", title: "You've used 93% of this month's emails", body: `${u.used.toLocaleString("en-IN")} of ${u.limit.toLocaleString("en-IN")}. Sending stops at the limit unless you have credits or upgrade.`, at: "2 hours ago", read: false, href: `${b}/billing` });
  if (kind === "restricted") extra.push({ id: "c_restr", category: "deliverability", kind: "danger", title: "Amazon SES sending is paused", body: "Your complaint rate went above the pause level. Mailbox sending isn't affected.", at: "1 day ago", read: false, href: `${b}/deliverability` });
  if (shape(org).active)
    extra.push(
      { id: "c_partial", category: "campaign", kind: "warning", title: "Customer advisory board invites partly sent", body: "Gmail accepted 52 of 58. 2 can be retried.", at: "2 days ago", read: false, href: `${b}/campaigns/cmp_11` },
      { id: "c_gmail503", category: "provider", kind: "warning", title: "events@acme.example is getting temporary errors", body: "Gmail returned HTTP 503. Mailer is retrying on the same mailbox.", at: "40 min ago", read: false, href: `${b}/sending` },
      { id: "c_bounce", category: "deliverability", kind: "warning", title: "Bounce rate above the warning level", body: "Resolved: 2.3% on 25 Nov, back under 2% since.", at: "9 days ago", read: true, href: `${b}/deliverability/alerts` },
      { id: "c_failpay", category: "payment", kind: "danger", title: "Payment failed for the September invoice", body: "The card was declined. A retry with UPI succeeded the same day.", at: "18 Sep", read: true, href: `${b}/billing/history` },
      { id: "c_review", category: "account_review", kind: "success", title: "Account review approved", body: "Your daily sending limit is 50,000 emails through Amazon SES.", at: "2 Oct", read: true, href: `${b}/billing` },
      { id: "c_team", category: "team", kind: "info", title: "Rahul Mehta joined as Admin", body: "Invited by Priya Sharma.", at: "3 Oct", read: true, href: `${b}/team` },
      { id: "c_news", category: "domain", kind: "info", title: "news.acme.example is waiting for DNS records", body: "Add the DKIM records, then check again.", at: "3 days ago", read: true, href: `${b}/domains/dom_news` },
    );
  const catOf = (n: NotificationItem): NotificationCategory => (n.href?.includes("/integrations") ? "provider" : n.href?.includes("/domains") ? "domain" : n.href?.includes("/campaigns") ? "campaign" : n.href?.includes("/billing") ? "payment" : "account_review");
  const r = read.get(org.id) ?? new Set();
  return [...base.map((n) => ({ ...n, category: n.category ?? catOf(n) })), ...extra].map((n) => ({ ...n, read: n.read || r.has(n.id) }));
}

export async function notificationCentre(org: Org, slug: string, base: NotificationItem[], q: NotificationQuery): Promise<NotificationPage> {
  await gate(org);
  const all = centreItems(org, slug, base);
  const counts: Partial<Record<NotificationCategory, number>> = {};
  for (const n of all) counts[n.category] = (counts[n.category] ?? 0) + 1;
  const list = all.filter((n) => (!q.category || n.category === q.category) && (!q.unreadOnly || !n.read));
  return { items: list.slice((q.page - 1) * q.pageSize, q.page * q.pageSize), total: list.length, unread: all.filter((n) => !n.read).length, counts };
}
export function markRead(org: Org, ids: string[]) {
  const r = read.get(org.id) ?? new Set();
  ids.forEach((i) => r.add(i));
  read.set(org.id, r);
}
export async function markAllRead(org: Org, slug: string, base: NotificationItem[]) {
  await wait(250);
  markRead(org, centreItems(org, slug, base).map((n) => n.id));
}

/* ================================================================== */
/* Support tickets                                                     */
/* ================================================================== */

const tickets = new Map<string, SupportTicket[]>();
function ticketsFor(org: Org): SupportTicket[] {
  let l = tickets.get(org.id);
  if (!l) {
    const now = Date.now();
    l = shape(org).active
      ? [
          {
            id: "TKT-20418",
            subject: "DKIM keeps failing for shop.acme.example",
            topic: "domains",
            status: "awaiting_you",
            createdAt: iso(now - 3 * DAY),
            updatedAt: iso(now - DAY),
            createdBy: "Priya Sharma",
            messages: [
              { id: "m1", from: "you", author: "Priya Sharma", body: "We added the three CNAME records for shop.acme.example two days ago but verification still fails.", at: iso(now - 3 * DAY) },
              { id: "m2", from: "support", author: "Mailer support", body: "Thanks. The records exist, but the first one ends in .shop.acme.example.shop.acme.example: your DNS host added the domain twice. Enter only the part before your domain as the name, then check again from the domain page. Reply here if it still fails.", at: iso(now - DAY) },
            ],
          },
          {
            id: "TKT-20177",
            subject: "Add our GSTIN to invoices",
            topic: "billing",
            status: "closed",
            createdAt: iso(now - 30 * DAY),
            updatedAt: iso(now - 28 * DAY),
            createdBy: "Rahul Mehta",
            messages: [
              { id: "m1", from: "you", author: "Rahul Mehta", body: "Can invoices show our GSTIN?", at: iso(now - 30 * DAY) },
              { id: "m2", from: "support", author: "Mailer support", body: "Yes. Add it under Settings → Organization profile; new invoices print it. Past invoices can't be changed under GST rules.", at: iso(now - 28 * DAY) },
            ],
          },
        ]
      : [];
    tickets.set(org.id, l);
  }
  return l;
}
export async function listTickets(org: Org) {
  await gate(org);
  return structuredClone(ticketsFor(org));
}
export async function getTicket(org: Org, id: string) {
  await wait(250);
  const t = ticketsFor(org).find((x) => x.id === id);
  if (!t) throw new ApiError("not_found", "That ticket doesn't exist in this organization.");
  return structuredClone(t);
}
export async function createTicket(org: Org, actor: Actor, input: SupportTicketInput) {
  await wait(500);
  const errs: Record<string, string> = {};
  if (input.subject.trim().length < 4) errs.subject = "Add a short subject.";
  if (input.message.trim().length < 20) errs.message = "Describe the problem in a little more detail (at least 20 characters).";
  if (Object.keys(errs).length) throw new ApiError("validation", "Check the highlighted fields.", errs);
  const now = iso(Date.now());
  const t: SupportTicket = { id: `TKT-${20500 + ticketsFor(org).length}`, subject: input.subject.trim(), topic: input.topic, status: "open", createdAt: now, updatedAt: now, createdBy: actor.name, messages: [{ id: "m1", from: "you", author: actor.name, body: input.message.trim(), at: now }] };
  ticketsFor(org).unshift(t);
  return { id: t.id };
}
export async function replyTicket(org: Org, actor: Actor, id: string, body: string) {
  await wait(400);
  const t = ticketsFor(org).find((x) => x.id === id);
  if (!t) throw new ApiError("not_found", "That ticket doesn't exist in this organization.");
  if (t.status === "closed") throw new ApiError("validation", "This ticket is closed. Open a new one and mention its reference.");
  if (body.trim().length < 2) throw new ApiError("validation", "Write a reply first.", { body: "Write a reply first." });
  t.messages.push({ id: `m${t.messages.length + 1}`, from: "you", author: actor.name, body: body.trim(), at: iso(Date.now()) });
  t.status = "open";
  t.updatedAt = iso(Date.now());
  return structuredClone(t);
}
export async function closeTicket(org: Org, id: string) {
  await wait(300);
  const t = ticketsFor(org).find((x) => x.id === id);
  if (!t) throw new ApiError("not_found", "That ticket doesn't exist in this organization.");
  t.status = "closed";
  t.updatedAt = iso(Date.now());
  return structuredClone(t);
}

/**
 * DEMO WORKSPACE DATA — sample figures shown only in demo mode, always
 * labelled "Demo data" in the UI. Nothing here is sent, verified or billed.
 *
 * No provider sending limits are modelled: Mailer's per-mailbox caps are a
 * product decision that hasn't been made, so mailbox rows carry no limit.
 */
import { ApiError, type CampaignRow, type DomainRow, type NotificationItem, type Overview, type ProviderStatus, type Range, type SearchResult, type Series } from "./types";

export type Scenario = "auto" | "active" | "new" | "no_provider" | "no_domain" | "low_quota" | "restricted" | "loading" | "error";

const scenarios = new Map<string, Scenario>();
export const getScenario = (orgId: string) => scenarios.get(orgId) ?? "auto";
export const setScenario = (orgId: string, s: Scenario) => scenarios.set(orgId, s);

/** Deterministic pseudo-random so charts don't jump between renders. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const PLAN_LIMIT: Record<string, number> = { free: 3000, starter: 25000, growth: 100000, scale: 500000 }; // placeholder plan limits from the pricing page

function days(n: number) {
  const out: string[] = [];
  const end = new Date("2026-12-03T00:00:00Z");
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(end.getTime() - i * 864e5);
    out.push(d.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }));
  }
  return out;
}

function series(range: Range, scale: number, seed: number): Series {
  const n = range === "7d" ? 7 : range === "30d" ? 30 : 90;
  const r = rng(seed + n);
  const sent: number[] = [];
  for (let i = 0; i < n; i++) {
    const weekday = (i + 3) % 7 < 5 ? 1 : 0.45;
    const campaignDay = r() > 0.82 ? 2.6 : 1;
    sent.push(Math.round(scale * weekday * campaignDay * (0.75 + r() * 0.5)));
  }
  const delivered = sent.map((v) => Math.round(v * (0.982 + r() * 0.01)));
  return {
    labels: days(n),
    sent,
    delivered,
    opens: delivered.map((v) => Math.round(v * (0.33 + r() * 0.1))),
    clicks: delivered.map((v) => Math.round(v * (0.045 + r() * 0.025))),
    bounces: sent.map((v, i) => v - delivered[i]!),
  };
}

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

export const acmeDomains = (): DomainRow[] => [
  {
    id: "dom_mail",
    domain: "mail.acme.example",
    state: "verified",
    lastChecked: "6 min ago",
    addedAt: "2 Oct 2026",
    checks: [
      { key: "dkim", label: "DKIM", status: "verified", required: true, detail: "3 of 3 CNAME records found." },
      { key: "mf", label: "Custom MAIL FROM (SPF)", status: "verified", required: false, detail: "bounce.mail.acme.example is set up." },
      { key: "dmarc", label: "DMARC", status: "verified", required: true, detail: "p=none · reports enabled" },
    ],
    records: [
      { type: "CNAME", host: "a1b2c3._domainkey.mail.acme.example", value: "a1b2c3.dkim.amazonses.com", status: "verified", purpose: "DKIM (1 of 3)" },
      { type: "MX", host: "bounce.mail.acme.example", value: "feedback-smtp.ap-south-1.amazonses.com", priority: 10, status: "verified", purpose: "MAIL FROM" },
      { type: "TXT", host: "bounce.mail.acme.example", value: '"v=spf1 include:amazonses.com ~all"', status: "verified", purpose: "SPF" },
      { type: "TXT", host: "_dmarc.acme.example", value: '"v=DMARC1; p=none; rua=mailto:dmarc@acme.example"', status: "verified", purpose: "DMARC" },
    ],
  },
  {
    id: "dom_news",
    domain: "news.acme.example",
    state: "pending",
    lastChecked: "2 min ago",
    addedAt: "1 Dec 2026",
    checks: [
      { key: "dkim", label: "DKIM", status: "pending", required: true, detail: "Waiting for 3 CNAME records. DNS changes can take up to 48 hours." },
      { key: "mf", label: "Custom MAIL FROM (SPF)", status: "recommended", required: false, detail: "Optional. Aligns SPF with your domain." },
      { key: "dmarc", label: "DMARC", status: "verified", required: true, detail: "Inherited from acme.example" },
    ],
    records: [
      { type: "CNAME", host: "d4e5f6._domainkey.news.acme.example", value: "d4e5f6.dkim.amazonses.com", status: "pending", purpose: "DKIM (1 of 3)" },
      { type: "TXT", host: "_dmarc.acme.example", value: '"v=DMARC1; p=none; rua=mailto:dmarc@acme.example"', status: "verified", purpose: "DMARC" },
    ],
  },
  {
    id: "dom_shop",
    domain: "shop.acme.example",
    state: "failed",
    lastChecked: "1 hour ago",
    addedAt: "18 Nov 2026",
    issue: "DKIM record value doesn't match",
    checks: [
      { key: "dkim", label: "DKIM", status: "failed", required: true, detail: "Record value doesn't match. Your DNS host may have added the domain twice." },
      { key: "mf", label: "Custom MAIL FROM (SPF)", status: "recommended", required: false, detail: "Optional. Aligns SPF with your domain." },
      { key: "dmarc", label: "DMARC", status: "verified", required: true, detail: "Inherited from acme.example" },
    ],
    records: [
      { type: "CNAME", host: "g7h8i9._domainkey.shop.acme.example", value: "g7h8i9.dkim.amazonses.com", status: "failed", purpose: "DKIM (1 of 3)" },
    ],
  },
];

const acmeProviders = (): ProviderStatus[] => [
  { provider: "ses", state: "connected", identity: "mail.acme.example", detail: "1 verified domain · production access", sentThisMonth: 61240, connectedAt: "2 Oct 2026", lastUsed: "12 min ago" },
  {
    provider: "gmail",
    state: "connected",
    identity: "priya@acme.example",
    detail: "Send-only access",
    sentThisMonth: 6240,
    sentToday: 14,
    connectedAt: "12 Nov 2026",
    lastUsed: "2 hours ago",
    scopes: [
      { scope: "gmail.send", why: "Send email as you" },
      { scope: "openid, email, profile", why: "Identify the connected account" },
    ],
  },
  {
    provider: "microsoft",
    state: "needs_reauth",
    identity: "sales@acme.example",
    detail: "Microsoft stopped accepting Mailer's access",
    sentThisMonth: 42,
    sentToday: 0,
    connectedAt: "2 Oct 2026",
    lastUsed: "yesterday",
    scopes: [
      { scope: "Mail.Send", why: "Send email as you (delegated)" },
      { scope: "User.Read", why: "Identify the connected account" },
      { scope: "offline_access", why: "Stay connected" },
    ],
  },
  { provider: "zoho", state: "not_connected", detail: "Not connected", sentThisMonth: 0 },
];

const emptyProviders = (): ProviderStatus[] =>
  (["ses", "gmail", "microsoft", "zoho"] as const).map((p) => ({ provider: p, state: "not_connected", detail: p === "ses" ? "No verified domain yet" : "Not connected", sentThisMonth: 0 }));

export const acmeCampaigns = (): CampaignRow[] => {
  const base = [
    ["cmp_1", "December product update", "sending", "ses", "mail.acme.example", "Newsletter subscribers", 18420, 11280, "3 Dec 2026"],
    ["cmp_2", "Cyber week — final hours", "sent", "ses", "mail.acme.example", "Customers · Delhi NCR", 24310, 24310, "28 Nov 2026"],
    ["cmp_3", "Partner intro follow-ups", "sent", "gmail", "priya@acme.example", "Hand-picked partners", 46, 46, "26 Nov 2026"],
    ["cmp_4", "Diwali offer — returning customers", "sent", "ses", "mail.acme.example", "Returning customers", 52310, 52310, "28 Oct 2026"],
    ["cmp_5", "Q1 webinar invite", "scheduled", "ses", "mail.acme.example", "Webinar list", 9120, 0, "9 Jan 2027"],
    ["cmp_6", "Renewal reminders", "paused", "microsoft", "sales@acme.example", "Renewals due", 120, 64, "1 Dec 2026"],
    ["cmp_7", "Onboarding nudge v2", "draft", "ses", "mail.acme.example", "Signed up in last 30 days", 1912, 0, "—"],
  ] as const;
  const r = rng(7);
  return base.map(([id, name, state, provider, identity, audience, recipients, sent, date]) => {
    const delivered = provider === "ses" ? Math.round(sent * (0.984 + r() * 0.01)) : sent; // mailbox routes report "accepted"
    return {
      id,
      name,
      state,
      provider,
      identity,
      audience,
      recipients,
      sent,
      delivered,
      opens: Math.round(delivered * (0.34 + r() * 0.12)),
      clicks: Math.round(delivered * (0.05 + r() * 0.03)),
      bounces: state === "sending" ? Math.round((sent - delivered) * 0.6) : sent - delivered, // the rest of an in-flight send has no outcome yet
      complaints: Math.round(sent * 0.0003),
      unsubscribes: Math.round(sent * 0.002),
      date,
    } as CampaignRow;
  });
};

export interface DemoOrgView {
  id: string;
  name: string;
  plan: string;
  status: string;
  checklist: Record<string, boolean>;
}

export function shape(org: DemoOrgView) {
  const sc = getScenario(org.id);
  const seededActive = org.id === "org_acme";
  const kind: Exclude<Scenario, "auto"> = sc !== "auto" ? sc : seededActive ? "active" : "new";
  return { kind, active: !["new"].includes(kind) };
}

const wait = (ms = 350) => new Promise((r) => setTimeout(r, ms));

export async function gate(org: DemoOrgView) {
  const { kind } = shape(org);
  if (kind === "loading") await new Promise(() => {}); // stays loading until the scenario changes and the page reloads data
  if (kind === "error") {
    await wait(300);
    throw new ApiError("server", "We couldn't load your dashboard right now.");
  }
  await wait();
  return kind;
}

export async function demoOverview(org: DemoOrgView, range: Range): Promise<Overview> {
  const kind = await gate(org);
  const isNew = kind === "new";
  const providers = isNew || kind === "no_provider" ? emptyProviders() : acmeProviders();
  const domains = isNew || kind === "no_provider" || kind === "no_domain" ? [] : acmeDomains();
  if (kind === "no_domain") providers[0] = { ...providers[0]!, state: "not_connected", identity: undefined, detail: "No verified domain yet", sentThisMonth: 0 };
  const sending = !isNew && kind !== "no_provider" && kind !== "no_domain";
  const s = sending ? series(range, 2100, 42) : series(range, 0, 42);
  const prev = sending ? series(range, 1850, 99) : series(range, 0, 99);
  const complaintRate = kind === "restricted" ? 0.0014 : 0.0003;
  const totals = (x: Series) => ({ sent: sum(x.sent), delivered: sum(x.delivered), opens: sum(x.opens), clicks: sum(x.clicks), bounces: sum(x.bounces), complaints: Math.round(sum(x.sent) * complaintRate) });
  const limit = PLAN_LIMIT[org.plan] ?? 3000;
  const used = kind === "low_quota" ? Math.round(limit * 0.93) : sending ? Math.min(Math.round(limit * 0.61), limit) : 0;
  const byProvider = sending
    ? [
        { provider: "ses" as const, used: Math.max(0, used - 6282) },
        { provider: "gmail" as const, used: 6240 },
        { provider: "microsoft" as const, used: 42 },
        { provider: "zoho" as const, used: 0 },
      ]
    : [];
  return {
    range,
    totals: totals(s),
    previous: totals(prev),
    series: s,
    recentCampaigns: sending ? acmeCampaigns().slice(0, 5) : [],
    providers,
    domains: { verified: domains.filter((d) => d.state === "verified").length, pending: domains.filter((d) => d.state === "pending").length, issues: domains.filter((d) => d.state === "failed").length, items: domains },
    usage: { plan: org.plan as Overview["usage"]["plan"], used, limit, periodEnd: "31 Dec 2026", byProvider, credits: 0 },
    restriction: kind === "restricted" ? { reason: "Complaint rate reached 0.14% over the last 7 days, above the 0.10% pause threshold.", since: "3 Dec 2026, 10:42 IST" } : undefined,
  };
}

export async function demoCampaigns(org: DemoOrgView) {
  const kind = await gate(org);
  return kind === "new" || kind === "no_provider" || kind === "no_domain" ? [] : acmeCampaigns();
}

const readIds = new Map<string, Set<string>>();
export function markRead(orgId: string, ids: string[]) {
  const s = readIds.get(orgId) ?? new Set<string>();
  ids.forEach((i) => s.add(i));
  readIds.set(orgId, s);
}

export function demoNotifications(org: DemoOrgView, slug: string): NotificationItem[] {
  const { kind } = shape(org);
  const base = `/app/${slug}`;
  const read = readIds.get(org.id) ?? new Set<string>();
  const list: NotificationItem[] =
    kind === "new"
      ? [{ id: "n_welcome", kind: "info", title: "Your organization is under review", body: "We usually finish within one business day. You can set everything up meanwhile.", at: "Just now", read: false, href: base }]
      : [
    { id: "n1", kind: "danger", title: "Outlook connection needs reauthorization", body: "sales@acme.example must sign in again. 1 paused campaign is waiting.", at: "35 min ago", read: false, href: `${base}/integrations/microsoft` },
    { id: "n2", kind: "warning", title: "shop.acme.example failed verification", body: "The DKIM record value doesn't match.", at: "1 hour ago", read: false, href: `${base}/domains/dom_shop` },
    { id: "n3", kind: "success", title: "Cyber week — final hours finished sending", body: "24,310 emails sent via Amazon SES.", at: "5 days ago", read: true, href: `${base}/campaigns/cmp_2` },
    { id: "n4", kind: "info", title: "Invoice available", body: "Your November GST invoice is ready.", at: "3 days ago", read: true, href: `${base}/billing` },
  ];
  return list.map((n) => ({ ...n, read: n.read || read.has(n.id) }));
}

export async function demoSearch(org: DemoOrgView, slug: string, q: string): Promise<SearchResult[]> {
  await wait(150);
  const kind = shape(org).kind;
  if (kind === "new") return [];
  const needle = q.trim().toLowerCase();
  if (!needle) return [];
  const out: SearchResult[] = [
    ...acmeCampaigns().map((c) => ({ kind: "campaign" as const, title: c.name, subtitle: `Campaign · ${c.state}`, href: `/app/${slug}/campaigns/${c.id}` })),
    ...acmeDomains().map((d) => ({ kind: "domain" as const, title: d.domain, subtitle: `Domain · ${d.state}`, href: `/app/${slug}/domains/${d.id}` })),
  ];
  return out.filter((r) => r.title.toLowerCase().includes(needle)).slice(0, 8);
}

/** Set by the demo analytics module so usage matches its message counts. */
export const usageHooks: { monthUsed?: (org: DemoOrgView) => number } = {};

/** Demo plan usage this month, as shown on the dashboard. */
export function demoUsage(org: DemoOrgView) {
  const { kind } = shape(org);
  const sending = kind !== "new" && kind !== "no_provider" && kind !== "no_domain";
  const limit = PLAN_LIMIT[org.plan] ?? 3000;
  const used = kind === "low_quota" ? Math.round(limit * 0.93) : sending ? Math.min(usageHooks.monthUsed?.(org) ?? Math.round(limit * 0.61), limit) : 0;
  return { limit, used, restricted: kind === "restricted" };
}

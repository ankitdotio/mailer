/**
 * DEMO ANALYTICS — generated sample history for the demo transport only, always
 * labelled "Demo data" in the UI. One message history feeds every report, the
 * dashboard and plan usage so the numbers agree with each other.
 *
 * What each provider can report follows lib/analytics.ts: mailbox routes never
 * produce delivery, bounce or complaint figures here, because those providers
 * don't report them. Thresholds, alerts, statuses and recommendations stand in
 * for what the API computes; the browser only displays them.
 */
import {
  ApiError,
  type AlertList,
  type AlertQuery,
  type AnalyticsOverview,
  type AnalyticsQuery,
  type AnalyticsSeries,
  type Campaign,
  type CampaignPerformanceRow,
  type CampaignReport,
  type DeliverabilityInsight,
  type DeliverabilityOverview,
  type DeliveryBreakdown,
  type DomainHealthRow,
  type EventPage,
  type EventQuery,
  type EventType,
  type ExportFormat,
  type GmailAnalytics,
  type LinkStat,
  type MailboxAccountActivity,
  type MessageEvent,
  type MetricKey,
  type MetricValue,
  type MicrosoftAnalytics,
  type ProviderActivity,
  type ProviderAnalytics,
  type ProviderBreakdownRow,
  type ProviderErrorRow,
  type ProviderHealth,
  type ProviderKey,
  type RateReading,
  type RateTrend,
  type Range,
  type RecipientActivity,
  type RecipientPage,
  type RecipientQuery,
  type RecipientStatus,
  type Recommendation,
  type ReportSection,
  type ReputationAlert,
  type SendingWarning,
  type SeriesKey,
  type SesAnalytics,
  type SuppressionEntry,
  type SuppressionHistoryItem,
  type SuppressionPage,
  type SuppressionQuery,
  type SuppressionReason,
  type SuppressionSource,
  type Thresholds,
  type TimelineSeries,
  type TrackingSettings,
  type ZohoAnalytics,
} from "./types";
import { addDays, daysBetween, providerCapabilities, todayInTz, toCsv, ORG_TZ } from "@/lib/analytics";
import { gate, shape, usageHooks, type DemoOrgView } from "./demo-workspace";
import { campaignsFor } from "./demo-campaigns";
import { contactRecords, domainsFor, markSuppressed, markUnsuppressed, setSuppressionLookup } from "./demo-audience";
import { demoConnectionsFor } from "./demo-integrations";

type Org = DemoOrgView;
type Actor = { name: string; email: string };

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const HISTORY = 200;
const RETENTION_DAYS = 30;
const PROVIDERS: ProviderKey[] = ["ses", "gmail", "microsoft", "zoho"];
const wait = (ms = 350) => new Promise((r) => setTimeout(r, ms));

export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}
export function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** Splits an integer total by weights; parts always sum to the total. */
function splitInt(total: number, weights: number[]) {
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  const raw = weights.map((w) => (total * w) / sum);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = raw.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
  for (let k = 0; left > 0 && k < order.length; k++, left--) out[order[k]![1]]!++;
  return out;
}
const dayOf = (iso: string | number) => new Date(iso).toLocaleDateString("en-CA", { timeZone: ORG_TZ });
const label = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
/** Start of a day in the org timezone (IST, UTC+5:30), as epoch ms. */
const dayStart = (day: string) => Date.parse(`${day}T00:00:00+05:30`);

/* ================================================================== */
/* Message history                                                     */
/* ================================================================== */

interface Row {
  day: string;
  provider: ProviderKey;
  /** "api" or a campaign id. */
  source: string;
  attempted: number;
  failed: number;
  delivered: number;
  bounced: number;
  hard: number;
  deferred: number;
  awaiting: number;
  complaints: number;
  opens: number;
  opensTotal: number;
  clicks: number;
  clicksTotal: number;
  unsubs: number;
  failCodes?: Record<string, number>;
}
const blank = (day: string, provider: ProviderKey, source: string): Row => ({ day, provider, source, attempted: 0, failed: 0, delivered: 0, bounced: 0, hard: 0, deferred: 0, awaiting: 0, complaints: 0, opens: 0, opensTotal: 0, clicks: 0, clicksTotal: 0, unsubs: 0 });
const isMailbox = (p: ProviderKey) => p !== "ses";

export function hasHistory(org: Org) {
  const { kind } = shape(org);
  return org.id === "org_acme" && !["new", "no_provider", "no_domain"].includes(kind);
}

/** When a campaign started sending, if it did. */
export function campaignStart(c: Campaign): string | null {
  if (c.sentAt) return c.sentAt;
  if (c.state === "paused" && c.stats?.sent) return new Date(Date.now() - 2 * DAY - 3 * HOUR).toISOString();
  if (c.state === "failed") return c.failure?.at ?? c.updatedAt;
  return null;
}

/** Error codes for the demo's partially sent campaigns: 4 invalid addresses, 2 server errors whose retries ran out. */
const PARTIAL_FAILS: Record<string, Record<string, number>> = { cmp_11: { invalidArgument: 4, backendError: 2 } };

/** Lifetime outcome totals for a campaign, from its stats. */
export function campaignTotals(c: Campaign) {
  const s = c.stats;
  const p = c.provider!;
  const t = { attempted: 0, failed: 0, delivered: 0, bounced: 0, hard: 0, deferred: 0, awaiting: 0, complaints: 0, opens: 0, opensTotal: 0, clicks: 0, clicksTotal: 0, unsubs: 0, failCodes: {} as Record<string, number> };
  if (c.state === "failed") {
    // The provider refused the first message; nothing was accepted.
    t.attempted = 1;
    t.failed = 1;
    t.failCodes = { invalid_grant: 1 };
    return t;
  }
  if (!s || !s.sent) return t;
  if (isMailbox(p) && PARTIAL_FAILS[c.id] && (c.state === "partially_sent" || c.state === "sending")) {
    // Finished with some messages the provider never accepted.
    t.attempted = s.recipients;
    t.failed = s.recipients - s.sent;
    t.failCodes = PARTIAL_FAILS[c.id] ?? { backendError: t.failed };
  } else if (isMailbox(p)) {
    t.attempted = s.sent + (c.state === "paused" ? 1 : 0);
    t.failed = c.state === "paused" ? 1 : 0;
    if (t.failed) t.failCodes = { [p === "microsoft" ? "InvalidAuthenticationToken" : "invalid_grant"]: 1 };
  } else {
    t.attempted = s.sent;
    t.delivered = s.delivered;
    t.bounced = Math.min(s.bounces, s.sent - s.delivered);
    t.hard = Math.round(t.bounced * 0.8);
    const rest = s.sent - t.delivered - t.bounced;
    if (c.state === "sending") {
      t.deferred = Math.round(rest * 0.3);
      t.awaiting = rest - t.deferred;
    } else t.delivered += rest;
    t.complaints = s.complaints;
  }
  t.opens = s.opens;
  t.opensTotal = Math.round(s.opens * 1.38);
  t.clicks = s.clicks;
  t.clicksTotal = Math.round(s.clicks * 1.22);
  t.unsubs = s.unsubscribes;
  return t;
}

const ENGAGE = [0.6, 0.2, 0.08, 0.05, 0.03, 0.02, 0.02];

function campaignRows(c: Campaign, today: string): Row[] {
  const start = campaignStart(c);
  if (!start || !c.provider) return [];
  const t = campaignTotals(c);
  if (!t.attempted) return [];
  const d0 = dayOf(start);
  const span = Math.max(1, Math.min(ENGAGE.length, daysBetween(d0, today)));
  const w = ENGAGE.slice(0, span);
  const parts = {
    opens: splitInt(t.opens, w),
    opensTotal: splitInt(t.opensTotal, w),
    clicks: splitInt(t.clicks, w),
    clicksTotal: splitInt(t.clicksTotal, w),
    unsubs: splitInt(t.unsubs, w),
    complaints: splitInt(t.complaints, [0.5, 0.3, 0.2].slice(0, span)),
    bounced: splitInt(t.bounced, [0.92, 0.08].slice(0, span)),
    hard: splitInt(t.hard, [0.92, 0.08].slice(0, span)),
  };
  const rows: Row[] = [];
  for (let k = 0; k < span; k++) {
    const row = blank(addDays(d0, k), c.provider, c.id);
    if (k === 0) {
      Object.assign(row, { attempted: t.attempted, failed: t.failed, delivered: t.delivered, deferred: t.deferred, awaiting: t.awaiting, failCodes: Object.keys(t.failCodes).length ? t.failCodes : undefined });
    }
    row.bounced = parts.bounced[k] ?? 0;
    row.hard = Math.min(parts.hard[k] ?? 0, row.bounced);
    row.complaints = parts.complaints[k] ?? 0;
    row.opens = parts.opens[k]!;
    row.opensTotal = parts.opensTotal[k]!;
    row.clicks = parts.clicks[k]!;
    row.clicksTotal = parts.clicksTotal[k]!;
    row.unsubs = parts.unsubs[k]!;
    rows.push(row);
  }
  return rows;
}

const cache = new Map<string, Row[]>();

export function rowsFor(org: Org): Row[] {
  if (!hasHistory(org)) return [];
  const { kind } = shape(org);
  const today = todayInTz();
  const campaigns = campaignsFor(org);
  const sig = campaigns.map((c) => `${c.id}:${c.state}:${c.stats?.sent ?? 0}`).join("|");
  const key = `${org.id}:${kind}:${today}:${sig}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const r = rng(4242);
  const rows: Row[] = [];
  const nowIst = Date.now() - dayStart(today);
  const partOfToday = Math.max(0.05, Math.min(1, nowIst / DAY));
  for (let i = HISTORY - 1; i >= 0; i--) {
    const day = addDays(today, -i);
    const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
    const weekend = dow === 0 || dow === 6;
    const part = i === 0 ? partOfToday : 1;

    // Amazon SES — transactional email through the API.
    const ses = blank(day, "ses", "api");
    ses.attempted = Math.round((weekend ? 610 : 1170) * (0.82 + r() * 0.36) * part);
    ses.failed = Math.floor(ses.attempted * 0.0005 + r());
    if (ses.failed) ses.failCodes = { MessageRejected: ses.failed };
    const acc = ses.attempted - ses.failed;
    ses.bounced = Math.round(acc * (0.005 + r() * 0.004));
    ses.hard = Math.round(ses.bounced * 0.78);
    ses.complaints = Math.floor(acc * (kind === "restricted" && i < 7 ? 0.0015 : 0.00007) + r() * 0.9);
    if (i === 0) {
      ses.awaiting = Math.round(acc * 0.012);
      ses.deferred = Math.round(acc * 0.002);
    }
    ses.delivered = acc - ses.bounced - ses.awaiting - ses.deferred;
    ses.opens = Math.round(ses.delivered * (0.34 + r() * 0.08));
    ses.opensTotal = Math.round(ses.opens * 1.31);
    ses.clicks = Math.round(ses.delivered * (0.05 + r() * 0.02));
    ses.clicksTotal = Math.round(ses.clicks * 1.18);
    ses.unsubs = Math.floor(ses.delivered * 0.00015 + r() * 0.8);
    rows.push(ses);

    // Gmail — outreach through the API from the Workspace mailbox connected 21 days ago.
    if (i <= 21) {
      const g = blank(day, "gmail", "api");
      g.attempted = i === 0 ? 1940 : weekend ? Math.round(r() * 160) : Math.round(1420 + r() * 540);
      const invalid = Math.floor(g.attempted * 0.002 + r());
      const limited = g.attempted > 1900 ? 1 + Math.floor(r() * 2) : 0;
      g.failed = invalid + limited;
      g.failCodes = { ...(invalid ? { invalidArgument: invalid } : {}), ...(limited ? { dailyLimitExceeded: limited } : {}) };
      const gacc = g.attempted - g.failed;
      g.opens = Math.round(gacc * (0.41 + r() * 0.08));
      g.opensTotal = Math.round(g.opens * 1.6);
      g.clicks = Math.round(gacc * (0.08 + r() * 0.03));
      g.clicksTotal = Math.round(g.clicks * 1.1);
      g.unsubs = Math.floor(gacc * 0.0008 + r());
      rows.push(g);
    }

    // Microsoft 365 — a trickle of outreach until access was revoked 2 days ago.
    if (i >= 3 && i <= 60 && !weekend) {
      const m = blank(day, "microsoft", "api");
      m.attempted = 1 + Math.floor(r() * 2);
      m.opens = r() < 0.5 ? 1 : 0;
      m.opensTotal = m.opens;
      rows.push(m);
    }
  }
  for (const c of campaigns) rows.push(...campaignRows(c, today));
  cache.clear();
  cache.set(key, rows);
  return rows;
}

usageHooks.monthUsed = (org) => {
  const month = todayInTz().slice(0, 7);
  return rowsFor(org).filter((x) => x.day.startsWith(month)).reduce((n, x) => n + x.attempted - x.failed, 0);
};

/* ---------- aggregation ---------- */

type Agg = Omit<Row, "day" | "provider" | "source" | "failCodes"> & { sesAccepted: number; mailboxAccepted: number };
const zeroAgg = (): Agg => ({ attempted: 0, failed: 0, delivered: 0, bounced: 0, hard: 0, deferred: 0, awaiting: 0, complaints: 0, opens: 0, opensTotal: 0, clicks: 0, clicksTotal: 0, unsubs: 0, sesAccepted: 0, mailboxAccepted: 0 });
function add(a: Agg, x: Row) {
  for (const k of ["attempted", "failed", "delivered", "bounced", "hard", "deferred", "awaiting", "complaints", "opens", "opensTotal", "clicks", "clicksTotal", "unsubs"] as const) a[k] += x[k];
  if (isMailbox(x.provider)) a.mailboxAccepted += x.attempted - x.failed;
  else a.sesAccepted += x.attempted - x.failed;
  return a;
}
const aggregate = (rows: Row[]) => rows.reduce(add, zeroAgg());

function matches(x: Row, q: Pick<AnalyticsQuery, "provider" | "source" | "campaignId">) {
  if (q.provider && x.provider !== q.provider) return false;
  if (q.campaignId) return x.source === q.campaignId;
  if (q.source === "api") return x.source === "api";
  if (q.source === "campaigns") return x.source !== "api";
  return true;
}
const inRange = (x: Row, from: string, to: string) => x.day >= from && x.day <= to;

function breakdown(a: Agg): DeliveryBreakdown {
  return { submitted: a.attempted, failed: a.failed, accepted: a.attempted - a.failed, delivered: a.delivered, bounced: a.bounced, deferred: a.deferred, awaiting: a.awaiting, notReported: a.mailboxAccepted };
}

function metricsOf(a: Agg): Record<MetricKey, MetricValue> {
  const accepted = a.attempted - a.failed;
  const reached = a.delivered + a.mailboxAccepted;
  const sesOnly = (key: MetricKey, value: number, basis: number): MetricValue => {
    if (!accepted) return { key, value: 0, availability: "complete", basis: 0, notCovered: 0 };
    if (!a.sesAccepted) return { key, value: null, availability: "unavailable", basis: 0, notCovered: accepted };
    return { key, value, availability: a.mailboxAccepted ? "partial" : "complete", basis, notCovered: a.mailboxAccepted };
  };
  return {
    attempted: { key: "attempted", value: a.attempted, availability: "complete", basis: a.attempted, notCovered: 0 },
    accepted: { key: "accepted", value: accepted, availability: "complete", basis: a.attempted, notCovered: 0 },
    failed: { key: "failed", value: a.failed, availability: "complete", basis: a.attempted, notCovered: 0 },
    delivered: sesOnly("delivered", a.delivered, a.sesAccepted),
    bounces: sesOnly("bounces", a.bounced, a.sesAccepted),
    complaints: sesOnly("complaints", a.complaints, a.delivered),
    opens: { key: "opens", value: a.opens, availability: "complete", basis: reached, notCovered: 0, total: a.opensTotal },
    clicks: { key: "clicks", value: a.clicks, availability: "complete", basis: reached, notCovered: 0, total: a.clicksTotal },
    unsubscribes: { key: "unsubscribes", value: a.unsubs, availability: "complete", basis: reached, notCovered: 0 },
  };
}

function seriesOf(rows: Row[], from: string, to: string): AnalyticsSeries {
  const n = daysBetween(from, to);
  const days = Array.from({ length: n }, (_, i) => addDays(from, i));
  const idx = new Map(days.map((d, i) => [d, i]));
  const keys: SeriesKey[] = ["attempted", "accepted", "failed", "delivered", "bounces", "complaints", "opens", "clicks", "unsubscribes"];
  const values = Object.fromEntries(keys.map((k) => [k, new Array(n).fill(0)])) as Record<SeriesKey, number[]>;
  for (const x of rows) {
    const i = idx.get(x.day);
    if (i === undefined) continue;
    values.attempted[i] += x.attempted;
    values.accepted[i] += x.attempted - x.failed;
    values.failed[i] += x.failed;
    values.delivered[i] += x.delivered;
    values.bounces[i] += x.bounced;
    values.complaints[i] += x.complaints;
    values.opens[i] += x.opens;
    values.clicks[i] += x.clicks;
    values.unsubscribes[i] += x.unsubs;
  }
  return { days, labels: days.map(label), values };
}

function validateRange(q: { from: string; to: string }) {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(q.from) || !re.test(q.to) || Number.isNaN(Date.parse(q.from)) || Number.isNaN(Date.parse(q.to))) throw new ApiError("validation", "Choose a valid date range.");
  if (q.from > q.to) throw new ApiError("validation", "The start date is after the end date.");
  if (daysBetween(q.from, q.to) > 366) throw new ApiError("validation", "Choose a range of one year or less.");
  if (q.to > todayInTz()) throw new ApiError("validation", "The range can't end in the future.");
}

/* ================================================================== */
/* Tracking settings                                                   */
/* ================================================================== */

const trackingStore = new Map<string, TrackingSettings>();
function trackingFor(org: Org): TrackingSettings {
  let t = trackingStore.get(org.id);
  if (!t) {
    t = { openTracking: true, clickTracking: true, trackingDomain: { domain: "t.mailer.example", kind: "mailer_shared", status: "active" } };
    trackingStore.set(org.id, t);
  }
  return t;
}

export async function getTracking(org: Org) {
  await wait(200);
  return structuredClone(trackingFor(org));
}

export async function updateTracking(org: Org, actor: Actor, input: Pick<TrackingSettings, "openTracking" | "clickTracking">) {
  await wait(400);
  const t = trackingFor(org);
  Object.assign(t, { openTracking: !!input.openTracking, clickTracking: !!input.clickTracking, updatedAt: new Date().toISOString(), updatedBy: actor.name });
  return structuredClone(t);
}

/* ================================================================== */
/* Overview                                                            */
/* ================================================================== */

export async function overview(org: Org, q: AnalyticsQuery): Promise<AnalyticsOverview> {
  await gate(org);
  validateRange(q);
  const all = rowsFor(org);
  const scoped = all.filter((x) => matches(x, q));
  const cur = scoped.filter((x) => inRange(x, q.from, q.to));
  const n = daysBetween(q.from, q.to);
  const pFrom = addDays(q.from, -n);
  const pTo = addDays(q.from, -1);
  const prevAgg = aggregate(scoped.filter((x) => inRange(x, pFrom, pTo)));
  const prevMetrics = metricsOf(prevAgg);
  const a = aggregate(cur);
  const byProvider: ProviderBreakdownRow[] = PROVIDERS.map((p) => {
    const pa = aggregate(cur.filter((x) => x.provider === p));
    const mb = isMailbox(p);
    return { provider: p, attempted: pa.attempted, accepted: pa.attempted - pa.failed, failed: pa.failed, delivered: mb ? null : pa.delivered, bounces: mb ? null : pa.bounced, complaints: mb ? null : pa.complaints, opens: pa.opens, clicks: pa.clicks, unsubscribes: pa.unsubs };
  }).filter((r) => r.attempted > 0 || !q.provider || r.provider === q.provider);
  const campaigns = campaignsFor(org);
  const campaignRows: CampaignPerformanceRow[] = campaigns
    .filter((c) => cur.some((x) => x.source === c.id))
    .map((c) => {
      const ca = aggregate(all.filter((x) => x.source === c.id));
      const mb = isMailbox(c.provider!);
      return { id: c.id, name: c.name, provider: c.provider!, type: c.type, state: c.state, sentAt: campaignStart(c) ?? undefined, attempted: ca.attempted, accepted: ca.attempted - ca.failed, failed: ca.failed, delivered: mb ? null : ca.delivered, bounces: mb ? null : ca.bounced, complaints: mb ? null : ca.complaints, opens: ca.opens, clicks: ca.clicks, unsubscribes: ca.unsubs };
    })
    .sort((x, y) => (y.sentAt ?? "").localeCompare(x.sentAt ?? ""));
  return {
    query: q,
    dataThrough: new Date(Date.now() - 4 * MIN).toISOString(),
    metrics: metricsOf(a),
    previous: Object.fromEntries(Object.entries(prevMetrics).map(([k, v]) => [k, v.value])) as Record<MetricKey, number | null>,
    delivery: breakdown(a),
    series: seriesOf(cur, q.from, q.to),
    byProvider,
    campaigns: campaignRows,
    capabilities: providerCapabilities,
    tracking: structuredClone(trackingFor(org)),
  };
}

export function exportOverview(org: Org, q: AnalyticsQuery, format: ExportFormat): Blob {
  if (format === "pdf") throw new ApiError("demo_unavailable", "PDF reports are rendered by the Mailer API (GET /v1/orgs/:org/analytics/export?format=pdf). The demo can export CSV.");
  const rows = rowsFor(org).filter((x) => matches(x, q) && inRange(x, q.from, q.to));
  const s = seriesOf(rows, q.from, q.to);
  const sesRows = rows.filter((x) => x.provider === "ses");
  const sesDays = new Set(sesRows.map((x) => x.day));
  const head = ["Date", "Attempted", "Accepted", "Failed", "Delivered (Amazon SES only)", "Bounces (Amazon SES only)", "Complaints (Amazon SES only)", "Unique opens", "Unique clicks", "Unsubscribes"];
  const body = s.days.map((d, i) => [d, s.values.attempted[i]!, s.values.accepted[i]!, s.values.failed[i]!, sesDays.has(d) ? s.values.delivered[i]! : "not reported", sesDays.has(d) ? s.values.bounces[i]! : "not reported", sesDays.has(d) ? s.values.complaints[i]! : "not reported", s.values.opens[i]!, s.values.clicks[i]!, s.values.unsubscribes[i]!]);
  return new Blob([toCsv([head, ...body])], { type: "text/csv" });
}

/** Dashboard series and totals from the same history. */
export function dashboardFigures(org: Org, range: Range) {
  const n = range === "7d" ? 7 : range === "30d" ? 30 : 90;
  const today = todayInTz();
  const rows = rowsFor(org);
  const pick = (from: string, to: string): { s: AnalyticsSeries; a: Agg } => {
    const cur = rows.filter((x) => inRange(x, from, to));
    return { s: seriesOf(cur, from, to), a: aggregate(cur) };
  };
  const cur = pick(addDays(today, -(n - 1)), today);
  const prev = pick(addDays(today, -(2 * n - 1)), addDays(today, -n));
  const tot = (a: Agg) => ({ sent: a.attempted, delivered: a.delivered, opens: a.opens, clicks: a.clicks, bounces: a.bounced, complaints: a.complaints });
  const month = today.slice(0, 7);
  const byProvider = PROVIDERS.map((p) => ({ provider: p, used: rows.filter((x) => x.provider === p && x.day.startsWith(month)).reduce((k, x) => k + x.attempted - x.failed, 0) }));
  return {
    totals: tot(cur.a),
    previous: tot(prev.a),
    series: { labels: cur.s.labels, sent: cur.s.values.attempted, delivered: cur.s.values.delivered, opens: cur.s.values.opens, clicks: cur.s.values.clicks, bounces: cur.s.values.bounces },
    byProvider,
  };
}

/* ================================================================== */
/* Recipients (per campaign)                                           */
/* ================================================================== */

export interface Rec {
  email: string;
  name: string | null;
  contactId: string | null;
  status: RecipientStatus;
  opens: number;
  clicks: number;
  unsub: boolean;
  complaint: boolean;
  hard: boolean;
  t0: number;
  tOut: number;
  tOpen: number;
  tClick: number;
  tUnsub: number;
  tComplaint: number;
  link: number;
  detail?: string;
}

const FIRST = ["Aarav", "Diya", "Kabir", "Meera", "Rohan", "Isha", "Vihaan", "Ananya", "Arjun", "Sara", "Neha", "Ishaan", "Tara", "Dev", "Riya", "Kunal", "Pooja", "Nikhil", "Sneha", "Aditya"];
const LAST = ["Sharma", "Verma", "Gupta", "Mehta", "Iyer", "Reddy", "Nair", "Singh", "Kapoor", "Bose", "Das", "Joshi", "Patel", "Rao", "Khanna"];
const HOSTS = ["gmail.com", "outlook.com", "yahoo.co.in", "rediffmail.com", "icloud.com", "hotmail.com", "zohomail.in"];
const BOUNCE_DIAG = {
  hard: [
    ["Permanent", "NoEmail", "smtp; 550 5.1.1 The email account that you tried to reach does not exist"],
    ["Permanent", "General", "smtp; 550 5.7.1 Recipient address rejected: Access denied"],
    ["Permanent", "General", "smtp; 554 5.7.1 Message rejected by recipient's server policy"],
  ],
  soft: [
    ["Transient", "MailboxFull", "smtp; 552 5.2.2 The recipient's mailbox is full"],
    ["Transient", "General", "smtp; 451 4.7.0 Temporary server error. Please try again later"],
  ],
} as const;

const recCache = new Map<string, Rec[]>();

export function recipientsOf(org: Org, c: Campaign): Rec[] {
  const t = campaignTotals(c);
  const start = campaignStart(c);
  const key = `${org.id}:${c.id}:${c.state}:${t.attempted}:${todayInTz()}`;
  const hit = recCache.get(key);
  if (hit) return hit;
  if (!start || !t.attempted) return [];
  const r = rng(hash(c.id));
  const t0 = Date.parse(start);
  const now = Date.now();
  const mailbox = isMailbox(c.provider!);
  const span = mailbox ? Math.max(20 * MIN, t.attempted * 25_000) : Math.min(2 * HOUR, (t.attempted / 12) * 1000);
  const linkCount = Math.max(1, linksIn(c.content.html).length);
  const out: Rec[] = [];

  // Real demo contacts who received this campaign come first, with their recorded history.
  const real = contactRecords(org).filter((x) => x.campaigns.some((h) => h.campaignId === c.id));
  const used = { failed: 0, bounced: 0, hard: 0, deferred: 0, awaiting: 0, opens: 0, clicks: 0, unsubs: 0, complaints: 0 };
  for (const x of real.slice(0, t.attempted)) {
    const h = x.campaigns.find((k) => k.campaignId === c.id)!;
    const ev = (k: string) => h.events.find((e) => e.kind === k);
    const bounced = !!ev("bounced");
    const rec: Rec = {
      email: x.email,
      name: [x.firstName, x.lastName].filter(Boolean).join(" ") || null,
      contactId: x.id,
      status: mailbox ? "not_reported" : bounced ? "bounced" : "delivered",
      opens: ev("opened") ? 1 + Math.floor(r() * 2) : 0,
      clicks: ev("clicked") ? 1 : 0,
      unsub: x.suppression?.reason === "unsubscribed" && x.suppression.campaignId === c.id,
      complaint: !!ev("complained"),
      hard: bounced,
      t0: Date.parse(h.sentAt),
      tOut: Date.parse(ev("delivered")?.at ?? ev("bounced")?.at ?? h.sentAt) + 4000,
      tOpen: ev("opened") ? Date.parse(ev("opened")!.at) : 0,
      tClick: ev("clicked") ? Date.parse(ev("clicked")!.at) : 0,
      tUnsub: 0,
      tComplaint: ev("complained") ? Date.parse(ev("complained")!.at) : 0,
      link: 0,
    };
    if (bounced) {
      rec.detail = BOUNCE_DIAG.hard[0][2];
      used.bounced++;
      used.hard++;
    }
    if (rec.opens) used.opens++;
    if (rec.clicks) used.clicks++;
    if (rec.complaint) used.complaints++;
    if (rec.unsub) used.unsubs++;
    out.push(rec);
  }

  // Generated sample recipients fill the rest so counts match the campaign's totals.
  const n = t.attempted - out.length;
  const remain = (a: number, b: number) => Math.max(0, a - b);
  const pool: RecipientStatus[] = [];
  const push = (s: RecipientStatus, k: number) => {
    for (let i = 0; i < k; i++) pool.push(s);
  };
  push("failed", remain(t.failed, used.failed));
  push("bounced", remain(t.bounced, used.bounced));
  push("deferred", t.deferred);
  push("awaiting", t.awaiting);
  push(mailbox ? "not_reported" : "delivered", Math.max(0, n - pool.length));
  pool.length = n;
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  let hardLeft = remain(t.hard, used.hard);
  let opensLeft = remain(t.opens, used.opens);
  let clicksLeft = remain(t.clicks, used.clicks);
  let unsubLeft = remain(t.unsubs, used.unsubs);
  let complaintLeft = remain(t.complaints, used.complaints);
  const reachedCount = pool.filter((s) => s === "delivered" || s === "not_reported").length;
  const pOpen = reachedCount ? opensLeft / reachedCount : 0;
  const failCodes = Object.entries(t.failCodes).flatMap(([k, v]) => Array<string>(v).fill(k));
  let failIdx = 0;
  for (let j = 0; j < n; j++) {
    const status = pool[j]!;
    const fn = FIRST[Math.floor(r() * FIRST.length)]!;
    const ln = LAST[Math.floor(r() * LAST.length)]!;
    const host = c.type === "outreach" ? ["brightlabs.example", "northwind.example", "contoso.example", "gmail.com"][j % 4]! : HOSTS[Math.floor(r() * HOSTS.length)]!;
    const at0 = t0 + ((out.length + j) / t.attempted) * span;
    const rec: Rec = { email: `${fn}.${ln}${j + 11}@${host}`.toLowerCase(), name: `${fn} ${ln}`, contactId: null, status, opens: 0, clicks: 0, unsub: false, complaint: false, hard: false, t0: at0, tOut: at0 + 2000 + r() * 6000, tOpen: 0, tClick: 0, tUnsub: 0, tComplaint: 0, link: 0 };
    if (status === "failed") rec.detail = failCodes[failIdx++] ?? Object.keys(t.failCodes)[0] ?? "error";
    if (status === "bounced") {
      rec.hard = hardLeft-- > 0;
      const d = rec.hard ? BOUNCE_DIAG.hard[Math.floor(r() * 3)]! : BOUNCE_DIAG.soft[Math.floor(r() * 2)]!;
      rec.detail = d[2];
      rec.tOut = at0 + (rec.hard ? 20_000 : 6 * HOUR) * (0.5 + r());
    }
    if (status === "deferred") rec.tOut = at0 + 15 * MIN + r() * HOUR;
    if (status === "delivered" || status === "not_reported") {
      if (opensLeft > 0 && (r() < pOpen * 1.02 || reachedCount - j <= opensLeft)) {
        opensLeft--;
        rec.opens = 1 + Math.floor(r() * r() * 4);
        rec.tOpen = Math.min(now - MIN, rec.tOut + Math.round(-Math.log(1 - r() * 0.999) * 5 * HOUR));
        if (clicksLeft > 0 && r() < 0.32) {
          clicksLeft--;
          rec.clicks = 1 + Math.floor(r() * 1.4);
          rec.tClick = Math.min(now, rec.tOpen + (1 + r() * 20) * MIN);
          rec.link = Math.floor(r() * r() * linkCount);
        } else if (unsubLeft > 0 && r() < 0.03) {
          unsubLeft--;
          rec.unsub = true;
          rec.tUnsub = Math.min(now, rec.tOpen + (1 + r() * 5) * MIN);
        }
      } else if (complaintLeft > 0 && !mailbox && r() < 0.004) {
        complaintLeft--;
        rec.complaint = true;
        rec.tComplaint = Math.min(now, rec.tOut + (2 + r() * 40) * HOUR);
      }
    }
    out.push(rec);
  }
  // Top up any engagement the random pass didn't place, so counts match exactly.
  for (const rec of out) {
    if (clicksLeft <= 0 && unsubLeft <= 0 && complaintLeft <= 0) break;
    if (rec.contactId || !(rec.status === "delivered" || rec.status === "not_reported")) continue;
    if (clicksLeft > 0 && rec.opens && !rec.clicks) {
      clicksLeft--;
      rec.clicks = 1;
      rec.tClick = Math.min(now, rec.tOpen + 3 * MIN);
    } else if (unsubLeft > 0 && rec.opens && !rec.clicks && !rec.unsub) {
      unsubLeft--;
      rec.unsub = true;
      rec.tUnsub = Math.min(now, rec.tOpen + 2 * MIN);
    } else if (complaintLeft > 0 && !mailbox && !rec.opens && !rec.complaint) {
      complaintLeft--;
      rec.complaint = true;
      rec.tComplaint = Math.min(now, rec.tOut + 3 * HOUR);
    }
  }
  // Nothing can have happened after now (seeded contact history included).
  const cap = Date.now() - 30_000;
  for (const x of out) for (const k of ["t0", "tOut", "tOpen", "tClick", "tUnsub", "tComplaint"] as const) if (x[k] > cap) x[k] = cap;
  recCache.set(key, out);
  return out;
}

const lastEvent = (x: Rec): [EventType, number] => {
  const c: [EventType, number][] = [
    [x.status === "failed" ? "failed" : x.status === "bounced" ? "bounced" : x.status === "deferred" ? "deferred" : x.status === "delivered" ? "delivered" : x.status === "awaiting" ? "accepted" : "accepted", x.status === "awaiting" ? x.t0 + 1000 : x.tOut],
    ["opened", x.tOpen],
    ["clicked", x.tClick],
    ["unsubscribed", x.tUnsub],
    ["complained", x.tComplaint],
  ];
  return c.reduce((a, b) => (b[1] > a[1] ? b : a));
};

function toActivity(x: Rec): RecipientActivity {
  const [ev, at] = lastEvent(x);
  return { email: x.email, name: x.name, contactId: x.contactId, status: x.status, opens: x.opens, clicks: x.clicks, unsubscribed: x.unsub, complained: x.complaint, lastEvent: ev, lastEventAt: new Date(at).toISOString(), detail: x.detail };
}

function findCampaign(org: Org, id: string) {
  const c = campaignsFor(org).find((x) => x.id === id);
  if (!c) throw new ApiError("not_found", "This campaign doesn't exist or was deleted.");
  return c;
}

export async function campaignRecipients(org: Org, id: string, q: RecipientQuery): Promise<RecipientPage> {
  await wait(300);
  const c = findCampaign(org, id);
  const needle = q.q?.trim().toLowerCase();
  const list = recipientsOf(org, c).filter((x) => {
    if (q.status && x.status !== q.status) return false;
    if (q.activity === "opened" && !x.opens) return false;
    if (q.activity === "clicked" && !x.clicks) return false;
    if (q.activity === "unsubscribed" && !x.unsub) return false;
    if (q.activity === "complained" && !x.complaint) return false;
    if (q.activity === "no_activity" && (x.opens || x.clicks || x.unsub || x.complaint)) return false;
    if (needle && !x.email.includes(needle) && !(x.name ?? "").toLowerCase().includes(needle)) return false;
    return true;
  });
  const pageSize = Math.min(100, Math.max(10, q.pageSize));
  const page = Math.max(1, Math.min(q.page, Math.ceil(list.length / pageSize) || 1));
  return { items: list.slice((page - 1) * pageSize, page * pageSize).map(toActivity), total: list.length, page, pageSize };
}

function recEvents(c: Campaign, x: Rec, links: { url: string }[]): MessageEvent[] {
  const p = c.provider!;
  const base = { provider: p, email: x.email, contactId: x.contactId, campaignId: c.id, campaignName: c.name };
  const id = (k: string) => `ev_${hash(x.email + c.id + k).toString(36)}`;
  const ev: MessageEvent[] = [{ ...base, id: id("s"), type: "submitted", at: new Date(x.t0).toISOString(), observedBy: "mailer", detail: `Handed to ${p === "ses" ? "Amazon SES" : p === "gmail" ? "the Gmail API" : p === "microsoft" ? "Microsoft Graph" : "the Zoho Mail API"}.` }];
  if (x.status === "failed") ev.push({ ...base, id: id("f"), type: "failed", at: new Date(x.t0 + 800).toISOString(), observedBy: "provider", detail: "The provider refused the message.", data: { code: x.detail ?? "error" } });
  else {
    ev.push({ ...base, id: id("a"), type: "accepted", at: new Date(x.t0 + 600).toISOString(), observedBy: "provider", detail: p === "microsoft" ? "202 Accepted: queued by Microsoft Graph." : "The provider returned a message ID.", data: p === "microsoft" ? undefined : { messageId: `${hash(x.email + c.id).toString(16)}@${p === "ses" ? "ap-south-1.amazonses.com" : "mail.gmail.com"}` } });
    if (x.status === "delivered") ev.push({ ...base, id: id("d"), type: "delivered", at: new Date(x.tOut).toISOString(), observedBy: "provider", detail: "The recipient's mail server accepted the message.", data: { smtpResponse: "250 2.0.0 OK" } });
    if (x.status === "deferred") ev.push({ ...base, id: id("w"), type: "deferred", at: new Date(x.tOut).toISOString(), observedBy: "provider", detail: "Temporary failure; Amazon SES is retrying.", data: { delayType: "TransientCommunicationFailure" } });
    if (x.status === "bounced") ev.push({ ...base, id: id("b"), type: "bounced", at: new Date(x.tOut).toISOString(), observedBy: "provider", detail: x.hard ? "Hard bounce. Mailer suppressed this address." : "Soft bounce after retries. Not suppressed.", data: { bounceType: x.hard ? "Permanent" : "Transient", diagnosticCode: x.detail ?? "" } });
  }
  if (x.tOpen) ev.push({ ...base, id: id("o"), type: "opened", at: new Date(x.tOpen).toISOString(), observedBy: "mailer", detail: x.opens > 1 ? `Tracking image loaded ${x.opens} times.` : "Tracking image loaded." });
  if (x.tClick) ev.push({ ...base, id: id("c"), type: "clicked", at: new Date(x.tClick).toISOString(), observedBy: "mailer", detail: "Followed a tracked link.", data: { link: links[x.link]?.url ?? links[0]?.url ?? "" } });
  if (x.tUnsub) ev.push({ ...base, id: id("u"), type: "unsubscribed", at: new Date(x.tUnsub).toISOString(), observedBy: "mailer", detail: "Unsubscribed. Mailer suppressed the contact." });
  if (x.tComplaint) ev.push({ ...base, id: id("x"), type: "complained", at: new Date(x.tComplaint).toISOString(), observedBy: "provider", detail: "Marked as spam (feedback loop via Amazon SES). Mailer suppressed the address.", data: { feedbackType: "abuse" } });
  return ev.sort((a, b) => b.at.localeCompare(a.at));
}

export async function recipientEvents(org: Org, id: string, email: string): Promise<MessageEvent[]> {
  await wait(250);
  const c = findCampaign(org, id);
  const x = recipientsOf(org, c).find((k) => k.email === email.toLowerCase());
  if (!x) throw new ApiError("not_found", "This address didn't receive the campaign.");
  return recEvents(c, x, linksIn(c.content.html));
}

/* ================================================================== */
/* Campaign report                                                     */
/* ================================================================== */

function linksIn(html: string): { url: string; text: string }[] {
  const out: { url: string; text: string }[] = [];
  const re = /<a\b[^>]*href\s*=\s*"([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const url = m[1]!.trim();
    if (!url || url.startsWith("#") || url.startsWith("mailto:") || url.includes("unsubscribe_url")) continue;
    const text = m[2]!.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    out.push({ url, text: text || "(image or untitled link)" });
  }
  return out;
}

function timeline(recs: Rec[], from: number, bucket: number, count: number): TimelineSeries {
  const z = () => new Array(count).fill(0) as number[];
  const t: TimelineSeries = { labels: [], accepted: z(), delivered: z(), opens: z(), clicks: z(), bounces: z(), unsubscribes: z(), complaints: z() };
  const put = (arr: number[], at: number) => {
    if (!at) return;
    const i = Math.floor((at - from) / bucket);
    if (i >= 0 && i < count) arr[i]!++;
  };
  for (const x of recs) {
    if (x.status !== "failed") put(t.accepted, x.t0 + 600);
    if (x.status === "delivered") put(t.delivered, x.tOut);
    if (x.status === "bounced") put(t.bounces, x.tOut);
    put(t.opens, x.tOpen);
    put(t.clicks, x.tClick);
    put(t.unsubscribes, x.tUnsub);
    put(t.complaints, x.tComplaint);
  }
  for (let i = 0; i < count; i++) {
    const at = new Date(from + i * bucket);
    t.labels.push(
      bucket < DAY
        ? at.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", timeZone: ORG_TZ })
        : at.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: ORG_TZ }),
    );
  }
  return t;
}

export async function campaignReport(org: Org, id: string): Promise<CampaignReport> {
  await gate(org);
  const c = findCampaign(org, id);
  const start = campaignStart(c);
  if (!start || !c.provider) throw new ApiError("validation", c.state === "scheduled" || c.state === "queued" ? "This campaign hasn't started sending. Its report appears once it does." : c.state === "cancelled" ? "This campaign was cancelled before it sent anything, so there's no report." : "This campaign hasn't been sent, so there's no report yet.");
  const t = campaignTotals(c);
  const rows = rowsFor(org).filter((x) => x.source === c.id);
  const a = aggregate(rows);
  const recs = recipientsOf(org, c);
  const mailbox = isMailbox(c.provider);
  const t0 = Math.floor(Date.parse(start) / HOUR) * HOUR;
  const hours = Math.max(1, Math.min(72, Math.ceil((Date.now() - t0) / HOUR)));
  const d0 = dayStart(dayOf(start));
  const days = Math.max(1, Math.min(30, Math.ceil((Date.now() - d0) / DAY)));
  const linkList = linksIn(c.content.html);
  const w = linkList.map((_, i) => (i === 0 ? 0.46 : 0.54 / Math.max(1, linkList.length - 1)) * (1 - i * 0.03));
  const uniq = splitInt(Math.round(t.clicks * 1.12), w);
  const links: LinkStat[] = linkList.map((l, i) => ({ url: l.url, text: l.text, position: i + 1, uniqueClicks: Math.min(uniq[i]!, t.clicks), totalClicks: Math.round(Math.min(uniq[i]!, t.clicks) * 1.25) }));
  const [pg, pn, ps] = splitInt(t.hard, [0.5, 0.45, 0.05]);
  const [tm, tg, tl] = splitInt(t.bounced - t.hard, [0.55, 0.35, 0.1]);
  const [oneClick, viaLink] = splitInt(t.unsubs, [0.55, 0.45]);
  const failCodes = Object.entries(t.failCodes);
  return {
    campaign: { id: c.id, name: c.name, type: c.type, state: c.state, provider: c.provider, subject: c.content.subject, sender: c.sender, sentAt: start, recipientCount: c.recipientCount, failure: c.failure, pausedReason: c.pausedReason },
    dataThrough: new Date(Date.now() - 4 * MIN).toISOString(),
    metrics: metricsOf(a),
    delivery: breakdown(a),
    hourly: timeline(recs, t0, HOUR, hours),
    daily: timeline(recs, d0, DAY, days),
    links,
    bounces: mailbox
      ? null
      : {
          hard: t.hard,
          soft: t.bounced - t.hard,
          types: [
            { type: "Permanent" as const, subType: "General", count: pg! },
            { type: "Permanent" as const, subType: "NoEmail", count: pn! },
            { type: "Permanent" as const, subType: "Suppressed", count: ps! },
            { type: "Transient" as const, subType: "MailboxFull", count: tm! },
            { type: "Transient" as const, subType: "General", count: tg! },
            { type: "Transient" as const, subType: "MessageTooLarge", count: tl! },
          ].filter((x) => x.count > 0),
        },
    complaints: mailbox ? null : { count: t.complaints, feedbackTypes: t.complaints ? [{ type: "abuse", count: t.complaints }] : [] },
    unsubscribes: { count: t.unsubs, methods: [{ method: "one_click" as const, count: oneClick! }, { method: "link" as const, count: viaLink! }].filter((m) => m.count > 0) },
    failures: { count: t.failed, reasons: failCodes.map(([code, count]) => ({ code, message: errorMeaning(c.provider!, code).message, count })) },
    capabilities: providerCapabilities[c.provider],
    tracking: { openTracking: true, clickTracking: true },
  };
}

export async function exportCampaign(org: Org, id: string, section: ReportSection, format: ExportFormat): Promise<Blob> {
  await wait(400);
  if (format === "pdf") throw new ApiError("demo_unavailable", `PDF reports are rendered by the Mailer API (GET /v1/orgs/:org/campaigns/${id}/report/export?format=pdf). The demo can export CSV.`);
  const c = findCampaign(org, id);
  const report = await campaignReport(org, id);
  const recs = recipientsOf(org, c);
  const m = report.metrics;
  const v = (x: MetricValue) => (x.value === null ? "not reported by provider" : x.value);
  let rows: (string | number | null)[][];
  switch (section) {
    case "summary":
      rows = [
        ["Metric", "Value", "Measured over"],
        ["Attempted", v(m.attempted), ""],
        ["Accepted by provider", v(m.accepted), m.accepted.basis],
        ["Failed", v(m.failed), m.failed.basis],
        ["Delivered", v(m.delivered), m.delivered.basis],
        ["Bounces", v(m.bounces), m.bounces.basis],
        ["Complaints", v(m.complaints), m.complaints.basis],
        ["Unique opens (approximate)", v(m.opens), m.opens.basis],
        ["Unique clicks", v(m.clicks), m.clicks.basis],
        ["Unsubscribes", v(m.unsubscribes), m.unsubscribes.basis],
      ];
      break;
    case "links":
      rows = [["Position", "Link text", "URL", "Unique clicks", "Total clicks"], ...report.links.map((l) => [l.position, l.text, l.url, l.uniqueClicks, l.totalClicks])];
      break;
    case "bounces":
      rows = [["Email", "Bounce type", "Diagnostic", "At"], ...recs.filter((x) => x.status === "bounced").map((x) => [x.email, x.hard ? "Permanent" : "Transient", x.detail ?? "", new Date(x.tOut).toISOString()])];
      break;
    case "complaints":
      rows = [["Email", "Feedback type", "At"], ...recs.filter((x) => x.complaint).map((x) => [x.email, "abuse", new Date(x.tComplaint).toISOString()])];
      break;
    case "unsubscribes":
      rows = [["Email", "At"], ...recs.filter((x) => x.unsub).map((x) => [x.email, new Date(x.tUnsub).toISOString()])];
      break;
    default:
      rows = [["Email", "Name", "Status", "Opens", "Clicks", "Unsubscribed", "Complained", "Last event", "Last event at"], ...recs.map(toActivity).map((x) => [x.email, x.name, x.status, x.opens, x.clicks, x.unsubscribed ? "yes" : "no", x.complained ? "yes" : "no", x.lastEvent, x.lastEventAt])];
  }
  return new Blob([toCsv(rows)], { type: "text/csv" });
}

/* ================================================================== */
/* Event log                                                           */
/* ================================================================== */

const apiEventCache = new Map<string, MessageEvent[]>();
const SUBJECTS = ["Order confirmation", "Shipping update", "Password reset", "Invoice", "Delivery scheduled", "Return received"];

export function apiEvents(org: Org, row: Row): MessageEvent[] {
  const key = `${org.id}:${row.day}:${row.provider}:${row.attempted}`;
  const hit = apiEventCache.get(key);
  if (hit) return hit;
  const r = rng(hash(key));
  const out: MessageEvent[] = [];
  const start = dayStart(row.day);
  const end = Math.min(Date.now(), start + DAY);
  const at = () => new Date(start + r() * (end - start)).toISOString();
  const addr = () => `${FIRST[Math.floor(r() * FIRST.length)]}.${LAST[Math.floor(r() * LAST.length)]}${Math.floor(r() * 900 + 100)}@${HOSTS[Math.floor(r() * HOSTS.length)]}`.toLowerCase();
  const base = () => ({ provider: row.provider, email: addr(), contactId: null, campaignId: null, campaignName: null });
  const mk = (type: EventType, detail: string, observedBy: "provider" | "mailer", data?: Record<string, string>) => out.push({ ...base(), id: `ev_${hash(key + out.length).toString(36)}${out.length}`, type, at: at(), observedBy, detail, data });
  const subject = () => SUBJECTS[Math.floor(r() * SUBJECTS.length)]!;
  if (isMailbox(row.provider)) for (let i = 0; i < row.attempted - row.failed; i++) mk("accepted", `API · ${subject()}`, "provider");
  for (let i = 0; i < row.delivered; i++) mk("delivered", `API · ${subject()}`, "provider", { smtpResponse: "250 2.0.0 OK" });
  for (let i = 0; i < row.deferred; i++) mk("deferred", "Temporary failure; Amazon SES is retrying.", "provider");
  for (let i = 0; i < row.bounced; i++) mk("bounced", i < row.hard ? "Hard bounce. Mailer suppressed this address." : "Soft bounce after retries.", "provider", { bounceType: i < row.hard ? "Permanent" : "Transient", diagnosticCode: i < row.hard ? BOUNCE_DIAG.hard[0][2] : BOUNCE_DIAG.soft[0][2] });
  for (let i = 0; i < row.complaints; i++) mk("complained", "Marked as spam (feedback loop via Amazon SES).", "provider", { feedbackType: "abuse" });
  for (const [code, n] of Object.entries(row.failCodes ?? {})) for (let i = 0; i < n; i++) mk("failed", errorMeaning(row.provider, code).message, "provider", { code });
  for (let i = 0; i < row.opens; i++) mk("opened", "Tracking image loaded.", "mailer");
  for (let i = 0; i < row.clicks; i++) mk("clicked", "Followed a tracked link.", "mailer", { link: "https://acme.example/orders" });
  for (let i = 0; i < row.unsubs; i++) mk("unsubscribed", "Unsubscribed. Mailer suppressed the address.", "mailer");
  apiEventCache.set(key, out);
  return out;
}

export async function listEvents(org: Org, q: EventQuery): Promise<EventPage> {
  await gate(org);
  validateRange(q);
  const oldest = addDays(todayInTz(), -(RETENTION_DAYS - 1));
  const from = q.from < oldest ? oldest : q.from;
  const needle = q.q?.trim().toLowerCase();
  const fromMs = dayStart(from);
  const toMs = dayStart(addDays(q.to, 1));
  const keep = (e: MessageEvent) => {
    const t = Date.parse(e.at);
    if (t < fromMs || t >= toMs) return false;
    if (q.type && e.type !== q.type) return false;
    if (q.provider && e.provider !== q.provider) return false;
    if (needle && !e.email.includes(needle)) return false;
    return true;
  };
  const out: MessageEvent[] = [];
  if (!q.campaignId)
    for (const row of rowsFor(org)) if (row.source === "api" && row.day >= from && row.day <= q.to && (!q.provider || row.provider === q.provider)) for (const e of apiEvents(org, row)) if (keep(e)) out.push(e);
  for (const c of campaignsFor(org)) {
    if (q.campaignId && c.id !== q.campaignId) continue;
    if (q.provider && c.provider !== q.provider) continue;
    const start = campaignStart(c);
    if (!start || dayOf(start) > q.to) continue;
    const links = linksIn(c.content.html);
    for (const x of recipientsOf(org, c)) for (const e of recEvents(c, x, links)) if (e.type !== "submitted" && (e.type !== "accepted" || isMailbox(c.provider!)) && keep(e)) out.push(e);
  }
  out.sort((a, b) => b.at.localeCompare(a.at));
  const pageSize = Math.min(100, Math.max(10, q.pageSize));
  const page = Math.max(1, Math.min(q.page, Math.ceil(out.length / pageSize) || 1));
  return { items: out.slice((page - 1) * pageSize, page * pageSize), total: out.length, page, pageSize, retentionDays: RETENTION_DAYS };
}

/* ================================================================== */
/* Thresholds, readings and errors (API-side in production)            */
/* ================================================================== */

const THRESHOLDS: Thresholds = {
  bounceRate: { warning: 0.02, critical: 0.05 },
  complaintRate: { warning: 0.0005, critical: 0.001 },
  source: "Mailer sending policy (demo values)",
  window: "Last 7 days of Amazon SES sends",
};
const MIN_BASIS = 500;

function reading(num: number, basis: number, t: { warning: number; critical: number }, window: string): RateReading {
  if (basis < MIN_BASIS) return { value: basis ? num / basis : null, basis, window, status: "insufficient_data" };
  const v = num / basis;
  return { value: v, basis, window, status: v >= t.critical ? "critical" : v >= t.warning ? "warning" : "healthy" };
}

export function errorMeaning(p: ProviderKey, code: string): { message: string; meaning: string } {
  const map: Record<string, { message: string; meaning: string }> = {
    MessageRejected: { message: "Amazon SES rejected the message", meaning: "SES refused it before sending, usually because it detected a virus. Nothing was sent to the recipient." },
    invalidArgument: { message: "400 Invalid To header", meaning: "Gmail didn't accept the recipient address. Check the contact's address." },
    dailyLimitExceeded: { message: "Daily user sending limit exceeded", meaning: "The mailbox reached Google's daily sending limit. Mailer stops sending from it until the limit resets and doesn't switch to another provider." },
    invalid_grant: { message: "invalid_grant", meaning: "Google no longer accepts Mailer's access to this mailbox. Reconnect it in Integrations." },
    backendError: { message: "500 Backend Error", meaning: "Gmail had an internal error. Mailer retried with backoff until its retry limit, then stopped. You can retry these messages." },
    InvalidAuthenticationToken: { message: "401 InvalidAuthenticationToken", meaning: "Microsoft no longer accepts Mailer's access to this mailbox. Reconnect it in Integrations." },
  };
  return map[code] ?? { message: code, meaning: `${p === "ses" ? "Amazon SES" : p} returned this error.` };
}

function errorRows(org: Org, slug: string, p: ProviderKey, rows: Row[]): ProviderErrorRow[] {
  const by = new Map<string, { n: number; last: string; account?: string }>();
  const conns = demoConnectionsFor(org).filter((c) => c.provider === p);
  for (const x of rows) for (const [code, n] of Object.entries(x.failCodes ?? {})) {
    const e = by.get(code) ?? { n: 0, last: x.day, account: isMailbox(p) ? conns[0]?.email : undefined };
    e.n += n;
    if (x.day > e.last) e.last = x.day;
    by.set(code, e);
  }
  return [...by.entries()]
    .map(([code, e]) => {
      const m = errorMeaning(p, code);
      const reconnect = code === "invalid_grant" || code === "InvalidAuthenticationToken";
      return { code, message: m.message, meaning: m.meaning, count: e.n, lastAt: new Date(dayStart(e.last) + 11 * HOUR).toISOString(), account: e.account, action: reconnect ? { label: "Reconnect", href: `/app/${slug}/integrations/${p}` } : undefined };
    })
    .sort((a, b) => b.count - a.count);
}

function activityOf(rows: Row[], from: string, to: string): ProviderActivity {
  const s = seriesOf(rows, from, to);
  return { days: s.days, labels: s.labels, attempted: s.values.attempted, accepted: s.values.accepted, failed: s.values.failed };
}

/* ================================================================== */
/* Provider analytics                                                  */
/* ================================================================== */

const MAILBOX_LIMITS = { gmail: (workspace?: boolean) => (workspace ? 2000 : null), microsoft: (type?: string) => (type === "work_or_school" ? 10000 : null), zoho: () => null };

export async function providerAnalytics(org: Org, slug: string, provider: ProviderKey, q: { from: string; to: string }): Promise<ProviderAnalytics> {
  await gate(org);
  validateRange(q);
  const { kind } = shape(org);
  const all = rowsFor(org).filter((x) => x.provider === provider);
  const cur = all.filter((x) => inRange(x, q.from, q.to));
  const a = aggregate(cur);
  const base = { query: q, dataThrough: new Date(Date.now() - 4 * MIN).toISOString(), totals: { attempted: a.attempted, accepted: a.attempted - a.failed, failed: a.failed }, activity: activityOf(cur, q.from, q.to), errors: errorRows(org, slug, provider, cur), capabilities: providerCapabilities[provider] };
  const today = todayInTz();

  if (provider === "ses") {
    const s = seriesOf(cur, q.from, q.to);
    const last7 = aggregate(all.filter((x) => inRange(x, addDays(today, -6), today)));
    const domains = domainsFor(org).filter((d) => d.status === "verified" || d.health.last30d);
    const month = today.slice(0, 7);
    const monthUsed = rowsFor(org).filter((x) => x.day.startsWith(month)).reduce((n, x) => n + x.attempted - x.failed, 0);
    const recent = (await listEvents(org, { from: addDays(today, -6), to: today, provider: "ses", page: 1, pageSize: 100 })).items.filter((e) => e.type === "bounced" || e.type === "complained").slice(0, 12);
    const bounceRec = aggregate(cur);
    const [pg, pn, ps] = splitInt(bounceRec.hard, [0.5, 0.45, 0.05]);
    const [tm, tg, tl] = splitInt(bounceRec.bounced - bounceRec.hard, [0.55, 0.35, 0.1]);
    const restricted = kind === "restricted";
    const res: SesAnalytics = {
      ...base,
      provider: "ses",
      quota: { orgDailyLimit: 50000, orgSentToday: aggregate(all.filter((x) => x.day === today)).attempted, maxSendRate: 200, monthUsed, monthLimit: 100000, periodEnd: `${month}-${new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate()}` },
      account: { enforcementStatus: "HEALTHY", sendingEnabled: !restricted, restriction: restricted ? { reason: "Complaint rate reached 0.14% over the last 7 days, above the 0.10% pause threshold.", since: new Date(Date.now() - 3 * HOUR).toISOString() } : undefined },
      outcomes: { days: s.days, labels: s.labels, delivered: s.values.delivered, bounces: s.values.bounces, complaints: s.values.complaints, deferred: seriesDeferred(cur, s.days) },
      bounceRate: reading(last7.bounced, last7.sesAccepted, THRESHOLDS.bounceRate, THRESHOLDS.window),
      complaintRate: reading(last7.complaints, last7.delivered, THRESHOLDS.complaintRate, THRESHOLDS.window),
      thresholds: THRESHOLDS,
      bounceTypes: [
        { type: "Permanent" as const, subType: "General", count: pg! },
        { type: "Permanent" as const, subType: "NoEmail", count: pn! },
        { type: "Permanent" as const, subType: "Suppressed", count: ps! },
        { type: "Transient" as const, subType: "MailboxFull", count: tm! },
        { type: "Transient" as const, subType: "General", count: tg! },
        { type: "Transient" as const, subType: "MessageTooLarge", count: tl! },
      ].filter((x) => x.count > 0),
      recentEvents: recent,
      domains: domains.map((d) => {
        const sent = d.id === sendingDomainId(org) ? last7.sesAccepted : 0;
        return { domainId: d.id, domain: d.domain, status: d.status, health: d.health, sent, bounceRate: reading(sent ? last7.bounced : 0, sent, THRESHOLDS.bounceRate, THRESHOLDS.window), complaintRate: reading(sent ? last7.complaints : 0, sent ? last7.delivered : 0, THRESHOLDS.complaintRate, THRESHOLDS.window) };
      }),
      insights: { available: true, items: sesInsights(org, slug) },
    };
    return res;
  }

  const conns = demoConnectionsFor(org).filter((c) => c.provider === provider);
  const accounts: MailboxAccountActivity[] = conns.map((c, i) => {
    const mine = i === 0 ? a : zeroAgg();
    const err = errorRows(org, slug, provider, i === 0 ? all : []).find((e) => e.code === "invalid_grant" || e.code === "InvalidAuthenticationToken");
    return {
      connectionId: c.id,
      email: c.email,
      status: c.status,
      attempted: mine.attempted,
      accepted: mine.attempted - mine.failed,
      failed: mine.failed,
      sentToday: c.sentToday,
      dailyLimit: provider === "gmail" ? MAILBOX_LIMITS.gmail(c.workspace) : provider === "microsoft" ? MAILBOX_LIMITS.microsoft(c.accountType) : null,
      lastError: c.status !== "connected" ? { code: c.statusCode ?? err?.code ?? "error", message: c.statusReason ?? err?.meaning ?? "The provider refused Mailer's access.", at: c.lastCheck?.at ?? new Date().toISOString() } : undefined,
    };
  });
  if (provider === "gmail") return { ...base, provider, accounts, postmaster: postmasterFor(org) } satisfies GmailAnalytics;
  if (provider === "microsoft")
    return {
      ...base,
      provider,
      accounts,
      snds: {
        applicable: false,
        reason:
          "SNDS and JMRP report on sending IP addresses and are available only to whoever controls those IPs. Mail from your Microsoft 365 mailbox leaves from Microsoft's servers, and Amazon SES sends from shared IP addresses, so neither route gives you SNDS or JMRP data. They become relevant only with dedicated sending IPs, which this organization doesn't have.",
        ips: [],
      },
    } satisfies MicrosoftAnalytics;
  return { ...base, provider: provider as "zoho", accounts } satisfies ZohoAnalytics;
}

function seriesDeferred(rows: Row[], days: string[]) {
  const m = new Map<string, number>();
  for (const x of rows) m.set(x.day, (m.get(x.day) ?? 0) + x.deferred);
  return days.map((d) => m.get(d) ?? 0);
}

function sesInsights(org: Org, slug: string): DeliverabilityInsight[] {
  const out: DeliverabilityInsight[] = [];
  const at = new Date(Date.now() - 2 * DAY).toISOString();
  for (const d of domainsFor(org)) {
    if (d.status === "failed") out.push({ id: `vdm_dkim_${d.id}`, impact: "high", title: "DKIM verification failed", detail: "The DKIM CNAME records were found but don't match what Amazon SES expects.", resource: d.domain, source: "Amazon SES Virtual Deliverability Manager", detectedAt: at, href: `/app/${slug}/domains/${d.id}` });
    if (d.status === "verified" && d.health.dmarc.policy === "none") out.push({ id: `vdm_dmarc_${d.id}`, impact: "low", title: "DMARC policy doesn't ask receivers to act", detail: "Your DMARC record uses p=none, so receivers only report on failures. Consider p=quarantine once reports show your mail passes.", resource: d.domain, source: "Amazon SES Virtual Deliverability Manager", detectedAt: at, href: `/app/${slug}/domains/${d.id}` });
    if (d.status === "verified") out.push({ id: `vdm_bimi_${d.id}`, impact: "low", title: "No BIMI record", detail: "BIMI lets some mailbox providers show your logo. It needs DMARC enforcement (quarantine or reject) first.", resource: d.domain, source: "Amazon SES Virtual Deliverability Manager", detectedAt: at });
  }
  return out;
}

const postmasterState = new Map<string, "connected" | "not_connected">();

function postmasterFor(org: Org): GmailAnalytics["postmaster"] {
  const st = postmasterState.get(org.id) ?? (org.id === "org_acme" && hasHistory(org) ? "connected" : "not_connected");
  if (st === "not_connected") return { state: "not_connected", domains: [] };
  const today = todayInTz();
  const r = rng(77);
  const days = Array.from({ length: 30 }, (_, i) => addDays(today, -(30 - i)));
  const values = days.map((d) => {
    const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
    return dow === 0 || dow === 6 ? null : Math.round((0.0003 + r() * 0.0009) * 1e5) / 1e5;
  });
  return {
    state: "connected",
    connectedAs: "priya@acme.example",
    domains: [
      {
        domain: "mail.acme.example",
        access: "verified",
        dataThrough: addDays(today, -1),
        compliance: [
          { requirement: "SPF and DKIM", status: "compliant", detail: "Messages are authenticated with both." },
          { requirement: "DMARC", status: "compliant", detail: "A DMARC record is published." },
          { requirement: "DMARC alignment", status: "compliant", detail: "The From domain aligns with DKIM." },
          { requirement: "Message formatting", status: "compliant", detail: "Messages follow the Internet Message Format standard." },
          { requirement: "TLS connection", status: "compliant", detail: "Mail arrives over encrypted connections." },
          { requirement: "Forward and reverse DNS", status: "compliant", detail: "Sending IPs have matching DNS records." },
          { requirement: "User-reported spam rate", status: "compliant", detail: "Below Gmail's requirement." },
          { requirement: "One-click unsubscribe", status: "compliant", detail: "Marketing messages include List-Unsubscribe-Post." },
        ],
        spamRate: { days, labels: days.map(label), values },
        authentication: { spf: 1, dkim: 1, dmarc: 0.998 },
        encryption: 1,
        deliveryErrors: [{ type: "Rate limit exceeded (temporary)", ratio: 0.002 }],
      },
      { domain: "news.acme.example", access: "not_verified" },
    ],
  };
}

export async function connectPostmaster(): Promise<never> {
  await wait(300);
  throw new ApiError("demo_unavailable", "Connecting Google Postmaster Tools needs the Mailer API: it runs Google's OAuth consent for read-only Postmaster access (POST /v1/orgs/:org/postmaster/authorizations).");
}

/* ================================================================== */
/* Suppression list                                                    */
/* ================================================================== */

interface SupStore {
  entries: SuppressionEntry[];
  lifted: Map<string, SuppressionHistoryItem[]>;
}
const supStores = new Map<string, SupStore>();

const reasonOfSource: Record<SuppressionSource, SuppressionReason> = { ses_bounce: "hard_bounce", ses_complaint: "complaint", unsubscribe_link: "unsubscribed", one_click_unsubscribe: "unsubscribed", import: "unsubscribed", manual: "manual", api: "manual" };

function supStore(org: Org): SupStore {
  const key = `${org.id}:${hasHistory(org) ? "h" : "e"}`;
  let s = supStores.get(key);
  if (s) return s;
  const entries: SuppressionEntry[] = [];
  const seen = new Set<string>();
  const hist = (at: string, text: string, by = "Mailer"): SuppressionHistoryItem[] => [{ id: `sh_${hash(text + at).toString(36)}`, at, kind: "added", by, text }];
  for (const c of contactRecords(org)) {
    if (!c.suppression) continue;
    const sp = c.suppression;
    const source: SuppressionSource = sp.reason === "hard_bounce" ? "ses_bounce" : sp.reason === "complaint" ? "ses_complaint" : sp.reason === "unsubscribed" ? "unsubscribe_link" : "manual";
    const camp = sp.campaignId ? campaignsFor(org).find((x) => x.id === sp.campaignId) : undefined;
    entries.push({ id: `sup_${c.id}`, email: c.email, contactId: c.id, reason: sp.reason, source, sourceDetail: sp.source, campaignId: sp.campaignId, campaignName: camp?.name, addedAt: sp.at, liftable: sp.liftable, history: hist(sp.at, `Suppressed: ${sp.source}`, source === "manual" ? sp.source.replace("Added by ", "") : "Mailer") });
    seen.add(c.email);
  }
  if (hasHistory(org)) {
    for (const c of campaignsFor(org)) {
      for (const x of recipientsOf(org, c)) {
        if (x.contactId || seen.has(x.email)) continue;
        const at = x.hard ? x.tOut : x.tComplaint || x.tUnsub;
        if (!(x.hard || x.complaint || x.unsub) || !at) continue;
        const source: SuppressionSource = x.hard ? "ses_bounce" : x.complaint ? "ses_complaint" : x.t0 % 2 ? "one_click_unsubscribe" : "unsubscribe_link";
        const iso = new Date(at).toISOString();
        const detail = x.hard ? (x.detail ?? "Hard bounce") : x.complaint ? "Marked as spam (feedback type: abuse)" : source === "one_click_unsubscribe" ? "List-Unsubscribe-Post from the recipient's mail app" : "Unsubscribe link in the email";
        entries.push({ id: `sup_${hash(x.email).toString(36)}`, email: x.email, contactId: null, reason: reasonOfSource[source], source, sourceDetail: detail, campaignId: c.id, campaignName: c.name, addedAt: iso, liftable: false, history: hist(iso, `Suppressed after ${source === "ses_bounce" ? "a hard bounce" : source === "ses_complaint" ? "a spam complaint" : "unsubscribing"} from “${c.name}”`) });
        seen.add(x.email);
      }
    }
    // Addresses from API sends that bounced hard or complained in the last 90 days.
    const r = rng(99);
    for (const row of rowsFor(org).filter((x) => x.source === "api" && x.provider === "ses" && x.day >= addDays(todayInTz(), -89))) {
      for (let i = 0; i < row.hard + row.complaints; i++) {
        const email = `${FIRST[Math.floor(r() * FIRST.length)]}.${LAST[Math.floor(r() * LAST.length)]}${Math.floor(r() * 9000 + 1000)}@${HOSTS[Math.floor(r() * HOSTS.length)]}`.toLowerCase();
        if (seen.has(email)) continue;
        const hard = i < row.hard;
        const iso = new Date(dayStart(row.day) + r() * DAY * 0.9).toISOString();
        if (Date.parse(iso) > Date.now()) continue;
        entries.push({ id: `sup_${hash(email).toString(36)}`, email, contactId: null, reason: hard ? "hard_bounce" : "complaint", source: hard ? "ses_bounce" : "ses_complaint", sourceDetail: hard ? `${BOUNCE_DIAG.hard[i % 3]![2]} (API message)` : "Marked as spam (feedback type: abuse) · API message", addedAt: iso, liftable: false, history: hist(iso, hard ? "Suppressed after a hard bounce on an API message" : "Suppressed after a spam complaint on an API message") });
        seen.add(email);
      }
    }
  }
  s = { entries, lifted: new Map() };
  supStores.set(key, s);
  return s;
}

setSuppressionLookup((org, email) => {
  const e = supStore(org as Org).entries.find((x) => x.email === email.toLowerCase());
  return e ? { reason: e.reason, at: e.addedAt, source: suppressionSourceLabel[e.source], campaignId: e.campaignId, liftable: e.liftable } : null;
});
const suppressionSourceLabel: Record<SuppressionSource, string> = { ses_bounce: "Amazon SES bounce event", ses_complaint: "Amazon SES complaint event", unsubscribe_link: "Unsubscribe link", one_click_unsubscribe: "One-click unsubscribe", import: "Import", manual: "Added by your team", api: "API" };

const countsOf = (list: SuppressionEntry[]) => {
  const out: Record<SuppressionReason, number> = { hard_bounce: 0, complaint: 0, unsubscribed: 0, manual: 0, invalid_address: 0 };
  for (const e of list) out[e.reason]++;
  return out;
};

/** Keeps the list in step with suppressions changed from a contact's profile. */
function syncContacts(org: Org, s: SupStore) {
  const contacts = contactRecords(org);
  const byId = new Map(contacts.map((c) => [c.id, c]));
  const byEmail = new Map(contacts.map((c) => [c.email, c]));
  s.entries = s.entries.filter((e) => {
    if (e.contactId) return !!byId.get(e.contactId)?.suppression;
    // A team-added entry made before the contact existed goes when the contact's suppression is lifted.
    const c = byEmail.get(e.email);
    return !(c && !c.suppression && e.liftable && c.activity.some((a) => a.kind === "unsuppressed"));
  });
  const have = new Set(s.entries.map((e) => e.email));
  for (const c of contacts) {
    if (!c.suppression || have.has(c.email)) continue;
    const sp = c.suppression;
    const prior = s.lifted.get(c.email) ?? [];
    s.entries.unshift({ id: `sup_${c.id}_${hash(sp.at).toString(36)}`, email: c.email, contactId: c.id, reason: sp.reason, source: sp.reason === "manual" ? "manual" : sp.reason === "hard_bounce" ? "ses_bounce" : sp.reason === "complaint" ? "ses_complaint" : "unsubscribe_link", sourceDetail: sp.source, addedAt: sp.at, liftable: sp.liftable, history: [{ id: `sh_${hash(c.id + sp.at).toString(36)}`, at: sp.at, kind: prior.length ? "re_added" : "added", by: sp.source.replace("Added by ", ""), text: `Suppressed from the contact's profile: ${sp.source}` }, ...prior] });
  }
}

export async function listSuppressions(org: Org, q: SuppressionQuery): Promise<SuppressionPage> {
  await gate(org);
  const s = supStore(org);
  syncContacts(org, s);
  const needle = q.q?.trim().toLowerCase();
  let list = s.entries.filter((e) => (!q.reason || e.reason === q.reason) && (!q.source || e.source === q.source) && (!needle || e.email.includes(needle)));
  list = [...list].sort((a, b) => (q.sort === "email" ? a.email.localeCompare(b.email) : a.addedAt.localeCompare(b.addedAt)) * (q.dir === "asc" ? 1 : -1));
  const pageSize = Math.min(100, Math.max(10, q.pageSize));
  const page = Math.max(1, Math.min(q.page, Math.ceil(list.length / pageSize) || 1));
  return { items: structuredClone(list.slice((page - 1) * pageSize, page * pageSize)), total: list.length, page, pageSize, counts: countsOf(s.entries) };
}

export async function getSuppression(org: Org, id: string) {
  await wait(200);
  const st = supStore(org);
  syncContacts(org, st);
  const e = st.entries.find((x) => x.id === id);
  if (!e) throw new ApiError("not_found", "This address isn't on the suppression list. It may have been lifted.");
  return structuredClone(e);
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function addSuppressions(org: Org, actor: Actor, input: { emails: string[]; note: string }) {
  await wait(500);
  const s = supStore(org);
  const emails = [...new Set(input.emails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (!emails.length) throw new ApiError("validation", "Enter at least one email address.", { emails: "Enter at least one email address." });
  if (emails.length > 1000) throw new ApiError("validation", "Add up to 1,000 addresses at a time.", { emails: "Add up to 1,000 addresses at a time." });
  const bad = emails.filter((e) => !EMAIL_RE.test(e));
  if (bad.length) throw new ApiError("validation", `${bad.length} address${bad.length > 1 ? "es aren't" : " isn't"} valid: ${bad.slice(0, 3).join(", ")}${bad.length > 3 ? "…" : ""}`, { emails: "Fix or remove the invalid addresses." });
  if (!input.note.trim()) throw new ApiError("validation", "Say why these addresses are being suppressed.", { note: "Say why these addresses are being suppressed." });
  const now = new Date().toISOString();
  let added = 0;
  let skipped = 0;
  const contacts = contactRecords(org);
  for (const email of emails) {
    if (s.entries.some((e) => e.email === email)) {
      skipped++;
      continue;
    }
    const contact = contacts.find((c) => c.email === email);
    const prior = s.lifted.get(email) ?? [];
    const entry: SuppressionEntry = { id: `sup_${hash(email + now).toString(36)}`, email, contactId: contact?.id ?? null, reason: "manual", source: "manual", sourceDetail: `Added by ${actor.name}: ${input.note.trim()}`, addedAt: now, liftable: true, history: [{ id: `sh_${hash(email + now).toString(36)}`, at: now, kind: prior.length ? "re_added" : "added", by: actor.name, text: input.note.trim() }, ...prior] };
    s.entries.unshift(entry);
    if (contact) markSuppressed(org, contact.id, { reason: "manual", at: now, source: `Added by ${actor.name}`, liftable: true });
    added++;
  }
  return { added, skipped };
}

export async function reviewSuppression(org: Org, actor: Actor, id: string, note: string) {
  await wait(350);
  const e = supStore(org).entries.find((x) => x.id === id);
  if (!e) throw new ApiError("not_found", "This address isn't on the suppression list.");
  if (!note.trim()) throw new ApiError("validation", "Add a note about what you reviewed.", { note: "Add a note about what you reviewed." });
  const now = new Date().toISOString();
  e.history.unshift({ id: `sh_${hash(id + now).toString(36)}`, at: now, kind: "reviewed", by: actor.name, text: note.trim() });
  e.lastReviewedAt = now;
  return structuredClone(e);
}

export async function liftSuppression(org: Org, actor: Actor, id: string, reason: string) {
  await wait(450);
  const s = supStore(org);
  const i = s.entries.findIndex((x) => x.id === id);
  if (i < 0) throw new ApiError("not_found", "This address isn't on the suppression list.");
  const e = s.entries[i]!;
  if (!e.liftable) throw new ApiError("validation", "Only suppressions your team added can be lifted. Bounces, complaints and unsubscribes stay suppressed.");
  if (!reason.trim()) throw new ApiError("validation", "Say why you're lifting this suppression.", { reason: "Say why you're lifting this suppression." });
  const now = new Date().toISOString();
  s.lifted.set(e.email, [{ id: `sh_${hash(id + now).toString(36)}`, at: now, kind: "lifted", by: actor.name, text: reason.trim() }, ...e.history]);
  s.entries.splice(i, 1);
  const cid = e.contactId ?? contactRecords(org).find((c) => c.email === e.email && c.suppression?.liftable)?.id;
  if (cid) markUnsuppressed(org, cid, actor.name);
}

export function exportSuppressions(org: Org, q: Omit<SuppressionQuery, "page" | "pageSize">): Blob {
  const s = supStore(org);
  const needle = q.q?.trim().toLowerCase();
  const list = s.entries.filter((e) => (!q.reason || e.reason === q.reason) && (!q.source || e.source === q.source) && (!needle || e.email.includes(needle)));
  return new Blob([toCsv([["Email", "Reason", "Source", "Detail", "Campaign", "Added at", "Can be lifted", "Last reviewed"], ...list.map((e) => [e.email, e.reason, e.source, e.sourceDetail, e.campaignName ?? "", e.addedAt, e.liftable ? "yes" : "no", e.lastReviewedAt ?? ""])])], { type: "text/csv" });
}

/* ================================================================== */
/* Alerts                                                              */
/* ================================================================== */

const acks = new Map<string, { by: string; at: string; note?: string }>();

function alertsFor(org: Org, slug: string): ReputationAlert[] {
  if (!hasHistory(org)) return [];
  const { kind } = shape(org);
  const base = `/app/${slug}`;
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
  const out: ReputationAlert[] = [];
  for (const c of demoConnectionsFor(org)) {
    if (c.status === "connected") continue;
    const name = c.provider === "gmail" ? "Gmail" : c.provider === "microsoft" ? "Microsoft" : "Zoho Mail";
    const paused = campaignsFor(org).filter((x) => x.state === "paused" && x.provider === c.provider && (x.sender?.fromEmail === c.email || !!x.pausedReason?.includes(c.email)));
    if (c.status === "error") {
      // A temporary provider error: Mailer retries; the grant itself is fine.
      out.push({
        id: `al_conn_${c.id}`,
        kind: "provider_errors",
        severity: "warning",
        status: "open",
        title: `${name} is returning errors for ${c.email}`,
        summary: `${c.statusReason ?? "The provider returned a temporary error."} Mailer doesn't move these sends to another provider.`,
        scope: { type: "connection", label: c.email, href: `${base}/analytics/providers/${c.provider}` },
        openedAt: c.lastCheck?.at ?? ago(2 * HOUR),
        updatedAt: c.lastCheck?.at ?? ago(2 * HOUR),
        actions: [{ label: `${name} analytics`, href: `${base}/analytics/providers/${c.provider}` }],
        history: [{ at: c.lastCheck?.at ?? ago(2 * HOUR), text: "Alert opened after repeated temporary errors from the provider." }],
      });
      continue;
    }
    out.push({
      id: `al_conn_${c.id}`,
      kind: "provider_errors",
      severity: "critical",
      status: "open",
      title: `${name} refused Mailer's access to ${c.email}`,
      summary: `${c.statusReason ?? "The provider stopped accepting Mailer's access."} Nothing can be sent from this mailbox until it's reconnected.${paused.length ? ` ${paused.length} campaign${paused.length > 1 ? "s are" : " is"} paused.` : ""}`,
      scope: { type: "connection", label: c.email, href: `${base}/integrations/${c.provider}` },
      openedAt: c.lastCheck?.at ?? ago(2 * DAY),
      updatedAt: c.lastCheck?.at ?? ago(2 * DAY),
      actions: [{ label: "Reconnect", href: `${base}/integrations/${c.provider}` }, ...paused.map((p) => ({ label: `View “${p.name}”`, href: `${base}/campaigns/${p.id}` }))],
      history: [{ at: c.lastCheck?.at ?? ago(2 * DAY), text: "Alert opened after the provider returned an authentication error." }],
    });
  }
  for (const d of domainsFor(org)) {
    if (d.status !== "failed") continue;
    out.push({
      id: `al_dom_${d.id}`,
      kind: "domain_auth",
      severity: "warning",
      status: "open",
      title: `${d.domain} failed DKIM verification`,
      summary: "Amazon SES couldn't verify the DKIM records. Senders on this domain can't send until it's fixed.",
      scope: { type: "domain", label: d.domain, href: `${base}/domains/${d.id}` },
      openedAt: d.lastCheckedAt ?? ago(HOUR),
      updatedAt: d.lastCheckedAt ?? ago(HOUR),
      actions: [{ label: "Fix DNS records", href: `${base}/domains/${d.id}` }],
      history: [{ at: d.lastCheckedAt ?? ago(HOUR), text: "Amazon SES reported the DKIM records don't match." }],
    });
  }
  if (kind === "restricted") {
    out.push({
      id: "al_complaint_now",
      kind: "complaint_rate",
      severity: "critical",
      status: "open",
      title: "Complaint rate above the pause threshold",
      summary: "Recipients marked 0.14% of delivered Amazon SES email as spam over the last 7 days. Mailer paused SES sending for this organization.",
      measurement: { label: "Complaint rate", value: 0.0014, threshold: THRESHOLDS.complaintRate.critical, unit: "percent", window: THRESHOLDS.window, source: "Amazon SES complaint events" },
      scope: { type: "provider", label: "Amazon SES", href: `${base}/analytics/providers/ses` },
      openedAt: ago(3 * HOUR),
      updatedAt: ago(3 * HOUR),
      actions: [{ label: "See complaints", href: `${base}/analytics/events` }, { label: "Contact support", href: `${base}/help` }],
      history: [{ at: ago(3 * HOUR), text: "Opened at 0.14%. Sending paused automatically." }, { at: ago(26 * HOUR), text: "Warning: 0.07%, above the 0.05% warning level." }],
    });
    out.push({
      id: "al_restricted",
      kind: "account_restriction",
      severity: "critical",
      status: "open",
      title: "Amazon SES sending is paused for this organization",
      summary: "Campaigns and API sends through Amazon SES are refused until Mailer's team reviews the account. Mailbox sending is not affected.",
      scope: { type: "organization", label: org.name },
      openedAt: ago(3 * HOUR),
      updatedAt: ago(3 * HOUR),
      actions: [{ label: "Contact support", href: `${base}/help` }],
      history: [{ at: ago(3 * HOUR), text: "Sending paused by Mailer's automatic policy." }],
    });
  }
  out.push(
    {
      id: "al_bounce_oct",
      kind: "bounce_rate",
      severity: "warning",
      status: "resolved",
      title: "Bounce rate above the warning level",
      summary: "Hard bounces reached 2.4% after an imported list was emailed. The rate fell back under the warning level after the bounced addresses were suppressed.",
      measurement: { label: "Bounce rate", value: 0.024, threshold: THRESHOLDS.bounceRate.warning, unit: "percent", window: THRESHOLDS.window, source: "Amazon SES bounce events" },
      scope: { type: "campaign", label: "Diwali offer — returning customers", href: `${base}/campaigns/cmp_4/report` },
      openedAt: ago(35 * DAY),
      updatedAt: ago(31 * DAY),
      resolvedAt: ago(31 * DAY),
      acknowledged: { by: "Priya Sharma", at: ago(35 * DAY - 2 * HOUR), note: "Imported list had old addresses. Cleaning it before the next send." },
      actions: [{ label: "View campaign report", href: `${base}/campaigns/cmp_4/report` }],
      history: [
        { at: ago(31 * DAY), text: "Resolved: the rate stayed below 2% for 3 days." },
        { at: ago(35 * DAY - 2 * HOUR), text: "Acknowledged: Imported list had old addresses. Cleaning it before the next send.", by: "Priya Sharma" },
        { at: ago(35 * DAY), text: "Opened at 2.4%." },
      ],
    },
    {
      id: "al_volume",
      kind: "unusual_activity",
      severity: "info",
      status: "open",
      title: "Gmail sending is far above this mailbox's usual volume",
      summary: "priya@acme.example sent 1,940 messages today. Google's limits for Workspace accounts are meant for person-to-person email, and Mailer stops on the provider's limit error. Use Amazon SES for larger sends.",
      measurement: { label: "Sent today", value: 1940, threshold: 1500, unit: "count", window: "Today, compared with this mailbox's 30-day pattern", source: "Mailer" },
      scope: { type: "connection", label: "priya@acme.example", href: `${base}/integrations/gmail` },
      openedAt: ago(2 * HOUR),
      updatedAt: ago(20 * MIN),
      actions: [{ label: "Gmail analytics", href: `${base}/analytics/providers/gmail` }],
      history: [{ at: ago(2 * HOUR), text: "Opened when today's volume passed 1,500." }],
    },
  );
  return out.map((a) => {
    const ack = acks.get(`${org.id}:${a.id}`);
    if (ack && a.status === "open") return { ...a, status: "acknowledged" as const, acknowledged: ack, updatedAt: ack.at, history: [{ at: ack.at, by: ack.by, text: ack.note ? `Acknowledged: ${ack.note}` : "Acknowledged." }, ...a.history] };
    return a;
  });
}

export async function listAlerts(org: Org, slug: string, q: AlertQuery): Promise<AlertList> {
  await gate(org);
  const all = alertsFor(org, slug);
  const counts = { open: 0, acknowledged: 0, resolved: 0 };
  for (const a of all) counts[a.status]++;
  const sev = { critical: 0, warning: 1, info: 2 };
  const items = all
    .filter((a) => (!q.status || (q.status === "active" ? a.status !== "resolved" : a.status === q.status)) && (!q.kind || a.kind === q.kind))
    .sort((a, b) => (a.status === "resolved" ? 1 : 0) - (b.status === "resolved" ? 1 : 0) || sev[a.severity] - sev[b.severity] || b.openedAt.localeCompare(a.openedAt));
  return { items, counts };
}

export async function acknowledgeAlert(org: Org, slug: string, actor: Actor, id: string, note?: string) {
  await wait(350);
  const a = alertsFor(org, slug).find((x) => x.id === id);
  if (!a) throw new ApiError("not_found", "This alert no longer exists.");
  if (a.status !== "open") throw new ApiError("validation", a.status === "resolved" ? "This alert is already resolved." : "This alert is already acknowledged.");
  acks.set(`${org.id}:${id}`, { by: actor.name, at: new Date().toISOString(), note: note?.trim() || undefined });
  return alertsFor(org, slug).find((x) => x.id === id)!;
}

export function alertCount(org: Org, slug: string) {
  return alertsFor(org, slug).filter((a) => a.status === "open").length;
}

/* ================================================================== */
/* Deliverability Centre                                               */
/* ================================================================== */

function trend(rows: Row[], num: (x: Row) => number, den: (x: Row) => number, t: { warning: number; critical: number }, now: RateReading): RateTrend {
  const today = todayInTz();
  const days = Array.from({ length: 30 }, (_, i) => addDays(today, i - 29));
  const values = days.map((d) => {
    const day = rows.filter((x) => x.day === d && x.provider === "ses");
    const b = day.reduce((n, x) => n + den(x), 0);
    return b >= 200 ? day.reduce((n, x) => n + num(x), 0) / b : null;
  });
  void t;
  return { ...now, days, labels: days.map(label), values };
}

/** Demo SES history was all sent from the organization's first verified domain; the API attributes by From domain. */
const sendingDomainId = (org: Org) => domainsFor(org).find((d) => d.status === "verified")?.id;

export async function deliverability(org: Org, slug: string): Promise<DeliverabilityOverview> {
  await gate(org);
  const { kind } = shape(org);
  const base = `/app/${slug}`;
  const rows = rowsFor(org);
  const today = todayInTz();
  const ses7 = aggregate(rows.filter((x) => x.provider === "ses" && inRange(x, addDays(today, -6), today)));
  const ses30 = aggregate(rows.filter((x) => x.provider === "ses" && inRange(x, addDays(today, -29), today)));
  const bounceNow = reading(ses7.bounced, ses7.sesAccepted, THRESHOLDS.bounceRate, THRESHOLDS.window);
  const complaintNow = reading(ses7.complaints, ses7.delivered, THRESHOLDS.complaintRate, THRESHOLDS.window);
  const pm = postmasterFor(org);
  const domains: DomainHealthRow[] = domainsFor(org).map((d) => {
    const sent = d.id === sendingDomainId(org) ? ses30.sesAccepted : 0;
    const pmd = pm.domains.find((x) => x.domain === d.domain);
    return {
      id: d.id,
      domain: d.domain,
      status: d.status,
      health: d.health,
      postmaster: pm.state !== "connected" ? "not_connected" : pmd?.access === "verified" ? "verified" : "not_verified",
      sent30d: sent,
      bounceRate: reading(sent ? ses30.bounced : 0, sent, THRESHOLDS.bounceRate, "Last 30 days"),
      complaintRate: reading(sent ? ses30.complaints : 0, sent ? ses30.delivered : 0, THRESHOLDS.complaintRate, "Last 30 days"),
      issue: d.status === "failed" ? "DKIM records don't match. Senders on this domain can't send." : d.status === "pending" ? "Waiting for DNS records. Can't send yet." : undefined,
    };
  });
  const conns = demoConnectionsFor(org);
  const providers: ProviderHealth[] = PROVIDERS.map((p) => {
    const r7 = aggregate(rows.filter((x) => x.provider === p && inRange(x, addDays(today, -6), today)));
    const errs = errorRows(org, slug, p, rows.filter((x) => x.provider === p && inRange(x, addDays(today, -6), today)));
    const errorRate = r7.attempted ? r7.failed / r7.attempted : null;
    if (p === "ses") {
      const verified = domainsFor(org).filter((d) => d.status === "verified").length;
      return {
        provider: p,
        account: verified ? `${verified} verified domain${verified > 1 ? "s" : ""}` : undefined,
        status: kind === "restricted" ? "error" : !verified ? "not_connected" : "healthy",
        detail: kind === "restricted" ? "Sending paused for this organization pending review." : verified ? "Sending normally. Delivery, bounce and complaint events are arriving." : "No verified domain yet.",
        errorRate,
        attempted7d: r7.attempted,
        lastError: errs[0] ? { code: errs[0].code, message: errs[0].message, at: errs[0].lastAt } : undefined,
        restrictions: kind === "restricted" ? ["Amazon SES sending paused by Mailer's policy"] : [],
        href: `${base}/analytics/providers/ses`,
      };
    }
    const mine = conns.filter((c) => c.provider === p);
    const bad = mine.find((c) => c.status !== "connected" && c.status !== "error");
    const flaky = mine.find((c) => c.status === "error");
    const lead = bad ?? flaky ?? mine[0];
    const limit = p === "gmail" ? MAILBOX_LIMITS.gmail(lead?.workspace) : null;
    return {
      provider: p,
      account: lead?.email,
      connectionId: lead?.id,
      status: !mine.length ? "not_connected" : bad ? "error" : flaky ? "attention" : limit && lead && lead.sentToday >= limit * 0.9 ? "attention" : "healthy",
      detail: !mine.length ? "Not connected." : bad ? (bad.statusReason ?? "The provider refused Mailer's access.") : flaky ? `${flaky.statusReason ?? "The provider is returning temporary errors."}` : limit && lead && lead.sentToday >= limit * 0.9 ? `${lead.sentToday.toLocaleString("en-IN")} of ${limit.toLocaleString("en-IN")} sent today (Google's limit for Workspace accounts).` : "Connected and sending.",
      errorRate,
      attempted7d: r7.attempted,
      lastError: errs[0] ? { code: errs[0].code, message: errs[0].message, at: errs[0].lastAt } : undefined,
      restrictions: bad ? ["Can't send until reconnected"] : [],
      href: `${base}/analytics/providers/${p}`,
    };
  });
  const sup = supStore(org);
  syncContacts(org, sup);
  const warnings: SendingWarning[] = [];
  for (const ph of providers) {
    if (ph.provider === "ses" && ph.status === "error") warnings.push({ id: "w_ses", severity: "danger", title: "Amazon SES sending is paused", detail: ph.detail, href: `${base}/deliverability/alerts`, actionLabel: "See alert" });
    if (ph.provider !== "ses" && ph.status === "error") warnings.push({ id: `w_${ph.provider}`, severity: "danger", title: `${ph.account} can't send`, detail: ph.detail, href: `${base}/integrations/${ph.provider}`, actionLabel: "Reconnect" });
    const temp = conns.find((c) => c.provider === ph.provider && c.status === "error");
    if (temp) warnings.push({ id: `w_tmp_${ph.provider}`, severity: "warning", title: `${temp.email} is getting temporary errors`, detail: `${temp.statusReason ?? "The provider is returning temporary errors."} Sends from it are failing for now. Mailer won't move them to another provider.`, href: ph.href, actionLabel: "View errors" });
    else if (ph.status === "attention") warnings.push({ id: `w_cap_${ph.provider}`, severity: "warning", title: `${ph.account} is close to its daily limit`, detail: `${ph.detail} Further sends from this mailbox will fail until the limit resets. Mailer won't move them to another provider.`, href: ph.href, actionLabel: "View activity" });
  }
  for (const d of domains) if (d.issue) warnings.push({ id: `w_dom_${d.id}`, severity: d.status === "failed" ? "warning" : "info", title: `${d.domain}: ${d.status === "failed" ? "verification failed" : "verification pending"}`, detail: d.issue, href: `${base}/domains/${d.id}`, actionLabel: "Open domain" });
  for (const c of campaignsFor(org).filter((x) => x.state === "paused")) warnings.push({ id: `w_cmp_${c.id}`, severity: "warning", title: `“${c.name}” is paused`, detail: c.pausedReason ?? "Paused.", href: `${base}/campaigns/${c.id}`, actionLabel: "Open campaign" });

  const recommendations: Recommendation[] = [];
  if (domains.some((d) => d.health.dmarc.policy === "none"))
    recommendations.push({ id: "r_dmarc", impact: "medium", title: "Move DMARC from monitoring to enforcement", why: "Your DMARC policy is p=none, so receivers don't act on mail that fails authentication. Enforcing it makes your domain harder to spoof.", steps: ["Check your DMARC reports for a few weeks to confirm all your legitimate mail passes.", "Change the policy to p=quarantine, then to p=reject once you're confident."], href: `${base}/domains`, actionLabel: "Review domains" });
  if (pm.state !== "connected")
    recommendations.push({ id: "r_pm", impact: "medium", title: "Connect Google Postmaster Tools", why: "Gmail doesn't report individual spam complaints to senders. Postmaster Tools shows your Gmail spam rate and whether you meet Gmail's sender requirements.", steps: ["Verify your sending domain in Postmaster Tools.", "Connect it to Mailer for read-only access."], href: `${base}/analytics/providers/gmail`, actionLabel: "Gmail analytics" });
  if (domains.some((d) => d.health.mailFrom === "not_configured"))
    recommendations.push({ id: "r_mailfrom", impact: "low", title: "Set up a custom MAIL FROM domain", why: "Without one, SPF passes for Amazon SES's domain rather than yours, so SPF doesn't align for DMARC. DKIM still aligns.", steps: ["Open the domain and add the MX and SPF records for the MAIL FROM subdomain."], href: `${base}/domains`, actionLabel: "Review domains" });
  if (conns.some((c) => c.provider === "gmail" && c.sentToday > 1000))
    recommendations.push({ id: "r_volume", impact: "high", title: "Send larger volumes through Amazon SES", why: "Mailbox providers set limits for person-to-person email and don't report delivery, bounces or complaints. SES does, and it's built for volume.", steps: ["Verify a sending domain if you haven't.", "Choose Amazon SES when you create the campaign or API request."], href: `${base}/analytics/providers/gmail`, actionLabel: "See Gmail volume" });
  recommendations.push({ id: "r_clean", impact: "low", title: "Review long-inactive contacts before large sends", why: "Old addresses are more likely to bounce or belong to people who no longer want your email. Clicks are a firmer signal than opens, which can be automatic.", steps: ["Build a segment of contacts with no clicks in the last 180 days.", "Send them a re-confirmation email, or leave them out of large campaigns."], href: `${base}/contacts/segments`, actionLabel: "Segments" });

  const rank = { high: 0, medium: 1, low: 2 };
  recommendations.sort((a, b) => rank[a.impact] - rank[b.impact]);
  const alerts = alertsFor(org, slug);
  return {
    dataThrough: new Date(Date.now() - 4 * MIN).toISOString(),
    bounce: trend(rows, (x) => x.bounced, (x) => x.attempted - x.failed, THRESHOLDS.bounceRate, bounceNow),
    complaint: trend(rows, (x) => x.complaints, (x) => x.delivered, THRESHOLDS.complaintRate, complaintNow),
    thresholds: THRESHOLDS,
    domains,
    providers,
    suppression: { total: sup.entries.length, byReason: countsOf(sup.entries), added30d: sup.entries.filter((e) => e.addedAt >= new Date(Date.now() - 30 * DAY).toISOString()).length },
    warnings,
    recommendations,
    alerts: { open: alerts.filter((a) => a.status === "open").length, critical: alerts.filter((a) => a.status !== "resolved" && a.severity === "critical").length },
    restriction: kind === "restricted" ? { reason: "Complaint rate reached 0.14% over the last 7 days, above the 0.10% pause threshold.", since: new Date(Date.now() - 3 * HOUR).toISOString() } : undefined,
  };
}

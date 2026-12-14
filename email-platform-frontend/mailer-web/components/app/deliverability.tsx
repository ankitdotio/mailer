"use client";

/**
 * Deliverability Centre, suppression list and reputation alerts.
 * Every rate status, threshold, warning, recommendation and alert comes from the
 * API. This file only lays them out: it never judges a number itself.
 */
import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BellOff, CheckCircle2, ChevronRight, Globe, Lightbulb, MailX, Plus, ShieldCheck, ShieldOff } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  DataTable,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  Pagination,
  ProviderLogo,
  SearchInput,
  Select,
  Skeleton,
  Textarea,
  cn,
  useToast,
  type Column,
} from "@mailer/ui";
import {
  api,
  type AlertKind,
  type AlertList,
  type AlertQuery,
  type DeliverabilityOverview,
  type DomainHealth,
  type DomainHealthRow,
  type ProviderHealth,
  type RateReading,
  type RateTrend,
  type ReputationAlert,
  type SuppressionEntry,
  type SuppressionQuery,
  type SuppressionReason,
  type SuppressionSource,
  type Thresholds,
} from "@/lib/api";
import { suppressionInfo } from "@/lib/audience";
import { alertKindInfo, fmtDateTime, fmtN, pctOf, severityTone, suppressionSourceInfo } from "@/lib/analytics";
import { saveFile, SaveCancelled } from "@/lib/save-file";
import { useOrg } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { PageTitle } from "./shell";
import { DemoDataBadge, providerName } from "./common";
import { ErrorNotice, Facts, Loader, SubNav, asApiError, fieldErrors, useBase } from "./kit";
import { DataThrough, RateCard, useDebounced } from "./analytics-kit";
import type { ApiError } from "@/lib/api";

/* ================================================================== */
/* Shared                                                              */
/* ================================================================== */

function DeliverabilityNav({ active, counts }: { active: "overview" | "suppressions" | "alerts"; counts?: { suppressed?: number; alerts?: number } }) {
  const base = useBase();
  return (
    <SubNav
      items={[
        { href: `${base}/deliverability`, label: "Overview", active: active === "overview" },
        { href: `${base}/deliverability/suppressions`, label: "Suppressions", active: active === "suppressions", count: counts?.suppressed },
        { href: `${base}/deliverability/alerts`, label: "Alerts", active: active === "alerts", count: counts?.alerts },
      ]}
    />
  );
}

const rateTone = { healthy: "success", warning: "warning", critical: "danger", insufficient_data: "neutral" } as const;
const rateWord = { healthy: "Healthy", warning: "Warning", critical: "Above pause level", insufficient_data: "Too little volume" } as const;

function RateCell({ r }: { r: RateReading }) {
  if (r.value === null) return <span className="text-xs text-fg-subtle">{r.basis ? "Too little volume" : "No sends"}</span>;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className="tabular text-sm text-fg">{pctOf(r.value)}</span>
      <Badge size="sm" tone={rateTone[r.status]}>{rateWord[r.status]}</Badge>
    </span>
  );
}

/**
 * Daily rate with the API's warning and pause levels drawn as dashed lines.
 * Days the API marks as too little volume (null) are gaps, not zeros.
 */
function RateTrendChart({ t, levels, label }: { t: RateTrend; levels: { warning: number; critical: number }; label: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [w, setW] = React.useState(560);
  const [hover, setHover] = React.useState<number | null>(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const vals = t.values;
  const known = vals.filter((v): v is number => v !== null);
  if (!known.length)
    return <EmptyState compact icon={<ShieldCheck />} title="Not enough Amazon SES volume to chart" description="The API leaves out days with too few messages for a meaningful rate." />;
  const h = 180;
  const padL = 44, padR = 8, padT = 10, padB = 22;
  const max = Math.max(levels.critical * 1.25, ...known) || 1;
  const iw = Math.max(1, w - padL - padR);
  const ih = h - padT - padB;
  const x = (i: number) => padL + (vals.length <= 1 ? iw / 2 : (i / (vals.length - 1)) * iw);
  const y = (v: number) => padT + ih - (v / max) * ih;
  let d = "";
  vals.forEach((v, i) => {
    if (v === null) return;
    d += `${i === 0 || vals[i - 1] === null ? "M" : "L"}${x(i)},${y(v)}`;
  });
  const step = Math.ceil(vals.length / Math.max(2, Math.floor(iw / 72)));
  const gaps = vals.filter((v) => v === null).length;
  return (
    <div ref={ref} className="relative w-full min-w-0 overflow-hidden">
      <svg width={w} height={h} role="img" aria-label={`${label} per day. ${known.length} days measured, ${gaps} with too little volume.`} onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left - padL) / iw) * (vals.length - 1));
          setHover(i >= 0 && i < vals.length ? i : null);
        }}>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={padL} x2={w - padR} y1={y(f * max)} y2={y(f * max)} className="stroke-line-subtle" />
            <text x={padL - 6} y={y(f * max) + 3} textAnchor="end" className="fill-fg-subtle text-[10px]">{pctOf(f * max, 2)}</text>
          </g>
        ))}
        <line x1={padL} x2={w - padR} y1={y(levels.warning)} y2={y(levels.warning)} stroke="var(--warning)" strokeDasharray="4 4" />
        <line x1={padL} x2={w - padR} y1={y(levels.critical)} y2={y(levels.critical)} stroke="var(--danger)" strokeDasharray="4 4" />
        <path d={d} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" />
        {vals.map((v, i) => (v !== null && (vals[i - 1] ?? null) === null && (vals[i + 1] ?? null) === null ? <circle key={i} cx={x(i)} cy={y(v)} r={2.5} fill="var(--accent)" /> : null))}
        {t.labels.map((l, i) => (i % step === 0 ? <text key={i} x={x(i)} y={h - 6} textAnchor="middle" className="fill-fg-subtle text-[10px]">{l}</text> : null))}
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + ih} className="stroke-line" />}
        {hover !== null && vals[hover] !== null && <circle cx={x(hover)} cy={y(vals[hover]!)} r={3.5} fill="var(--accent)" />}
      </svg>
      {hover !== null && (
        <div className="pointer-events-none absolute top-0 rounded-md border border-line bg-surface px-2 py-1 text-xs shadow-sm" style={{ left: Math.min(Math.max(0, x(hover) - 60), w - 130) }}>
          <span className="text-fg-muted">{t.labels[hover]}</span> · <span className="tabular text-fg">{vals[hover] === null ? "too little volume" : pctOf(vals[hover])}</span>
        </div>
      )}
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-accent" />Daily rate</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0 w-4 border-t border-dashed border-warning" />Warning {pctOf(levels.warning)}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-0 w-4 border-t border-dashed border-danger" />Pause {pctOf(levels.critical)}</span>
        {gaps > 0 && <span>{gaps} day{gaps > 1 ? "s" : ""} with too little volume left out</span>}
      </div>
    </div>
  );
}

/* ================================================================== */
/* Deliverability Centre                                               */
/* ================================================================== */

export function DeliverabilityPage() {
  const { summary } = useOrg();
  const base = useBase();
  const r = useLoad(() => api.deliverability.overview(summary.id), [summary.id]);
  return (
    <>
      <PageTitle title="Deliverability" description="Domain and provider health, bounce and complaint trends, suppressions and what to fix next." badge={<DemoDataBadge />} />
      <DeliverabilityNav active="overview" counts={r.data ? { suppressed: r.data.suppression.total, alerts: r.data.alerts.open } : undefined} />
      <Loader r={r} what="deliverability" skeleton={<CentreSkeleton />}>
        {(d) => <Centre d={d} base={base} />}
      </Loader>
    </>
  );
}

function CentreSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <Skeleton className="h-72" />
        <Skeleton className="h-72" />
      </div>
      <Skeleton className="h-60" />
      <Skeleton className="h-48" />
    </div>
  );
}

function Centre({ d, base }: { d: DeliverabilityOverview; base: string }) {
  return (
    <div className="space-y-6">
      {d.restriction && (
        <Alert tone="danger" title="Amazon SES sending is paused for this organization" actions={<Link href={`${base}/help`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Contact support</Link>}>
          {d.restriction.reason} Since {fmtDateTime(d.restriction.since)}. Mailbox sending isn&apos;t affected, and Mailer won&apos;t move SES campaigns to a mailbox.
        </Alert>
      )}
      {d.alerts.open > 0 && (
        <Link href={`${base}/deliverability/alerts`} className="flex items-center gap-3 rounded-lg border border-line bg-surface px-4 py-3 text-sm hover:bg-hover">
          <Badge tone={d.alerts.critical ? "danger" : "warning"}>{d.alerts.open} open alert{d.alerts.open > 1 ? "s" : ""}</Badge>
          <span className="min-w-0 flex-1 text-fg-muted">{d.alerts.critical ? `${d.alerts.critical} critical. ` : ""}Review and acknowledge them on the Alerts tab.</span>
          <ChevronRight className="size-4 text-fg-subtle" aria-hidden />
        </Link>
      )}
      <div className="flex justify-end">
        <DataThrough at={d.dataThrough} />
      </div>

      {d.warnings.length > 0 && (
        <section aria-labelledby="warn-h" className="space-y-3">
          <h2 id="warn-h" className="text-base font-semibold text-fg">Sending warnings</h2>
          {d.warnings.map((w) => (
            <Alert key={w.id} tone={w.severity} title={w.title} actions={w.href ? <Link href={w.href} className="whitespace-nowrap text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">{w.actionLabel ?? "Open"}</Link> : undefined}>
              {w.detail}
            </Alert>
          ))}
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <TrendCard title="Bounce rate" t={d.bounce} levels={d.thresholds.bounceRate} thresholds={d.thresholds} note="Bounced ÷ accepted, Amazon SES only. Mailbox providers don't report bounces." />
        <TrendCard title="Complaint rate" t={d.complaint} levels={d.thresholds.complaintRate} thresholds={d.thresholds} note="Complaints ÷ delivered, Amazon SES only. Gmail doesn't report individual complaints; see its spam rate in Google Postmaster Tools." />
      </div>

      <DomainHealthCard rows={d.domains} base={base} />
      <ProviderHealthCard rows={d.providers} />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <SuppressionSummary s={d.suppression} base={base} />
        <Recommendations items={d.recommendations} />
      </div>

      <p className="text-xs text-fg-subtle">
        No sender can guarantee inbox placement: each mailbox provider decides where mail lands, and none reports it per message. These figures show what the providers do report, so you can spot problems early.
      </p>
    </div>
  );
}

function TrendCard({ title, t, levels, thresholds, note }: { title: string; t: RateTrend; levels: { warning: number; critical: number }; thresholds: Thresholds; note: string }) {
  return (
    <Card>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <RateCard title={title} reading={t} levels={levels} thresholds={thresholds} className="border-0 p-0" />
        <div>
          <p className="mb-2 text-sm font-medium text-fg">Last 30 days</p>
          <RateTrendChart t={t} levels={levels} label={title} />
        </div>
        <p className="text-xs text-fg-subtle">{note}</p>
      </div>
    </Card>
  );
}

const dkimText = { pass: ["Verified", "success"], pending: ["Pending", "warning"], fail: ["Failed", "danger"] } as const;
const spfText = { aligned: ["Aligned", "success"], not_aligned: ["Not aligned", "warning"], pending: ["Pending", "warning"], fail: ["Failed", "danger"] } as const;
const mfText = { success: ["Set up", "success"], pending: ["Pending", "warning"], failed: ["Failed", "danger"], not_configured: ["Not set up", "neutral"] } as const;

function AuthBadges({ h }: { h: DomainHealth }) {
  const dmarc: [string, "success" | "warning" | "danger" | "neutral"] =
    h.dmarc.status === "missing" ? ["Missing", "danger"] : h.dmarc.status === "invalid" ? ["Invalid", "danger"] : [`p=${h.dmarc.policy ?? "none"}`, h.dmarc.policy === "none" ? "warning" : "success"];
  const item = (k: string, [t, tone]: readonly [string, "success" | "warning" | "danger" | "neutral"]) => (
    <span className="inline-flex items-center gap-1 text-xs">
      <span className="text-fg-muted">{k}</span>
      <Badge size="sm" tone={tone}>{t}</Badge>
    </span>
  );
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1">
      {item("DKIM", dkimText[h.dkim])}
      {item("SPF", spfText[h.spf])}
      {item("DMARC", dmarc)}
      {item("MAIL FROM", mfText[h.mailFrom])}
    </div>
  );
}

function DomainHealthCard({ rows, base }: { rows: DomainHealthRow[]; base: string }) {
  const router = useRouter();
  const cols: Column<DomainHealthRow>[] = [
    {
      id: "d",
      header: "Domain",
      cell: (r) => (
        <div className="min-w-0 space-y-1.5">
          <p className="flex flex-wrap items-center gap-2">
            <Link href={`${base}/domains/${r.id}`} className="font-mono text-[13px] text-fg hover:underline" onClick={(e) => e.stopPropagation()}>{r.domain}</Link>
            <Badge size="sm" tone={r.status === "verified" ? "success" : r.status === "failed" ? "danger" : "warning"}>{r.status === "verified" ? "Verified" : r.status === "failed" ? "Failed" : "Pending"}</Badge>
          </p>
          <AuthBadges h={r.health} />
          {r.issue && <p className="text-xs text-danger-fg">{r.issue}</p>}
        </div>
      ),
    },
    { id: "s", header: "Sent, 30 days", align: "right", cell: (r) => <span className="tabular">{fmtN(r.sent30d)}</span>, hideBelow: "md" },
    { id: "b", header: "Bounce", cell: (r) => <RateCell r={r.bounceRate} />, hideBelow: "lg" },
    { id: "c", header: "Complaint", cell: (r) => <RateCell r={r.complaintRate} />, hideBelow: "lg" },
    { id: "p", header: "Postmaster Tools", cell: (r) => <span className="whitespace-nowrap text-xs text-fg-muted">{r.postmaster === "verified" ? "Data available" : r.postmaster === "not_verified" ? "Domain not verified there" : "Not connected"}</span>, hideBelow: "xl" },
  ];
  return (
    <Card padding="none">
      <div className="flex flex-wrap items-start justify-between gap-2 p-5 pb-3">
        <div>
          <h2 className="text-base font-semibold text-fg">Domain health</h2>
          <p className="mt-0.5 text-sm text-fg-muted">Authentication as Amazon SES and DNS report it, with rates for Amazon SES mail from each domain. Mailer doesn&apos;t calculate a reputation score.</p>
        </div>
        <Link href={`${base}/domains`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Manage domains</Link>
      </div>
      <DataTable columns={cols} rows={rows} rowId={(r) => r.id} density="compact" onRowClick={(r) => router.push(`${base}/domains/${r.id}`)} caption="Domain health"
        empty={<EmptyState compact icon={<Globe />} title="No sending domains" description="Add and verify a domain to send through Amazon SES." action={<Link href={`${base}/domains`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Add a domain</Link>} />} />
    </Card>
  );
}

const phTone = { healthy: "success", attention: "warning", error: "danger", not_connected: "neutral" } as const;
const phWord = { healthy: "Healthy", attention: "Needs attention", error: "Can't send", not_connected: "Not set up" } as const;

function ProviderHealthCard({ rows }: { rows: ProviderHealth[] }) {
  return (
    <Card>
      <CardHeader title="Provider health" description="Errors and restrictions from each sending provider over the last 7 days. Mailer never moves mail from one provider to another." />
      <ul className="mt-4 grid gap-3 md:grid-cols-2">
        {rows.map((p) => (
          <li key={p.provider} className="flex flex-col gap-2 rounded-lg border border-line p-4">
            <div className="flex items-center gap-2">
              <ProviderLogo provider={p.provider} size={22} />
              <span className="min-w-0 flex-1 truncate font-medium text-fg">{providerName[p.provider]}</span>
              <Badge size="sm" tone={phTone[p.status]}>{phWord[p.status]}</Badge>
            </div>
            {p.account && <p className="truncate text-xs text-fg-muted">{p.account}</p>}
            <p className="text-sm text-fg-muted">{p.detail}</p>
            {p.status !== "not_connected" && (
              <p className="tabular text-xs text-fg-subtle">
                {fmtN(p.attempted7d)} attempted · error rate {p.errorRate === null ? "—" : pctOf(p.errorRate)}
              </p>
            )}
            {p.lastError && (
              <p className="text-xs text-danger-fg">
                <span className="font-mono">{p.lastError.code}</span> · {p.lastError.message} · {fmtDateTime(p.lastError.at)}
              </p>
            )}
            {p.restrictions.map((x) => (
              <p key={x} className="flex items-center gap-1.5 text-xs text-warning-fg"><ShieldOff className="size-3.5" aria-hidden />{x}</p>
            ))}
            <Link href={p.href} className="mt-auto pt-1 text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">{providerName[p.provider]} analytics</Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

const reasonOrder: SuppressionReason[] = ["hard_bounce", "complaint", "unsubscribed", "manual", "invalid_address"];

function SuppressionSummary({ s, base }: { s: DeliverabilityOverview["suppression"]; base: string }) {
  const max = Math.max(1, ...Object.values(s.byReason));
  return (
    <Card>
      <CardHeader title="Suppression overview" description="Addresses excluded from every campaign and API send, whichever provider sends." />
      <div className="mt-4 flex items-baseline gap-2">
        <p className="tabular text-2xl font-semibold tracking-[-0.02em] text-fg">{fmtN(s.total)}</p>
        <p className="text-sm text-fg-muted">suppressed · {fmtN(s.added30d)} added in 30 days</p>
      </div>
      <ul className="mt-4 space-y-2">
        {reasonOrder.filter((k) => k !== "invalid_address" || s.byReason[k]).map((k) => (
          <li key={k}>
            <Link href={`${base}/deliverability/suppressions?reason=${k}`} className="group grid grid-cols-[10.5rem_minmax(0,1fr)_3.5rem] items-center gap-3 text-sm">
              <span className="truncate text-fg-muted group-hover:text-fg">{suppressionInfo[k].label}</span>
              <span className="h-2 overflow-hidden rounded-full bg-subtle"><span className="block h-full rounded-full bg-accent/70" style={{ width: `${(s.byReason[k] / max) * 100}%` }} /></span>
              <span className="tabular text-right text-fg">{fmtN(s.byReason[k])}</span>
            </Link>
          </li>
        ))}
      </ul>
      <Link href={`${base}/deliverability/suppressions`} className="mt-4 inline-block text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">View suppression list</Link>
    </Card>
  );
}

const impactTone = { high: "danger", medium: "warning", low: "neutral" } as const;

function Recommendations({ items }: { items: DeliverabilityOverview["recommendations"] }) {
  return (
    <Card>
      <CardHeader title="Recommendations" description="Steps based on your setup and recent sending, highest impact first." />
      {items.length === 0 ? (
        <EmptyState compact icon={<CheckCircle2 />} title="Nothing to recommend right now" description="Your setup covers the basics Mailer checks for." />
      ) : (
        <ol className="mt-4 divide-y divide-line-subtle">
          {items.map((x) => (
            <li key={x.id} className="py-3 first:pt-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-2">
                <Lightbulb className="size-4 text-fg-subtle" aria-hidden />
                <p className="min-w-0 flex-1 font-medium text-fg">{x.title}</p>
                <Badge size="sm" tone={impactTone[x.impact]}>{x.impact[0]!.toUpperCase() + x.impact.slice(1)} impact</Badge>
              </div>
              <p className="mt-1 text-sm text-fg-muted">{x.why}</p>
              <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-fg-muted">
                {x.steps.map((s) => <li key={s}>{s}</li>)}
              </ul>
              {x.href && <Link href={x.href} className="mt-2 inline-block text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">{x.actionLabel ?? "Open"}</Link>}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

/* ================================================================== */
/* Suppressions                                                        */
/* ================================================================== */

const sourceOptions: SuppressionSource[] = ["ses_bounce", "ses_complaint", "unsubscribe_link", "one_click_unsubscribe", "import", "manual", "api"];


export function SuppressionsPage() {
  const { summary, can } = useOrg();
  const base = useBase();
  const { toast } = useToast();
  const raw = useSearchParams().get("reason");
  const [reason, setReason] = React.useState<SuppressionReason | "">(reasonOrder.includes(raw as SuppressionReason) ? (raw as SuppressionReason) : "");
  useOnChange([raw], () => setReason(reasonOrder.includes(raw as SuppressionReason) ? (raw as SuppressionReason) : ""));
  const [source, setSource] = React.useState<SuppressionSource | "">("");
  const [q, setQ] = React.useState("");
  const dq = useDebounced(q);
  const [sort, setSort] = React.useState<"added_desc" | "added_asc" | "email_asc">("added_desc");
  const [page, setPage] = React.useState(1);
  const [tick, setTick] = React.useState(0);
  const [open, setOpen] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  useOnChange([reason, source, dq, sort], () => setPage(1));
  const query: SuppressionQuery = { q: dq || undefined, reason: reason || undefined, source: source || undefined, sort: sort.startsWith("email") ? "email" : "added", dir: sort.endsWith("asc") ? "asc" : "desc", page, pageSize: 25 };
  const r = useLoad(() => api.suppressions.list(summary.id, query), [summary.id, JSON.stringify(query), tick]);
  const alerts = useLoad(() => api.alerts.list(summary.id, { status: "open" }), [summary.id]);
  const filtered = !!(reason || source || dq);
  const total = r.data ? Object.values(r.data.counts).reduce((a, b) => a + b, 0) : undefined;

  const doExport = async () => {
    setExporting(true);
    try {
      const { page: _p, pageSize: _s, ...rest } = query;
      void _p;
      void _s;
      const blob = await api.suppressions.export(summary.id, rest);
      await saveFile(`mailer-suppressions-${new Date().toISOString().slice(0, 10)}.csv`, blob);
      toast({ tone: "success", title: "Export ready" });
    } catch (e) {
      if (!(e instanceof SaveCancelled)) toast({ tone: "danger", title: "Export failed", description: asApiError(e).message });
    } finally {
      setExporting(false);
    }
  };

  const cols: Column<SuppressionEntry>[] = [
    {
      id: "e",
      header: "Address",
      cell: (e) => (
        <div className="min-w-0">
          <p className="truncate text-sm text-fg">{e.email}</p>
          <p className="truncate text-xs text-fg-muted md:hidden">{suppressionInfo[e.reason].label} · {fmtDateTime(e.addedAt)}</p>
        </div>
      ),
    },
    { id: "r", header: "Reason", cell: (e) => <Badge size="sm" tone={e.reason === "manual" ? "neutral" : e.reason === "unsubscribed" ? "warning" : "danger"}>{suppressionInfo[e.reason].label}</Badge>, hideBelow: "md" },
    { id: "s", header: "Source", cell: (e) => <span className="whitespace-nowrap text-xs text-fg-muted">{suppressionSourceInfo[e.source]}</span>, hideBelow: "lg" },
    { id: "c", header: "Campaign", cell: (e) => <span className="block max-w-48 truncate text-xs text-fg-muted">{e.campaignName ?? "—"}</span>, hideBelow: "xl" },
    { id: "a", header: "Added", cell: (e) => <span className="whitespace-nowrap text-xs text-fg-muted">{fmtDateTime(e.addedAt)}</span>, hideBelow: "md" },
    { id: "v", header: "Reviewed", cell: (e) => <span className="whitespace-nowrap text-xs text-fg-muted">{e.lastReviewedAt ? fmtDateTime(e.lastReviewedAt) : "—"}</span>, hideBelow: "wide" },
  ];

  return (
    <>
      <PageTitle
        title="Suppressions"
        description="Addresses Mailer won't email. Every campaign and API send skips them, whichever provider it uses."
        badge={<DemoDataBadge />}
        actions={
          <>
            <Button variant="secondary" size="sm" loading={exporting} onClick={doExport} disabled={!r.data?.total}>Export CSV</Button>
            {can("edit") && <Button size="sm" leadingIcon={<Plus />} onClick={() => setAdding(true)}>Suppress addresses</Button>}
          </>
        }
      />
      <DeliverabilityNav active="suppressions" counts={{ suppressed: total, alerts: alerts.data?.counts.open }} />
      <Alert tone="info" title="Why addresses are here" className="mb-5">
        Hard bounces and spam complaints come from Amazon SES events. Unsubscribes come from Mailer&apos;s unsubscribe link and one-click unsubscribe. These can&apos;t be lifted here: a person who unsubscribed can only opt back in themselves. Suppressions your team added can be lifted.
      </Alert>
      <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Filter by reason">
        {(["", ...reasonOrder] as const).filter((k) => k !== "invalid_address" || (r.data?.counts.invalid_address ?? 0) > 0).map((k) => {
          const n = k === "" ? total : r.data?.counts[k];
          return (
            <button key={k || "all"} type="button" aria-pressed={reason === k} onClick={() => setReason(k)}
              className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors", reason === k ? "border-accent bg-accent/10 text-fg" : "border-line text-fg-muted hover:text-fg")}>
              {k === "" ? "All" : suppressionInfo[k].label}
              {n !== undefined && <span className="tabular text-xs text-fg-subtle">{fmtN(n)}</span>}
            </button>
          );
        })}
      </div>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <div className="sm:w-72">
          <SearchInput aria-label="Search suppressed addresses" placeholder="Search addresses" value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} />
        </div>
        <div className="sm:w-52"><Select aria-label="Filter by source" size="sm" value={source || "all"} onValueChange={(v) => setSource(v === "all" ? "" : (v as SuppressionSource))} options={[{ value: "all", label: "All sources" }, ...sourceOptions.map((s) => ({ value: s, label: suppressionSourceInfo[s] }))]} /></div>
        <div className="sm:w-44"><Select aria-label="Sort" size="sm" value={sort} onValueChange={(v) => setSort(v as typeof sort)} options={[{ value: "added_desc", label: "Newest first" }, { value: "added_asc", label: "Oldest first" }, { value: "email_asc", label: "Address A–Z" }]} /></div>
        {filtered && <Button variant="ghost" size="sm" onClick={() => { setReason(""); setSource(""); setQ(""); }}>Clear filters</Button>}
      </div>
      {r.error && !r.data ? (
        <Card padding="none"><ErrorState title="Couldn't load the suppression list" description={r.error.message} onRetry={r.reload} /></Card>
      ) : (
        <Card padding="none" className={cn(r.loading && r.data && "opacity-60 transition-opacity")}>
          <DataTable
            columns={cols}
            rows={r.data?.items ?? []}
            rowId={(e) => e.id}
            loading={r.loading && !r.data}
            density="compact"
            onRowClick={(e) => setOpen(e.id)}
            caption="Suppressed addresses"
            empty={
              filtered ? (
                <EmptyState compact icon={<MailX />} title="No suppressed addresses match" description="Try another reason, source or search." action={<Button size="sm" variant="secondary" onClick={() => { setReason(""); setSource(""); setQ(""); }}>Clear filters</Button>} />
              ) : (
                <EmptyState compact icon={<ShieldCheck />} title="No suppressed addresses" description="Hard bounces, spam complaints and unsubscribes are added here automatically." />
              )
            }
          />
          {r.data && r.data.total > r.data.pageSize && (
            <div className="border-t border-line-subtle p-3">
              <Pagination page={r.data.page} pageCount={Math.ceil(r.data.total / r.data.pageSize)} onPageChange={setPage} totalItems={r.data.total} pageSize={r.data.pageSize} />
            </div>
          )}
        </Card>
      )}
      <SuppressionDrawer id={open} onClose={() => setOpen(null)} base={base} onChanged={() => setTick((t) => t + 1)} />
      <AddSuppressions open={adding} onOpenChange={setAdding} onDone={() => setTick((t) => t + 1)} />
    </>
  );
}

const histWord = { added: "Added", reviewed: "Reviewed", lifted: "Lifted", re_added: "Added again" } as const;

function SuppressionDrawer({ id, onClose, base, onChanged }: { id: string | null; onClose: () => void; base: string; onChanged: () => void }) {
  const { summary, can } = useOrg();
  const { toast } = useToast();
  const [tick, setTick] = React.useState(0);
  const r = useLoad(() => (id ? api.suppressions.get(summary.id, id) : Promise.resolve(null)), [summary.id, id, tick]);
  const [note, setNote] = React.useState("");
  const [noteErr, setNoteErr] = React.useState<string | undefined>();
  const [saving, setSaving] = React.useState(false);
  const [lifting, setLifting] = React.useState(false);
  const [liftReason, setLiftReason] = React.useState("");
  const [error, setError] = React.useState<ApiError | null>(null);
  useOnChange([id], () => {
    setNote("");
    setNoteErr(undefined);
    setLiftReason("");
    setError(null);
  });
  const e = r.data;

  const review = async () => {
    if (!e) return;
    if (!note.trim()) return setNoteErr("Add a note about what you reviewed.");
    setSaving(true);
    setError(null);
    try {
      await api.suppressions.review(summary.id, e.id, note);
      setNote("");
      setTick((t) => t + 1);
      onChanged();
      toast({ tone: "success", title: "Review recorded", description: "The address stays suppressed." });
    } catch (x) {
      const err = asApiError(x);
      setNoteErr(fieldErrors(x).note);
      setError(err);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Drawer open={!!id} onOpenChange={(o) => !o && onClose()} title={e?.email ?? "Suppressed address"} description={e ? suppressionInfo[e.reason].description : undefined} width={520}>
      {r.loading && !e ? (
        <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-40" /></div>
      ) : r.error ? (
        <ErrorState title={r.error.code === "not_found" ? "Not on the list" : "Couldn't load this address"} description={r.error.message} onRetry={r.error.code === "not_found" ? undefined : r.reload} />
      ) : e ? (
        <div className="space-y-6">
          <ErrorNotice error={error} onClose={() => setError(null)} />
          <Facts
            items={[
              ["Reason", suppressionInfo[e.reason].label],
              ["Source", suppressionSourceInfo[e.source]],
              ["Detail", <span key="d" className="break-words">{e.sourceDetail}</span>],
              ["Campaign", e.campaignId ? <Link key="c" href={`${base}/campaigns/${e.campaignId}/report`} className="text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">{e.campaignName ?? e.campaignId}</Link> : "—"],
              ["Date added", fmtDateTime(e.addedAt)],
              ["Contact", e.contactId ? <Link key="p" href={`${base}/contacts/${e.contactId}`} className="text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Open profile</Link> : "Not a contact"],
            ]}
          />
          <p className="text-sm text-fg-muted">
            {e.liftable ? "Your team added this suppression, so it can be lifted. Lifting doesn't record consent: the contact still needs consent before any marketing." : "Mailer added this automatically. It can't be lifted here."}
          </p>
          <section>
            <h3 className="text-sm font-semibold text-fg">Review history</h3>
            <ol className="mt-2 space-y-3 border-l border-line pl-4">
              {e.history.map((h) => (
                <li key={h.id} className="relative text-sm">
                  <span className="absolute -left-[21px] top-1.5 size-2 rounded-full bg-fg-subtle" aria-hidden />
                  <p className="text-fg"><span className="font-medium">{histWord[h.kind]}</span> · {h.by}</p>
                  <p className="text-fg-muted">{h.text}</p>
                  <p className="text-xs text-fg-subtle">{fmtDateTime(h.at)}</p>
                </li>
              ))}
            </ol>
          </section>
          {can("edit") && (
            <section className="space-y-3 border-t border-line-subtle pt-5">
              <Field label="Add a review note" hint="For example, why the address should stay suppressed. The address stays on the list." error={noteErr}>
                {(fp) => <Textarea {...fp} rows={3} value={note} onChange={(x) => { setNote(x.target.value); setNoteErr(undefined); }} />}
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" loading={saving} onClick={review}>Record review</Button>
                {e.liftable && <Button size="sm" variant="danger" onClick={() => setLifting(true)}>Lift suppression</Button>}
              </div>
            </section>
          )}
          <ConfirmDialog
            open={lifting}
            onOpenChange={(o) => { setLifting(o); if (!o) setLiftReason(""); }}
            title={`Lift the suppression for ${e.email}?`}
            tone="danger"
            confirmLabel="Lift suppression"
            description={
              <div className="space-y-3">
                <p>Mailer will be able to email this address again, but only campaigns to contacts with recorded consent will include it.</p>
                <Field label="Reason" required>
                  {(fp) => <Textarea {...fp} rows={2} value={liftReason} onChange={(x) => setLiftReason(x.target.value)} />}
                </Field>
              </div>
            }
            onConfirm={async () => {
              if (!liftReason.trim()) throw new Error("Say why you're lifting this suppression.");
              await api.suppressions.lift(summary.id, e.id, liftReason);
              toast({ tone: "success", title: "Suppression lifted", description: e.email });
              onChanged();
              onClose();
            }}
          />
        </div>
      ) : null}
    </Drawer>
  );
}

function AddSuppressions({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const { summary } = useOrg();
  const { toast } = useToast();
  const [emails, setEmails] = React.useState("");
  const [note, setNote] = React.useState("");
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<ApiError | null>(null);
  const [busy, setBusy] = React.useState(false);
  useOnChange([open], () => {
    if (open) {
      setEmails("");
      setNote("");
      setErrs({});
      setError(null);
    }
  });
  const list = emails.split(/[\s,;]+/).map((x) => x.trim()).filter(Boolean);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.suppressions.add(summary.id, { emails: list, note });
      toast({ tone: "success", title: `${fmtN(res.added)} address${res.added === 1 ? "" : "es"} suppressed`, description: res.skipped ? `${fmtN(res.skipped)} already on the list.` : undefined });
      onDone();
      onOpenChange(false);
    } catch (e) {
      setErrs(fieldErrors(e));
      setError(asApiError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onOpenChange={onOpenChange} busy={busy} title="Suppress addresses" description="Mailer will stop emailing these addresses from every provider. Your team can lift these later."
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button onClick={submit} loading={busy}>Suppress {list.length ? fmtN(list.length) : ""}</Button>
        </>
      }>
      <div className="space-y-4">
        <ErrorNotice error={error} onClose={() => setError(null)} />
        <Field label="Email addresses" hint="One per line, or separated by commas. Up to 1,000." error={errs.emails} required>
          {(fp) => <Textarea {...fp} rows={5} value={emails} onChange={(e) => { setEmails(e.target.value); setErrs((x) => ({ ...x, emails: "" })); }} placeholder={"someone@example.com\nanother@example.com"} />}
        </Field>
        <Field label="Reason" hint="Recorded in each address's history." error={errs.note} required>
          {(fp) => <Textarea {...fp} rows={2} value={note} onChange={(e) => { setNote(e.target.value); setErrs((x) => ({ ...x, note: "" })); }} />}
        </Field>
      </div>
    </Modal>
  );
}

/* ================================================================== */
/* Alerts                                                              */
/* ================================================================== */

const kindOptions = Object.keys(alertKindInfo) as AlertKind[];
type StatusTab = NonNullable<AlertQuery["status"]> | "all";

function measure(m: NonNullable<ReputationAlert["measurement"]>, v: number) {
  return m.unit === "percent" ? pctOf(v, 2) : m.unit === "ratio" ? v.toFixed(2) : fmtN(v);
}

export function AlertsPage() {
  const { summary } = useOrg();
  const [status, setStatus] = React.useState<StatusTab>("active");
  const [kind, setKind] = React.useState<AlertKind | "">("");
  const [tick, setTick] = React.useState(0);
  const r = useLoad(() => api.alerts.list(summary.id, { status: status === "all" ? undefined : status, kind: kind || undefined }), [summary.id, status, kind, tick]);
  const sup = useLoad(() => api.suppressions.list(summary.id, { sort: "added", dir: "desc", page: 1, pageSize: 10 }), [summary.id]);
  const counts = r.data?.counts;
  const tabs: { v: StatusTab; label: string; n?: number }[] = [
    { v: "active", label: "Active", n: counts ? counts.open + counts.acknowledged : undefined },
    { v: "open", label: "Open", n: counts?.open },
    { v: "acknowledged", label: "Acknowledged", n: counts?.acknowledged },
    { v: "resolved", label: "Resolved", n: counts?.resolved },
    { v: "all", label: "All" },
  ];
  return (
    <>
      <PageTitle title="Reputation alerts" description="Raised by Mailer when a provider error, restriction or measured rate crosses a level Mailer's sending policy sets. The figures and levels come from the API." badge={<DemoDataBadge />} />
      <DeliverabilityNav active="alerts" counts={{ suppressed: sup.data ? Object.values(sup.data.counts).reduce((a, b) => a + b, 0) : undefined, alerts: counts?.open }} />
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div role="tablist" aria-label="Alert status" className="inline-flex w-fit flex-wrap gap-0.5 rounded-lg bg-muted p-0.5">
          {tabs.map((t) => (
            <button key={t.v} role="tab" type="button" aria-selected={status === t.v} onClick={() => setStatus(t.v)}
              className={cn("inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors", status === t.v ? "bg-surface text-fg shadow-sm" : "text-fg-muted hover:text-fg")}>
              {t.label}
              {t.n !== undefined && <span className="tabular text-xs text-fg-subtle">{t.n}</span>}
            </button>
          ))}
        </div>
        <div className="md:w-56"><Select aria-label="Filter by alert type" size="sm" value={kind || "all"} onValueChange={(v) => setKind(v === "all" ? "" : (v as AlertKind))} options={[{ value: "all", label: "All alert types" }, ...kindOptions.map((k) => ({ value: k, label: alertKindInfo[k].label }))]} /></div>
      </div>
      <Loader r={r} what="alerts" skeleton={<div className="space-y-3"><Skeleton className="h-40" /><Skeleton className="h-40" /></div>}>
        {(d: AlertList) =>
          d.items.length === 0 ? (
            <Card padding="none">
              <EmptyState
                icon={<BellOff />}
                title={kind ? `No ${alertKindInfo[kind].label.toLowerCase()} alerts` : status === "active" || status === "open" ? "No active alerts" : status === "acknowledged" ? "No acknowledged alerts" : status === "resolved" ? "No resolved alerts" : "No alerts yet"}
                description={status === "active" || status === "open" ? "Mailer raises an alert when bounce or complaint rates, provider errors, domain authentication or sending restrictions need attention." : "Try another status or alert type."}
                action={kind || status !== "active" ? <Button size="sm" variant="secondary" onClick={() => { setKind(""); setStatus("active"); }}>Show active alerts</Button> : undefined}
              />
            </Card>
          ) : (
            <ul className={cn("space-y-3", r.loading && "opacity-60 transition-opacity")}>
              {d.items.map((a) => <AlertCard key={a.id} a={a} onChanged={() => setTick((t) => t + 1)} />)}
            </ul>
          )
        }
      </Loader>
      <p className="mt-6 text-xs text-fg-subtle">Mailer doesn&apos;t calculate a reputation score. Alerts report what providers and Mailer&apos;s own systems measured, against levels the API applies.</p>
    </>
  );
}

const statusWord = { open: "Open", acknowledged: "Acknowledged", resolved: "Resolved" } as const;

function AlertCard({ a, onChanged }: { a: ReputationAlert; onChanged: () => void }) {
  const { summary, can } = useOrg();
  const { toast } = useToast();
  const [acking, setAcking] = React.useState(false);
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<ApiError | null>(null);
  const ack = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.alerts.acknowledge(summary.id, a.id, note);
      toast({ tone: "success", title: "Alert acknowledged", description: "It stays listed until the API resolves it." });
      setAcking(false);
      setNote("");
      onChanged();
    } catch (e) {
      setError(asApiError(e));
    } finally {
      setBusy(false);
    }
  };
  const m = a.measurement;
  return (
    <li>
      <Card className={cn(a.status === "resolved" && "opacity-80")}>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={a.status === "resolved" ? "neutral" : severityTone[a.severity]}>{a.severity[0]!.toUpperCase() + a.severity.slice(1)}</Badge>
          <span className="text-xs text-fg-muted">{alertKindInfo[a.kind].label}</span>
          <span className="ml-auto"><Badge size="sm" tone={a.status === "open" ? "warning" : a.status === "acknowledged" ? "info" : "success"}>{statusWord[a.status]}</Badge></span>
        </div>
        <h2 className="mt-2 text-base font-semibold text-fg">{a.title}</h2>
        <p className="mt-1 text-sm text-fg-muted">{a.summary}</p>
        {m && (
          <div className="mt-3 grid gap-x-6 gap-y-1 rounded-md bg-subtle p-3 text-sm sm:grid-cols-[auto_auto_minmax(0,1fr)]">
            <p><span className="text-fg-muted">{m.label}: </span><span className="tabular font-medium text-fg">{measure(m, m.value)}</span></p>
            <p><span className="text-fg-muted">Level: </span><span className="tabular text-fg">{measure(m, m.threshold)}</span></p>
            <p className="text-xs text-fg-subtle sm:text-right">{m.window} · {m.source}</p>
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-fg-muted">
          <span>Affects: {a.scope.href ? <Link href={a.scope.href} className="text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">{a.scope.label}</Link> : a.scope.label}</span>
          <span>Opened {fmtDateTime(a.openedAt)}</span>
          {a.resolvedAt && <span>Resolved {fmtDateTime(a.resolvedAt)}</span>}
          {a.acknowledged && <span>Acknowledged by {a.acknowledged.by}</span>}
        </div>
        {a.acknowledged?.note && <p className="mt-2 border-l-2 border-line pl-3 text-sm text-fg-muted">“{a.acknowledged.note}”</p>}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {a.actions.map((x) => (
            <Link key={x.href + x.label} href={x.href} className="inline-flex h-8 items-center rounded-md border border-line px-3 text-sm font-medium text-fg hover:bg-hover">{x.label}</Link>
          ))}
          {a.status === "open" && can("edit") && <Button size="sm" variant="ghost" onClick={() => setAcking(true)}>Acknowledge</Button>}
        </div>
        <details className="group mt-3">
          <summary className="cursor-pointer list-none text-xs font-medium text-fg-muted hover:text-fg">
            <ChevronRight className="mr-1 inline size-3.5 transition-transform group-open:rotate-90" aria-hidden />History ({a.history.length})
          </summary>
          <ol className="mt-2 space-y-1.5 pl-5 text-xs">
            {a.history.map((h, i) => (
              <li key={i}><span className="text-fg-subtle">{fmtDateTime(h.at)}</span> · <span className="text-fg-muted">{h.text}</span>{h.by && <span className="text-fg-subtle"> · {h.by}</span>}</li>
            ))}
          </ol>
        </details>
      </Card>
      <Modal open={acking} onOpenChange={(o) => { setAcking(o); if (!o) setError(null); }} busy={busy} title="Acknowledge this alert?" description="Tells your team someone is on it. The alert stays until the API sees the problem has cleared."
        footer={<><Button variant="secondary" onClick={() => setAcking(false)} disabled={busy}>Cancel</Button><Button onClick={ack} loading={busy}>Acknowledge</Button></>}>
        <div className="space-y-3">
          <ErrorNotice error={error} onClose={() => setError(null)} />
          <p className="text-sm font-medium text-fg">{a.title}</p>
          <Field label="Note" optional hint="What you're doing about it.">
            {(fp) => <Textarea {...fp} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />}
          </Field>
        </div>
      </Modal>
    </li>
  );
}

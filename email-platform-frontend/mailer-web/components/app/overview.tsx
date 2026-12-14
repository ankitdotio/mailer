"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  CheckCircle2,
  Clock,
  Globe,
  Inbox,
  MousePointerClick,
  Plug,
  Plus,
  Send,
  ShieldAlert,
  Upload,
  Wallet,
  MailOpen,
} from "lucide-react";
import {
  Alert,
  AreaChart,
  Badge,
  Card,
  CardHeader,
  CampaignStatusBadge,
  ChartLegend,
  EmptyState,
  ErrorState,
  MetricCard,
  ProgressRing,
  ProviderBadge,
  ProviderLogo,
  QuotaMeter,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
  cn,
} from "@mailer/ui";
import { api, type ChecklistStep, type Overview, type Range } from "@/lib/api";
import { useOrg, useSession } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { presetRange, ratio } from "@/lib/analytics";
import { CardLink, DemoDataBadge, ProviderStateBadge, delta, fmt, pct, providerName } from "./common";

const checklist: { id: ChecklistStep; title: string; href: string; cta: string }[] = [
  { id: "business_profile", title: "Complete your business profile", href: "/settings", cta: "Review profile" },
  { id: "plan", title: "Choose a plan", href: "/billing/plans", cta: "See plans" },
  { id: "sending", title: "Connect a provider or verify a sending domain", href: "/integrations", cta: "Set up sending" },
  { id: "sender", title: "Configure a sender identity", href: "/senders", cta: "Add sender" },
  { id: "contacts", title: "Import contacts", href: "/contacts/import", cta: "Import contacts" },
  { id: "campaign", title: "Create your first campaign", href: "/campaigns", cta: "Create campaign" },
];

const ranges: { value: Range; label: string }[] = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
];

export function OverviewPage() {
  const { summary, detail } = useOrg();
  const { state } = useSession();
  const [range, setRange] = React.useState<Range>("30d");
  const ov = useLoad(() => api.workspace.overview(summary.id, range), [summary.id, range]);
  const base = `/app/${summary.slug}`;
  const first = state.status === "signed_in" ? state.session.user.name.split(" ")[0] : "";
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-6">
      {/* Welcome */}
      <section aria-labelledby="welcome" className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 id="welcome" className="text-2xl font-semibold tracking-[-0.02em] text-fg">
            {greeting}
            {first ? `, ${first}` : ""}
          </h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-base text-fg-muted">
            {summary.name}
            <span aria-hidden>·</span>
            <span className="capitalize">{summary.plan} plan</span>
            {summary.status === "under_review" && <Badge tone="info" dot>Under review</Badge>}
            {summary.status === "suspended" && <Badge tone="danger" dot>Sending paused</Badge>}
            {summary.status === "active" && <Badge tone="success" dot>Active</Badge>}
          </p>
        </div>
        <DemoDataBadge />
      </section>

      {ov.data?.restriction && (
        <Alert
          tone="danger"
          title="Sending is paused for this organization"
          actions={
            <Link href={`${base}/deliverability`} className="inline-flex h-7 items-center rounded-sm bg-surface px-2.5 text-xs font-medium text-fg ring-1 ring-line hover:bg-subtle">
              Review deliverability
            </Link>
          }
        >
          {ov.data.restriction.reason} Paused since {ov.data.restriction.since}. Campaigns stay saved; nothing will send until the account is reviewed.
        </Alert>
      )}
      {ov.data && ov.data.usage.used / ov.data.usage.limit >= 0.8 && (
        <Alert
          tone={ov.data.usage.used >= ov.data.usage.limit ? "danger" : "warning"}
          title={`You've used ${Math.round((ov.data.usage.used / ov.data.usage.limit) * 100)}% of this month's emails`}
          actions={
            <Link href={`${base}/billing`} className="inline-flex h-7 items-center rounded-sm bg-accent px-2.5 text-xs font-medium text-white hover:bg-accent-hover">
              Upgrade or add credits
            </Link>
          }
        >
          {fmt(ov.data.usage.limit - ov.data.usage.used)} left until {ov.data.usage.periodEnd}. New sends stop when you reach the limit.
        </Alert>
      )}

      <Guidance checklistDone={detail?.checklist} base={base} />

      {/* Quick actions */}
      <section aria-label="Quick actions" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { href: "/integrations", icon: Plug, label: "Connect provider", sub: "SES, Gmail, Outlook, Zoho" },
          { href: "/domains", icon: Globe, label: "Add domain", sub: "Verify for Amazon SES" },
          { href: "/contacts/import", icon: Upload, label: "Import contacts", sub: "CSV or Excel" },
          { href: "/campaigns", icon: Plus, label: "Create campaign", sub: "Build, test, send" },
        ].map((a) => (
          <CardLink key={a.href} href={base + a.href}>
            <div className="flex h-full items-center gap-3 rounded-lg border border-line bg-surface p-3.5 shadow-xs">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-accent-soft text-accent">
                <a.icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-semibold leading-tight text-fg sm:truncate">{a.label}</span>
                <span className="hidden truncate text-xs text-fg-subtle sm:block">{a.sub}</span>
              </span>
            </div>
          </CardLink>
        ))}
      </section>

      {ov.error && ov.data && (
        <Alert tone="warning" title="Couldn't refresh the dashboard" actions={<button onClick={ov.reload} className="text-xs font-medium text-accent-fg underline">Try again</button>}>
          {ov.error.message} Showing the last data we loaded.
        </Alert>
      )}
      {ov.error && !ov.data ? (
        <Card padding="none">
          <ErrorState title="We couldn't load your dashboard" description={`${ov.error.message} Your data is safe.`} onRetry={ov.reload} />
        </Card>
      ) : (
        <>
          <Providers ov={ov.data} base={base} />
          <Metrics ov={ov.data} base={base} loading={ov.loading} />
          <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
            <Performance ov={ov.data} range={range} setRange={setRange} loading={ov.loading} base={base} />
            <div className="space-y-6">
              <DomainHealth ov={ov.data} base={base} />
              <UsageCard ov={ov.data} base={base} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ---------- Contextual onboarding guidance ---------- */
function Guidance({ checklistDone, base }: { checklistDone?: Record<ChecklistStep, boolean>; base: string }) {
  if (!checklistDone) return <Skeleton className="h-24 w-full" />;
  const done = checklist.filter((c) => checklistDone[c.id]).length;
  if (done === checklist.length) return null;
  const next = checklist.find((c) => !checklistDone[c.id])!;
  return (
    <section aria-labelledby="guidance-title" className="overflow-hidden rounded-xl border border-accent-border bg-[linear-gradient(120deg,var(--accent-soft),var(--bg-surface)_60%)]">
      <div className="flex flex-wrap items-center gap-4 p-5">
        <ProgressRing value={(done / checklist.length) * 100} size={52}>{`${done}/6`}</ProgressRing>
        <div className="min-w-[200px] flex-1">
          <h2 id="guidance-title" className="text-base font-semibold text-fg">
            Next: {next.title.toLowerCase()}
          </h2>
          <p className="text-sm text-fg-muted">{checklist.length - done} steps until you&apos;re ready to send your first campaign.</p>
        </div>
        <Link href={base + next.href} className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-md bg-accent px-3.5 text-base font-medium text-white shadow-xs hover:bg-accent-hover sm:w-auto">
          {next.cta} <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
      <ol className="flex flex-wrap gap-x-1 gap-y-1 border-t border-accent-border/60 px-4 py-2.5">
        {checklist.map((c, i) => (
          <li key={c.id}>
            <Link
              href={base + c.href}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors hover:bg-hover",
                checklistDone[c.id] ? "text-fg-subtle" : c.id === next.id ? "text-accent-fg" : "text-fg-muted",
              )}
            >
              {checklistDone[c.id] ? <CheckCircle2 className="size-3.5 text-success" aria-label="Done" /> : <span className="tabular">{i + 1}.</span>}
              {c.title}
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ---------- Provider overview ---------- */
function Providers({ ov, base }: { ov: Overview | null; base: string }) {
  const none = ov && ov.providers.every((p) => p.state === "not_connected");
  return (
    <section aria-labelledby="providers-title">
      <div className="mb-3 flex items-center justify-between">
        <h2 id="providers-title" className="text-base font-semibold text-fg">
          Sending providers
        </h2>
        <Link href={`${base}/integrations`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
          Manage
        </Link>
      </div>
      {none && (
        <Alert tone="info" title="No sending provider connected yet" className="mb-3">
          Verify a domain to send campaigns through Amazon SES, or connect a mailbox for personal outreach.
        </Alert>
      )}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {(ov?.providers ?? [null, null, null, null]).map((p, i) =>
          p ? (
            <CardLink key={p.provider} href={`${base}/integrations/${p.provider}`} label="Open connection details">
              <div className={cn("flex h-full flex-col gap-3 rounded-lg border bg-surface p-4 shadow-xs", p.state === "needs_reauth" || p.state === "expired" || p.state === "revoked" || p.state === "error" ? "border-danger-border" : "border-line")}>
                <div className="flex items-start justify-between gap-2">
                  <ProviderLogo provider={p.provider} size={36} />
                  <ProviderStateBadge state={p.state} isSes={p.provider === "ses"} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-fg">{providerName[p.provider]}</p>
                  <p className="truncate text-xs text-fg-subtle">{p.identity ?? p.detail}</p>
                </div>
                <p className="mt-auto flex items-center justify-between text-xs text-fg-muted">
                  <span>
                    <span className="tabular font-semibold text-fg">{fmt(p.sentThisMonth)}</span> sent this month
                  </span>
                  <ArrowRight className="size-3.5 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
                </p>
              </div>
            </CardLink>
          ) : (
            <Skeleton key={i} className="h-[132px] w-full" />
          ),
        )}
      </div>
    </section>
  );
}

/* ---------- Sending metrics ---------- */
function Metrics({ ov, base, loading }: { ov: Overview | null; base: string; loading: boolean }) {
  const { summary } = useOrg();
  // Rates come from the analytics endpoint, which knows which provider reports what.
  const a = useLoad(() => (ov ? api.analytics.overview(summary.id, presetRange(ov.range)) : Promise.resolve(null)), [summary.id, ov?.range]);
  const m = a.data?.metrics;
  const t = ov?.totals;
  const empty = t && t.sent === 0;
  const rangeLabel = ov ? { "7d": "Last 7 days", "30d": "Last 30 days", "90d": "Last 90 days" }[ov.range] : "";
  const rate = (k: "delivered" | "opens" | "clicks" | "bounces", digits = 1) => (!m ? undefined : m[k].value === null ? "Not reported" : ratio(m[k].value!, m[k].basis, digits));
  const prevSent = a.data?.previous.attempted;
  const cards = [
    { key: "sent", label: "Emails attempted", icon: <Send />, value: m ? fmt(m.attempted.value ?? 0) : undefined, d: m && prevSent ? delta(m.attempted.value ?? 0, prevSent) : undefined, href: `${base}/analytics?metric=attempted`, cap: empty ? "No sends yet" : m ? `${fmt(m.accepted.value ?? 0)} accepted · ${rangeLabel}` : rangeLabel },
    { key: "delivered", label: "Delivered", icon: <Inbox />, value: rate("delivered"), d: undefined, href: `${base}/analytics?metric=delivered`, cap: m && !empty ? (m.delivered.value === null ? "Mailbox providers don't report it" : `of ${fmt(m.delivered.basis)} accepted by Amazon SES`) : "—" },
    { key: "opens", label: "Opens", icon: <MailOpen />, value: rate("opens"), d: undefined, href: `${base}/analytics?metric=opens`, cap: m && !empty ? `${fmt(m.opens.value ?? 0)} · approximate` : "—" },
    { key: "clicks", label: "Clicks", icon: <MousePointerClick />, value: rate("clicks"), d: undefined, href: `${base}/analytics?metric=clicks`, cap: m && !empty ? `${fmt(m.clicks.value ?? 0)} recipients` : "—" },
    { key: "bounces", label: "Bounces", icon: <Ban />, value: rate("bounces", 2), d: undefined, invert: true, href: `${base}/deliverability`, cap: m && !empty ? (m.bounces.value === null ? "Mailbox providers don't report it" : `${fmt(m.bounces.value)} · Amazon SES only`) : "—" },
    {
      key: "quota",
      label: "Remaining this month",
      icon: <Wallet />,
      value: ov && fmt(Math.max(0, ov.usage.limit - ov.usage.used)),
      d: undefined,
      href: `${base}/billing`,
      cap: ov ? `of ${fmt(ov.usage.limit)} · resets ${ov.usage.periodEnd}` : "",
    },
  ];
  return (
    <section aria-labelledby="metrics-title">
      <h2 id="metrics-title" className="sr-only">
        Sending metrics
      </h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {cards.map((c) => (
          <CardLink key={c.key} href={c.href} label="View details">
            <MetricCard
              className="h-full"
              label={c.label}
              icon={c.icon}
              value={c.value ?? "—"}
              delta={c.d}
              invertDelta={c.invert}
              caption={c.cap}
              loading={(loading && !ov) || (!!ov && !empty && a.loading && !a.data)}
            />
          </CardLink>
        ))}
      </div>
    </section>
  );
}

/* ---------- Campaign performance ---------- */
const seriesKeys = [
  { key: "delivered", name: "Delivered" },
  { key: "opens", name: "Opens" },
  { key: "clicks", name: "Clicks" },
] as const;

function Performance({ ov, range, setRange, loading, base }: { ov: Overview | null; range: Range; setRange: (r: Range) => void; loading: boolean; base: string }) {
  const empty = ov && ov.totals.sent === 0;
  return (
    <Card padding="none" className="min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle p-5">
        <CardHeader title="Campaign performance" description="Delivered, opened and clicked, by day" />
        <Tabs value={range} onValueChange={(v) => setRange(v as Range)}>
          <TabsList variant="segmented" aria-label="Chart period">
            {ranges.map((r) => (
              <TabsTrigger key={r.value} value={r.value}>
                {r.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      <div className={cn("p-5 transition-opacity", loading && ov && "opacity-50")} aria-busy={loading}>
        {!ov ? (
          <Skeleton className="h-[230px] w-full" />
        ) : empty ? (
          <EmptyState compact icon={<Send />} title="No sending activity yet" description="Your first campaign's results will appear here." />
        ) : (
          <>
            <div className="mb-2 flex justify-end">
              <ChartLegend series={seriesKeys.map((s) => ({ name: s.name, values: [] }))} />
            </div>
            <AreaChart
              title={`Delivered, opened and clicked emails per day, ${ranges.find((r) => r.value === ov.range)?.label}`}
              labels={ov.series.labels}
              series={seriesKeys.map((s) => ({ name: s.name, values: ov.series[s.key] }))}
              height={230}
            />
          </>
        )}
      </div>
      <div className="border-t border-line-subtle">
        <div className="flex items-center justify-between px-5 pb-2 pt-4">
          <h3 className="text-sm font-semibold text-fg">Recent campaigns</h3>
          <Link href={`${base}/campaigns`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
            View all
          </Link>
        </div>
        {!ov ? (
          <div className="space-y-2 px-5 pb-5">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        ) : ov.recentCampaigns.length === 0 ? (
          <EmptyState
            compact
            icon={<Plus />}
            title="No campaigns yet"
            description="Create a campaign once a domain is verified or a mailbox is connected."
            action={
              <Link href={`${base}/campaigns`} className="inline-flex h-8 items-center rounded-md bg-accent px-3 text-sm font-medium text-white">
                Create campaign
              </Link>
            }
          />
        ) : (
          <ul className="pb-2">
            {ov.recentCampaigns.map((c) => (
              <li key={c.id}>
                <Link href={`${base}/campaigns/${c.id}`} className="flex items-center gap-3 px-5 py-2.5 outline-none transition-colors hover:bg-hover focus-visible:bg-hover">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-fg">{c.name}</span>
                    <span className="block truncate text-xs text-fg-subtle">
                      {c.date} · {c.audience}
                    </span>
                  </span>
                  <span className="hidden md:inline-flex">
                    <ProviderBadge provider={c.provider} />
                  </span>
                  <span className="tabular hidden w-20 text-right text-sm text-fg-muted sm:block">{c.sent ? pct(c.opens, c.delivered) : "—"}</span>
                  <CampaignStatusBadge state={c.state} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

/* ---------- Domain health ---------- */
function DomainHealth({ ov, base }: { ov: Overview | null; base: string }) {
  if (!ov) return <Skeleton className="h-56 w-full" />;
  const d = ov.domains;
  const tiles = [
    { label: "Verified", n: d.verified, icon: CheckCircle2, cls: "text-success", q: "verified" },
    { label: "Pending", n: d.pending, icon: Clock, cls: "text-warning", q: "pending" },
    { label: "DNS issues", n: d.issues, icon: AlertTriangle, cls: "text-danger", q: "issues" },
  ];
  return (
    <Card padding="none">
      <div className="flex items-center justify-between px-5 pt-5">
        <h2 className="text-base font-semibold text-fg">Domain health</h2>
        <Link href={`${base}/domains`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
          All domains
        </Link>
      </div>
      {d.items.length === 0 ? (
        <EmptyState
          compact
          icon={<Globe />}
          title="No sending domains"
          description="Add a domain and publish its DNS records to send through Amazon SES."
          action={
            <Link href={`${base}/domains`} className="inline-flex h-8 items-center rounded-md bg-accent px-3 text-sm font-medium text-white">
              Add domain
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2 p-5">
            {tiles.map((t) => (
              <Link
                key={t.label}
                href={`${base}/domains?status=${t.q}`}
                className="rounded-lg border border-line p-3 text-center outline-none transition-colors hover:border-line-strong hover:bg-hover focus-visible:shadow-[var(--ring-focus)]"
              >
                <t.icon className={cn("mx-auto size-4", t.cls)} aria-hidden />
                <p className="tabular mt-1 text-xl font-semibold text-fg">{t.n}</p>
                <p className="text-xs text-fg-subtle">{t.label}</p>
              </Link>
            ))}
          </div>
          <ul className="border-t border-line-subtle">
            {d.items
              .filter((x) => x.state !== "verified")
              .map((x) => (
                <li key={x.id}>
                  <Link href={`${base}/domains/${x.id}`} className="flex items-center gap-3 px-5 py-2.5 hover:bg-hover">
                    {x.state === "failed" ? <ShieldAlert className="size-4 shrink-0 text-danger" aria-hidden /> : <Clock className="size-4 shrink-0 text-warning" aria-hidden />}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-[13px] text-fg">{x.domain}</span>
                      <span className="block truncate text-xs text-fg-subtle">{x.issue ?? "Waiting for DNS records"}</span>
                    </span>
                    <ArrowRight className="size-3.5 text-fg-subtle" aria-hidden />
                  </Link>
                </li>
              ))}
          </ul>
        </>
      )}
    </Card>
  );
}

/* ---------- Usage overview ---------- */
function UsageCard({ ov, base }: { ov: Overview | null; base: string }) {
  if (!ov) return <Skeleton className="h-64 w-full" />;
  const u = ov.usage;
  const max = Math.max(1, ...u.byProvider.map((p) => p.used));
  return (
    <Card padding="none">
      <div className="flex items-center justify-between px-5 pt-5">
        <h2 className="text-base font-semibold text-fg">Usage</h2>
        <Badge tone="accent" className="capitalize">
          {u.plan} plan
        </Badge>
      </div>
      <div className="p-5 pt-3">
        <QuotaMeter
          compact
          label="Emails this month"
          used={u.used}
          limit={u.limit}
          period={`Resets ${u.periodEnd}`}
          action={
            <Link href={`${base}/billing`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
              Billing
            </Link>
          }
        />
      </div>
      <div className="border-t border-line-subtle p-5">
        <p className="mb-3 text-xs font-medium text-fg-subtle">By provider, this month</p>
        {u.byProvider.length === 0 ? (
          <p className="text-sm text-fg-muted">No usage yet.</p>
        ) : (
          <ul className="space-y-2.5">
            {u.byProvider.map((p) => (
              <li key={p.provider} className="flex items-center gap-3 text-sm">
                <ProviderLogo provider={p.provider} size={22} />
                <span className="w-24 shrink-0 truncate text-fg-muted">{providerName[p.provider]}</span>
                <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                  <span className="block h-full rounded-full bg-accent" style={{ width: `${(p.used / max) * 100}%` }} />
                </span>
                <span className="tabular w-16 text-right font-medium text-fg">{fmt(p.used)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs text-fg-subtle">Mailbox providers also apply their own limits, which Mailer can&apos;t see in advance.</p>
      </div>
    </Card>
  );
}

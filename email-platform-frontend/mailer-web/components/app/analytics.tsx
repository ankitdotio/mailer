"use client";

import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, BarChart3, ExternalLink, History, MousePointerClick, Send } from "lucide-react";
import {
  Alert,
  AreaChart,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  Drawer,
  EmptyState,
  ErrorState,
  Pagination,
  ProviderLogo,
  SearchInput,
  Select,
  Skeleton,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  cn,
  useToast,
  type Column,
} from "@mailer/ui";
import {
  api,
  ApiError,
  type AnalyticsQuery,
  type AnalyticsSource,
  type CampaignPerformanceRow,
  type CampaignReport,
  type EventType,
  type MessageEvent,
  type MetricKey,
  type ProviderBreakdownRow,
  type ProviderKey,
  type RecipientActivity,
  type RecipientStatus,
  type ReportSection,
  type SeriesKey,
  type TimelineSeries,
} from "@/lib/api";
import { useOrg } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { addDays, bounceTypeHelp, eventInfo, fmtDateTime, fmtN, ratio, recipientStatusInfo, todayInTz, unsubscribeMethodInfo } from "@/lib/analytics";
import { PageTitle } from "./shell";
import { DemoDataBadge, providerName } from "./common";
import { BackLink, Loader, SubNav, asApiError, useBase, usePathSegment } from "./kit";
import { CapabilityTable, DataThrough, DeliveryBreakdownCard, ExportMenu, MetricTile, RangeControl, rangeLabel, useDebounced, useRange } from "./analytics-kit";

const PROVIDERS: ProviderKey[] = ["ses", "gmail", "microsoft", "zoho"];

export function AnalyticsNav({ active }: { active: "overview" | "events" | ProviderKey }) {
  const base = useBase();
  return (
    <SubNav
      items={[
        { href: `${base}/analytics`, label: "Overview", active: active === "overview" },
        { href: `${base}/analytics/events`, label: "Events and tracking", active: active === "events" },
        ...PROVIDERS.map((p) => ({ href: `${base}/analytics/providers/${p}`, label: providerName[p], active: active === p })),
      ]}
    />
  );
}

/* ================================================================== */
/* Overview                                                            */
/* ================================================================== */

const chartMetrics: { key: SeriesKey; label: string; m: MetricKey }[] = [
  { key: "attempted", label: "Attempted", m: "attempted" },
  { key: "accepted", label: "Accepted", m: "accepted" },
  { key: "delivered", label: "Delivered", m: "delivered" },
  { key: "opens", label: "Opens", m: "opens" },
  { key: "clicks", label: "Clicks", m: "clicks" },
  { key: "bounces", label: "Bounces", m: "bounces" },
  { key: "complaints", label: "Complaints", m: "complaints" },
  { key: "unsubscribes", label: "Unsubscribes", m: "unsubscribes" },
  { key: "failed", label: "Failed", m: "failed" },
];
/** Dashboard links use ?metric=sent|delivered|opens|clicks|bounces. */
const metricAlias: Record<string, SeriesKey> = { sent: "attempted" };

const NotReported = () => <span className="text-xs text-fg-subtle">Not reported</span>;

export function AnalyticsPage() {
  const { summary } = useOrg();
  const base = useBase();
  const router = useRouter();
  const params = useSearchParams();
  const raw = params.get("metric") ?? "attempted";
  const metric = (metricAlias[raw] ?? (chartMetrics.some((m) => m.key === raw) ? raw : "attempted")) as SeriesKey;
  const [range, setRange] = useRange("30d");
  const [provider, setProvider] = React.useState<ProviderKey | "">("");
  const [source, setSource] = React.useState<string>("all");
  const query: AnalyticsQuery = React.useMemo(
    () => ({ from: range.from, to: range.to, provider: provider || undefined, ...(source.startsWith("cmp:") ? { campaignId: source.slice(4) } : { source: source as AnalyticsSource }) }),
    [range.from, range.to, provider, source],
  );
  const r = useLoad(() => api.analytics.overview(summary.id, query), [summary.id, query]);
  const sent = useLoad(() => api.campaigns.list(summary.id, { sort: "date", dir: "desc", page: 1, pageSize: 100 }), [summary.id]);
  const campaignOptions = (sent.data?.items ?? []).filter((c) => c.stats || c.state === "failed");
  const filtered = !!provider || source !== "all";

  return (
    <>
      <PageTitle
        title="Analytics"
        description="Sending, delivery and engagement across every provider, with what each provider can and can't report."
        badge={<DemoDataBadge />}
        actions={<ExportMenu run={async (format) => ({ blob: await api.analytics.export(summary.id, query, format), filename: `mailer-analytics-${query.from}-to-${query.to}.${format}` })} />}
      />
      <AnalyticsNav active="overview" />
      <div className="mb-5 flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
        <RangeControl value={range} onChange={setRange} />
        <div className="flex flex-wrap gap-2">
          <div className="w-44 max-w-full"><Select aria-label="Filter by provider" size="sm" value={provider || "all"} onValueChange={(v) => setProvider(v === "all" ? "" : (v as ProviderKey))} options={[{ value: "all", label: "All providers" }, ...PROVIDERS.map((p) => ({ value: p, label: providerName[p] }))]} /></div>
          <div className="w-56 max-w-full"><Select
            aria-label="Filter by campaign"
            size="sm"
            value={source}
            onValueChange={setSource}
            options={[{ value: "all", label: "All sending" }, { value: "campaigns", label: "All campaigns" }, { value: "api", label: "API only" }, ...campaignOptions.map((c) => ({ value: `cmp:${c.id}`, label: c.name }))]}
          /></div>
          {filtered && (
            <Button variant="ghost" size="sm" onClick={() => { setProvider(""); setSource("all"); }}>
              Clear filters
            </Button>
          )}
        </div>
      </div>
      <Loader r={r} what="analytics" skeleton={<OverviewSkeleton />}>
        {(ov) => {
          const empty = ov.metrics.attempted.value === 0;
          const m = ov.metrics;
          const chosen = chartMetrics.find((c) => c.key === metric)!;
          const chartUnavailable = m[chosen.m].value === null;
          return (
            <div className={cn("space-y-6", r.loading && "opacity-60 transition-opacity")}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-fg-muted">{rangeLabel(ov.query)}{filtered ? " · filtered" : ""}</p>
                <DataThrough at={ov.dataThrough} />
              </div>
              {empty ? (
                <Card padding="none">
                  <EmptyState
                    icon={<Send />}
                    title={filtered ? "Nothing matches these filters" : "No sending in this period"}
                    description={filtered ? "Try another provider, campaign or date range." : "Figures appear once messages are sent through Amazon SES or a connected mailbox."}
                    action={filtered ? <Button variant="secondary" size="sm" onClick={() => { setProvider(""); setSource("all"); }}>Clear filters</Button> : <Button size="sm" onClick={() => router.push(`${base}/campaigns`)}>Go to campaigns</Button>}
                  />
                </Card>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
                    <MetricTile m={m.attempted} prev={ov.previous.attempted} />
                    <MetricTile m={m.accepted} rateOf="basis" />
                    <MetricTile m={m.delivered} rateOf="basis" />
                    <MetricTile m={m.failed} rateOf="basis" invert />
                    <MetricTile m={m.bounces} rateOf="basis" invert />
                    <MetricTile m={m.opens} rateOf="basis" />
                    <MetricTile m={m.clicks} rateOf="basis" />
                    <MetricTile m={m.unsubscribes} rateOf="basis" invert />
                    <MetricTile m={m.complaints} rateOf="basis" invert />
                  </div>
                  <p className="text-xs text-fg-subtle">Opens are approximate and don&apos;t prove a person read the email. Rates for opens, clicks and unsubscribes use delivered messages where the provider reports delivery, and accepted messages otherwise.</p>

                  <Card>
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <h2 className="text-base font-semibold text-fg">Daily trend</h2>
                      <Select aria-label="Chart metric" size="sm" value={metric} onValueChange={(v) => router.replace(`${base}/analytics?metric=${v}`)} options={chartMetrics.map((c) => ({ value: c.key, label: c.label }))} />
                    </div>
                    {chartUnavailable ? (
                      <EmptyState compact icon={<BarChart3 />} title={`${chosen.label} isn't reported for this selection`} description="The providers in this selection don't report it. Choose Amazon SES or another metric." />
                    ) : (
                      <>
                        <AreaChart title={`${chosen.label} per day`} labels={ov.series.labels} series={[{ name: chosen.label, values: ov.series.values[metric] }]} height={260} />
                        {(chosen.m === "delivered" || chosen.m === "bounces" || chosen.m === "complaints") && m[chosen.m].availability === "partial" && <p className="mt-2 text-xs text-warning-fg">Amazon SES messages only. Mailbox providers don&apos;t report this.</p>}
                      </>
                    )}
                  </Card>

                  <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                    <DeliveryBreakdownCard d={ov.delivery} />
                    <ProviderTable rows={ov.byProvider} />
                  </div>

                  <CampaignTable rows={ov.campaigns} base={base} />
                </>
              )}
              <Card>
                <CardHeader title="What each provider reports" description="Providers expose different data. Mailer shows a figure only where a source exists, and says “Not reported” otherwise." />
                <div className="mt-4">
                  <CapabilityTable caps={ov.capabilities} />
                </div>
              </Card>
            </div>
          );
        }}
      </Loader>
    </>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
        {Array.from({ length: 9 }, (_, i) => (
          <Skeleton key={i} className="h-28" />
        ))}
      </div>
      <Skeleton className="h-80" />
    </div>
  );
}

function ProviderTable({ rows }: { rows: ProviderBreakdownRow[] }) {
  const n = (v: number | null) => (v === null ? <NotReported /> : fmtN(v));
  const cols: Column<ProviderBreakdownRow>[] = [
    { id: "p", header: "Provider", cell: (r) => <span className="flex items-center gap-2 whitespace-nowrap"><ProviderLogo provider={r.provider} size={20} />{providerName[r.provider]}</span> },
    { id: "a", header: "Attempted", align: "right", cell: (r) => <span className="tabular">{fmtN(r.attempted)}</span> },
    { id: "ac", header: "Accepted", align: "right", cell: (r) => <span className="tabular">{fmtN(r.accepted)}</span> },
    { id: "d", header: "Delivered", align: "right", cell: (r) => <span className="tabular">{n(r.delivered)}</span>, hideBelow: "sm" },
    { id: "b", header: "Bounces", align: "right", cell: (r) => <span className="tabular">{n(r.bounces)}</span>, hideBelow: "md" },
    { id: "f", header: "Failed", align: "right", cell: (r) => <span className={cn("tabular", r.failed && "text-danger-fg")}>{fmtN(r.failed)}</span>, hideBelow: "md" },
    { id: "o", header: "Opens", align: "right", cell: (r) => <span className="tabular">{fmtN(r.opens)}</span>, hideBelow: "lg" },
    { id: "c", header: "Clicks", align: "right", cell: (r) => <span className="tabular">{fmtN(r.clicks)}</span>, hideBelow: "lg" },
  ];
  return (
    <Card padding="none">
      <div className="p-5 pb-3">
        <h2 className="text-base font-semibold text-fg">By provider</h2>
      </div>
      <DataTable columns={cols} rows={rows} rowId={(r) => r.provider} density="compact" caption="Sending by provider" />
    </Card>
  );
}

function CampaignTable({ rows, base }: { rows: CampaignPerformanceRow[]; base: string }) {
  const router = useRouter();
  const n = (v: number | null) => (v === null ? <NotReported /> : fmtN(v));
  const cols: Column<CampaignPerformanceRow>[] = [
    {
      id: "name",
      header: "Campaign",
      cell: (c) => (
        <div className="min-w-0">
          <Link href={`${base}/campaigns/${c.id}/report`} className="font-medium text-fg hover:underline" onClick={(e) => e.stopPropagation()}>
            {c.name}
          </Link>
          <p className="text-xs text-fg-muted">
            {providerName[c.provider]} · {c.type === "broadcast" ? "Broadcast" : "Outreach"} · {c.state}
          </p>
        </div>
      ),
      sortValue: (c) => c.name,
    },
    { id: "a", header: "Attempted", align: "right", cell: (c) => <span className="tabular">{fmtN(c.attempted)}</span>, sortValue: (c) => c.attempted },
    { id: "d", header: "Delivered", align: "right", cell: (c) => <span className="tabular">{n(c.delivered)}</span>, hideBelow: "md" },
    { id: "o", header: "Opens", align: "right", cell: (c) => <span className="tabular">{ratio(c.opens, c.delivered ?? c.accepted)}</span>, sortValue: (c) => c.opens / Math.max(1, c.delivered ?? c.accepted), hideBelow: "sm" },
    { id: "c", header: "Clicks", align: "right", cell: (c) => <span className="tabular">{ratio(c.clicks, c.delivered ?? c.accepted)}</span>, sortValue: (c) => c.clicks / Math.max(1, c.delivered ?? c.accepted), hideBelow: "sm" },
    { id: "b", header: "Bounces", align: "right", cell: (c) => <span className="tabular">{c.bounces === null ? <NotReported /> : ratio(c.bounces, c.accepted, 2)}</span>, hideBelow: "lg" },
    { id: "f", header: "Failed", align: "right", cell: (c) => <span className={cn("tabular", c.failed && "text-danger-fg")}>{fmtN(c.failed)}</span>, hideBelow: "lg" },
  ];
  return (
    <Card padding="none">
      <div className="p-5 pb-3">
        <h2 className="text-base font-semibold text-fg">Campaigns in this period</h2>
        <p className="mt-0.5 text-sm text-fg-muted">Lifetime figures for each campaign with activity in the range. Open a campaign for its full report.</p>
      </div>
      <DataTable columns={cols} rows={rows} rowId={(c) => c.id} density="compact" onRowClick={(c) => router.push(`${base}/campaigns/${c.id}/report`)} empty={<EmptyState compact icon={<Send />} title="No campaign activity" description="Only API sends match this selection." />} caption="Campaign performance" />
    </Card>
  );
}

/** Headline figures on the campaign page, from the same endpoint as the full report so the two always agree. */
export function ReportGlance({ campaignId }: { campaignId: string }) {
  const { summary } = useOrg();
  const base = useBase();
  const r = useLoad(() => api.analytics.campaignReport(summary.id, campaignId), [summary.id, campaignId]);
  if (r.loading && !r.data) return <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div>;
  if (r.error && !r.data) return <Alert tone="warning" title="Couldn't load this campaign's figures" className="mb-6" actions={<Button size="sm" variant="secondary" onClick={r.reload}>Try again</Button>}>{r.error.message}</Alert>;
  const m = r.data!.metrics;
  return (
    <div className="mb-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <MetricTile m={m.attempted} />
        <MetricTile m={m.accepted} rateOf="basis" />
        <MetricTile m={m.delivered} rateOf="basis" />
        <MetricTile m={m.opens} rateOf="basis" />
        <MetricTile m={m.clicks} rateOf="basis" />
        <MetricTile m={m.bounces} rateOf="basis" invert />
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-fg-subtle">Opens are approximate and don&apos;t prove a person read the email.</p>
        <Link href={`${base}/campaigns/${campaignId}/report`} className="inline-flex items-center gap-1 text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
          <BarChart3 className="size-4" aria-hidden />
          Full report
        </Link>
      </div>
    </div>
  );
}

/* ================================================================== */
/* Campaign report                                                     */
/* ================================================================== */

const sections: { value: ReportSection; label: string }[] = [
  { value: "summary", label: "Summary" },
  { value: "links", label: "Link clicks" },
  { value: "recipients", label: "Recipient activity" },
  { value: "bounces", label: "Bounces" },
  { value: "unsubscribes", label: "Unsubscribes" },
  { value: "complaints", label: "Complaints" },
];

export function CampaignReportPage() {
  const { summary } = useOrg();
  const base = useBase();
  const id = usePathSegment(3);
  const r = useLoad(() => api.campaigns.get(summary.id, id).then(async (c) => ({ c, report: await api.analytics.campaignReport(summary.id, id).catch((e: unknown) => asApiError(e)) })), [summary.id, id]);
  return (
    <>
      <BackLink href={`${base}/campaigns/${id}`} label="Campaign" />
      <Loader r={r} what="this report" skeleton={<OverviewSkeleton />}>
        {({ c, report }) =>
          report instanceof ApiError ? (
            <>
              <PageTitle title={`${c.name} · report`} badge={<DemoDataBadge />} />
              <Card padding="none">
                {report.code === "validation" ? (
                  <EmptyState icon={<BarChart3 />} title="No report yet" description={report.message} action={<Link href={`${base}/campaigns/${c.id}${c.state === "draft" ? "/edit" : ""}`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">{c.state === "draft" ? "Continue editing" : "Open campaign"}</Link>} />
                ) : (
                  <ErrorState title="Couldn't load this report" description={report.message} onRetry={r.reload} />
                )}
              </Card>
            </>
          ) : (
            <Report key={report.campaign.id} report={report} base={base} orgId={summary.id} />
          )
        }
      </Loader>
    </>
  );
}

function Report({ report, base, orgId }: { report: CampaignReport; base: string; orgId: string }) {
  const c = report.campaign;
  const m = report.metrics;
  const [tab, setTab] = React.useState("summary");
  const [recFilter, setRecFilter] = React.useState<{ status?: RecipientStatus; activity?: "opened" | "clicked" | "unsubscribed" | "complained" | "no_activity" }>({});
  const mailbox = c.provider !== "ses";
  const showRecipients = (f: typeof recFilter) => {
    setRecFilter(f);
    setTab("recipients");
  };
  return (
    <>
      <PageTitle
        title={c.name}
        description={`“${c.subject}” · ${c.sender ? `${c.sender.fromName} <${c.sender.fromEmail}>` : ""}`}
        badge={<DemoDataBadge />}
        actions={<ExportMenu sections={sections} run={async (format, section) => ({ blob: await api.analytics.exportCampaign(orgId, c.id, (section ?? "summary") as ReportSection, format), filename: `${c.id}-${section ?? "summary"}.${format}` })} />}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-fg-muted">
        <Badge tone={c.state === "failed" ? "danger" : c.state === "paused" ? "warning" : c.state === "sending" ? "info" : "neutral"}>{c.state[0]!.toUpperCase() + c.state.slice(1)}</Badge>
        <span className="inline-flex items-center gap-1.5"><ProviderLogo provider={c.provider} size={18} />{providerName[c.provider]}</span>
        <span>· {c.type === "broadcast" ? "Broadcast" : "Outreach"}</span>
        {c.sentAt && <span>· Started {fmtDateTime(c.sentAt)} IST</span>}
        {c.recipientCount !== null && <span>· {fmtN(c.recipientCount)} recipients</span>}
      </div>
      {c.failure && <Alert tone="danger" title="This campaign failed" className="mb-4">{c.failure.reason}</Alert>}
      {c.pausedReason && <Alert tone="warning" title="Paused" className="mb-4">{c.pausedReason}</Alert>}
      {mailbox && (
        <Alert tone="info" title={`${providerName[c.provider]} doesn't report delivery`} className="mb-4">
          This campaign went through a connected mailbox. {providerName[c.provider]} confirms it accepted each message, but doesn&apos;t report delivery, bounces or complaints, so those show as “Not reported”. Bounce notices arrive in the mailbox itself.
        </Alert>
      )}
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList aria-label="Analytics sections" className="mb-5 max-w-full overflow-x-auto">
          <TabsTrigger value="summary">Summary</TabsTrigger>
          <TabsTrigger value="links">Links</TabsTrigger>
          <TabsTrigger value="recipients">Recipients</TabsTrigger>
          <TabsTrigger value="delivery">Delivery and bounces</TabsTrigger>
          <TabsTrigger value="feedback">Unsubscribes and complaints</TabsTrigger>
        </TabsList>
        <TabsContent value="summary" className="space-y-6">
          <DataThrough at={report.dataThrough} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
            <MetricTile m={m.attempted} />
            <MetricTile m={m.accepted} rateOf="basis" />
            <MetricTile m={m.delivered} rateOf="basis" />
            <MetricTile m={m.failed} rateOf="basis" />
            <MetricTile m={m.bounces} rateOf="basis" />
            <MetricTile m={m.opens} rateOf="basis" />
            <MetricTile m={m.clicks} rateOf="basis" />
            <MetricTile m={m.unsubscribes} rateOf="basis" />
            <MetricTile m={m.complaints} rateOf="basis" />
          </div>
          {!report.tracking.openTracking && <Alert tone="info" title="Open tracking was off for this campaign">Opens weren&apos;t measured.</Alert>}
          {report.delivery.accepted === 0 ? (
            <Card padding="none">
              <EmptyState compact icon={<BarChart3 />} title="No activity to chart" description={`${providerName[c.provider]} didn't accept any messages for this campaign, so there are no deliveries, opens or clicks.`} />
            </Card>
          ) : (
            <>
              <Timeline title="First 72 hours" series={report.hourly} mailbox={mailbox} />
              <Timeline title="Daily" series={report.daily} mailbox={mailbox} />
            </>
          )}
        </TabsContent>
        <TabsContent value="links">
          <LinksCard report={report} />
        </TabsContent>
        <TabsContent value="recipients">
          <Recipients orgId={orgId} campaignId={c.id} base={base} initial={recFilter} mailbox={mailbox} key={JSON.stringify(recFilter)} />
        </TabsContent>
        <TabsContent value="delivery" className="space-y-6">
          <DeliveryBreakdownCard d={report.delivery} title="Delivery report" />
          <BounceCard report={report} onShow={() => showRecipients({ status: "bounced" })} />
          {report.failures.count > 0 && (
            <Card>
              <CardHeader title="Failed sends" description="Refused by the provider before acceptance. These aren't retried automatically." />
              <ul className="mt-3 divide-y divide-line-subtle">
                {report.failures.reasons.map((f) => (
                  <li key={f.code} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span><code className="font-mono text-xs text-fg">{f.code}</code> <span className="text-fg-muted">· {f.message}</span></span>
                    <span className="tabular text-fg">{fmtN(f.count)}</span>
                  </li>
                ))}
              </ul>
              <Button variant="ghost" size="sm" className="mt-2" onClick={() => showRecipients({ status: "failed" })}>Show failed recipients</Button>
            </Card>
          )}
        </TabsContent>
        <TabsContent value="feedback" className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Unsubscribes" description="Mailer handles every unsubscribe, so these are reported for all providers. Unsubscribed contacts are suppressed and their consent recorded as withdrawn." />
            <p className="tabular mt-3 text-2xl font-semibold text-fg">{fmtN(report.unsubscribes.count)}</p>
            <ul className="mt-3 space-y-1.5 text-sm">
              {report.unsubscribes.methods.map((x) => (
                <li key={x.method} className="flex justify-between gap-3"><span className="text-fg-muted">{unsubscribeMethodInfo[x.method]}</span><span className="tabular text-fg">{fmtN(x.count)}</span></li>
              ))}
              {!report.unsubscribes.methods.length && <li className="text-fg-muted">Nobody unsubscribed.</li>}
            </ul>
            {report.unsubscribes.count > 0 && <Button variant="ghost" size="sm" className="mt-2" onClick={() => showRecipients({ activity: "unsubscribed" })}>Show who unsubscribed</Button>}
          </Card>
          <Card>
            <CardHeader title="Complaints" description="Recipients who marked the email as spam, where their mailbox provider tells Amazon SES." />
            {report.complaints ? (
              <>
                <p className="tabular mt-3 text-2xl font-semibold text-fg">{fmtN(report.complaints.count)}</p>
                <p className="mt-1 text-sm text-fg-muted">{m.complaints.value !== null && m.complaints.basis ? `${ratio(report.complaints.count, m.complaints.basis, 3)} of delivered` : ""}</p>
                <p className="mt-3 text-xs text-fg-subtle">Gmail doesn&apos;t report individual complaints, so Gmail recipients who mark email as spam aren&apos;t counted here. See Gmail&apos;s spam rate under Analytics › Gmail (Google Postmaster Tools).</p>
                {report.complaints.count > 0 && <Button variant="ghost" size="sm" className="mt-2" onClick={() => showRecipients({ activity: "complained" })}>Show complaints</Button>}
              </>
            ) : (
              <p className="mt-3 text-sm text-fg-muted">Not reported. {providerName[c.provider]} doesn&apos;t tell senders when recipients mark email as spam.</p>
            )}
          </Card>
        </TabsContent>
      </Tabs>
    </>
  );
}

function Timeline({ title, series, mailbox }: { title: string; series: TimelineSeries; mailbox: boolean }) {
  const [show, setShow] = React.useState<"delivery" | "engagement">("engagement");
  if (series.labels.length < 2) return null;
  const lines =
    show === "engagement"
      ? [
          { name: "Opens", values: series.opens },
          { name: "Clicks", values: series.clicks },
          { name: "Unsubscribes", values: series.unsubscribes },
        ]
      : [
          { name: "Accepted", values: series.accepted },
          ...(mailbox ? [] : [{ name: "Delivered", values: series.delivered }, { name: "Bounces", values: series.bounces }]),
        ];
  return (
    <Card>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-fg">{title}</h2>
        <Tabs value={show} onValueChange={(v) => setShow(v as typeof show)}>
          <TabsList variant="segmented" aria-label={`${title} metrics`}>
            <TabsTrigger value="engagement">Opens and clicks</TabsTrigger>
            <TabsTrigger value="delivery">Delivery</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>
      <AreaChart title={`${title}: ${show}`} labels={series.labels} series={lines} height={220} area={false} />
      {show === "delivery" && mailbox && <p className="mt-2 text-xs text-fg-subtle">Only acceptance is shown: this provider doesn&apos;t report delivery or bounces.</p>}
    </Card>
  );
}

function LinksCard({ report }: { report: CampaignReport }) {
  const totalUnique = report.metrics.clicks.value ?? 0;
  if (!report.links.length)
    return (
      <Card padding="none">
        <EmptyState compact icon={<MousePointerClick />} title="No tracked links" description="This email has no links Mailer could track (unsubscribe and mailto links aren't counted)." />
      </Card>
    );
  const cols: Column<CampaignReport["links"][number]>[] = [
    { id: "pos", header: "#", width: "3rem", cell: (l) => <span className="tabular text-fg-muted">{l.position}</span>, sortValue: (l) => l.position },
    {
      id: "link",
      header: "Link",
      cell: (l) => (
        <div className="min-w-0 max-w-[28rem]">
          <p className="truncate font-medium text-fg">{l.text}</p>
          <p className="truncate font-mono text-xs text-fg-muted">{l.url}</p>
        </div>
      ),
    },
    { id: "u", header: "Unique clicks", align: "right", cell: (l) => <span className="tabular">{fmtN(l.uniqueClicks)}</span>, sortValue: (l) => l.uniqueClicks },
    { id: "t", header: "Total clicks", align: "right", cell: (l) => <span className="tabular">{fmtN(l.totalClicks)}</span>, sortValue: (l) => l.totalClicks, hideBelow: "sm" },
    { id: "s", header: "Share of clickers", align: "right", cell: (l) => <span className="tabular">{ratio(l.uniqueClicks, totalUnique)}</span>, hideBelow: "md" },
  ];
  return (
    <Card padding="none">
      <div className="p-5 pb-3">
        <h2 className="text-base font-semibold text-fg">Link clicks</h2>
        <p className="mt-0.5 text-sm text-fg-muted">{fmtN(totalUnique)} unique clickers. One person can click several links, so shares can add up to more than 100%. Security scanners sometimes follow links automatically.</p>
      </div>
      <DataTable columns={cols} rows={report.links} rowId={(l) => `${l.position}`} density="compact" caption="Clicks per link" />
    </Card>
  );
}

function BounceCard({ report, onShow }: { report: CampaignReport; onShow: () => void }) {
  if (!report.bounces)
    return (
      <Card>
        <CardHeader title="Bounce report" />
        <p className="mt-3 text-sm text-fg-muted">Not reported. {providerName[report.campaign.provider]} doesn&apos;t tell Mailer when a message bounces; bounce notices land in the connected mailbox, which Mailer can&apos;t read with send-only access.</p>
      </Card>
    );
  const b = report.bounces;
  return (
    <Card>
      <CardHeader title="Bounce report" description="From Amazon SES bounce events. Hard bounces are suppressed automatically; soft bounces aren't." actions={b.hard + b.soft > 0 ? <Button variant="ghost" size="sm" onClick={onShow}>Show bounced recipients</Button> : undefined} />
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-line p-3"><p className="text-sm text-fg-muted">Hard (permanent)</p><p className="tabular text-xl font-semibold text-fg">{fmtN(b.hard)}</p></div>
        <div className="rounded-lg border border-line p-3"><p className="text-sm text-fg-muted">Soft (transient, no longer retried)</p><p className="tabular text-xl font-semibold text-fg">{fmtN(b.soft)}</p></div>
      </div>
      {b.types.length > 0 && (
        <table className="mt-4 w-full text-sm">
          <caption className="sr-only">Bounces by type</caption>
          <thead>
            <tr className="border-b border-line text-left text-xs text-fg-muted"><th className="py-2 font-medium">Type (from Amazon SES)</th><th className="py-2 font-medium">Meaning</th><th className="py-2 text-right font-medium">Count</th></tr>
          </thead>
          <tbody>
            {b.types.map((t) => (
              <tr key={`${t.type}/${t.subType}`} className="border-b border-line-subtle last:border-0">
                <td className="whitespace-nowrap py-2 pr-3 font-mono text-xs text-fg">{t.type}/{t.subType}</td>
                <td className="py-2 pr-3 text-fg-muted">{bounceTypeHelp[`${t.type}/${t.subType}`] ?? "—"}</td>
                <td className="tabular py-2 text-right text-fg">{fmtN(t.count)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}

function Recipients({ orgId, campaignId, base, initial, mailbox }: { orgId: string; campaignId: string; base: string; initial: { status?: RecipientStatus; activity?: "opened" | "clicked" | "unsubscribed" | "complained" | "no_activity" }; mailbox: boolean }) {
  const [q, setQ] = React.useState("");
  const dq = useDebounced(q);
  const [status, setStatus] = React.useState<RecipientStatus | "">(initial.status ?? "");
  const [activity, setActivity] = React.useState<string>(initial.activity ?? "");
  const [page, setPage] = React.useState(1);
  const [open, setOpen] = React.useState<RecipientActivity | null>(null);
  useOnChange([dq, status, activity], () => setPage(1));
  const r = useLoad(() => api.analytics.campaignRecipients(orgId, campaignId, { q: dq || undefined, status: status || undefined, activity: (activity || undefined) as never, page, pageSize: 25 }), [orgId, campaignId, dq, status, activity, page]);
  const statuses: RecipientStatus[] = mailbox ? ["not_reported", "failed"] : ["delivered", "bounced", "deferred", "awaiting", "failed"];
  const cols: Column<RecipientActivity>[] = [
    { id: "email", header: "Recipient", cell: (x) => <div className="min-w-0"><p className="truncate font-medium text-fg">{x.email}</p>{x.name && <p className="truncate text-xs text-fg-muted">{x.name}</p>}</div> },
    { id: "status", header: "Delivery", cell: (x) => <Badge size="sm" tone={recipientStatusInfo[x.status].tone}>{recipientStatusInfo[x.status].label}</Badge> },
    { id: "o", header: "Opens", align: "right", cell: (x) => <span className="tabular">{x.opens || "—"}</span>, hideBelow: "sm" },
    { id: "c", header: "Clicks", align: "right", cell: (x) => <span className="tabular">{x.clicks || "—"}</span>, hideBelow: "sm" },
    { id: "f", header: "Feedback", cell: (x) => (x.complained ? <Badge size="sm" tone="danger">Complaint</Badge> : x.unsubscribed ? <Badge size="sm" tone="warning">Unsubscribed</Badge> : <span className="text-fg-subtle">—</span>), hideBelow: "md" },
    { id: "last", header: "Last event", cell: (x) => <span className="whitespace-nowrap text-xs text-fg-muted">{eventInfo[x.lastEvent].label} · {fmtDateTime(x.lastEventAt)}</span>, hideBelow: "lg" },
  ];
  return (
    <Card padding="none">
      <div className="flex flex-col gap-3 p-5 pb-3 lg:flex-row lg:items-center lg:justify-between">
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} placeholder="Search email or name" aria-label="Search recipients" className="lg:max-w-xs" />
        <div className="flex flex-wrap gap-2">
          <Select aria-label="Filter by delivery status" size="sm" value={status || "all"} onValueChange={(v) => setStatus(v === "all" ? "" : (v as RecipientStatus))} options={[{ value: "all", label: "Any delivery status" }, ...statuses.map((s) => ({ value: s, label: recipientStatusInfo[s].label }))]} />
          <Select aria-label="Filter by activity" size="sm" value={activity || "all"} onValueChange={(v) => setActivity(v === "all" ? "" : v)} options={[{ value: "all", label: "Any activity" }, { value: "opened", label: "Opened" }, { value: "clicked", label: "Clicked" }, { value: "unsubscribed", label: "Unsubscribed" }, ...(mailbox ? [] : [{ value: "complained", label: "Complained" }]), { value: "no_activity", label: "No activity" }]} />
        </div>
      </div>
      {r.error && !r.data ? (
        <ErrorState title="Couldn't load recipients" description={r.error.message} onRetry={r.reload} />
      ) : (
        <>
          <DataTable columns={cols} rows={r.data?.items ?? []} loading={!r.data} rowId={(x) => x.email} density="compact" onRowClick={setOpen} empty={<EmptyState compact icon={<History />} title="No recipients match" description="Change the search or filters." />} caption="Recipient activity" />
          {r.data && r.data.total > 0 && (
            <div className="border-t border-line p-3">
              <Pagination page={r.data.page} pageCount={Math.ceil(r.data.total / r.data.pageSize)} onPageChange={setPage} totalItems={r.data.total} pageSize={r.data.pageSize} />
            </div>
          )}
        </>
      )}
      <RecipientDrawer orgId={orgId} campaignId={campaignId} base={base} row={open} onClose={() => setOpen(null)} />
    </Card>
  );
}

function RecipientDrawer({ orgId, campaignId, base, row, onClose }: { orgId: string; campaignId: string; base: string; row: RecipientActivity | null; onClose: () => void }) {
  const r = useLoad(() => (row ? api.analytics.recipientEvents(orgId, campaignId, row.email) : Promise.resolve([])), [orgId, campaignId, row?.email]);
  return (
    <Drawer open={!!row} onOpenChange={(o) => !o && onClose()} title={row?.email ?? ""} description={row?.name ?? undefined}>
      {row && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Badge tone={recipientStatusInfo[row.status].tone}>{recipientStatusInfo[row.status].label}</Badge>
            {row.unsubscribed && <Badge tone="warning">Unsubscribed</Badge>}
            {row.complained && <Badge tone="danger">Complaint</Badge>}
          </div>
          {row.detail && <p className="rounded-md bg-subtle p-2 font-mono text-xs text-fg-muted">{row.detail}</p>}
          {row.contactId ? (
            <Link href={`${base}/contacts/${row.contactId}`} className="inline-flex items-center gap-1 text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Open contact <ExternalLink className="size-3.5" /></Link>
          ) : (
            <p className="text-xs text-fg-subtle">Demo sample recipient: not one of the demo contacts.</p>
          )}
          <h3 className="text-sm font-semibold text-fg">Events</h3>
          {!r.data ? <Skeleton className="h-40" /> : r.error ? <p className="text-sm text-danger-fg">{r.error.message}</p> : <EventList events={r.data} />}
        </div>
      )}
    </Drawer>
  );
}

function EventList({ events }: { events: MessageEvent[] }) {
  return (
    <ol className="relative space-y-4 border-l border-line pl-4">
      {events.map((e) => (
        <li key={e.id} className="relative">
          <span className={cn("absolute -left-[21px] top-1.5 size-2.5 rounded-full ring-2 ring-raised", { neutral: "bg-fg-subtle", success: "bg-success", warning: "bg-warning", danger: "bg-danger", info: "bg-accent" }[eventInfo[e.type].tone])} aria-hidden />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-fg">{eventInfo[e.type].label}</span>
            <span className="text-xs text-fg-subtle">{fmtDateTime(e.at)}</span>
            <Badge size="sm" tone="neutral">{e.observedBy === "provider" ? `From ${providerName[e.provider]}` : "Measured by Mailer"}</Badge>
          </div>
          <p className="mt-0.5 text-sm text-fg-muted">{e.detail}</p>
          {e.data && (
            <dl className="mt-1 space-y-0.5">
              {Object.entries(e.data).map(([k, v]) => (
                <div key={k} className="flex gap-2 text-xs"><dt className="text-fg-subtle">{k}</dt><dd className="min-w-0 break-all font-mono text-fg-muted">{v}</dd></div>
              ))}
            </dl>
          )}
        </li>
      ))}
    </ol>
  );
}

/* ================================================================== */
/* Events and tracking                                                 */
/* ================================================================== */

const eventTypes: EventType[] = ["accepted", "delivered", "deferred", "bounced", "failed", "opened", "clicked", "unsubscribed", "complained"];

export function EventsPage() {
  const { summary, can } = useOrg();
  const [range, setRange] = useRange("7d");
  const [type, setType] = React.useState<EventType | "">("");
  const [provider, setProvider] = React.useState<ProviderKey | "">("");
  const [campaignId, setCampaignId] = React.useState("");
  const [q, setQ] = React.useState("");
  const dq = useDebounced(q);
  const [page, setPage] = React.useState(1);
  const [open, setOpen] = React.useState<MessageEvent | null>(null);
  useOnChange([range.from, range.to, type, provider, campaignId, dq], () => setPage(1));
  const oldest = addDays(todayInTz(), -29);
  const r = useLoad(() => api.analytics.events(summary.id, { from: range.from, to: range.to, type: type || undefined, provider: provider || undefined, campaignId: campaignId || undefined, q: dq || undefined, page, pageSize: 25 }), [summary.id, range.from, range.to, type, provider, campaignId, dq, page]);
  const camps = useLoad(() => api.campaigns.list(summary.id, { sort: "date", dir: "desc", page: 1, pageSize: 100 }), [summary.id]);
  const cols: Column<MessageEvent>[] = [
    { id: "at", header: "Time (IST)", cell: (e) => <span className="whitespace-nowrap text-xs text-fg-muted">{fmtDateTime(e.at)}</span> },
    { id: "type", header: "Event", cell: (e) => <Badge size="sm" tone={eventInfo[e.type].tone}>{eventInfo[e.type].label}</Badge> },
    { id: "to", header: "Recipient", cell: (e) => <span className="block max-w-[16rem] truncate text-sm text-fg">{e.email}</span> },
    { id: "src", header: "Sent by", cell: (e) => <span className="block max-w-[14rem] truncate text-xs text-fg-muted">{e.campaignName ?? "API"}</span>, hideBelow: "lg" },
    { id: "p", header: "Provider", cell: (e) => <span className="flex items-center gap-1.5 whitespace-nowrap text-xs text-fg-muted"><ProviderLogo provider={e.provider} size={16} />{providerName[e.provider]}</span>, hideBelow: "xl" },
    { id: "by", header: "Source", cell: (e) => <span className="text-xs text-fg-muted">{e.observedBy === "provider" ? "Provider" : "Mailer"}</span>, hideBelow: "wide" },
  ];
  return (
    <>
      <PageTitle title="Events and tracking" description="Every message event Mailer has recorded, what each one means, and how tracking works." badge={<DemoDataBadge />} />
      <AnalyticsNav active="events" />
      <div className="space-y-6">
        <TrackingCard orgId={summary.id} canManage={can("manage")} />
        <Card>
          <CardHeader title="What each event means" description="Provider events come from the sending provider. Opens, clicks and unsubscribes are measured by Mailer." />
          <dl className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {eventTypes.map((t) => (
              <div key={t} className="rounded-lg border border-line p-3">
                <dt className="flex items-center gap-2"><Badge size="sm" tone={eventInfo[t].tone}>{eventInfo[t].label}</Badge></dt>
                <dd className="mt-1.5 text-sm text-fg-muted">{eventInfo[t].what}</dd>
                {eventInfo[t].limits && <dd className="mt-1.5 flex gap-1.5 text-xs text-fg-subtle"><AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />{eventInfo[t].limits}</dd>}
              </div>
            ))}
          </dl>
        </Card>
        <Card padding="none">
          <div className="space-y-3 p-5 pb-3">
            <div>
              <h2 className="text-base font-semibold text-fg">Event log</h2>
              <p className="mt-0.5 text-sm text-fg-muted">Newest first. Per-message events are kept for 30 days; totals in Analytics are kept longer.</p>
            </div>
            <RangeControl value={range} onChange={setRange} maxDays={30} minDate={oldest} />
            <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
              <SearchInput value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} placeholder="Search recipient address" aria-label="Search events" className="lg:max-w-xs" />
              <div className="flex flex-wrap gap-2">
                <div className="w-40 max-w-full"><Select aria-label="Filter by event" size="sm" value={type || "all"} onValueChange={(v) => setType(v === "all" ? "" : (v as EventType))} options={[{ value: "all", label: "All events" }, ...eventTypes.map((t) => ({ value: t, label: eventInfo[t].label }))]} /></div>
                <div className="w-44 max-w-full"><Select aria-label="Filter events by provider" size="sm" value={provider || "all"} onValueChange={(v) => setProvider(v === "all" ? "" : (v as ProviderKey))} options={[{ value: "all", label: "All providers" }, ...PROVIDERS.map((p) => ({ value: p, label: providerName[p] }))]} /></div>
                <div className="w-56 max-w-full"><Select aria-label="Filter events by campaign" size="sm" value={campaignId || "all"} onValueChange={(v) => setCampaignId(v === "all" ? "" : v)} options={[{ value: "all", label: "Campaigns and API" }, ...(camps.data?.items ?? []).filter((c) => c.stats || c.state === "failed").map((c) => ({ value: c.id, label: c.name }))]} /></div>
              </div>
            </div>
          </div>
          {r.error && !r.data ? (
            <ErrorState title="Couldn't load events" description={r.error.message} onRetry={r.reload} />
          ) : (
            <>
              <DataTable columns={cols} rows={r.data?.items ?? []} loading={!r.data || r.loading} rowId={(e) => e.id} density="compact" onRowClick={setOpen} empty={<EmptyState compact icon={<History />} title="No events match" description="Change the date range or filters." />} caption="Event log" />
              {r.data && r.data.total > 0 && (
                <div className="border-t border-line p-3">
                  <Pagination page={r.data.page} pageCount={Math.ceil(r.data.total / r.data.pageSize)} onPageChange={setPage} totalItems={r.data.total} pageSize={r.data.pageSize} />
                </div>
              )}
            </>
          )}
        </Card>
      </div>
      <Drawer open={!!open} onOpenChange={(o) => !o && setOpen(null)} title={open ? eventInfo[open.type].label : ""} description={open?.email}>
        {open && (
          <div className="space-y-4">
            <EventList events={[open]} />
            <p className="text-sm text-fg-muted">{eventInfo[open.type].what}</p>
            {eventInfo[open.type].limits && <Alert tone="info" title="Keep in mind">{eventInfo[open.type].limits}</Alert>}
            {open.campaignId && <Link href={`/app/${summary.slug}/campaigns/${open.campaignId}/report`} className="inline-flex items-center gap-1 text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Open campaign report <ExternalLink className="size-3.5" /></Link>}
          </div>
        )}
      </Drawer>
    </>
  );
}

function TrackingCard({ orgId, canManage }: { orgId: string; canManage: boolean }) {
  const { toast } = useToast();
  const r = useLoad(() => api.tracking.get(orgId), [orgId]);
  const [busy, setBusy] = React.useState<null | "open" | "click">(null);
  const set = async (which: "open" | "click", on: boolean) => {
    if (!r.data) return;
    setBusy(which);
    try {
      await api.tracking.update(orgId, { openTracking: which === "open" ? on : r.data.openTracking, clickTracking: which === "click" ? on : r.data.clickTracking });
      r.reload();
      toast({ tone: "success", title: `${which === "open" ? "Open" : "Click"} tracking ${on ? "on" : "off"}`, description: "Applies to messages sent from now on." });
    } catch (e) {
      toast({ tone: "danger", title: "Couldn't change tracking", description: asApiError(e).message });
    } finally {
      setBusy(null);
    }
  };
  return (
    <Card>
      <CardHeader title="Tracking" description="Mailer adds a tracking image for opens and rewrites links for clicks. Changes apply to messages sent afterwards." />
      {r.error && !r.data ? (
        <p className="mt-3 text-sm text-danger-fg">{r.error.message}</p>
      ) : !r.data ? (
        <Skeleton className="mt-4 h-24" />
      ) : (
        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          <div className="space-y-4">
            <Switch label="Open tracking" description="Approximate. Apple Mail Privacy Protection and some security tools load images automatically; image blocking hides real opens." checked={r.data.openTracking} disabled={!canManage || !!busy} onCheckedChange={(v) => set("open", v)} />
            <Switch label="Click tracking" description="Links go through Mailer's redirect so clicks can be counted per link. Scanners may click too." checked={r.data.clickTracking} disabled={!canManage || !!busy} onCheckedChange={(v) => set("click", v)} />
            {!canManage && <p className="text-xs text-fg-subtle">Only owners and admins can change tracking.</p>}
          </div>
          <div className="space-y-2 rounded-lg bg-subtle p-4 text-sm">
            <p className="text-fg">Tracking domain</p>
            <p className="font-mono text-xs text-fg-muted">{r.data.trackingDomain.domain}</p>
            <p className="text-xs text-fg-subtle">{r.data.trackingDomain.kind === "mailer_shared" ? "Mailer's shared tracking domain. Custom tracking domains need backend support that isn't built yet." : "Your custom tracking domain."}</p>
            <p className="text-xs text-fg-subtle">Unsubscribes are always handled by Mailer, whatever these settings are. Turning tracking off doesn&apos;t change delivery, bounce or complaint reporting.</p>
            {r.data.updatedAt && <p className="text-xs text-fg-subtle">Last changed {fmtDateTime(r.data.updatedAt)} by {r.data.updatedBy}</p>}
          </div>
        </div>
      )}
    </Card>
  );
}


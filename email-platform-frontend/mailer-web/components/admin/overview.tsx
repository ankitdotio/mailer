"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AreaChart, Badge, BarList, DataTable, EmptyState, ProviderLogo, Skeleton, type Column } from "@mailer/ui";
import { adminApi, type AdminOrgSummary, type ProviderKey } from "@/lib/admin";
import { providerName, reviewName, reviewTone, riskName, riskTone, subName } from "@/lib/admin/labels";
import { PLAN_CATALOG } from "@/lib/plan-config";
import { useLoad } from "@/lib/use-load";
import { PageTitle } from "@/components/admin/shared";
import { Loader } from "@/components/admin/shared";
import { Kpi, Panel, ago, fmtN, fmtPct } from "./kit";

const PROVIDERS: ProviderKey[] = ["ses", "gmail", "microsoft", "zoho"];
const colors: Record<ProviderKey, string> = { ses: "var(--chart-1)", gmail: "var(--chart-2)", microsoft: "var(--chart-3)", zoho: "var(--chart-4)" };

export function AdminOverviewPage() {
  const r = useLoad(() => adminApi.overview(), []);
  const router = useRouter();
  return (
    <>
      <PageTitle title="Operations overview" description={r.data ? `Across all organizations. Generated ${ago(r.data.generatedAt)}.` : "Across all organizations."} />
      <Loader r={r} what="the overview" skeleton={<div className="grid gap-4 md:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-28" />)}</div>}>
        {(o) => {
          const change = o.volume.prev30d ? (o.volume.total30d - o.volume.prev30d) / o.volume.prev30d : null;
          const share = PROVIDERS.map((p) => ({ p, v: o.volume.byProvider[p].reduce((a, b) => a + b, 0) }));
          const qCols: Column<AdminOrgSummary>[] = [
            { id: "n", header: "Organization", cell: (x) => <div className="min-w-0"><p className="truncate text-sm font-medium text-fg">{x.name}</p><p className="text-xs text-fg-muted">{x.industry} · signed up {ago(x.createdAt)}</p></div> },
            { id: "r", header: "Review", cell: (x) => <Badge size="sm" tone={reviewTone[x.review]}>{reviewName[x.review]}</Badge> },
            { id: "k", header: "Risk", cell: (x) => <Badge size="sm" tone={riskTone[x.risk]}>{riskName[x.risk]}</Badge> },
            { id: "p", header: "Plan", cell: (x) => <span className="text-xs text-fg-muted">{PLAN_CATALOG.plans.find((p) => p.id === x.plan)?.name}</span>, hideBelow: "md" },
          ];
          return (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
                <Kpi label="Organizations" value={fmtN(o.orgs.total)} hint={`${o.orgs.newThisWeek} new this week`} href="/admin/organizations" />
                <Kpi label="Active" value={fmtN(o.orgs.active)} hint={`${fmtPct(o.orgs.active / o.orgs.total, 0)} of all`} href="/admin/organizations?status=active" />
                <Kpi label="Awaiting review" value={fmtN(o.reviewQueue.length)} tone={o.reviewQueue.length ? "warning" : undefined} hint="Pending or info requested" href="/admin/reviews" />
                <Kpi label="Restricted or suspended" value={fmtN(o.orgs.restricted + o.orgs.suspended)} tone={o.orgs.suspended ? "danger" : undefined} hint={`${o.orgs.restricted} restricted · ${o.orgs.suspended} suspended`} href="/admin/organizations?status=restricted" />
                <Kpi label="Open abuse signals" value={fmtN(o.openSignals)} tone={o.openSignals ? "warning" : undefined} href="/admin/abuse" />
                <Kpi label="Incidents / failed jobs" value={`${o.openIncidents} / ${o.failedJobs}`} tone={o.openIncidents ? "warning" : undefined} href="/admin/providers" />
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <Panel title="Sending volume by provider" description={<>Accepted by each provider, last 30 days: <span className="tabular font-medium text-fg">{fmtN(o.volume.total30d)}</span>{change !== null && <span className={change >= 0 ? "text-success" : "text-danger-fg"}> ({change >= 0 ? "+" : ""}{fmtPct(change, 1)} vs previous 30 days)</span>}</>}>
                  <AreaChart title="Daily sends by provider" labels={o.volume.labels} area={false} series={PROVIDERS.map((p) => ({ name: providerName[p], values: o.volume.byProvider[p], color: colors[p] }))} height={240} />
                </Panel>
                <Panel title="Provider distribution" description="Share of the last 30 days' sends.">
                  <BarList items={share.map((s) => ({ label: providerName[s.p], value: s.v, meta: fmtPct(s.v / Math.max(1, o.volume.total30d), 1) }))} />
                </Panel>
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-2">
                <Panel title="Bounce and complaint rates" description={`Platform-wide daily rates. Days under ${fmtN(o.policy.minimumVolume)} sends show no rate. Policy: bounce warning ${fmtPct(o.policy.bounce.warning, 0)}, complaint warning ${fmtPct(o.policy.complaint.warning, 1)}${o.policy.placeholder ? " (placeholder levels)" : ""}.`}>
                  <AreaChart title="Bounce and complaint rate per day, in percent" labels={o.rates.labels} area={false} formatValue={(n) => `${n.toFixed(3)}%`} series={[{ name: "Bounce rate (%)", values: o.rates.bounce.map((v) => (v ?? 0) * 100), color: "var(--chart-4)" }, { name: "Complaint rate (%)", values: o.rates.complaint.map((v) => (v ?? 0) * 100), color: "var(--chart-5)" }]} height={220} />
                </Panel>
                <Panel title="Provider errors, last 24 hours" flush>
                  <ul className="divide-y divide-line-subtle">
                    {o.providerErrors.map((e) => (
                      <li key={e.provider} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                        <ProviderLogo provider={e.provider} size={20} />
                        <span className="w-36 text-fg">{providerName[e.provider]}</span>
                        <span className="tabular text-fg">{fmtN(e.errors24h)} errors</span>
                        <span className="tabular text-xs text-fg-muted">{fmtPct(e.rate24h, 2)} of sends in the last hour</span>
                        {e.topCode && <span className="ml-auto truncate font-mono text-xs text-fg-subtle">{e.topCode}</span>}
                      </li>
                    ))}
                  </ul>
                  <div className="px-5 py-3 text-right"><Link href="/admin/providers" className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Provider operations</Link></div>
                </Panel>
              </div>

              <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <Panel title="Accounts requiring review" description="Highest risk first." flush actions={<Link href="/admin/reviews" className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Review queue</Link>}>
                  <DataTable columns={qCols} rows={o.reviewQueue.slice(0, 6)} rowId={(x) => x.id} density="compact" caption="Accounts requiring review" onRowClick={(x) => router.push(`/admin/organizations/${x.id}?tab=review`)} empty={<EmptyState compact title="No accounts waiting" />} />
                </Panel>
                <Panel title="Subscriptions" description="Organizations by plan and billing state.">
                  <ul className="space-y-2 text-sm">
                    {o.plans.map((p) => (
                      <li key={p.plan} className="flex items-center justify-between"><span className="text-fg-muted">{PLAN_CATALOG.plans.find((x) => x.id === p.plan)?.name}</span><span className="tabular text-fg">{fmtN(p.count)}</span></li>
                    ))}
                  </ul>
                  <div className="mt-4 flex flex-wrap gap-2 border-t border-line-subtle pt-4">
                    {(Object.keys(o.subscriptions) as (keyof typeof o.subscriptions)[]).map((k) => (
                      <Badge key={k} size="sm" tone={k === "past_due" && o.subscriptions[k] ? "danger" : "neutral"}>{subName[k]}: {o.subscriptions[k]}</Badge>
                    ))}
                  </div>
                </Panel>
              </div>
            </div>
          );
        }}
      </Loader>
    </>
  );
}

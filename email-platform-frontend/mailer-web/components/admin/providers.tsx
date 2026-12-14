"use client";

import * as React from "react";
import Link from "next/link";
import { AreaChart, Badge, Button, DataTable, EmptyState, ProviderLogo, Select, Skeleton, cn, type Column, ScrollRegion } from "@mailer/ui";
import { RefreshCw } from "lucide-react";
import { adminApi, type FailedJob, type Incident, type ProviderHealth, type ProviderKey, type QueueStat, type ServiceState } from "@/lib/admin";
import { providerName } from "@/lib/admin/labels";
import { useAdmin } from "@/lib/admin/session";
import { useLoad } from "@/lib/use-load";
import { PageTitle } from "@/components/admin/shared";
import { Loader } from "@/components/admin/shared";
import { ActionDialog, Panel, RoleNote, ago, fmtAge, fmtDateTime, fmtN, fmtPct } from "./kit";

const stateTone: Record<ServiceState, "success" | "warning" | "danger" | "neutral"> = { operational: "success", degraded: "warning", outage: "danger", unknown: "neutral" };
const stateName: Record<ServiceState, string> = { operational: "Operational", degraded: "Degraded", outage: "Outage", unknown: "Unknown" };
const qTone = { healthy: "success", backlogged: "warning", stalled: "danger" } as const;
const incTone = { investigating: "danger", identified: "warning", monitoring: "info", resolved: "neutral" } as const;
const kindTone = { throttled: "warning", auth: "info", temporary: "warning", permanent: "danger", config: "neutral" } as const;
const jobName: Record<FailedJob["type"], string> = { send_batch: "Send batch", domain_check: "Domain check", connection_check: "Connection check", event_ingest: "Event ingest", import: "Contact import", export: "Data export", webhook_delivery: "Webhook delivery" };

export function ProviderOpsPage() {
  const [tick, setTick] = React.useState(0);
  const r = useLoad(() => adminApi.providers.ops(), [tick]);
  return (
    <>
      <PageTitle title="Provider operations" description="Health of each sending route, OAuth, throttling, incidents, queues and failed jobs. No customer tokens or secrets are available here." actions={<Button variant="secondary" leadingIcon={<RefreshCw />} loading={r.loading && !!r.data} onClick={() => setTick((t) => t + 1)}>Refresh</Button>} />
      <Loader r={r} what="provider operations" skeleton={<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-56" />)}</div>}>
        {(o) => (
          <div className="space-y-6">
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2 xl:grid-cols-4">{o.health.map((h) => <HealthCard key={h.provider} h={h} />)}</div>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-2">
              <OAuthPanel o={o.oauth} />
              <Panel title="Errors by provider code" description="What providers returned, grouped. Throttling and temporary errors are retried with backoff." flush>
                <ScrollRegion label="Provider table">
                  <table className="w-full min-w-[30rem] text-sm" aria-label="Provider error codes">
                    <thead><tr className="border-b border-line-subtle text-left text-xs text-fg-muted"><th className="px-5 py-2 font-medium">Provider</th><th className="px-3 py-2 font-medium">Code</th><th className="px-3 py-2 font-medium">Kind</th><th className="px-3 py-2 text-right font-medium">1 h</th><th className="px-5 py-2 text-right font-medium">24 h</th></tr></thead>
                    <tbody>
                      {o.errorCodes.map((e) => (
                        <tr key={e.provider + e.code} className="border-b border-line-subtle last:border-0">
                          <td className="px-5 py-2"><span className="flex items-center gap-2"><ProviderLogo provider={e.provider} size={16} />{providerName[e.provider]}</span></td>
                          <td className="px-3 py-2 font-mono text-xs text-fg">{e.code}</td>
                          <td className="px-3 py-2"><Badge size="sm" tone={kindTone[e.kind]}>{e.kind}</Badge></td>
                          <td className="tabular px-3 py-2 text-right">{fmtN(e.count1h)}</td>
                          <td className="tabular px-5 py-2 text-right">{fmtN(e.count24h)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollRegion>
              </Panel>
            </div>
            <Panel title="Currently throttled" description="Accounts a provider has asked Mailer to slow down. Mailer waits the Retry-After time; nothing is resent early." flush>
              {o.throttling.length === 0 ? <p className="px-5 py-4 text-sm text-fg-muted">Nothing throttled.</p> : (
                <ul className="divide-y divide-line-subtle">
                  {o.throttling.map((t) => (
                    <li key={t.account} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                      <ProviderLogo provider={t.provider} size={18} />
                      <div className="min-w-0 flex-1"><p className="truncate text-fg">{t.account}</p><Link href={`/admin/organizations/${t.orgId}`} className="text-xs text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">{t.org}</Link></div>
                      <span className="text-xs text-fg-muted">since {ago(t.since)}</span>
                      <span className="tabular text-xs text-fg-muted">{t.retryAfterSec === null ? "No Retry-After; exponential backoff" : `Retry-After ${fmtAge(t.retryAfterSec)}`}</span>
                      <Badge size="sm" tone="warning">{fmtN(t.queued)} waiting</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <IncidentsPanel incidents={o.incidents} />
            <QueuesPanel queues={o.queues} />
            <JobsPanel jobs={o.failedJobs} onChanged={() => setTick((t) => t + 1)} />
          </div>
        )}
      </Loader>
    </>
  );
}

function HealthCard({ h }: { h: ProviderHealth }) {
  return (
    <section className="flex flex-col rounded-xl border border-line bg-surface p-4 shadow-xs" aria-label={`${providerName[h.provider]} health`}>
      <div className="flex items-center gap-2">
        <ProviderLogo provider={h.provider} size={22} />
        <h2 className="font-medium text-fg">{providerName[h.provider]}</h2>
        <Badge size="sm" tone={stateTone[h.state]} dot className="ml-auto">{stateName[h.state]}</Badge>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
        <div><dt className="text-xs text-fg-subtle">Sent, last hour</dt><dd className="tabular text-fg">{fmtN(h.sent1h)}</dd></div>
        <div><dt className="text-xs text-fg-subtle">Error rate, 1 h</dt><dd className={cn("tabular", (h.errorRate1h ?? 0) > 0.01 ? "text-warning-fg" : "text-fg")}>{fmtPct(h.errorRate1h)}</dd></div>
        <div><dt className="text-xs text-fg-subtle">Throttled, 1 h</dt><dd className="tabular text-fg">{fmtN(h.throttled1h)}</dd></div>
        <div><dt className="text-xs text-fg-subtle">p95 latency</dt><dd className="tabular text-fg">{h.latencyP95Ms === null ? "—" : `${fmtN(h.latencyP95Ms)} ms`}</dd></div>
        {h.connections && <div><dt className="text-xs text-fg-subtle">Connections</dt><dd className="tabular text-fg">{h.connections.healthy}/{h.connections.total} healthy</dd></div>}
        {h.oauthErrorRate24h !== undefined && <div><dt className="text-xs text-fg-subtle">OAuth errors, 24 h</dt><dd className="tabular text-fg">{fmtPct(h.oauthErrorRate24h, 1)}</dd></div>}
        {h.sesAccount && (
          <>
            <div><dt className="text-xs text-fg-subtle">Account sending</dt><dd className="text-fg">{h.sesAccount.sendingEnabled ? "Enabled" : "Paused by AWS"} · {h.sesAccount.enforcementStatus}</dd></div>
            <div><dt className="text-xs text-fg-subtle">24 h quota used</dt><dd className="tabular text-fg">{fmtPct(h.sesAccount.sentLast24h / h.sesAccount.max24HourSend, 1)}</dd></div>
            <div className="col-span-2"><dt className="text-xs text-fg-subtle">SES quota</dt><dd className="tabular text-fg">{fmtN(h.sesAccount.max24HourSend)} a day · {h.sesAccount.maxSendRate}/s</dd></div>
          </>
        )}
      </dl>
      {h.note && <p className="mt-3 text-xs text-fg-muted">{h.note}</p>}
      <p className="mt-auto pt-3 text-[11px] text-fg-subtle">{h.source} · checked {ago(h.checkedAt)}</p>
    </section>
  );
}

function OAuthPanel({ o }: { o: { labels: string[]; failures: Record<"gmail" | "microsoft" | "zoho", number[]>; attempts: Record<"gmail" | "microsoft" | "zoho", number[]> } }) {
  const [p, setP] = React.useState<"gmail" | "microsoft" | "zoho">("gmail");
  const att = o.attempts[p].reduce((a, b) => a + b, 0);
  const fail = o.failures[p].reduce((a, b) => a + b, 0);
  return (
    <Panel title="OAuth token refreshes" description={`Last 24 hours, ${providerName[p]}: ${fmtN(fail)} failed of ${fmtN(att + fail)} (${fmtPct(fail / Math.max(1, att + fail), 1)}). Failures need the customer to reconnect.`} actions={<div className="w-44"><Select aria-label="Provider" value={p} onValueChange={(v) => setP(v as typeof p)} options={(["gmail", "microsoft", "zoho"] as const).map((x) => ({ value: x, label: providerName[x] }))} /></div>}>
      <AreaChart title={`OAuth refreshes for ${providerName[p]}`} labels={o.labels} area={false} series={[{ name: "Succeeded", values: o.attempts[p] }, { name: "Failed", values: o.failures[p], color: "var(--chart-4)" }]} height={200} />
    </Panel>
  );
}

function IncidentsPanel({ incidents }: { incidents: Incident[] }) {
  const [show, setShow] = React.useState<"open" | "all">("open");
  const l = incidents.filter((i) => show === "all" || i.status !== "resolved");
  return (
    <Panel title="Provider incidents and outages" description="From AWS Health, providers' status pages and Mailer's own monitoring." actions={<div className="w-36"><Select aria-label="Show incidents" value={show} onValueChange={(v) => setShow(v as typeof show)} options={[{ value: "open", label: "Open" }, { value: "all", label: "Last 14 days" }]} /></div>} flush>
      {l.length === 0 ? <p className="px-5 py-4 text-sm text-fg-muted">No open incidents.</p> : (
        <ul className="divide-y divide-line-subtle">
          {l.map((i) => (
            <li key={i.id} className="px-5 py-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                {i.provider !== "mailer" && <ProviderLogo provider={i.provider as ProviderKey} size={18} />}
                <p className="font-medium text-fg">{i.title}</p>
                <Badge size="sm" tone={incTone[i.status]}>{i.status}</Badge>
                <Badge size="sm" tone={i.impact === "critical" ? "danger" : i.impact === "major" ? "warning" : "neutral"}>{i.impact} impact</Badge>
              </div>
              <p className="mt-1 text-xs text-fg-muted">Started {fmtDateTime(i.startedAt)}{i.resolvedAt ? ` · resolved ${fmtDateTime(i.resolvedAt)}` : ""} · {i.affectedOrgs} organization{i.affectedOrgs === 1 ? "" : "s"} affected · source: {i.source.replace(/_/g, " ")}</p>
              <ol className="mt-2 space-y-1 border-l border-line pl-3">
                {i.updates.map((u) => <li key={u.at} className="text-xs text-fg-muted"><span className="text-fg-subtle">{fmtDateTime(u.at)} · {u.by}:</span> {u.text}</li>)}
              </ol>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function QueuesPanel({ queues }: { queues: QueueStat[] }) {
  const cols: Column<QueueStat>[] = [
    { id: "n", header: "Queue", cell: (q) => <div><p className="font-mono text-xs text-fg">{q.name}</p><p className="text-xs text-fg-muted">{q.description}</p></div> },
    { id: "s", header: "State", cell: (q) => <Badge size="sm" tone={qTone[q.state]}>{q.state}</Badge> },
    { id: "d", header: "Depth", align: "right", cell: (q) => <span className="tabular text-sm">{fmtN(q.depth)}</span> },
    { id: "a", header: "Oldest", align: "right", cell: (q) => <span className={cn("tabular text-sm", q.oldestAgeSec > 900 ? "text-warning-fg" : "text-fg")}>{fmtAge(q.oldestAgeSec)}</span> },
    { id: "i", header: "In flight", align: "right", cell: (q) => <span className="tabular text-sm text-fg-muted">{fmtN(q.inFlight)}</span>, hideBelow: "md" },
    { id: "c", header: "Consumers", align: "right", cell: (q) => <span className="tabular text-sm text-fg-muted">{q.consumers}</span>, hideBelow: "lg" },
    { id: "l", header: "Dead-letter", align: "right", cell: (q) => <span className={cn("tabular text-sm", q.dlqDepth ? "text-danger-fg" : "text-fg-muted")}>{fmtN(q.dlqDepth)}</span> },
  ];
  return (
    <Panel title="Queue backlogs" description="Backlogged queues usually follow provider throttling; stalled means consumers aren't making progress." flush>
      <DataTable columns={cols} rows={queues} rowId={(q) => q.name} density="compact" caption="Queues" />
    </Panel>
  );
}

function JobsPanel({ jobs, onChanged }: { jobs: FailedJob[]; onChanged: () => void }) {
  const { can } = useAdmin();
  const [act, setAct] = React.useState<{ job: FailedJob; kind: "retry" | "discard" } | null>(null);
  const [show, setShow] = React.useState<"failed" | "all">("failed");
  const l = jobs.filter((j) => show === "all" || j.status === "failed");
  const cols: Column<FailedJob>[] = [
    { id: "t", header: "Job", cell: (j) => <div><p className="text-sm text-fg">{jobName[j.type]}</p><p className="font-mono text-xs text-fg-muted">{j.id}</p></div> },
    { id: "o", header: "Organization", cell: (j) => (j.orgId ? <Link href={`/admin/organizations/${j.orgId}`} className="text-sm text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">{j.orgName}</Link> : <span className="text-xs text-fg-subtle">Platform</span>), hideBelow: "md" },
    { id: "p", header: "Provider", cell: (j) => (j.provider ? <ProviderLogo provider={j.provider} size={16} /> : <span className="text-xs text-fg-subtle">—</span>), hideBelow: "lg" },
    { id: "e", header: "Error", cell: (j) => <span className="block max-w-md text-xs text-fg-muted">{j.error}</span> },
    { id: "a", header: "Attempts", align: "right", cell: (j) => <span className="tabular text-sm">{j.attempts}</span>, hideBelow: "lg" },
    { id: "w", header: "Failed", cell: (j) => <span className="whitespace-nowrap text-xs text-fg-muted">{ago(j.failedAt)}</span>, hideBelow: "md" },
    {
      id: "x",
      header: <span className="sr-only">Actions</span>,
      cell: (j) =>
        j.status !== "failed" ? <Badge size="sm" tone={j.status === "retry_queued" ? "info" : "neutral"}>{j.status === "retry_queued" ? "Retry queued" : "Discarded"}</Badge> : can("providers.operate") ? (
          <div className="flex justify-end gap-1">
            <Button size="xs" variant="ghost" disabled={!j.retryable} title={j.retryable ? undefined : "Needs a customer or configuration fix first"} onClick={() => setAct({ job: j, kind: "retry" })}>Retry</Button>
            <Button size="xs" variant="ghost" onClick={() => setAct({ job: j, kind: "discard" })}>Discard</Button>
          </div>
        ) : null,
    },
  ];
  return (
    <Panel title="Failed jobs" description="Jobs that ran out of automatic retries. Retrying reuses the job's idempotency key, so a message the provider already accepted isn't sent twice." actions={<div className="w-36"><Select aria-label="Show jobs" value={show} onValueChange={(v) => setShow(v as typeof show)} options={[{ value: "failed", label: "Needs action" }, { value: "all", label: "All" }]} /></div>} flush>
      <DataTable columns={cols} rows={l} rowId={(j) => j.id} density="compact" caption="Failed jobs" empty={<EmptyState compact title="No failed jobs" />} />
      <div className="px-5 py-3"><RoleNote perm="providers.operate">Only Operations and super admins can retry or discard jobs.</RoleNote></div>
      {act && (
        <ActionDialog open onOpenChange={(v) => !v && setAct(null)} title={act.kind === "retry" ? `Retry ${jobName[act.job.type].toLowerCase()} ${act.job.id}?` : `Discard ${act.job.id}?`}
          description={act.kind === "retry" ? "The job goes back on its queue and respects any provider Retry-After." : "The job won't run again. Messages in it are marked failed for the customer with the last provider error."}
          confirmLabel={act.kind === "retry" ? "Queue retry" : "Discard job"} tone={act.kind === "discard" ? "danger" : "default"}
          onSubmit={async (x) => {
            if (act.kind === "retry") await adminApi.providers.retryJob(act.job.id, x);
            else await adminApi.providers.discardJob(act.job.id, x);
            onChanged();
            return act.kind === "retry" ? "Retry queued" : "Job discarded";
          }} />
      )}
    </Panel>
  );
}

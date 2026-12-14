"use client";

import * as React from "react";
import Link from "next/link";
import { BarChart3, Inbox, Link2, ShieldQuestion } from "lucide-react";
import {
  Alert,
  AreaChart,
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  EmptyState,
  ProgressBar,
  ProviderLogo,
  Skeleton,
  cn,
  useToast,
  type Column, ScrollRegion} from "@mailer/ui";
import { api, type GmailAnalytics, type MailboxAnalytics, type MessageEvent, type MicrosoftAnalytics, type PostmasterDomain, type ProviderAnalytics, type ProviderErrorRow, type ProviderKey, type SesAnalytics } from "@/lib/api";
import { useOrg } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { statusInfo } from "@/lib/integrations";
import { bounceTypeHelp, eventInfo, fmtDateTime, fmtN, pctOf, ratio } from "@/lib/analytics";
import { PageTitle } from "./shell";
import { DemoDataBadge, providerName } from "./common";
import { Loader, asApiError, useBase, usePathSegment } from "./kit";
import { AnalyticsNav } from "./analytics";
import { CapabilityTable, DataThrough, RangeControl, RateCard, rangeLabel, useRange } from "./analytics-kit";

const KEYS: ProviderKey[] = ["ses", "gmail", "microsoft", "zoho"];

export function ProviderAnalyticsPage() {
  const { summary } = useOrg();
  const base = useBase();
  const seg = usePathSegment(4) as ProviderKey;
  const provider = KEYS.includes(seg) ? seg : null;
  const [range, setRange] = useRange("30d");
  const r = useLoad(() => (provider ? api.analytics.provider(summary.id, provider, { from: range.from, to: range.to }) : Promise.reject(new Error("unknown"))), [summary.id, provider, range.from, range.to]);
  if (!provider)
    return (
      <>
        <PageTitle title="Provider analytics" />
        <Card padding="none">
          <EmptyState icon={<BarChart3 />} title="Unknown provider" description="Choose Amazon SES, Gmail, Microsoft Outlook or Zoho Mail." action={<Link href={`${base}/analytics`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Back to Analytics</Link>} />
        </Card>
      </>
    );
  return (
    <>
      <PageTitle title={`${providerName[provider]} analytics`} description={intro[provider]} badge={<DemoDataBadge />} />
      <AnalyticsNav active={provider} />
      <div className="mb-5">
        <RangeControl value={range} onChange={setRange} />
      </div>
      <Loader r={r} what={`${providerName[provider]} analytics`} skeleton={<Skeleton className="h-96 w-full" />}>
        {(d) => (
          <div className={cn("space-y-6", r.loading && "opacity-60 transition-opacity")}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-fg-muted">{rangeLabel(d.query)}</p>
              <DataThrough at={d.dataThrough} />
            </div>
            {d.provider === "ses" ? <Ses d={d} base={base} /> : <Mailbox d={d} base={base} />}
            <Card>
              <CardHeader title={`What ${providerName[provider]} reports`} />
              <div className="mt-4">
                <CapabilityTable caps={{ [provider]: d.capabilities } as Record<ProviderKey, typeof d.capabilities>} providers={[provider]} />
              </div>
            </Card>
          </div>
        )}
      </Loader>
    </>
  );
}

const intro: Record<ProviderKey, string> = {
  ses: "Quota, sending activity, bounce and complaint events, and per-domain indicators from Amazon SES.",
  gmail: "Activity and errors from the Gmail API, plus Google Postmaster Tools data where your domain qualifies.",
  microsoft: "Activity and errors from Microsoft Graph. SNDS and JMRP apply only to IPs you control.",
  zoho: "Activity and errors from the Zoho Mail API.",
};

function Activity({ d }: { d: Pick<ProviderAnalytics, "totals" | "activity"> }) {
  const t = d.totals;
  return (
    <Card>
      <CardHeader title="Sending activity" description={`${fmtN(t.attempted)} attempted · ${fmtN(t.accepted)} accepted · ${fmtN(t.failed)} failed (${ratio(t.failed, t.attempted, 2)})`} />
      <div className="mt-4">
        {t.attempted === 0 ? (
          <EmptyState compact icon={<Inbox />} title="No sending in this period" description="Nothing was sent through this provider in the selected range." />
        ) : (
          <AreaChart title="Attempted, accepted and failed per day" labels={d.activity.labels} series={[{ name: "Accepted", values: d.activity.accepted }, { name: "Failed", values: d.activity.failed, color: "var(--danger)" }]} height={220} />
        )}
      </div>
    </Card>
  );
}

function Errors({ rows }: { rows: ProviderErrorRow[] }) {
  const cols: Column<ProviderErrorRow>[] = [
    { id: "code", header: "Error", cell: (e) => <div className="min-w-0"><p className="font-mono text-xs text-fg">{e.code}</p><p className="text-xs text-fg-muted">{e.message}</p></div> },
    { id: "meaning", header: "What it means", cell: (e) => <p className="max-w-md text-sm text-fg-muted">{e.meaning}{e.action && <> <Link href={e.action.href} className="font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">{e.action.label}</Link></>}</p>, hideBelow: "md" },
    { id: "n", header: "Count", align: "right", cell: (e) => <span className="tabular">{fmtN(e.count)}</span>, sortValue: (e) => e.count },
    { id: "last", header: "Last seen", cell: (e) => <span className="whitespace-nowrap text-xs text-fg-muted">{fmtDateTime(e.lastAt)}</span>, hideBelow: "lg" },
  ];
  return (
    <Card padding="none">
      <div className="p-5 pb-3">
        <h2 className="text-base font-semibold text-fg">Errors</h2>
        <p className="mt-0.5 text-sm text-fg-muted">Errors the provider returned. Mailer doesn&apos;t move failed messages to another provider.</p>
      </div>
      <DataTable columns={cols} rows={rows} rowId={(e) => e.code} density="compact" empty={<EmptyState compact icon={<ShieldQuestion />} title="No errors in this period" description="Every message submitted was accepted." />} caption="Provider errors" />
    </Card>
  );
}

/* ---------- Amazon SES ---------- */

function Ses({ d, base }: { d: SesAnalytics; base: string }) {
  const q = d.quota;
  return (
    <>
      {d.account.restriction && <Alert tone="danger" title="Amazon SES sending is paused for this organization">{d.account.restriction.reason} Since {fmtDateTime(d.account.restriction.since)}.</Alert>}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <p className="text-sm text-fg-muted">Daily sending limit</p>
          <p className="tabular mt-1 text-2xl font-semibold text-fg">{q.orgDailyLimit === null ? "Not set" : fmtN(q.orgDailyLimit)}</p>
          {q.orgDailyLimit !== null && <ProgressBar className="mt-3" value={(q.orgSentToday / q.orgDailyLimit) * 100} label={`${fmtN(q.orgSentToday)} sent today`} showValue size="sm" />}
          <p className="mt-2 text-xs text-fg-subtle">Set for this organization by Mailer after account review. Mailer operates the Amazon SES account.</p>
        </Card>
        <Card>
          <p className="text-sm text-fg-muted">Plan allowance this month</p>
          <p className="tabular mt-1 text-2xl font-semibold text-fg">{fmtN(q.monthLimit)}</p>
          <ProgressBar className="mt-3" value={(q.monthUsed / q.monthLimit) * 100} label={`${fmtN(q.monthUsed)} used, all providers`} showValue size="sm" />
          <p className="mt-2 text-xs text-fg-subtle">Resets after {q.periodEnd}.</p>
        </Card>
        <Card>
          <p className="text-sm text-fg-muted">Sending rate</p>
          <p className="tabular mt-1 text-2xl font-semibold text-fg">{fmtN(q.maxSendRate)}/s</p>
          <p className="mt-2 text-xs text-fg-subtle">Maximum messages per second Amazon SES allows the account Mailer sends from. Sending is paced to stay under it.</p>
        </Card>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <RateCard title="Bounce rate" reading={d.bounceRate} levels={d.thresholds.bounceRate} thresholds={d.thresholds} />
        <RateCard title="Complaint rate" reading={d.complaintRate} levels={d.thresholds.complaintRate} thresholds={d.thresholds} />
      </div>
      <p className="text-xs text-fg-subtle">Statuses and thresholds come from the Mailer API. Amazon SES advises keeping bounces under 5% and complaints under 0.1%.</p>
      <Activity d={d} />
      <Card>
        <CardHeader title="Outcomes reported by Amazon SES" />
        {d.totals.attempted === 0 ? (
          <p className="mt-3 text-sm text-fg-muted">No sending in this period.</p>
        ) : (
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
            <AreaChart title="Delivered per day" labels={d.outcomes.labels} series={[{ name: "Delivered", values: d.outcomes.delivered }]} height={200} />
            <AreaChart title="Bounces, complaints and delays per day" labels={d.outcomes.labels} series={[{ name: "Bounces", values: d.outcomes.bounces }, { name: "Complaints", values: d.outcomes.complaints }, { name: "Delayed", values: d.outcomes.deferred }]} height={200} area={false} />
          </div>
        )}
      </Card>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Bounces by type" description="As classified by Amazon SES." />
          {d.bounceTypes.length === 0 ? (
            <p className="mt-3 text-sm text-fg-muted">No bounces in this period.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line-subtle">
              {d.bounceTypes.map((b) => (
                <li key={`${b.type}/${b.subType}`} className="flex items-start justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="break-all font-mono text-xs text-fg">{b.type}/{b.subType}</p>
                    <p className="text-xs text-fg-muted">{bounceTypeHelp[`${b.type}/${b.subType}`]}</p>
                  </div>
                  <span className="tabular text-fg">{fmtN(b.count)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Recent bounce and complaint events" description="Last 7 days." actions={<Link href={`${base}/analytics/events`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Event log</Link>} />
          <RecentEvents events={d.recentEvents} />
        </Card>
      </div>
      <Errors rows={d.errors} />
      <Card padding="none">
        <div className="p-5 pb-3">
          <h2 className="text-base font-semibold text-fg">Domain indicators</h2>
          <p className="mt-0.5 text-sm text-fg-muted">Authentication from Amazon SES and DNS, with bounce and complaint rates for mail from each domain. These are indicators, not a reputation score.</p>
        </div>
        <ScrollRegion label="Provider data">
          <table className="w-full min-w-[720px] text-sm">
            <caption className="sr-only">Domain indicators</caption>
            <thead>
              <tr className="border-y border-line text-left text-xs text-fg-muted">
                <th className="px-5 py-2 font-medium">Domain</th>
                <th className="px-3 py-2 font-medium">DKIM</th>
                <th className="px-3 py-2 font-medium">SPF</th>
                <th className="px-3 py-2 font-medium">DMARC</th>
                <th className="px-3 py-2 text-right font-medium">Sent (7 days)</th>
                <th className="px-3 py-2 text-right font-medium">Bounce rate</th>
                <th className="px-5 py-2 text-right font-medium">Complaint rate</th>
              </tr>
            </thead>
            <tbody>
              {d.domains.map((x) => (
                <tr key={x.domainId} className="border-b border-line-subtle last:border-0">
                  <td className="px-5 py-2"><Link href={`${base}/domains/${x.domainId}`} className="font-mono text-[13px] text-fg hover:underline">{x.domain}</Link></td>
                  <td className="px-3 py-2"><AuthBadge ok={x.health.dkim === "pass"} warn={x.health.dkim === "pending"} label={x.health.dkim === "pass" ? "Pass" : x.health.dkim === "pending" ? "Pending" : "Failing"} /></td>
                  <td className="px-3 py-2"><AuthBadge ok={x.health.spf === "aligned"} warn={x.health.spf === "not_aligned" || x.health.spf === "pending"} label={x.health.spf === "aligned" ? "Aligned" : x.health.spf === "not_aligned" ? "Not aligned" : x.health.spf === "pending" ? "Pending" : "Failing"} /></td>
                  <td className="px-3 py-2"><AuthBadge ok={x.health.dmarc.status === "present"} warn={x.health.dmarc.policy === "none"} label={x.health.dmarc.status === "present" ? `p=${x.health.dmarc.policy ?? "?"}` : x.health.dmarc.status === "missing" ? "Missing" : "Invalid"} /></td>
                  <td className="tabular px-3 py-2 text-right">{fmtN(x.sent)}</td>
                  <td className="tabular px-3 py-2 text-right">{x.bounceRate.status === "insufficient_data" ? <span className="text-xs text-fg-subtle">Too little volume</span> : pctOf(x.bounceRate.value)}</td>
                  <td className="tabular px-5 py-2 text-right">{x.complaintRate.status === "insufficient_data" ? <span className="text-xs text-fg-subtle">Too little volume</span> : pctOf(x.complaintRate.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </Card>
      <Card>
        <CardHeader title="Deliverability insights" description="Recommendations from Amazon SES Virtual Deliverability Manager, where it's enabled for Mailer's account. They check authentication setup; they don't measure inbox placement." />
        {!d.insights.available ? (
          <p className="mt-3 text-sm text-fg-muted">{d.insights.reason ?? "Not available."}</p>
        ) : d.insights.items.length === 0 ? (
          <p className="mt-3 text-sm text-fg-muted">No open recommendations.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line-subtle">
            {d.insights.items.map((i) => (
              <li key={i.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:gap-3">
                <Badge size="sm" tone={i.impact === "high" ? "danger" : i.impact === "medium" ? "warning" : "neutral"}>{i.impact === "high" ? "High impact" : i.impact === "medium" ? "Medium impact" : "Low impact"}</Badge>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-fg">{i.title}{i.resource && <span className="font-mono text-xs font-normal text-fg-muted"> · {i.resource}</span>}</p>
                  <p className="text-sm text-fg-muted">{i.detail}</p>
                  <p className="mt-0.5 text-xs text-fg-subtle">{i.source} · detected {fmtDateTime(i.detectedAt)}</p>
                </div>
                {i.href && <Link href={i.href} className="shrink-0 text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Fix</Link>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

function AuthBadge({ ok, warn, label }: { ok: boolean; warn?: boolean; label: string }) {
  return <Badge size="sm" tone={ok && !warn ? "success" : warn ? "warning" : "danger"}>{label}</Badge>;
}

function RecentEvents({ events }: { events: MessageEvent[] }) {
  if (!events.length) return <p className="mt-3 text-sm text-fg-muted">No bounces or complaints in the last 7 days.</p>;
  return (
    <ul className="mt-3 divide-y divide-line-subtle">
      {events.map((e) => (
        <li key={e.id} className="flex items-start gap-3 py-2">
          <Badge size="sm" tone={eventInfo[e.type].tone}>{eventInfo[e.type].label}</Badge>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-fg">{e.email}</p>
            <p className="truncate text-xs text-fg-muted">{e.data?.diagnosticCode ?? e.detail}</p>
          </div>
          <span className="shrink-0 text-xs text-fg-subtle">{fmtDateTime(e.at)}</span>
        </li>
      ))}
    </ul>
  );
}

/* ---------- mailbox providers ---------- */

function Mailbox({ d, base }: { d: MailboxAnalytics; base: string }) {
  const name = providerName[d.provider];
  return (
    <>
      <Alert tone="info" title={`${name} reports acceptance, not delivery`}>
        Mailer sends through {name}&apos;s API with send-only access. The API confirms it accepted each message or returns an error. It doesn&apos;t report delivery, bounces or complaints, and bounce notices arrive in the mailbox itself, which Mailer can&apos;t read. Opens, clicks and unsubscribes are measured by Mailer.
      </Alert>
      {d.accounts.length === 0 ? (
        <Card padding="none">
          <EmptyState icon={<Link2 />} title={`No ${name} mailbox connected`} description={`Connect a ${name} mailbox to send outreach from it. Its activity appears here.`} action={<Link href={`${base}/integrations/${d.provider}`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Connect {name}</Link>} />
        </Card>
      ) : (
        <Card padding="none">
          <div className="p-5 pb-3"><h2 className="text-base font-semibold text-fg">Connected mailboxes</h2></div>
          <ul className="divide-y divide-line-subtle border-t border-line">
            {d.accounts.map((a) => (
              <li key={a.connectionId} className="grid gap-3 px-5 py-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] md:items-center">
                <div className="flex min-w-0 items-center gap-3">
                  <ProviderLogo provider={d.provider} size={28} />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-fg">{a.email}</p>
                    <Badge size="sm" tone={statusInfo[a.status].tone}>{statusInfo[a.status].label}</Badge>
                  </div>
                </div>
                <div className="text-sm">
                  <p className="text-fg-muted">In this period</p>
                  <p className="tabular text-fg">{fmtN(a.accepted)} accepted · {fmtN(a.failed)} failed</p>
                </div>
                <div className="text-sm">
                  {a.dailyLimit ? (
                    <ProgressBar value={(a.sentToday / a.dailyLimit) * 100} label={`${fmtN(a.sentToday)} of ${fmtN(a.dailyLimit)} today`} size="sm" tone={a.sentToday >= a.dailyLimit * 0.9 ? "warning" : "accent"} />
                  ) : (
                    <>
                      <p className="text-fg-muted">Sent today</p>
                      <p className="tabular text-fg">{fmtN(a.sentToday)} <span className="text-xs text-fg-subtle">· limit set by {name}, not published</span></p>
                    </>
                  )}
                </div>
                {a.lastError && (
                  <Alert tone={a.status === "error" || a.status === "connected" ? "warning" : "danger"} title={`Last error: ${a.lastError.code}`} className="md:col-span-3" actions={<Link href={`${base}/integrations/${d.provider}`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">{a.status === "error" || a.status === "connected" ? "Connection details" : "Reconnect"}</Link>}>
                    {a.lastError.message}
                  </Alert>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Activity d={d} />
      <Errors rows={d.errors} />
      {d.provider === "gmail" && <Postmaster d={d as GmailAnalytics} />}
      {d.provider === "microsoft" && <Snds d={d as MicrosoftAnalytics} />}
    </>
  );
}

function Postmaster({ d }: { d: GmailAnalytics }) {
  const { can, summary } = useOrg();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const pm = d.postmaster;
  const connect = async () => {
    setBusy(true);
    try {
      const { authorizationUrl } = await api.analytics.connectPostmaster(summary.id);
      window.location.assign(authorizationUrl);
    } catch (e) {
      const err = asApiError(e);
      toast({ tone: err.code === "demo_unavailable" ? "warning" : "danger", title: err.code === "demo_unavailable" ? "Needs the Mailer API" : "Couldn't start the connection", description: err.message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardHeader
        title="Google Postmaster Tools"
        description="Gmail's view of mail from your domains to personal Gmail accounts, whichever provider sent it. Data appears only for domains you've verified in Postmaster Tools and only when daily volume to Gmail is high enough. Google no longer provides domain or IP reputation ratings."
        actions={pm.state !== "connected" && can("manage") ? <Button size="sm" variant="secondary" loading={busy} onClick={connect}>Connect Postmaster Tools</Button> : undefined}
      />
      {pm.state === "not_connected" ? (
        <p className="mt-3 text-sm text-fg-muted">Not connected. Connecting gives Mailer read-only access to your Postmaster Tools data through Google sign-in. It doesn&apos;t change how mail is sent.</p>
      ) : pm.state === "error" ? (
        <Alert tone="danger" title="Postmaster Tools data couldn't be read" className="mt-3">{pm.error}</Alert>
      ) : (
        <div className="mt-4 space-y-5">
          <p className="text-xs text-fg-subtle">Connected as {pm.connectedAs}.</p>
          {pm.domains.map((x) => <PostmasterDomainView key={x.domain} x={x} />)}
        </div>
      )}
    </Card>
  );
}

function PostmasterDomainView({ x }: { x: PostmasterDomain }) {
  if (x.access !== "verified" || !x.compliance)
    return (
      <div className="rounded-lg border border-line p-4">
        <p className="font-mono text-[13px] text-fg">{x.domain}</p>
        <p className="mt-1 text-sm text-fg-muted">{x.access === "not_verified" ? "Not verified in Postmaster Tools. Verify the domain there to see its data." : "Not enough volume to Gmail for Google to show data."}</p>
      </div>
    );
  return (
    <div className="space-y-4 rounded-lg border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-[13px] text-fg">{x.domain}</p>
        {x.dataThrough && <p className="text-xs text-fg-subtle">Google data through {x.dataThrough}</p>}
      </div>
      <div>
        <h3 className="text-sm font-semibold text-fg">Compliance status</h3>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {x.compliance.map((c) => (
            <li key={c.requirement} className="flex items-start gap-2 text-sm">
              <Badge size="sm" tone={c.status === "compliant" ? "success" : c.status === "needs_work" ? "danger" : "neutral"}>{c.status === "compliant" ? "Meets" : c.status === "needs_work" ? "Needs work" : "N/A"}</Badge>
              <span className="min-w-0"><span className="text-fg">{c.requirement}</span> <span className="text-fg-muted">· {c.detail}</span></span>
            </li>
          ))}
        </ul>
      </div>
      {x.spamRate && (
        <div>
          <h3 className="text-sm font-semibold text-fg">User-reported spam rate</h3>
          <p className="mb-2 text-xs text-fg-muted">Share of Gmail inbox deliveries reported as spam. Days without enough volume are left out.</p>
          <AreaChart
            title="Gmail user-reported spam rate, percent"
            labels={x.spamRate.labels.filter((_, i) => x.spamRate!.values[i] !== null)}
            series={[{ name: "Spam rate (%)", values: x.spamRate.values.filter((v): v is number => v !== null).map((v) => v * 100) }]}
            height={180}
            formatValue={(n) => `${n.toFixed(2)}%`}
          />
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        {x.authentication && (
          <div className="rounded-md bg-subtle p-3 text-sm">
            <p className="text-fg-muted">Authentication passed</p>
            <p className="tabular text-fg">SPF {pctOf(x.authentication.spf, 1)} · DKIM {pctOf(x.authentication.dkim, 1)} · DMARC {pctOf(x.authentication.dmarc, 1)}</p>
          </div>
        )}
        {x.encryption !== undefined && (
          <div className="rounded-md bg-subtle p-3 text-sm">
            <p className="text-fg-muted">Received over TLS</p>
            <p className="tabular text-fg">{pctOf(x.encryption, 1)}</p>
          </div>
        )}
        {x.deliveryErrors && (
          <div className="rounded-md bg-subtle p-3 text-sm">
            <p className="text-fg-muted">Delivery errors</p>
            {x.deliveryErrors.length ? x.deliveryErrors.map((e) => <p key={e.type} className="tabular text-fg">{e.type}: {pctOf(e.ratio, 2)}</p>) : <p className="text-fg">None</p>}
          </div>
        )}
      </div>
    </div>
  );
}

function Snds({ d }: { d: MicrosoftAnalytics }) {
  return (
    <Card>
      <CardHeader title="Microsoft SNDS and JMRP" description="Smart Network Data Services shows how Outlook.com rates mail from specific IP addresses; the Junk Mail Reporting Program forwards complaints for them." />
      {d.snds.applicable ? (
        <ul className="mt-3 divide-y divide-line-subtle">
          {d.snds.ips.map((ip) => (
            <li key={ip.ip} className="flex justify-between py-2 text-sm"><span className="font-mono">{ip.ip}</span><span>{ip.filterResult} · {pctOf(ip.complaintRate)}</span></li>
          ))}
        </ul>
      ) : (
        <Alert tone="info" title="Not applicable to how you send" className="mt-3">{d.snds.reason}</Alert>
      )}
    </Card>
  );
}

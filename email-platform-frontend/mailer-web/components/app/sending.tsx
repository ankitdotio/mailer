"use client";

/**
 * Sending management: account health, campaign sending status, the unified message log and
 * each provider's rules. Everything here reads the API's normalized records (OutboundMessage,
 * CampaignSending, AccountSendingHealth, ProviderSendingRules); there's no provider-specific
 * logic in this file. Figures are as of the API's last update: nothing animates progress.
 */
import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, ChevronRight, Inbox, RefreshCw, RotateCcw, Send, ShieldCheck } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  CampaignLifecycle,
  CampaignStatusBadge,
  DataTable,
  Drawer,
  EmptyState,
  ErrorState,
  Modal,
  Pagination,
  ProviderLogo,
  SearchInput,
  Select,
  Skeleton,
  cn,
  useToast,
  type Column,
} from "@mailer/ui";
import {
  api,
  type AccountSendingHealth,
  type ApiError,
  type CampaignSending,
  type FailureCategory,
  type MessageQuery,
  type MessageStatus,
  type OutboundMessage,
  type OutboundMessageDetail,
  type ProviderKey,
  type ProviderSendingRules,
  type SendingOperation,
} from "@/lib/api";
import { fmtDateTime, fmtN, presetRange, todayInTz, addDays } from "@/lib/analytics";
import { accountStateInfo, actionInfo, failureInfo, messageStatusInfo, newIdempotencyKey, retryBasisInfo, statusOrder } from "@/lib/sending";
import { saveFile, SaveCancelled } from "@/lib/save-file";
import { useOrg } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { PageTitle } from "./shell";
import { DemoDataBadge, providerName } from "./common";
import { ErrorNotice, Facts, Loader, SubNav, asApiError, useBase } from "./kit";
import { DataThrough, RangeControl, useDebounced, type RangeValue } from "./analytics-kit";

const RETENTION_DAYS = 30;
const providers: ProviderKey[] = ["ses", "gmail", "microsoft", "zoho"];

function SendingNav({ active }: { active: "overview" | "activity" | "rules" }) {
  const base = useBase();
  return (
    <SubNav
      items={[
        { href: `${base}/sending`, label: "Overview", active: active === "overview" },
        { href: `${base}/sending/activity`, label: "Message activity", active: active === "activity" },
        { href: `${base}/sending/rules`, label: "Provider rules", active: active === "rules" },
      ]}
    />
  );
}

export function MessageStatusBadge({ s, size }: { s: MessageStatus; size?: "sm" }) {
  return <Badge size={size} tone={messageStatusInfo[s].tone}>{messageStatusInfo[s].label}</Badge>;
}

function ActionLink({ action, href, className }: { action: OutboundMessage["action"]; href: string | null; className?: string }) {
  if (!actionInfo[action].needsYou || !href) return null;
  return <Link href={href} className={cn("text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg", className)}>{actionInfo[action].label}</Link>;
}

/** "Will it retry?" in one line, from the API's retry state. */
function retryLine(m: Pick<OutboundMessage, "status" | "retry" | "action">) {
  if (m.status === "retry_scheduled" && m.retry?.nextAttemptAt) return `Retries at ${fmtDateTime(m.retry.nextAttemptAt)} (attempt ${m.retry.attempt + 1} of ${m.retry.maxAttempts})`;
  if (m.status === "held") return m.retry?.basisDetail ?? "On hold";
  if (m.status === "failed") return m.retry?.basisDetail ?? "Not retrying";
  if (m.status === "queued" && m.retry?.basisDetail) return m.retry.basisDetail;
  return null;
}

/* ================================================================== */
/* Overview                                                            */
/* ================================================================== */

export function SendingPage() {
  const { summary } = useOrg();
  const base = useBase();
  const [tick, setTick] = React.useState(0);
  const r = useLoad(() => api.sending.overview(summary.id), [summary.id, tick]);
  return (
    <>
      <PageTitle
        title="Sending"
        description="Every sending account, what's queued or retrying, and why a message failed. Mailer sends each campaign only through the provider you chose."
        badge={<DemoDataBadge />}
        actions={<Button variant="secondary" size="sm" leadingIcon={<RefreshCw />} loading={r.loading && !!r.data} onClick={() => setTick((t) => t + 1)}>Refresh</Button>}
      />
      <SendingNav active="overview" />
      <Loader r={r} what="sending status" skeleton={<div className="space-y-6"><Skeleton className="h-64" /><Skeleton className="h-48" /></div>}>
        {(d) => (
          <div className="space-y-6">
            <div className="flex justify-end"><DataThrough at={d.dataThrough} /></div>
            <Card padding="none">
              <div className="p-5 pb-3">
                <h2 className="text-base font-semibold text-fg">Sending accounts</h2>
                <p className="mt-0.5 text-sm text-fg-muted">Each provider has its own limits and retry rules. When one can&apos;t send, its messages wait for it; they&apos;re never moved to another provider.</p>
              </div>
              {d.accounts.length === 0 ? (
                <EmptyState compact icon={<Send />} title="No sending accounts yet" description="Verify a domain for Amazon SES or connect a mailbox to start sending." action={<Link href={`${base}/integrations`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Open Integrations</Link>} />
              ) : (
                <ul className="divide-y divide-line-subtle border-t border-line-subtle">
                  {d.accounts.map((a) => <AccountRow key={a.provider + a.accountId} a={a} />)}
                </ul>
              )}
            </Card>
            <Card padding="none">
              <div className="p-5 pb-3">
                <h2 className="text-base font-semibold text-fg">Campaigns in progress or needing attention</h2>
                <p className="mt-0.5 text-sm text-fg-muted">Counts are Mailer&apos;s records as of the time above. Refresh to update.</p>
              </div>
              {d.campaigns.length === 0 ? (
                <EmptyState compact icon={<CheckCircle2 />} title="Nothing in progress" description="Queued, sending, paused and partly sent campaigns appear here." />
              ) : (
                <ul className="divide-y divide-line-subtle border-t border-line-subtle">
                  {d.campaigns.map((c) => (
                    <li key={c.id}>
                      <Link href={`${base}/campaigns/${c.id}`} className="flex flex-col gap-2 px-5 py-4 hover:bg-hover sm:flex-row sm:items-center">
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-center gap-2">
                            <span className="truncate font-medium text-fg">{c.name}</span>
                            <CampaignStatusBadge state={c.state} />
                          </p>
                          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-muted">
                            {c.provider && <span className="inline-flex items-center gap-1.5"><ProviderLogo provider={c.provider} size={14} />{providerName[c.provider]}</span>}
                            <span className="tabular">{fmtN(c.sending.counts.accepted)} of {fmtN(c.sending.recipients)} accepted</span>
                            {c.sending.counts.queued > 0 && <span className="tabular">{fmtN(c.sending.counts.queued)} queued</span>}
                            {c.sending.counts.retry_scheduled > 0 && <span className="tabular text-warning-fg">{fmtN(c.sending.counts.retry_scheduled)} retrying</span>}
                            {c.sending.counts.held > 0 && <span className="tabular text-warning-fg">{fmtN(c.sending.counts.held)} on hold</span>}
                            {c.sending.counts.failed > 0 && <span className="tabular text-danger-fg">{fmtN(c.sending.counts.failed)} failed</span>}
                            <span>{c.sending.running ? "Still running" : "Not running"}</span>
                          </p>
                          {c.sending.issue && <p className="mt-1 text-sm text-fg-muted">{c.sending.issue.title}{actionInfo[c.sending.issue.action].needsYou ? ` · ${actionInfo[c.sending.issue.action].label} needed` : ""}</p>}
                        </div>
                        <ChevronRight className="hidden size-4 text-fg-subtle sm:block" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader title="Last 24 hours" description="Messages by their current status." />
                <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {(["accepted", "retry_scheduled", "queued", "failed"] as MessageStatus[]).map((s) => (
                    <li key={s}>
                      <Link href={`${base}/sending/activity?status=${s}&range=1d`} className="block rounded-lg border border-line p-3 hover:bg-hover">
                        <span className="block text-xs text-fg-muted">{messageStatusInfo[s].label}</span>
                        <span className="tabular mt-1 block text-xl font-semibold text-fg">{fmtN(d.last24h[s] ?? 0)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Card>
              <Card>
                <CardHeader title="Why messages failed or are retrying" description="Last 24 hours, by Mailer's failure categories." />
                {d.failures24h.length === 0 ? (
                  <EmptyState compact icon={<ShieldCheck />} title="No failures in the last 24 hours" />
                ) : (
                  <ul className="mt-4 space-y-2">
                    {d.failures24h.map((f) => (
                      <li key={f.category}>
                        <Link href={`${base}/sending/activity?category=${f.category}&range=1d`} className="flex items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm hover:bg-hover">
                          <span className="min-w-0"><span className="text-fg">{failureInfo[f.category].label}</span><span className="block text-xs text-fg-muted">{failureInfo[f.category].description}</span></span>
                          <span className="tabular text-fg">{fmtN(f.count)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </div>
        )}
      </Loader>
    </>
  );
}

function AccountRow({ a }: { a: AccountSendingHealth }) {
  const st = accountStateInfo[a.state];
  return (
    <li className="grid gap-3 px-5 py-4 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_auto] md:items-center">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2">
          <ProviderLogo provider={a.provider} size={20} />
          <span className="font-medium text-fg">{providerName[a.provider]}</span>
          <Badge size="sm" tone={st.tone}>{st.label}</Badge>
        </p>
        <p className="mt-1 truncate text-xs text-fg-muted">{a.route === "domain" ? "Verified domain" : "Connected mailbox"}: {a.label}</p>
        <p className="mt-1 text-sm text-fg-muted">{a.detail}</p>
      </div>
      <div className="space-y-1 text-xs text-fg-muted">
        <p className="tabular">{fmtN(a.queued)} waiting · {fmtN(a.retrying)} retrying</p>
        {a.resumeBasis && a.resumeBasis !== "none" && <p>{a.resumesAt ? `Next attempt ${fmtDateTime(a.resumesAt)}` : "Resumes"} · {retryBasisInfo[a.resumeBasis]}</p>}
        {a.capacity && <p>{a.capacity.dailyLimit !== null ? `${fmtN(a.capacity.sentToday)} of ${fmtN(a.capacity.dailyLimit)} today` : a.capacity.basis}</p>}
      </div>
      <div className="md:text-right">
        {a.actionHref && (actionInfo[a.action].needsYou ? (
          <Link href={a.actionHref} className="inline-flex h-8 items-center rounded-md bg-accent px-3 text-sm font-medium text-fg-on-accent hover:bg-accent/90">{actionInfo[a.action].label}</Link>
        ) : (
          <Link href={a.actionHref} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">View messages</Link>
        ))}
      </div>
    </li>
  );
}

/* ================================================================== */
/* Message activity                                                    */
/* ================================================================== */

const STATUS_PARAM = new Set<string>(statusOrder);
const CATEGORY_PARAM = new Set<string>(Object.keys(failureInfo));

export function ActivityPage() {
  const { summary } = useOrg();
  const { toast } = useToast();
  const sp = useSearchParams();
  const today = todayInTz();
  const minDate = addDays(today, -(RETENTION_DAYS - 1));
  const initialRange = (): RangeValue => (sp.get("range") === "1d" ? { preset: "custom", from: addDays(today, -1), to: today } : { preset: "7d", ...presetRange("7d") });
  const [range, setRange] = React.useState<RangeValue>(initialRange);
  const [provider, setProvider] = React.useState<ProviderKey | "">("");
  const [campaign, setCampaign] = React.useState<string>(sp.get("campaign") ?? "");
  const [sender, setSender] = React.useState("");
  const [status, setStatus] = React.useState<MessageStatus | "">(STATUS_PARAM.has(sp.get("status") ?? "") ? (sp.get("status") as MessageStatus) : "");
  const [category, setCategory] = React.useState<FailureCategory | "">(CATEGORY_PARAM.has(sp.get("category") ?? "") ? (sp.get("category") as FailureCategory) : "");
  const [q, setQ] = React.useState("");
  const dq = useDebounced(q);
  const [page, setPage] = React.useState(1);
  const [open, setOpen] = React.useState<string | null>(null);
  const [exporting, setExporting] = React.useState(false);
  useOnChange([sp, today], () => {
    setStatus(STATUS_PARAM.has(sp.get("status") ?? "") ? (sp.get("status") as MessageStatus) : "");
    setCategory(CATEGORY_PARAM.has(sp.get("category") ?? "") ? (sp.get("category") as FailureCategory) : "");
    setCampaign(sp.get("campaign") ?? "");
    setRange(sp.get("range") === "1d" ? { preset: "custom", from: addDays(today, -1), to: today } : { preset: "7d", ...presetRange("7d") });
  });
  useOnChange([range.from, range.to, provider, campaign, sender, status, category, dq], () => setPage(1));
  const campaigns = useLoad(() => api.campaigns.list(summary.id, { sort: "updated", dir: "desc", page: 1, pageSize: 100 }), [summary.id]);
  const query: MessageQuery = {
    from: range.from,
    to: range.to,
    provider: provider || undefined,
    campaignId: campaign && campaign !== "api" ? campaign : undefined,
    source: campaign === "api" ? "api" : undefined,
    senderEmail: sender || undefined,
    status: status || undefined,
    category: category || undefined,
    q: dq || undefined,
    page,
    pageSize: 50,
  };
  const r = useLoad(() => api.sending.messages(summary.id, query), [summary.id, JSON.stringify(query)]);
  const filtered = !!(provider || campaign || sender || status || category || dq);
  const clear = () => {
    setProvider("");
    setCampaign("");
    setSender("");
    setStatus("");
    setCategory("");
    setQ("");
  };
  const total = r.data ? Object.values(r.data.counts).reduce((a, b) => a + (b ?? 0), 0) : undefined;
  const doExport = async () => {
    setExporting(true);
    try {
      const { page: _p, pageSize: _s, ...rest } = query;
      void _p;
      void _s;
      const blob = await api.sending.exportMessages(summary.id, rest);
      await saveFile(`mailer-messages-${range.from}-to-${range.to}.csv`, blob);
      toast({ tone: "success", title: "Export ready" });
    } catch (e) {
      if (!(e instanceof SaveCancelled)) toast({ tone: "danger", title: "Export failed", description: asApiError(e).message });
    } finally {
      setExporting(false);
    }
  };

  const cols: Column<OutboundMessage>[] = [
    { id: "t", header: "Last update", cell: (m) => <span className="whitespace-nowrap text-xs text-fg-muted">{fmtDateTime(m.timestamps.lastAttemptAt ?? m.timestamps.createdAt)}</span>, hideBelow: "md" },
    {
      id: "r",
      header: "Recipient",
      cell: (m) => (
        <div className="min-w-0">
          <p className="max-w-[15rem] truncate text-sm text-fg">{m.recipient.email}</p>
          <p className="truncate text-xs text-fg-muted md:hidden">{providerName[m.provider]} · {fmtDateTime(m.timestamps.lastAttemptAt ?? m.timestamps.createdAt)}</p>
        </div>
      ),
    },
    {
      id: "s",
      header: "Status",
      cell: (m) => (
        <div className="min-w-0 space-y-0.5">
          <MessageStatusBadge s={m.status} size="sm" />
          {m.error && m.status !== "accepted" && <p className="max-w-[16rem] truncate text-xs text-fg-muted">{failureInfo[m.error.category].label}</p>}
        </div>
      ),
    },
    { id: "p", header: "Provider", cell: (m) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-fg-muted"><ProviderLogo provider={m.provider} size={16} />{providerName[m.provider]}</span>, hideBelow: "lg" },
    { id: "c", header: "Campaign", cell: (m) => <span className="block max-w-[12rem] truncate text-xs text-fg-muted">{m.campaignName ?? "API"}</span>, hideBelow: "xl" },
    { id: "f", header: "Sender", cell: (m) => <span className="block max-w-[13rem] truncate text-xs text-fg-muted">{m.sender.email}</span>, hideBelow: "wide" },
    { id: "n", header: "Retry", cell: (m) => <span className="block max-w-[14rem] truncate text-xs text-fg-muted">{m.status === "retry_scheduled" && m.retry?.nextAttemptAt ? `At ${fmtDateTime(m.retry.nextAttemptAt)}` : m.status === "failed" ? (actionInfo[m.action].needsYou ? actionInfo[m.action].label : "No") : "—"}</span>, hideBelow: "lg" },
  ];

  return (
    <>
      <PageTitle title="Message activity" description="One row per message, from every provider. Each shows who sent it, what the provider answered and whether Mailer will try again." badge={<DemoDataBadge />} actions={<Button variant="secondary" size="sm" loading={exporting} disabled={!r.data?.total} onClick={doExport}>Export CSV</Button>} />
      <SendingNav active="activity" />
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <RangeControl value={range} onChange={setRange} maxDays={RETENTION_DAYS} minDate={minDate} />
        {r.data && <DataThrough at={r.data.dataThrough} />}
      </div>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <div className="sm:w-72"><SearchInput aria-label="Search recipient" placeholder="Search recipient address" value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} /></div>
        <div className="sm:w-44"><Select aria-label="Filter by provider" size="sm" value={provider || "all"} onValueChange={(v) => setProvider(v === "all" ? "" : (v as ProviderKey))} options={[{ value: "all", label: "All providers" }, ...providers.map((p) => ({ value: p, label: providerName[p] }))]} /></div>
        <div className="sm:w-56"><Select aria-label="Filter by campaign" size="sm" value={campaign || "all"} onValueChange={(v) => setCampaign(v === "all" ? "" : v)} options={[{ value: "all", label: "All campaigns and API" }, { value: "api", label: "API sends only" }, ...(campaigns.data?.items.filter((c) => c.state !== "draft" && c.state !== "scheduled").map((c) => ({ value: c.id, label: c.name })) ?? [])]} /></div>
        <div className="sm:w-56"><Select aria-label="Filter by sender" size="sm" value={sender || "all"} onValueChange={(v) => setSender(v === "all" ? "" : v)} options={[{ value: "all", label: "All senders" }, ...(r.data?.senders ?? []).map((s) => ({ value: s, label: s }))]} /></div>
        <div className="sm:w-48"><Select aria-label="Filter by failure reason" size="sm" value={category || "all"} onValueChange={(v) => setCategory(v === "all" ? "" : (v as FailureCategory))} options={[{ value: "all", label: "Any reason" }, ...Object.entries(failureInfo).map(([k, v]) => ({ value: k, label: v.label }))]} /></div>
        {filtered && <Button variant="ghost" size="sm" onClick={clear}>Clear filters</Button>}
      </div>
      <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Filter by status">
        {(["", ...statusOrder] as const).map((k) => {
          const cnt = k === "" ? total : r.data?.counts[k];
          if (k && !cnt && status !== k) return null;
          return (
            <button key={k || "all"} type="button" aria-pressed={status === k} onClick={() => setStatus(k)} className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors", status === k ? "border-accent bg-accent/10 text-fg" : "border-line text-fg-muted hover:text-fg")}>
              {k === "" ? "All" : messageStatusInfo[k].label}
              {cnt !== undefined && <span className="tabular text-xs text-fg-subtle">{fmtN(cnt)}</span>}
            </button>
          );
        })}
      </div>
      {r.error && !r.data ? (
        <Card padding="none"><ErrorState title="Couldn't load message activity" description={r.error.message} onRetry={r.reload} /></Card>
      ) : (
        <Card padding="none" className={cn(r.loading && r.data && "opacity-60 transition-opacity")}>
          <DataTable
            columns={cols}
            rows={r.data?.items ?? []}
            rowId={(m) => m.id}
            loading={r.loading && !r.data}
            density="compact"
            onRowClick={(m) => setOpen(m.id)}
            caption="Messages"
            empty={filtered ? <EmptyState compact icon={<Inbox />} title="No messages match" description="Try another date range or filter." action={<Button size="sm" variant="secondary" onClick={clear}>Clear filters</Button>} /> : <EmptyState compact icon={<Inbox />} title="No messages in this period" description="Messages appear here once a campaign or API send starts." />}
          />
          {r.data && r.data.total > r.data.pageSize && (
            <div className="border-t border-line-subtle p-3">
              <Pagination page={r.data.page} pageCount={Math.ceil(r.data.total / r.data.pageSize)} onPageChange={setPage} totalItems={r.data.total} pageSize={r.data.pageSize} />
            </div>
          )}
        </Card>
      )}
      <MessageDrawer id={open} onClose={() => setOpen(null)} />
    </>
  );
}

export function MessageDrawer({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { summary } = useOrg();
  const base = useBase();
  const r = useLoad(() => (id ? api.sending.message(summary.id, id) : Promise.resolve(null)), [summary.id, id]);
  const m = r.data;
  const href = (x: OutboundMessageDetail): string | null => {
    switch (x.action) {
      case "reconnect":
        return `${base}/integrations/${x.provider}`;
      case "fix_sender":
        return `${base}/senders`;
      case "review_recipient":
        return x.recipient.contactId ? `${base}/contacts/${x.recipient.contactId}` : null;
      case "retry":
        return x.campaignId ? `${base}/campaigns/${x.campaignId}` : null;
      case "contact_support":
        return `${base}/help`;
      default:
        return null;
    }
  };
  return (
    <Drawer open={!!id} onOpenChange={(o) => !o && onClose()} title={m?.recipient.email ?? "Message"} description={m ? messageStatusInfo[m.status].description : undefined} width={560}>
      {r.loading && !m ? (
        <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-48" /></div>
      ) : r.error ? (
        <ErrorState title={r.error.code === "not_found" ? "Message not found" : "Couldn't load this message"} description={r.error.message} onRetry={r.error.code === "not_found" ? undefined : r.reload} />
      ) : m ? (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <MessageStatusBadge s={m.status} />
            <span className="inline-flex items-center gap-1.5 text-sm text-fg-muted"><ProviderLogo provider={m.provider} size={16} />Sent through {providerName[m.provider]}</span>
          </div>
          {m.error && m.status !== "accepted" && (
            <Alert tone={m.status === "failed" ? "danger" : "warning"} title={failureInfo[m.error.category].label} actions={<ActionLink action={m.action} href={href(m)} />}>
              <p>{m.error.explanation}</p>
              <p className="mt-1 font-mono text-xs">{m.error.httpStatus ? `${m.error.httpStatus} · ` : ""}{m.error.providerMessage}</p>
            </Alert>
          )}
          <section>
            <h3 className="text-sm font-semibold text-fg">Will it retry?</h3>
            <p className="mt-1 text-sm text-fg-muted">
              {m.status === "accepted" ? "No need: the provider accepted it." : m.status === "retry_scheduled" ? retryLine(m) : retryLine(m) ?? messageStatusInfo[m.status].description}
            </p>
            {m.retry && m.retry.basis !== "none" && <p className="mt-1 text-xs text-fg-subtle">Timing: {retryBasisInfo[m.retry.basis]}. {m.status === "retry_scheduled" ? m.retry.basisDetail : ""}</p>}
            <p className="mt-1 text-xs text-fg-subtle">{actionInfo[m.action].needsYou ? `Action needed: ${actionInfo[m.action].description}` : "No action needed from you."}</p>
          </section>
          <Facts
            items={[
              ["Campaign", m.campaignId ? <Link key="c" href={`${base}/campaigns/${m.campaignId}`} className="text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">{m.campaignName}</Link> : "API send"],
              ["Subject", m.subject],
              ["Sender", m.sender.email],
              ["Account", m.sender.account],
              ["Recipient", m.recipient.contactId ? <Link key="r" href={`${base}/contacts/${m.recipient.contactId}`} className="text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">{m.recipient.email}</Link> : m.recipient.email],
              ["Created", fmtDateTime(m.timestamps.createdAt)],
              ["Accepted", m.timestamps.acceptedAt ? fmtDateTime(m.timestamps.acceptedAt) : "—"],
              ["Failed", m.timestamps.failedAt ? fmtDateTime(m.timestamps.failedAt) : "—"],
            ]}
          />
          <section className="space-y-2 rounded-md bg-subtle p-3 text-xs">
            <p><span className="text-fg-muted">Mailer message ID: </span><span className="break-all font-mono text-fg">{m.id}</span></p>
            <p>
              <span className="text-fg-muted">Provider message ID: </span>
              {m.providerMessageIdHidden ? <span className="text-fg-muted">Only Owners and Admins can see it.</span> : m.providerMessageId ? <span className="break-all font-mono text-fg">{m.providerMessageId}</span> : <span className="text-fg-muted">{m.providerIdNote ?? (m.status === "accepted" ? "None recorded." : "None yet: the provider hasn't accepted it.")}</span>}
            </p>
            <p><span className="text-fg-muted">Idempotency key: </span><span className="break-all font-mono text-fg">{m.idempotencyKey}</span></p>
            <p className="text-fg-subtle">Every attempt reuses the same key, so a retry can&apos;t send this message twice.</p>
          </section>
          <section>
            <h3 className="text-sm font-semibold text-fg">Attempts</h3>
            {m.attempts.length === 0 ? (
              <p className="mt-1 text-sm text-fg-muted">No attempts yet.</p>
            ) : (
              <ol className="mt-2 space-y-2">
                {m.attempts.map((a) => (
                  <li key={a.n} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-sm">
                    <span className="tabular w-5 text-fg-subtle">{a.n}</span>
                    <span className="text-fg-muted">{fmtDateTime(a.at)}</span>
                    <Badge size="sm" tone={a.outcome === "accepted" ? "success" : "danger"}>{a.outcome === "accepted" ? "Accepted" : "Error"}</Badge>
                    <span className="font-mono text-xs text-fg-muted">{[a.httpStatus, a.code].filter(Boolean).join(" ")}</span>
                    {a.retryAfterSeconds !== null && <span className="text-xs text-fg-muted">Retry-After {a.retryAfterSeconds}s, honoured</span>}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      ) : null}
    </Drawer>
  );
}

/* ================================================================== */
/* Provider rules                                                      */
/* ================================================================== */

const retryAfterWord = { honored: "Always honoured", honored_when_sent: "Honoured when the provider sends one", not_sent: "Not sent by this provider" } as const;

export function RulesPage() {
  const { summary } = useOrg();
  const r = useLoad(() => api.sending.rules(summary.id), [summary.id]);
  return (
    <>
      <PageTitle title="Provider rules" description="The limits, retry rules and error handling Mailer applies to each provider. Every provider is handled separately; no rule is assumed to work for all of them." />
      <SendingNav active="rules" />
      <Card className="mb-6">
        <CardHeader title="One record for every provider" description="Each provider has its own adapter in Mailer's backend. Every adapter writes the same message record, so campaign pages and this log don't depend on which provider sent the message." />
        <ul className="mt-4 grid gap-x-6 gap-y-2 text-sm text-fg-muted sm:grid-cols-2 lg:grid-cols-4">
          {["Mailer message ID", "Provider message ID", "Organization (tenant) ID", "Provider", "Sender identity", "Status", "Timestamps", "Error and retry state"].map((x) => (
            <li key={x} className="flex items-center gap-2"><CheckCircle2 className="size-4 text-success" aria-hidden />{x}</li>
          ))}
        </ul>
      </Card>
      <Loader r={r} what="provider rules" skeleton={<div className="space-y-6"><Skeleton className="h-72" /><Skeleton className="h-72" /></div>}>
        {(rules) => <div className="space-y-6">{rules.map((x) => <RuleCard key={x.provider} x={x} />)}</div>}
      </Loader>
    </>
  );
}

function RuleCard({ x }: { x: ProviderSendingRules }) {
  const cols: Column<ProviderSendingRules["errors"][number]>[] = [
    { id: "c", header: "Provider error", cell: (e) => <span className="font-mono text-xs text-fg">{e.code}</span> },
    { id: "k", header: "Category", cell: (e) => <span className="whitespace-nowrap text-xs text-fg-muted">{failureInfo[e.category].label}</span>, hideBelow: "md" },
    { id: "r", header: "Mailer retries", cell: (e) => <Badge size="sm" tone={e.retries ? "info" : "neutral"}>{e.retries ? "Yes" : "No"}</Badge> },
    { id: "a", header: "You", cell: (e) => <span className="whitespace-nowrap text-xs text-fg-muted">{actionInfo[e.action].needsYou ? actionInfo[e.action].label : "Nothing to do"}</span>, hideBelow: "lg" },
    { id: "m", header: "Meaning", cell: (e) => <span className="block min-w-[14rem] text-xs text-fg-muted">{e.meaning}</span>, hideBelow: "xl" },
  ];
  return (
    <Card padding="none">
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <ProviderLogo provider={x.provider} size={22} />
          <h2 className="text-base font-semibold text-fg">{providerName[x.provider]}</h2>
          <Badge size="sm" tone="neutral">Sends from a {x.route.accountNoun}</Badge>
          <Badge size="sm" tone="neutral">{x.route.allowedTypes.map((t) => (t === "broadcast" ? "Broadcast" : "Outreach")).join(" and ")}</Badge>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold text-fg">Limits</h3>
            <dl className="mt-2 space-y-2 text-sm">
              {x.limits.map((l) => (
                <div key={l.label}>
                  <dt className="text-xs text-fg-subtle">{l.label}</dt>
                  <dd className="text-fg">{l.value} <span className="text-xs text-fg-subtle">· {l.source}</span></dd>
                </div>
              ))}
            </dl>
          </div>
          <div>
            <h3 className="text-sm font-semibold text-fg">Retries</h3>
            <p className="mt-2 text-sm text-fg-muted">{x.retry.strategy}</p>
            <dl className="mt-2 grid grid-cols-2 gap-2 text-sm">
              <div><dt className="text-xs text-fg-subtle">Retry-After</dt><dd className="text-fg">{retryAfterWord[x.retry.retryAfter]}</dd></div>
              <div><dt className="text-xs text-fg-subtle">Attempts</dt><dd className="text-fg">Up to {x.retry.maxAttempts} within {x.retry.window}</dd></div>
            </dl>
            <p className="mt-1 text-xs text-fg-subtle">{x.retry.source}</p>
          </div>
        </div>
        {x.notes.length > 0 && <ul className="list-disc space-y-1 pl-5 text-sm text-fg-muted">{x.notes.map((nt) => <li key={nt}>{nt}</li>)}</ul>}
      </div>
      <DataTable columns={cols} rows={x.errors} rowId={(e) => e.code} density="compact" caption={`${providerName[x.provider]} errors`} />
    </Card>
  );
}

/* ================================================================== */
/* Campaign sending panel                                              */
/* ================================================================== */

/** Sending configuration and status for one launched campaign. Used on the campaign page. */
export function CampaignSendingPanel({ campaignId, tick, onChanged, onStatus }: { campaignId: string; tick: number; onChanged: () => void; onStatus?: (s: CampaignSending | null) => void }) {
  const { summary, can } = useOrg();
  const base = useBase();
  const [own, setOwn] = React.useState(0);
  const r = useLoad(() => api.sending.campaign(summary.id, campaignId), [summary.id, campaignId, tick, own]);
  React.useEffect(() => onStatus?.(r.data ?? null), [r.data, onStatus]);
  const [retrying, setRetrying] = React.useState(false);
  if (r.loading && !r.data) return <Skeleton className="mb-6 h-72" />;
  if (r.error && !r.data) return <Alert tone="warning" title="Couldn't load sending status" className="mb-6" actions={<Button size="sm" variant="secondary" onClick={r.reload}>Try again</Button>}>{r.error.message}</Alert>;
  const s = r.data!;
  const seg = statusOrder.filter((k) => s.counts[k] > 0);
  const issueTone = !s.issue ? "info" : actionInfo[s.issue.action].needsYou ? (s.state === "failed" || s.issue.category === "auth_failure" ? "danger" : "warning") : "info";
  return (
    <div className="mb-6 space-y-4">
      {s.issue && (
        <Alert
          tone={issueTone}
          title={s.issue.title}
          actions={
            s.issue.action === "retry" && s.retriableFailed > 0 && can("edit") ? (
              <Button size="sm" leadingIcon={<RotateCcw />} onClick={() => setRetrying(true)}>Retry {fmtN(s.retriableFailed)}</Button>
            ) : s.issue.actionHref && actionInfo[s.issue.action].needsYou ? (
              <Link href={s.issue.actionHref} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">{actionInfo[s.issue.action].label}</Link>
            ) : undefined
          }
        >
          <p>{s.issue.detail}</p>
          <p className="mt-1 text-xs">{s.issue.willRetry ? `Mailer will retry${s.issue.nextAttemptAt ? `; next attempt ${fmtDateTime(s.issue.nextAttemptAt)}` : ""}.` : "Mailer isn't retrying these on its own."} {actionInfo[s.issue.action].needsYou ? `Action needed: ${actionInfo[s.issue.action].description}` : "No action needed from you."}</p>
        </Alert>
      )}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <CampaignLifecycle state={s.state} stoppedAt={s.stoppedAt} />
          </div>
          <Button variant="ghost" size="sm" leadingIcon={<RefreshCw />} loading={r.loading} onClick={() => setOwn((t) => t + 1)}>Refresh</Button>
        </div>
        <p className="mt-4 text-sm text-fg">{s.stateDetail}</p>
        <p className="mt-1 text-xs text-fg-muted">{s.state === "queued" ? "Waiting to start: nothing has been sent yet." : s.running ? "Still running: Mailer is sending or retrying." : "Not running: nothing more will be sent unless you act."} As of {fmtDateTime(s.updatedAt)}. Refresh to update.</p>
        {seg.length > 0 && (
          <>
            <div className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-subtle" role="img" aria-label={seg.map((k) => `${messageStatusInfo[k].label} ${s.counts[k]}`).join(", ")}>
              {seg.map((k) => (
                <span key={k} className={cn("h-full", { success: "bg-success", warning: "bg-warning", info: "bg-info", danger: "bg-danger", neutral: "bg-fg-subtle/50", accent: "bg-accent" }[messageStatusInfo[k].tone])} style={{ width: `${(s.counts[k] / Math.max(1, s.recipients)) * 100}%` }} />
              ))}
            </div>
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
              {seg.map((k) => (
                <li key={k}>
                  <Link href={`${base}/sending/activity?campaign=${s.campaignId}&status=${k}`} className="hover:underline">
                    <span className="text-fg-muted">{messageStatusInfo[k].label} </span>
                    <span className="tabular font-medium text-fg">{fmtN(s.counts[k])}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="mt-5 border-t border-line-subtle pt-5">
          <Facts
            cols={3}
            items={[
              ["Provider", <span key="p" className="inline-flex items-center gap-1.5"><ProviderLogo provider={s.provider} size={16} />{providerName[s.provider]}</span>],
              ["Sender identity", `${s.sender.name} <${s.sender.email}>`],
              [s.route.accountNoun[0]!.toUpperCase() + s.route.accountNoun.slice(1), <span key="a">{s.account.label}{s.account.status !== "ready" && <Badge size="sm" tone="danger" className="ml-2">{s.account.statusReason ?? "Can't send"}</Badge>}</span>],
              ["Recipients", fmtN(s.recipients)],
              ["Provider capacity", s.capacity ? (s.capacity.dailyLimit !== null ? `${fmtN(s.capacity.remainingToday ?? 0)} of ${fmtN(s.capacity.dailyLimit)} left today` : s.capacity.basis) : "Not reported"],
              ["Estimated usage", `${fmtN(s.usage.planMessages)} messages from your plan${s.usage.planRemaining !== null ? ` (${fmtN(s.usage.planRemaining)} left this month)` : ""}`],
            ]}
          />
          {s.usage.providerNote && <p className="mt-2 text-xs text-fg-subtle">{s.usage.providerNote}</p>}
        </div>
      </Card>
      {(s.failures.length > 0 || s.operations.length > 0) && (
        <Card>
          <CardHeader title="Failures and retries" actions={<Link href={`${base}/sending/activity?campaign=${s.campaignId}&status=failed`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">View failed messages</Link>} />
          {s.failures.length > 0 && (
            <ul className="mt-3 divide-y divide-line-subtle">
              {s.failures.map((f) => (
                <li key={f.category} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-sm">
                  <span className="min-w-0 flex-1"><span className="text-fg">{failureInfo[f.category].label}</span><span className="block text-xs text-fg-muted">{failureInfo[f.category].description}</span></span>
                  <span className="tabular text-fg">{fmtN(f.count)}</span>
                  <Badge size="sm" tone={f.retriable ? "info" : "neutral"}>{f.retriable ? "Can retry" : actionInfo[f.action].needsYou ? actionInfo[f.action].label : "Won't retry"}</Badge>
                </li>
              ))}
            </ul>
          )}
          {s.operations.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-semibold text-fg">Retry requests</h3>
              <ul className="mt-2 space-y-1.5 text-sm">
                {s.operations.map((o) => (
                  <li key={o.id} className="text-fg-muted">
                    <Badge size="sm" tone={o.status === "rejected" ? "danger" : o.status === "completed" ? "success" : "info"}>{o.status === "accepted" ? "Accepted" : o.status === "completed" ? "Completed" : "Rejected"}</Badge> {o.detail} <span className="text-xs text-fg-subtle">{o.requestedBy} · {fmtDateTime(o.requestedAt)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      )}
      <RetryDialog open={retrying} onOpenChange={setRetrying} s={s} onDone={() => { setOwn((t) => t + 1); onChanged(); }} />
    </div>
  );
}

/**
 * One idempotency key per dialog: a double click or a "Try again" after a network error sends
 * the same key, so the API returns the same operation instead of retrying twice.
 */
function RetryDialog({ open, onOpenChange, s, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; s: CampaignSending; onDone: () => void }) {
  const { summary } = useOrg();
  const { toast } = useToast();
  const key = React.useRef<string>("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<ApiError | null>(null);
  const [result, setResult] = React.useState<SendingOperation | null>(null);
  useOnChange([open], () => {
    if (open) {
      setError(null);
      setResult(null);
    }
  });
  React.useEffect(() => {
    if (open) key.current = newIdempotencyKey("retry");
  }, [open]);
  const go = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const op = await api.sending.retryFailed(summary.id, s.campaignId, { idempotencyKey: key.current });
      setResult(op);
      toast({ tone: "success", title: "Retry accepted", description: `${fmtN(op.messages)} messages are queued again on ${providerName[s.provider]}.` });
      onDone();
    } catch (e) {
      setError(asApiError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      busy={busy}
      title={result ? "Retry accepted" : `Retry ${fmtN(s.retriableFailed)} failed messages?`}
      description={result ? undefined : `They're queued again on ${providerName[s.provider]} from ${s.sender.email}. Mailer won't use another provider.`}
      footer={
        result ? (
          <Button onClick={() => onOpenChange(false)}>Done</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
            <Button onClick={go} loading={busy}>{error && error.code !== "validation" && error.code !== "conflict" ? "Try again" : "Retry messages"}</Button>
          </>
        )
      }
    >
      {result ? (
        <div className="space-y-2 text-sm">
          <p className="text-fg">{result.detail}</p>
          <p className="text-xs text-fg-muted">Request {result.id} · key {result.idempotencyKey}</p>
        </div>
      ) : (
        <div className="space-y-3 text-sm text-fg-muted">
          <ErrorNotice error={error} onClose={() => setError(null)} />
          {error && error.code !== "validation" && error.code !== "conflict" && <p className="text-xs">Trying again sends the same request ID, so the messages can&apos;t be queued twice.</p>}
          <p>Only messages that hit temporary errors are retried. Messages refused for permanent reasons, such as invalid addresses, stay failed until you fix them.</p>
          <ul className="space-y-1">
            {s.failures.map((f) => (
              <li key={f.category} className="flex justify-between gap-3"><span>{failureInfo[f.category].label}</span><span className="tabular text-fg">{fmtN(f.count)} · {f.retriable ? "retried" : "not retried"}</span></li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  );
}

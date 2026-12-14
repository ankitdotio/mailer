"use client";

import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, Ban, Building2, CheckCircle2, Eye, Gauge, Globe, Lock, Mail, NotebookPen, Pin, XCircle } from "lucide-react";
import {
  Alert,
  AreaChart,
  Badge,
  Button,
  Checkbox,
  DataTable,
  EmptyState,
  Field,
  Input,
  Pagination,
  ProviderLogo,
  RadioGroup,
  SearchInput,
  Select,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
  Textarea,
  cn,
  useToast,
  type Column,
} from "@mailer/ui";
import { adminApi, type AccountStatus, type AdminOrgDetail, type AdminOrgSummary, type OrgQuery, type ProviderKey, type Restriction, type RestrictionType, type ReviewStatus, type RiskLevel } from "@/lib/admin";
import { providerName, restrictionLabel, reviewName, reviewTone, riskName, riskTone, statusName, statusTone, subName, subTone } from "@/lib/admin/labels";
import { useAdmin } from "@/lib/admin/session";
import { PLAN_CATALOG, planById } from "@/lib/plan-config";
import { useLoad } from "@/lib/use-load";
import { PageTitle } from "@/components/admin/shared";
import { BackLink, Facts, Loader } from "@/components/admin/shared";
import { useDebounced } from "@/components/admin/shared";
import { ActionDialog, FilterBar, Panel, RoleNote, ago, asApiError, fmtDate, fmtDateTime, fmtN, fmtPct, rupees, useFieldError } from "./kit";

const STATUSES: AccountStatus[] = ["active", "under_review", "restricted", "suspended", "closed"];

function RateCell({ v, warn, crit }: { v: number | null; warn: number; crit: number }) {
  if (v === null) return <span className="text-xs text-fg-subtle">—</span>;
  return <span className={cn("tabular text-sm", v >= crit ? "font-medium text-danger-fg" : v >= warn ? "text-warning-fg" : "text-fg")}>{fmtPct(v, 2)}</span>;
}

/* ================================================================== */
/* Directory                                                           */
/* ================================================================== */

export function OrganizationsPage({ reviewQueue }: { reviewQueue?: boolean } = {}) {
  const router = useRouter();
  const sp = useSearchParams();
  const [q, setQ] = React.useState("");
  const [status, setStatus] = React.useState<AccountStatus | "">((sp?.get("status") as AccountStatus) ?? "");
  const [plan, setPlan] = React.useState("");
  const [review, setReview] = React.useState<ReviewStatus | "">(reviewQueue ? "" : "");
  const [risk, setRisk] = React.useState<RiskLevel | "">("");
  const [provider, setProvider] = React.useState<ProviderKey | "">("");
  const [sort, setSort] = React.useState<NonNullable<OrgQuery["sort"]>>(reviewQueue ? "risk" : "created");
  const [page, setPage] = React.useState(1);
  const dq = useDebounced(q);
  const pageSize = 15;
  useOnChange([dq, status, plan, review, risk, provider, sort], () => setPage(1));
  const r = useLoad(async () => {
    if (!reviewQueue) return adminApi.orgs.list({ q: dq || undefined, status: status || undefined, plan: (plan || undefined) as OrgQuery["plan"], review: review || undefined, risk: risk || undefined, provider: provider || undefined, sort, page, pageSize });
    // Review queue: pending and info-requested reviews together.
    const [a, b] = await Promise.all([adminApi.orgs.list({ q: dq || undefined, review: "pending", risk: risk || undefined, sort, page: 1, pageSize: 200 }), adminApi.orgs.list({ q: dq || undefined, review: "needs_info", risk: risk || undefined, sort, page: 1, pageSize: 200 })]);
    const all = review ? [...a.items, ...b.items].filter((x) => x.review === review) : [...a.items, ...b.items];
    return { items: all.slice((page - 1) * pageSize, page * pageSize), total: all.length };
  }, [dq, status, plan, review, risk, provider, sort, page, reviewQueue]);
  const active = !!(q || status || plan || review || risk || provider);
  const cols: Column<AdminOrgSummary>[] = [
    { id: "n", header: "Organization", cell: (o) => <div className="min-w-0"><p className="truncate text-sm font-medium text-fg">{o.name}</p><p className="truncate text-xs text-fg-muted">{o.ownerName} · {o.ownerEmail}</p></div> },
    { id: "s", header: "Status", cell: (o) => <Badge size="sm" tone={statusTone[o.status]}>{statusName[o.status]}</Badge> },
    { id: "rv", header: "Review", cell: (o) => <Badge size="sm" tone={reviewTone[o.review]}>{reviewName[o.review]}</Badge>, hideBelow: "md" },
    { id: "k", header: "Risk", cell: (o) => <Badge size="sm" tone={riskTone[o.risk]}>{riskName[o.risk]}</Badge> },
    { id: "p", header: "Plan", cell: (o) => <div><p className="text-sm text-fg">{planById(o.plan)?.name}</p><p className="text-xs text-fg-muted">{subName[o.subscription]}</p></div>, hideBelow: "lg" },
    { id: "v", header: "Sent, 30 days", align: "right", cell: (o) => <span className="tabular text-sm text-fg">{fmtN(o.sent30d)}</span>, hideBelow: "md" },
    { id: "b", header: "Bounce", align: "right", cell: (o) => <RateCell v={o.bounceRate} warn={0.02} crit={0.05} />, hideBelow: "lg" },
    { id: "c", header: "Complaint", align: "right", cell: (o) => <RateCell v={o.complaintRate} warn={0.001} crit={0.003} />, hideBelow: "lg" },
    { id: "pr", header: "Routes", cell: (o) => <span className="flex gap-1">{o.providers.map((p) => <ProviderLogo key={p} provider={p} size={16} />)}</span>, hideBelow: "xl" },
    { id: "f", header: "Flags", cell: (o) => <span className="flex gap-1">{o.openSignals > 0 && <Badge size="sm" tone="warning" icon={<AlertTriangle />}>{o.openSignals}</Badge>}{o.restrictions > 0 && <Badge size="sm" tone="danger" icon={<Lock />}>{o.restrictions}</Badge>}</span>, hideBelow: "md" },
    { id: "d", header: reviewQueue ? "Submitted" : "Created", cell: (o) => <span className="whitespace-nowrap text-xs text-fg-muted">{reviewQueue ? ago(o.createdAt) : fmtDate(o.createdAt)}</span>, hideBelow: "xl" },
  ];
  return (
    <>
      <PageTitle title={reviewQueue ? "Account review" : "Organizations"} description={reviewQueue ? "New and flagged accounts waiting for a KYC decision. Sending is limited until approval." : "Every customer organization. Owner emails are masked; revealing one is audited."} />
      <FilterBar active={active} onClear={() => { setQ(""); setStatus(""); setPlan(""); setReview(""); setRisk(""); setProvider(""); }}>
        <div className="w-full sm:w-72"><SearchInput aria-label="Search organizations" placeholder="Name, slug, ID or owner" value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} /></div>
        {!reviewQueue && <div className="w-40"><Select aria-label="Status" value={status || "all"} onValueChange={(v) => setStatus(v === "all" ? "" : (v as AccountStatus))} options={[{ value: "all", label: "Any status" }, ...STATUSES.map((s) => ({ value: s, label: statusName[s] }))]} /></div>}
        {!reviewQueue && <div className="w-36"><Select aria-label="Plan" value={plan || "all"} onValueChange={(v) => setPlan(v === "all" ? "" : v)} options={[{ value: "all", label: "Any plan" }, ...PLAN_CATALOG.plans.map((p) => ({ value: p.id, label: p.name }))]} /></div>}
        <div className="w-40"><Select aria-label="Review" value={review || "all"} onValueChange={(v) => setReview(v === "all" ? "" : (v as ReviewStatus))} options={[{ value: "all", label: reviewQueue ? "Pending and info requested" : "Any review state" }, ...(["pending", "needs_info", ...(reviewQueue ? [] : ["approved", "rejected"])] as ReviewStatus[]).map((s) => ({ value: s, label: reviewName[s] }))]} /></div>
        <div className="w-36"><Select aria-label="Risk" value={risk || "all"} onValueChange={(v) => setRisk(v === "all" ? "" : (v as RiskLevel))} options={[{ value: "all", label: "Any risk" }, { value: "high", label: "High" }, { value: "elevated", label: "Elevated" }, { value: "low", label: "Low" }]} /></div>
        {!reviewQueue && <div className="w-44"><Select aria-label="Sending route" value={provider || "all"} onValueChange={(v) => setProvider(v === "all" ? "" : (v as ProviderKey))} options={[{ value: "all", label: "Any route" }, ...(["ses", "gmail", "microsoft", "zoho"] as ProviderKey[]).map((p) => ({ value: p, label: providerName[p] }))]} /></div>}
        <div className="w-40"><Select aria-label="Sort" value={sort} onValueChange={(v) => setSort(v as NonNullable<OrgQuery["sort"]>)} options={[{ value: "risk", label: "Highest risk" }, { value: "created", label: "Newest" }, { value: "volume", label: "Most volume" }, { value: "name", label: "Name" }]} /></div>
      </FilterBar>
      {r.error && !r.data ? (
        <Loader r={r} what="organizations">{() => null}</Loader>
      ) : (
        <div className="rounded-xl border border-line bg-surface shadow-xs">
          <DataTable columns={cols} rows={r.data?.items ?? []} rowId={(o) => o.id} loading={r.loading && !r.data} density="compact" caption={reviewQueue ? "Review queue" : "Organizations"} onRowClick={(o) => router.push(`/admin/organizations/${o.id}${reviewQueue ? "?tab=review" : ""}`)}
            empty={<EmptyState compact icon={<Building2 />} title={active ? "No organizations match" : reviewQueue ? "Nothing waiting for review" : "No organizations"} />} />
          {r.data && r.data.total > pageSize && <div className="border-t border-line-subtle p-3"><Pagination page={page} pageCount={Math.ceil(r.data.total / pageSize)} totalItems={r.data.total} pageSize={pageSize} onPageChange={setPage} /></div>}
        </div>
      )}
      {r.data && <p className="mt-3 text-xs text-fg-subtle">{fmtN(r.data.total)} organization{r.data.total === 1 ? "" : "s"}</p>}
    </>
  );
}

export function ReviewQueuePage() {
  return <OrganizationsPage reviewQueue />;
}

/* ================================================================== */
/* Detail                                                              */
/* ================================================================== */

type Tab = "overview" | "review" | "billing" | "usage" | "connections" | "domains" | "history";
const TABS: [Tab, string][] = [["overview", "Overview"], ["review", "Business and review"], ["billing", "Plan and billing"], ["usage", "Sending usage"], ["connections", "Provider connections"], ["domains", "Domains"], ["history", "History"]];

export function OrganizationDetailPage() {
  const path = usePathname() ?? "";
  const id = path.split("/").filter(Boolean)[2] ?? "";
  const sp = useSearchParams();
  const router = useRouter();
  const [tab, setTab] = React.useState<Tab>((sp?.get("tab") as Tab) ?? "overview");
  const [tick, setTick] = React.useState(0);
  const r = useLoad(() => adminApi.orgs.get(id), [id, tick]);
  const reload = () => setTick((t) => t + 1);
  const [statusOpen, setStatusOpen] = React.useState(false);
  const [restrictOpen, setRestrictOpen] = React.useState(false);
  const { can } = useAdmin();
  return (
    <>
      <BackLink href="/admin/organizations" label="Organizations" />
      <Loader r={r} what="organization" skeleton={<Skeleton className="h-96" />}>
        {(o) => (
          <>
            <PageTitle
              title={o.name}
              description={<span className="font-mono text-xs">{o.id} · {o.slug}</span>}
              badge={<span className="flex flex-wrap gap-1.5"><Badge tone={statusTone[o.status]}>{statusName[o.status]}</Badge><Badge tone={riskTone[o.risk]}>{riskName[o.risk]} risk</Badge></span>}
              actions={
                <>
                  <Button variant="secondary" leadingIcon={<Ban />} disabled={!can("orgs.restrict")} onClick={() => setRestrictOpen(true)}>Apply restriction</Button>
                  <Button variant="secondary" disabled={!can("orgs.status")} onClick={() => setStatusOpen(true)}>Change status</Button>
                </>
              }
            />
            {o.restrictionList.length > 0 && (
              <Alert tone="warning" title={`${o.restrictionList.length} active restriction${o.restrictionList.length > 1 ? "s" : ""}`} className="mb-5">
                {o.restrictionList.map((x) => restrictionLabel(x)).join(" · ")}. Enforced by the sending pipeline before any provider is chosen.
              </Alert>
            )}
            <Tabs value={tab} onValueChange={(v) => { setTab(v as Tab); router.replace(`/admin/organizations/${o.id}?tab=${v}`); }}>
              <TabsList className="mb-6 overflow-x-auto" aria-label="Organization sections">
                {TABS.map(([k, l]) => <TabsTrigger key={k} value={k}>{l}{k === "review" && (o.review === "pending" || o.review === "needs_info") ? " •" : ""}</TabsTrigger>)}
              </TabsList>
            </Tabs>
            {tab === "overview" && <OverviewTab o={o} onChanged={reload} />}
            {tab === "review" && <ReviewTab o={o} onChanged={reload} />}
            {tab === "billing" && <BillingTab o={o} onChanged={reload} />}
            {tab === "usage" && <UsageTab o={o} />}
            {tab === "connections" && <ConnectionsTab o={o} />}
            {tab === "domains" && <DomainsTab o={o} />}
            {tab === "history" && <HistoryTab id={o.id} tick={tick} />}
            <StatusDialog o={o} open={statusOpen} onOpenChange={setStatusOpen} onDone={reload} />
            <RestrictDialog o={o} open={restrictOpen} onOpenChange={setRestrictOpen} onDone={reload} />
          </>
        )}
      </Loader>
    </>
  );
}

function OverviewTab({ o, onChanged }: { o: AdminOrgDetail; onChanged: () => void }) {
  const { can } = useAdmin();
  const [removing, setRemoving] = React.useState<Restriction | null>(null);
  const [revealOpen, setRevealOpen] = React.useState(false);
  const [email, setEmail] = React.useState<string | null>(null);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="space-y-6">
        <Panel title="Account">
          <Facts items={[
            ["Status", <Badge key="s" size="sm" tone={statusTone[o.status]}>{statusName[o.status]}</Badge>],
            ["Review", <Badge key="r" size="sm" tone={reviewTone[o.review]}>{reviewName[o.review]}</Badge>],
            ["Plan", `${planById(o.plan)?.name} · ${subName[o.subscription]}`],
            ["Mailer daily limit", o.usage.dailyLimit === null ? "Not set (review pending)" : fmtN(o.usage.dailyLimit)],
            ["Sent in 30 days", fmtN(o.sent30d)],
            ["Bounce / complaint", `${fmtPct(o.bounceRate)} / ${fmtPct(o.complaintRate, 3)}`],
            ["Industry", o.industry],
            ["Created", fmtDate(o.createdAt)],
          ]} />
        </Panel>
        <Panel title="Owner" actions={can("pii.reveal") && !email ? <Button size="xs" variant="ghost" leadingIcon={<Eye />} onClick={() => setRevealOpen(true)}>Reveal email</Button> : undefined}>
          <Facts items={[
            ["Name", o.owner.name],
            ["Email", <span key="e" className="font-mono text-xs">{email ?? o.owner.email}</span>],
            ["Email verified", o.owner.emailVerified ? "Yes" : "No"],
            ["Two-factor", o.owner.mfaEnabled ? "On" : "Off"],
            ["Signed up", fmtDate(o.owner.signedUpAt)],
            ["Last sign-in", ago(o.owner.lastSignInAt)],
            ["Team members", fmtN(o.owner.members)],
          ]} />
          <RoleNote perm="pii.reveal">Your role can&apos;t reveal email addresses.</RoleNote>
        </Panel>
        <Panel title="Restrictions" description="Applied by Trust and Safety. The sending pipeline checks them before choosing a provider, so switching provider doesn't get around them." flush>
          {o.restrictionList.length === 0 ? <p className="px-5 py-4 text-sm text-fg-muted">No restrictions.</p> : (
            <ul className="divide-y divide-line-subtle">
              {o.restrictionList.map((x) => (
                <li key={x.id} className="flex flex-wrap items-start gap-3 px-5 py-3 text-sm">
                  <Lock className="mt-0.5 size-4 text-warning" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-fg">{restrictionLabel(x)}</p>
                    <p className="text-fg-muted">{x.reason}</p>
                    <p className="text-xs text-fg-subtle">By {x.appliedBy} · {fmtDateTime(x.appliedAt)} · {x.expiresAt ? `expires ${fmtDate(x.expiresAt)}` : "no expiry"}</p>
                  </div>
                  {can("orgs.restrict") && <Button size="xs" variant="ghost" onClick={() => setRemoving(x)}>Remove</Button>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <NotesPanel o={o} onChanged={onChanged} />
      <ActionDialog open={!!removing} onOpenChange={(v) => !v && setRemoving(null)} title={`Remove restriction: ${removing ? restrictionLabel(removing) : ""}`} description="Sending resumes within the account's limits. If this is the last restriction, the account returns to Active." confirmLabel="Remove restriction"
        onSubmit={async (x) => { await adminApi.orgs.removeRestriction(o.id, removing!.id, x); onChanged(); return "Restriction removed"; }} />
      <ActionDialog open={revealOpen} onOpenChange={setRevealOpen} title="Reveal the owner's email?" description="The full address is shown to you once and the reveal is recorded with your reason." confirmLabel="Reveal" reasonHint="For example: verifying identity on a support call, ticket number."
        onSubmit={async (x) => { setEmail(await adminApi.orgs.revealOwnerEmail(o.id, x)); }} />
    </div>
  );
}

function NotesPanel({ o, onChanged }: { o: AdminOrgDetail; onChanged: () => void }) {
  const { toast } = useToast();
  const { can } = useAdmin();
  const [body, setBody] = React.useState("");
  const [pinned, setPinned] = React.useState(false);
  const [err, setErr] = React.useState<string | undefined>();
  const [busy, setBusy] = React.useState(false);
  const notes = [...o.notes].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.at.localeCompare(a.at));
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (body.trim().length < 3) return setErr("Write a note first.");
    setBusy(true);
    try {
      await adminApi.orgs.addNote(o.id, { body, pinned });
      setBody("");
      setPinned(false);
      toast({ tone: "success", title: "Note added" });
      onChanged();
    } catch (x) {
      setErr(asApiError(x).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title="Internal notes" description="Only visible to Mailer staff. Never shown to the customer.">
      {can("orgs.notes") && (
        <form onSubmit={add} className="mb-4 space-y-2" noValidate>
          <Field label="New note" error={err}>
            {(p) => <Textarea {...p} rows={3} value={body} onChange={(e) => { setBody(e.target.value); setErr(undefined); }} placeholder="What happened, who you spoke to, what's next." />}
          </Field>
          <div className="flex items-center justify-between gap-2">
            <Checkbox label="Pin to top" checked={pinned} onCheckedChange={(v) => setPinned(!!v)} />
            <Button type="submit" size="sm" leadingIcon={<NotebookPen />} loading={busy}>Add note</Button>
          </div>
        </form>
      )}
      {notes.length === 0 ? <p className="text-sm text-fg-muted">No notes yet.</p> : (
        <ol className="space-y-3">
          {notes.map((n) => (
            <li key={n.id} className={cn("rounded-lg border p-3 text-sm", n.pinned ? "border-warning/40 bg-warning/5" : "border-line-subtle")}>
              <p className="flex items-center gap-1.5 text-xs text-fg-muted">{n.pinned && <Pin className="size-3 text-warning" aria-label="Pinned" />}<span className="font-medium text-fg">{n.author}</span> · {fmtDateTime(n.at)}</p>
              <p className="mt-1 whitespace-pre-wrap text-fg">{n.body}</p>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

const checkIcon = { pass: <CheckCircle2 className="size-4 text-success" aria-label="Pass" />, warn: <AlertTriangle className="size-4 text-warning" aria-label="Warning" />, fail: <XCircle className="size-4 text-danger" aria-label="Fail" />, pending: <Gauge className="size-4 text-fg-subtle" aria-label="Pending" /> };

function ReviewTab({ o, onChanged }: { o: AdminOrgDetail; onChanged: () => void }) {
  const { can } = useAdmin();
  const [decision, setDecision] = React.useState<"approved" | "rejected" | "needs_info" | null>(null);
  const b = o.business;
  const open = o.review === "pending" || o.review === "needs_info";
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div className="space-y-6">
        <Panel title="Business information" description={`Submitted ${fmtDateTime(b.submittedAt)} by the customer.`}>
          <Facts items={[
            ["Legal name", b.legalName],
            ["Website", <a key="w" href={b.website} target="_blank" rel="noopener noreferrer nofollow" className="text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">{b.website}</a>],
            ["Industry", b.industry],
            ["Country", b.country],
            ["GSTIN", b.gstin ?? "Not provided"],
            ["Address", b.address],
            ["Expected monthly volume", b.expectedMonthlyVolume],
            ["Where contacts come from", b.contactSource],
          ]} />
          <div className="mt-4 rounded-lg border border-line-subtle bg-subtle p-3 text-sm">
            <p className="text-xs font-medium text-fg-muted">What they&apos;ll send, in their words</p>
            <p className="mt-1 text-fg">{b.useCase}</p>
          </div>
        </Panel>
        <Panel title="Automated checks" description="Run by the API at submission and on demand. Results, not decisions." flush>
          <ul className="divide-y divide-line-subtle">
            {b.checks.map((c) => (
              <li key={c.label} className="flex items-start gap-3 px-5 py-3 text-sm">
                {checkIcon[c.result]}
                <div><p className="font-medium text-fg">{c.label}</p><p className="text-fg-muted">{c.detail}</p></div>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
      <div className="space-y-6">
        <Panel title="Decision">
          {o.reviewDecision && (
            <div className="mb-4 rounded-lg border border-line-subtle p-3 text-sm">
              <p className="flex items-center gap-2"><Badge size="sm" tone={reviewTone[o.reviewDecision.decision]}>{reviewName[o.reviewDecision.decision]}</Badge><span className="text-xs text-fg-muted">{o.reviewDecision.by} · {fmtDateTime(o.reviewDecision.at)}</span></p>
              <p className="mt-2 text-fg">{o.reviewDecision.reason}</p>
              {o.reviewDecision.dailyLimit !== null && <p className="mt-1 text-xs text-fg-muted">Daily limit set to {fmtN(o.reviewDecision.dailyLimit)}</p>}
            </div>
          )}
          {open ? (
            <>
              <div className="flex flex-wrap gap-2">
                <Button leadingIcon={<CheckCircle2 />} disabled={!can("review.decide")} onClick={() => setDecision("approved")}>Approve</Button>
                <Button variant="secondary" disabled={!can("review.decide")} onClick={() => setDecision("needs_info")}>Request information</Button>
                <Button variant="danger-soft" leadingIcon={<XCircle />} disabled={!can("review.decide")} onClick={() => setDecision("rejected")}>Reject</Button>
              </div>
              <div className="mt-3"><RoleNote perm="review.decide" /></div>
            </>
          ) : (
            <p className="text-sm text-fg-muted">This review is decided. To change what the account can do, change its status or apply a restriction.</p>
          )}
        </Panel>
        <NotesPanel o={o} onChanged={onChanged} />
      </div>
      {decision && <ReviewDialog o={o} decision={decision} onClose={() => setDecision(null)} onDone={onChanged} />}
    </div>
  );
}

function DailyLimitField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const err = useFieldError("dailyLimit");
  return (
    <Field label="Mailer daily sending limit" error={err} hint="Mailer's own cap across all routes. Providers still apply their own limits." required>
      {(p) => <Input {...p} inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} />}
    </Field>
  );
}
function MessageField({ value, onChange, required }: { value: string; onChange: (v: string) => void; required?: boolean }) {
  const err = useFieldError("messageToCustomer");
  return (
    <Field label="Message to the customer" error={err} hint="Emailed to the owner. Don't include internal notes or risk scores." required={required} optional={!required}>
      {(p) => <Textarea {...p} rows={3} value={value} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
}

function ReviewDialog({ o, decision, onClose, onDone }: { o: AdminOrgDetail; decision: "approved" | "rejected" | "needs_info"; onClose: () => void; onDone: () => void }) {
  const suggested = o.plan === "scale" ? 200_000 : o.plan === "growth" ? 50_000 : o.plan === "starter" ? 10_000 : 2_000;
  const [limit, setLimit] = React.useState(String(suggested));
  const [msg, setMsg] = React.useState("");
  const title = decision === "approved" ? `Approve ${o.name}?` : decision === "rejected" ? `Reject ${o.name}?` : "Request more information";
  return (
    <ActionDialog open onOpenChange={(v) => !v && onClose()} title={title} tone={decision === "rejected" ? "danger" : "default"}
      description={decision === "approved" ? "Sending opens up to the limit you set. The account becomes Active." : decision === "rejected" ? "The account is suspended and can't send. The owner is told the review was unsuccessful." : "The account stays under review with limited sending until they answer."}
      confirmLabel={decision === "approved" ? "Approve" : decision === "rejected" ? "Reject and suspend" : "Send request"}
      confirmText={decision === "rejected" ? "REJECT" : undefined}
      validate={() => {
        const x: Record<string, string> = {};
        if (decision === "approved" && !(Number(limit) > 0)) x.dailyLimit = "Enter a whole number above 0.";
        if (decision === "needs_info" && msg.trim().length < 10) x.messageToCustomer = "Tell the customer what you need.";
        return x;
      }}
      onSubmit={async (x) => {
        await adminApi.orgs.review(o.id, { ...x, decision, dailyLimit: decision === "approved" ? Number(limit) : undefined, messageToCustomer: msg.trim() || undefined });
        onDone();
        return decision === "approved" ? `${o.name} approved` : decision === "rejected" ? `${o.name} rejected` : "Information requested";
      }}>
      {decision === "approved" && <DailyLimitField value={limit} onChange={setLimit} />}
      {decision !== "approved" && <MessageField value={msg} onChange={setMsg} required={decision === "needs_info"} />}
    </ActionDialog>
  );
}

function StatusDialog({ o, open, onOpenChange, onDone }: { o: AdminOrgDetail; open: boolean; onOpenChange: (v: boolean) => void; onDone: () => void }) {
  const [to, setTo] = React.useState<AccountStatus>("suspended");
  useOnChange([open, o.status], () => {
    if (open) setTo(o.status === "suspended" ? "active" : "suspended");
  });
  const effect: Record<AccountStatus, string> = {
    active: "Sending allowed within the daily limit and any restrictions still in place.",
    under_review: "Sending limited to review allowances until a reviewer decides.",
    restricted: "Restrictions apply; use Apply restriction to set what is limited.",
    suspended: "All sending stops immediately, queued messages are held, and API keys are refused. The customer can still sign in and export data.",
    closed: "Account closed. Sending and API access end; data is kept under the retention policy.",
  };
  return (
    <ActionDialog open={open} onOpenChange={onOpenChange} title={`Change status of ${o.name}`} confirmLabel={`Set to ${statusName[to]}`} tone={to === "suspended" || to === "closed" ? "danger" : "default"} confirmText={to === "closed" ? o.slug : undefined}
      onSubmit={async (x) => { await adminApi.orgs.setStatus(o.id, { ...x, status: to }); onDone(); return `Status set to ${statusName[to]}`; }}>
      <div>
        <p className="mb-2 text-sm text-fg-muted">Currently <Badge size="sm" tone={statusTone[o.status]}>{statusName[o.status]}</Badge></p>
        <RadioGroup name="status" variant="card" value={to} onValueChange={(v) => setTo(v as AccountStatus)} options={STATUSES.filter((s) => s !== o.status).map((s) => ({ value: s, label: statusName[s], description: effect[s] }))} />
      </div>
    </ActionDialog>
  );
}

function RestrictDialog({ o, open, onOpenChange, onDone }: { o: AdminOrgDetail; open: boolean; onOpenChange: (v: boolean) => void; onDone: () => void }) {
  const [type, setType] = React.useState<RestrictionType>("daily_cap");
  const [cap, setCap] = React.useState("5000");
  const [provider, setProvider] = React.useState<ProviderKey | "">("");
  const [days, setDays] = React.useState("7");
  useOnChange([open], () => {
    if (open) {
      setType("daily_cap");
      setCap("5000");
      setProvider("");
      setDays("7");
    }
  });
  const desc: Record<RestrictionType, string> = {
    pause_all: "Stops every send on every route. Scheduled campaigns wait.",
    daily_cap: "Lowers Mailer's daily limit for this organization across all routes.",
    block_provider: "Blocks one sending route. Other routes keep working within their limits.",
    block_marketing: "Blocks campaigns; transactional and API messages still go out.",
  };
  return (
    <ActionDialog open={open} onOpenChange={onOpenChange} title={`Apply a restriction to ${o.name}`} description="Enforced by the sending pipeline before a provider is chosen. The account becomes Restricted." confirmLabel="Apply restriction" tone="danger"
      validate={() => {
        const x: Record<string, string> = {};
        if (type === "daily_cap" && !(Number(cap) > 0)) x.dailyCap = "Enter a whole number above 0.";
        if (type === "block_provider" && !provider) x.provider = "Choose a route.";
        return x;
      }}
      onSubmit={async (x) => {
        await adminApi.orgs.addRestriction(o.id, { ...x, type, dailyCap: type === "daily_cap" ? Number(cap) : undefined, provider: type === "block_provider" ? (provider as ProviderKey) : undefined, expiresAt: days === "never" ? null : new Date(Date.now() + Number(days) * 86_400_000).toISOString() });
        onDone();
        return "Restriction applied";
      }}>
      <RadioGroup name="rtype" variant="card" value={type} onValueChange={(v) => setType(v as RestrictionType)} options={(["pause_all", "daily_cap", "block_provider", "block_marketing"] as RestrictionType[]).map((t) => ({ value: t, label: t === "daily_cap" ? "Daily cap" : t === "block_provider" ? "Block one route" : restrictionLabel({ type: t }), description: desc[t] }))} />
      {type === "daily_cap" && <CapField value={cap} onChange={setCap} />}
      {type === "block_provider" && <ProviderField value={provider} onChange={setProvider} options={o.providers} />}
      <Field label="Expires">
        {(p) => <Select {...p} value={days} onValueChange={setDays} options={[{ value: "1", label: "In 1 day" }, { value: "7", label: "In 7 days" }, { value: "30", label: "In 30 days" }, { value: "never", label: "No expiry (remove manually)" }]} />}
      </Field>
    </ActionDialog>
  );
}
function CapField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const err = useFieldError("dailyCap");
  return <Field label="Emails per day" error={err} required>{(p) => <Input {...p} inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} />}</Field>;
}
function ProviderField({ value, onChange, options }: { value: string; onChange: (v: ProviderKey) => void; options: ProviderKey[] }) {
  const err = useFieldError("provider");
  return <Field label="Route to block" error={err} required>{(p) => <Select {...p} value={value || undefined} placeholder="Choose a route" onValueChange={(v) => onChange(v as ProviderKey)} options={options.map((x) => ({ value: x, label: providerName[x] }))} />}</Field>;
}

function BillingTab({ o, onChanged }: { o: AdminOrgDetail; onChanged: () => void }) {
  const { can } = useAdmin();
  const [open, setOpen] = React.useState(false);
  const [emails, setEmails] = React.useState("");
  const b = o.billing;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
      <Panel title="Subscription">
        <Facts items={[
          ["Plan", planById(b.plan)?.name],
          ["Billing", b.interval === "annual" ? "Annual" : "Monthly"],
          ["Status", <Badge key="s" size="sm" tone={subTone[b.status]}>{subName[b.status]}</Badge>],
          ["Monthly recurring", b.mrrPaise === null ? "—" : `${rupees(b.mrrPaise)} + GST`],
          ["Next billing date", fmtDate(b.nextBillingDate)],
          ["Email credits", fmtN(b.credits)],
        ]} />
        <div className="mt-4 flex flex-wrap gap-2">
          {can("billing.adjust") && <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Adjust email credits</Button>}
          <Link href={`/admin/billing?org=${o.id}`} className="inline-flex h-8 items-center rounded-md border border-line px-3 text-sm font-medium text-fg hover:bg-hover">Payments and invoices</Link>
        </div>
      </Panel>
      <Panel title="Last payment">
        {b.lastPayment ? (
          <Facts items={[
            ["Amount", rupees(b.lastPayment.amountPaise)],
            ["Status", b.lastPayment.status],
            ["When", fmtDateTime(b.lastPayment.at)],
            ["Method", b.lastPayment.method ?? "—"],
            ["Razorpay ID", <span key="r" className="font-mono text-xs">{b.lastPayment.razorpayPaymentId ?? "—"}</span>],
            ["Invoice", b.lastPayment.invoiceNumber ?? "—"],
          ]} />
        ) : <p className="text-sm text-fg-muted">No payments.</p>}
        {b.lastPayment?.failureReason && <p className="mt-3 text-sm text-danger-fg">{b.lastPayment.failureReason}</p>}
      </Panel>
      <ActionDialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setEmails(""); }} title="Adjust email credits" description={`Current balance ${fmtN(b.credits)}. Credits are used after the monthly plan allowance; they don't raise any provider's limits.`} confirmLabel="Adjust credits"
        validate={() => (Number.isInteger(Number(emails)) && Number(emails) !== 0 ? null : { emails: "Enter a whole number; negative removes credits." })}
        onSubmit={async (x) => { await adminApi.billing.emailCredits(o.id, { ...x, emails: Number(emails) }); onChanged(); return "Email credits adjusted"; }}>
        <EmailsField value={emails} onChange={setEmails} />
      </ActionDialog>
    </div>
  );
}
function EmailsField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const err = useFieldError("emails");
  return <Field label="Emails to add (use a minus sign to remove)" error={err} required>{(p) => <Input {...p} inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d-]/g, ""))} />}</Field>;
}

function UsageTab({ o }: { o: AdminOrgDetail }) {
  const u = o.usage;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface p-4"><p className="text-xs text-fg-muted">This billing month</p><p className="tabular mt-1 text-xl font-semibold text-fg">{fmtN(u.emails.used)}</p><p className="text-xs text-fg-subtle">of {u.emails.limit === null ? "custom" : fmtN(u.emails.limit)} in the plan</p></div>
        <div className="rounded-xl border border-line bg-surface p-4"><p className="text-xs text-fg-muted">Today</p><p className="tabular mt-1 text-xl font-semibold text-fg">{fmtN(u.sentToday)}</p><p className="text-xs text-fg-subtle">Mailer limit {u.dailyLimit === null ? "not set" : fmtN(u.dailyLimit)}</p></div>
        <div className="rounded-xl border border-line bg-surface p-4"><p className="text-xs text-fg-muted">Contacts</p><p className="tabular mt-1 text-xl font-semibold text-fg">{fmtN(u.contacts.used)}</p><p className="text-xs text-fg-subtle">of {u.contacts.limit === null ? "custom" : fmtN(u.contacts.limit)}</p></div>
        <div className="rounded-xl border border-line bg-surface p-4"><p className="text-xs text-fg-muted">Bounce / complaint, 30 days</p><p className="tabular mt-1 text-xl font-semibold text-fg">{fmtPct(o.bounceRate)} / {fmtPct(o.complaintRate, 3)}</p></div>
      </div>
      <Panel title="Daily sends, bounces and complaints" description="Last 30 days, all routes.">
        <AreaChart title="Daily sends" labels={u.series.labels} series={[{ name: "Sent", values: u.series.sent }, { name: "Bounced", values: u.series.bounced, color: "var(--chart-4)" }, { name: "Complaints", values: u.series.complaints, color: "var(--chart-5)" }]} height={240} area={false} />
      </Panel>
      <Panel title="By sending route" description="Each provider enforces its own limit on its own account. These are never added together." flush>
        <ul className="divide-y divide-line-subtle">
          {u.routes.map((x) => (
            <li key={x.provider + x.account} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
              <ProviderLogo provider={x.provider} size={20} />
              <div className="min-w-0 flex-1"><p className="text-fg">{providerName[x.provider]}</p><p className="truncate text-xs text-fg-muted">{x.account}</p></div>
              <span className="tabular text-fg">{fmtN(x.sentToday)} today{x.providerDailyLimit !== null ? ` of ${fmtN(x.providerDailyLimit)}` : ""}</span>
              <span className="tabular w-32 text-right text-xs text-fg-muted">{fmtN(x.sent30d)} in 30 days</span>
              <span className="w-full text-xs text-fg-subtle sm:w-auto">{x.basis}</span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}

const connTone = { connected: "success", expired: "warning", revoked: "danger", needs_reauth: "warning", error: "danger" } as const;
const connName = { connected: "Connected", expired: "Expired", revoked: "Revoked", needs_reauth: "Needs reauthorization", error: "Error" } as const;

function ConnectionsTab({ o }: { o: AdminOrgDetail }) {
  return (
    <Panel title="Provider connections" description="Status, account and granted permission names only. Tokens are encrypted on the server and are never available in this console; only the customer can reconnect a mailbox." flush>
      {o.connections.length === 0 ? <p className="px-5 py-4 text-sm text-fg-muted">No connections.</p> : (
        <ul className="divide-y divide-line-subtle">
          {o.connections.map((c) => (
            <li key={c.id} className="px-5 py-4 text-sm">
              <div className="flex flex-wrap items-center gap-3">
                <ProviderLogo provider={c.provider} size={20} />
                <span className="font-medium text-fg">{providerName[c.provider]}</span>
                <span className="truncate text-fg-muted">{c.account}</span>
                <Badge size="sm" tone={connTone[c.status]} className="ml-auto">{connName[c.status]}</Badge>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">{c.permissions.map((p) => <span key={p} className="rounded-md border border-line-subtle bg-subtle px-1.5 py-0.5 text-xs text-fg-muted">{p}</span>)}</div>
              <p className="mt-2 text-xs text-fg-subtle">Connected {fmtDate(c.connectedAt)} · last check {ago(c.lastCheckAt)}</p>
              {c.lastError && <p className="mt-1 font-mono text-xs text-warning-fg">{c.lastError}</p>}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

const dTone = { pass: "success", fail: "danger", pending: "info", not_set: "neutral" } as const;
function DomainsTab({ o }: { o: AdminOrgDetail }) {
  const cols: Column<AdminOrgDetail["domains"][number]>[] = [
    { id: "d", header: "Domain", cell: (d) => <span className="flex items-center gap-2 text-sm text-fg"><Globe className="size-4 text-fg-subtle" aria-hidden />{d.domain}</span> },
    { id: "s", header: "SES status", cell: (d) => <Badge size="sm" tone={d.status === "verified" ? "success" : d.status === "pending" ? "info" : "danger"}>{d.status === "temporary_failure" ? "Temporary failure" : d.status[0]!.toUpperCase() + d.status.slice(1)}</Badge> },
    { id: "k", header: "DKIM", cell: (d) => <Badge size="sm" tone={dTone[d.dkim]}>{d.dkim}</Badge> },
    { id: "p", header: "SPF", cell: (d) => <Badge size="sm" tone={dTone[d.spf]}>{d.spf.replace("_", " ")}</Badge>, hideBelow: "md" },
    { id: "m", header: "DMARC", cell: (d) => <Badge size="sm" tone={dTone[d.dmarc]}>{d.dmarc.replace("_", " ")}</Badge>, hideBelow: "md" },
    { id: "v", header: "Verified", cell: (d) => <span className="text-xs text-fg-muted">{fmtDate(d.verifiedAt)}</span>, hideBelow: "lg" },
    { id: "c", header: "Last check", cell: (d) => <span className="text-xs text-fg-muted">{ago(d.lastCheckedAt)}</span>, hideBelow: "lg" },
  ];
  return (
    <Panel title="Domain verification" description="Status as Amazon SES reports it. Admins can't mark a domain verified." flush>
      <DataTable columns={cols} rows={o.domains} rowId={(d) => d.id} density="compact" caption="Domains" empty={<EmptyState compact icon={<Mail />} title="No domains" />} />
    </Panel>
  );
}

function HistoryTab({ id, tick }: { id: string; tick: number }) {
  const r = useLoad(() => adminApi.orgs.history(id), [id, tick]);
  const [kind, setKind] = React.useState<"all" | "admin" | "system" | "customer">("all");
  return (
    <Panel title="Account history" description="Admin actions come from the audit log; system and customer events from the account's activity." actions={<div className="w-40"><Select aria-label="Show" value={kind} onValueChange={(v) => setKind(v as typeof kind)} options={[{ value: "all", label: "Everything" }, { value: "admin", label: "Admin actions" }, { value: "system", label: "System events" }, { value: "customer", label: "Customer actions" }]} /></div>}>
      <Loader r={r} what="history" skeleton={<Skeleton className="h-48" />}>
        {(rows) => {
          const l = rows.filter((x) => kind === "all" || x.kind === kind);
          return l.length === 0 ? <p className="text-sm text-fg-muted">Nothing to show.</p> : (
            <ol className="relative space-y-4 border-l border-line pl-5">
              {l.map((h) => (
                <li key={h.id} className="relative">
                  <span className={cn("absolute -left-[25px] top-1 size-2.5 rounded-full ring-2 ring-surface", h.kind === "admin" ? "bg-warning" : h.kind === "system" ? "bg-fg-subtle" : "bg-accent")} aria-hidden />
                  <p className="text-sm text-fg">{h.summary}</p>
                  <p className="text-xs text-fg-muted">{fmtDateTime(h.at)} · {h.actor} · {h.kind === "admin" ? "Admin" : h.kind === "system" ? "System" : "Customer"}</p>
                  {h.reason && <p className="mt-1 text-xs text-fg-subtle">Reason: {h.reason}</p>}
                </li>
              ))}
            </ol>
          );
        }}
      </Loader>
    </Panel>
  );
}


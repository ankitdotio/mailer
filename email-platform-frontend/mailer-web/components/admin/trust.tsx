"use client";

import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { Eye, History, Lock, PauseCircle, Plus, Search, ShieldCheck } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  DataTable,
  Drawer,
  EmptyState,
  Field,
  Input,
  Pagination,
  ProviderLogo,
  RadioGroup,
  SearchInput,
  Select,
  cn,
  type Column,
} from "@mailer/ui";
import { adminApi, type AbuseSignal, type GlobalSuppression, type SignalKind, type SuppressionCheck, type SuppressionReason } from "@/lib/admin";
import { kindName, providerName, reasonName } from "@/lib/admin/labels";
import { useAdmin } from "@/lib/admin/session";
import { useLoad } from "@/lib/use-load";
import { PageTitle } from "@/components/admin/shared";
import { Loader } from "@/components/admin/shared";
import { useDebounced } from "@/components/admin/shared";
import { ActionDialog, FilterBar, Panel, RoleNote, ago, asApiError, fmtDate, fmtDateTime, fmtN, fmtPct, useFieldError } from "./kit";

const KINDS: SignalKind[] = ["bounce_rate", "complaint_rate", "suspicious_pattern", "volume_spike", "unsubscribe_spike", "suppression_issue"];
const sigTone = { open: "danger", acknowledged: "warning", actioned: "info", dismissed: "neutral" } as const;
const sigName = { open: "Open", acknowledged: "Acknowledged", actioned: "Actioned", dismissed: "Dismissed" } as const;

/* ================================================================== */
/* Abuse and compliance                                                */
/* ================================================================== */

export function AbusePage() {
  const { can } = useAdmin();
  const [kind, setKind] = React.useState<SignalKind | "">("");
  const [status, setStatus] = React.useState<AbuseSignal["status"] | "">("open");
  const [severity, setSeverity] = React.useState<AbuseSignal["severity"] | "">("");
  const [page, setPage] = React.useState(1);
  const [tick, setTick] = React.useState(0);
  const pageSize = 20;
  React.useEffect(() => setPage(1), [kind, status, severity]);
  const r = useLoad(() => adminApi.abuse.signals({ kind: kind || undefined, status: status || undefined, severity: severity || undefined, page, pageSize }), [kind, status, severity, page, tick]);
  const ov = useLoad(() => adminApi.overview(), [tick]);
  const [act, setAct] = React.useState<{ s: AbuseSignal; kind: "ack" | "dismiss" | "pause" | "cap" } | null>(null);
  const reload = () => setTick((t) => t + 1);
  const cols: Column<AbuseSignal>[] = [
    { id: "o", header: "Organization", cell: (s) => <div className="min-w-0"><Link href={`/admin/organizations/${s.orgId}`} className="text-sm font-medium text-fg hover:underline" onClick={(e) => e.stopPropagation()}>{s.orgName}</Link><p className="text-xs text-fg-muted">{ago(s.detectedAt)}{s.provider ? ` · ${providerName[s.provider]}` : ""}</p></div> },
    { id: "k", header: "Signal", cell: (s) => <div className="min-w-0"><p className="flex items-center gap-1.5 text-sm text-fg"><Badge size="sm" tone={s.severity === "critical" ? "danger" : "warning"}>{s.severity}</Badge>{kindName[s.kind]}</p><p className="mt-0.5 max-w-xl text-xs text-fg-muted">{s.detail}</p></div> },
    { id: "v", header: "Measured", cell: (s) => <div className="text-right"><p className="tabular text-sm font-medium text-fg">{s.value}</p><p className="text-xs text-fg-subtle">{s.threshold} · {s.window}</p></div>, align: "right", hideBelow: "md" },
    { id: "s", header: "Status", cell: (s) => <div><Badge size="sm" tone={sigTone[s.status]}>{sigName[s.status]}</Badge>{s.handledBy && <p className="mt-0.5 text-xs text-fg-subtle">{s.handledBy}</p>}</div> },
    {
      id: "x",
      header: <span className="sr-only">Actions</span>,
      cell: (s) =>
        s.status === "open" || s.status === "acknowledged" ? (
          <div className="flex flex-wrap justify-end gap-1">
            {can("orgs.restrict") && <Button size="xs" variant="danger-soft" leadingIcon={<PauseCircle />} onClick={() => setAct({ s, kind: "pause" })}>Pause</Button>}
            {can("orgs.restrict") && <Button size="xs" variant="ghost" onClick={() => setAct({ s, kind: "cap" })}>Cap</Button>}
            {can("abuse.act") && s.status === "open" && <Button size="xs" variant="ghost" onClick={() => setAct({ s, kind: "ack" })}>Acknowledge</Button>}
            {can("abuse.act") && <Button size="xs" variant="ghost" onClick={() => setAct({ s, kind: "dismiss" })}>Dismiss</Button>}
          </div>
        ) : null,
    },
  ];
  const p = ov.data?.policy;
  return (
    <>
      <PageTitle title="Abuse and compliance" description="Signals detected by Mailer's monitoring across every sending route. Thresholds come from the trust and safety policy on the server." />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {KINDS.map((k) => (
          <button key={k} type="button" onClick={() => { setKind(kind === k ? "" : k); setStatus("open"); }} aria-pressed={kind === k} className={cn("rounded-xl border bg-surface p-4 text-left shadow-xs hover:border-line-strong", kind === k ? "border-accent ring-1 ring-accent" : "border-line")}>
            <p className="text-xs text-fg-muted">{kindName[k]}</p>
            <p className={cn("tabular mt-1 text-2xl font-semibold", (r.data?.counts[k] ?? 0) > 0 ? "text-warning-fg" : "text-fg")}>{r.data ? r.data.counts[k] : "—"}</p>
            <p className="text-xs text-fg-subtle">open</p>
          </button>
        ))}
      </div>
      {p && (
        <p className="mb-4 text-xs text-fg-subtle">
          Policy: bounce warning {fmtPct(p.bounce.warning, 0)}, critical {fmtPct(p.bounce.critical, 0)} · complaints warning {fmtPct(p.complaint.warning, 1)}, critical {fmtPct(p.complaint.critical, 1)} · unsubscribes {fmtPct(p.unsubscribe.warning, 0)} · volume {p.volumeSpikeMultiplier}× the 14-day median · minimum {fmtN(p.minimumVolume)} sends.{p.placeholder && " Demo values are placeholders until the policy is set."}
        </p>
      )}
      <FilterBar active={!!(kind || status !== "open" || severity)} onClear={() => { setKind(""); setStatus("open"); setSeverity(""); }}>
        <div className="w-48"><Select aria-label="Signal" value={kind || "all"} onValueChange={(v) => setKind(v === "all" ? "" : (v as SignalKind))} options={[{ value: "all", label: "All signals" }, ...KINDS.map((k) => ({ value: k, label: kindName[k] }))]} /></div>
        <div className="w-40"><Select aria-label="Status" value={status || "all"} onValueChange={(v) => setStatus(v === "all" ? "" : (v as AbuseSignal["status"]))} options={[{ value: "all", label: "Any status" }, ...(["open", "acknowledged", "actioned", "dismissed"] as const).map((s) => ({ value: s, label: sigName[s] }))]} /></div>
        <div className="w-36"><Select aria-label="Severity" value={severity || "all"} onValueChange={(v) => setSeverity(v === "all" ? "" : (v as AbuseSignal["severity"]))} options={[{ value: "all", label: "Any severity" }, { value: "critical", label: "Critical" }, { value: "warning", label: "Warning" }]} /></div>
      </FilterBar>
      <Loader r={r} what="signals">
        {(d) => (
          <div className="rounded-xl border border-line bg-surface shadow-xs">
            <DataTable columns={cols} rows={d.items} rowId={(s) => s.id} density="compact" caption="Abuse signals" empty={<EmptyState compact icon={<ShieldCheck />} title="No signals match" />} />
            {d.total > pageSize && <div className="border-t border-line-subtle p-3"><Pagination page={page} pageCount={Math.ceil(d.total / pageSize)} totalItems={d.total} pageSize={pageSize} onPageChange={setPage} /></div>}
          </div>
        )}
      </Loader>
      <div className="mt-3"><RoleNote perm="orgs.restrict">Only Trust and Safety and super admins can pause or restrict accounts.</RoleNote></div>
      {act && <SignalAction a={act} onClose={() => setAct(null)} onDone={reload} />}
    </>
  );
}

function SignalAction({ a, onClose, onDone }: { a: { s: AbuseSignal; kind: "ack" | "dismiss" | "pause" | "cap" }; onClose: () => void; onDone: () => void }) {
  const [cap, setCap] = React.useState("2000");
  const { s, kind } = a;
  const titles = { ack: `Acknowledge: ${kindName[s.kind]}`, dismiss: `Dismiss: ${kindName[s.kind]}`, pause: `Pause all sending for ${s.orgName}?`, cap: `Cap ${s.orgName}'s daily sending` };
  const desc = {
    ack: "Marks the signal as being handled. It stays visible until dismissed or actioned.",
    dismiss: "Closes the signal without action. Explain why it isn't a problem.",
    pause: "Every route stops immediately. Scheduled campaigns wait. The account becomes Restricted and the owner is notified.",
    cap: "Lowers Mailer's daily limit across all routes for 7 days. The account becomes Restricted.",
  };
  return (
    <ActionDialog open onOpenChange={(v) => !v && onClose()} title={titles[kind]} description={desc[kind]} tone={kind === "pause" ? "danger" : "default"} confirmLabel={kind === "ack" ? "Acknowledge" : kind === "dismiss" ? "Dismiss signal" : kind === "pause" ? "Pause sending" : "Apply cap"}
      validate={() => (kind === "cap" && !(Number(cap) > 0) ? { dailyCap: "Enter a whole number above 0." } : null)}
      onSubmit={async (x) => {
        if (kind === "ack") await adminApi.abuse.acknowledge(s.id, x);
        else if (kind === "dismiss") await adminApi.abuse.dismiss(s.id, x);
        else await adminApi.orgs.addRestriction(s.orgId, { ...x, type: kind === "pause" ? "pause_all" : "daily_cap", dailyCap: kind === "cap" ? Number(cap) : undefined, expiresAt: kind === "cap" ? new Date(Date.now() + 7 * 86_400_000).toISOString() : null });
        onDone();
        return kind === "ack" ? "Signal acknowledged" : kind === "dismiss" ? "Signal dismissed" : kind === "pause" ? `${s.orgName} paused` : "Daily cap applied";
      }}>
      <div className="rounded-lg border border-line-subtle bg-subtle p-3 text-sm">
        <p className="font-medium text-fg">{s.value} <span className="font-normal text-fg-muted">({s.threshold}, {s.window})</span></p>
        <p className="mt-1 text-fg-muted">{s.detail}</p>
      </div>
      {kind === "cap" && <CapInput value={cap} onChange={setCap} />}
    </ActionDialog>
  );
}
function CapInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const err = useFieldError("dailyCap");
  return <Field label="Emails per day" error={err} required>{(p) => <Input {...p} inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} />}</Field>;
}

/* ================================================================== */
/* Global suppression                                                  */
/* ================================================================== */

const REASONS: SuppressionReason[] = ["hard_bounce", "complaint", "unsubscribe", "spam_trap", "invalid_address", "legal_request", "manual"];
const supTone = { active: "danger", release_requested: "warning", released: "neutral" } as const;
const supName = { active: "Suppressed", release_requested: "Release requested", released: "Released" } as const;

export function SuppressionsPage() {
  const { can } = useAdmin();
  const [q, setQ] = React.useState("");
  const [reason, setReason] = React.useState<SuppressionReason | "">("");
  const [status, setStatus] = React.useState<GlobalSuppression["status"] | "">("");
  const [scope, setScope] = React.useState<GlobalSuppression["scope"] | "">("");
  const [page, setPage] = React.useState(1);
  const [tick, setTick] = React.useState(0);
  const dq = useDebounced(q);
  const pageSize = 20;
  useOnChange([dq, reason, status, scope], () => setPage(1));
  const r = useLoad(() => adminApi.suppressions.list({ q: dq || undefined, reason: reason || undefined, status: status || undefined, scope: scope || undefined, page, pageSize }), [dq, reason, status, scope, page, tick]);
  const [revealed, setRevealed] = React.useState<Record<string, string>>({});
  const [act, setAct] = React.useState<{ s: GlobalSuppression; kind: "reveal" | "request" | "release" } | null>(null);
  const [history, setHistory] = React.useState<GlobalSuppression | null>(null);
  const [adding, setAdding] = React.useState(false);
  const reload = () => setTick((t) => t + 1);
  const cols: Column<GlobalSuppression>[] = [
    {
      id: "e",
      header: "Email",
      cell: (s) => (
        <span className="flex items-center gap-1.5">
          <span className="font-mono text-xs text-fg">{revealed[s.id] ?? s.email}</span>
          {!revealed[s.id] && can("pii.reveal") && <button type="button" aria-label={`Reveal ${s.email}`} onClick={() => setAct({ s, kind: "reveal" })} className="text-fg-subtle hover:text-fg"><Eye className="size-3.5" /></button>}
          {s.protected && <Lock className="size-3 text-fg-subtle" aria-label="Protected" />}
        </span>
      ),
    },
    { id: "r", header: "Reason", cell: (s) => <Badge size="sm" tone={s.reason === "complaint" || s.reason === "spam_trap" || s.reason === "legal_request" ? "danger" : s.reason === "hard_bounce" ? "warning" : "neutral"}>{reasonName[s.reason]}</Badge> },
    { id: "src", header: "Source", cell: (s) => <span className="block max-w-xs truncate text-xs text-fg-muted" title={s.source}>{s.source}</span>, hideBelow: "lg" },
    { id: "sc", header: "Scope", cell: (s) => (s.scope === "global" ? <span className="whitespace-nowrap text-xs text-fg">Global</span> : <Link href={`/admin/organizations/${s.orgId}`} className="text-xs text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">{s.orgName}</Link>), hideBelow: "md" },
    { id: "d", header: "Date", cell: (s) => <span className="whitespace-nowrap text-xs text-fg-muted">{fmtDate(s.createdAt)}</span>, hideBelow: "lg" },
    { id: "s", header: "Status", cell: (s) => <Badge size="sm" tone={supTone[s.status]}>{supName[s.status]}</Badge> },
    {
      id: "x",
      header: <span className="sr-only">Actions</span>,
      cell: (s) => (
        <div className="flex justify-end gap-1 pr-2">
          <Button size="xs" variant="ghost" leadingIcon={<History />} onClick={() => setHistory(s)}>History</Button>
          {s.status === "active" && can("suppressions.manage") && <Button size="xs" variant="ghost" onClick={() => setAct({ s, kind: "request" })}>Release…</Button>}
          {s.status === "release_requested" && can(s.protected ? "suppressions.release_protected" : "suppressions.manage") && <Button size="xs" variant="ghost" onClick={() => setAct({ s, kind: "release" })}>Approve release</Button>}
        </div>
      ),
    },
  ];
  return (
    <>
      <PageTitle title="Global suppression" description="Addresses Mailer won't send to. Emails are masked; revealing one is audited." actions={can("suppressions.manage") ? <Button leadingIcon={<Plus />} onClick={() => setAdding(true)}>Add suppression</Button> : undefined} />
      <Alert tone="info" title="Enforced before routing, on every provider" className="mb-6">
        The sending pipeline checks the normalized recipient address against this list after a campaign or API message is accepted and before any provider is chosen. Switching from Amazon SES to a connected Gmail, Outlook or Zoho mailbox, or between mailboxes, doesn&apos;t change the result. Global entries apply to every organization; organization entries apply to that organization on all its routes.
      </Alert>
      <div className="mb-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <CheckPanel />
        <Panel title="Release rules">
          <ul className="list-disc space-y-1.5 pl-4 text-sm text-fg-muted">
            <li>Releasing takes two people: one admin requests it with a reason, a different admin approves it.</li>
            <li>Complaints, spam traps and legal requests are protected: only a super admin can approve their release.</li>
            <li>Approving a release needs a fresh authenticator check. Every step is in the audit log.</li>
            <li>A new bounce or complaint from any provider suppresses the address again automatically.</li>
          </ul>
        </Panel>
      </div>
      <FilterBar active={!!(q || reason || status || scope)} onClear={() => { setQ(""); setReason(""); setStatus(""); setScope(""); }}>
        <div className="w-full sm:w-72"><SearchInput aria-label="Search suppressions" placeholder="Exact email, @domain, ID or organization" value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} /></div>
        <div className="w-40"><Select aria-label="Reason" value={reason || "all"} onValueChange={(v) => setReason(v === "all" ? "" : (v as SuppressionReason))} options={[{ value: "all", label: "Any reason" }, ...REASONS.map((x) => ({ value: x, label: reasonName[x] }))]} /></div>
        <div className="w-44"><Select aria-label="Status" value={status || "all"} onValueChange={(v) => setStatus(v === "all" ? "" : (v as GlobalSuppression["status"]))} options={[{ value: "all", label: "Any status" }, ...(["active", "release_requested", "released"] as const).map((x) => ({ value: x, label: supName[x] }))]} /></div>
        <div className="w-44"><Select aria-label="Scope" value={scope || "all"} onValueChange={(v) => setScope(v === "all" ? "" : (v as GlobalSuppression["scope"]))} options={[{ value: "all", label: "Any scope" }, { value: "global", label: "All organizations" }, { value: "organization", label: "One organization" }]} /></div>
      </FilterBar>
      <Loader r={r} what="suppressions">
        {(d) => (
          <div className="rounded-xl border border-line bg-surface shadow-xs">
            <DataTable columns={cols} rows={d.items} rowId={(s) => s.id} density="compact" caption="Suppressions" empty={<EmptyState compact icon={<Search />} title="No suppressions match" description="Search needs the full address or @domain; partial addresses aren't searchable." />} />
            {d.total > pageSize && <div className="border-t border-line-subtle p-3"><Pagination page={page} pageCount={Math.ceil(d.total / pageSize)} totalItems={d.total} pageSize={pageSize} onPageChange={setPage} /></div>}
          </div>
        )}
      </Loader>
      <Drawer open={!!history} onOpenChange={(v) => !v && setHistory(null)} title="Review history" description={history ? `${revealed[history.id] ?? history.email} · ${reasonName[history.reason]}` : undefined} width={440}>
        {history && (
          <ol className="relative space-y-4 border-l border-line pl-5">
            {history.history.map((h, i) => (
              <li key={i} className="relative">
                <span className="absolute -left-[25px] top-1 size-2.5 rounded-full bg-accent ring-2 ring-raised" aria-hidden />
                <p className="text-sm font-medium text-fg">{h.action}</p>
                <p className="text-xs text-fg-muted">{fmtDateTime(h.at)} · {h.by}</p>
                <p className="mt-1 text-sm text-fg-muted">{h.reason}</p>
              </li>
            ))}
          </ol>
        )}
      </Drawer>
      {act && (
        <ActionDialog open onOpenChange={(v) => !v && setAct(null)}
          title={act.kind === "reveal" ? "Reveal this address?" : act.kind === "request" ? `Request release of ${act.s.email}` : `Approve release of ${act.s.email}`}
          description={act.kind === "reveal" ? "Shown once to you; the reveal is recorded with your reason." : act.kind === "request" ? "A different admin must approve it. Explain the evidence (for example a double opt-in record)." : `${act.s.protected ? "Protected reason: super admins only. " : ""}After release, Mailer will deliver to this address again on every route.`}
          confirmLabel={act.kind === "reveal" ? "Reveal" : act.kind === "request" ? "Request release" : "Approve release"} tone={act.kind === "release" ? "danger" : "default"}
          onSubmit={async (x) => {
            if (act.kind === "reveal") {
              const e = await adminApi.suppressions.reveal(act.s.id, x);
              setRevealed((m) => ({ ...m, [act.s.id]: e }));
              return;
            }
            if (act.kind === "request") await adminApi.suppressions.requestRelease(act.s.id, x);
            else await adminApi.suppressions.release(act.s.id, x);
            reload();
            return act.kind === "request" ? "Release requested" : "Suppression released";
          }}>
          {act.kind !== "reveal" && (
            <div className="rounded-lg border border-line-subtle bg-subtle p-3 text-xs text-fg-muted">
              {act.s.history.map((h, i) => <p key={i}><span className="text-fg">{h.action}</span> by {h.by}, {fmtDate(h.at)}: {h.reason}</p>)}
            </div>
          )}
        </ActionDialog>
      )}
      {adding && <AddSuppression onClose={() => setAdding(false)} onDone={reload} />}
    </>
  );
}

function CheckPanel() {
  const [email, setEmail] = React.useState("");
  const [res, setRes] = React.useState<SuppressionCheck | null>(null);
  const [err, setErr] = React.useState<string | undefined>();
  const [busy, setBusy] = React.useState(false);
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(undefined);
    try {
      setRes(await adminApi.suppressions.check(email));
    } catch (x) {
      setErr(asApiError(x).message);
      setRes(null);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title="Check an address" description="What the send pipeline would decide for this address on each route.">
      <form onSubmit={go} className="flex items-start gap-2" noValidate>
        <div className="flex-1"><Field label="Email address" error={err}>{(p) => <Input {...p} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field></div>
        <Button type="submit" className="mt-6" loading={busy}>Check</Button>
      </form>
      {res && (
        <div className="mt-4 text-sm" role="status">
          <p className={cn("font-medium", res.blocked ? "text-danger-fg" : res.matches.length ? "text-warning-fg" : "text-success")}>
            {res.blocked ? "Blocked for every organization" : res.matches.length ? "Blocked only for the organizations below" : "Not suppressed"}
          </p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {res.routes.map((x) => <li key={x.provider} className="flex items-center gap-1.5 rounded-md border border-line-subtle px-2 py-1 text-xs"><ProviderLogo provider={x.provider} size={14} />{x.blocked ? "Blocked" : "Allowed"}</li>)}
          </ul>
          {res.matches.length > 0 && <ul className="mt-2 space-y-1 text-xs text-fg-muted">{res.matches.map((m) => <li key={m.id}>{reasonName[m.reason]} · {m.scope === "global" ? "all organizations" : m.orgName} · {m.id}</li>)}</ul>}
        </div>
      )}
    </Panel>
  );
}

function AddSuppression({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [email, setEmail] = React.useState("");
  const [code, setCode] = React.useState<SuppressionReason>("manual");
  const [scope, setScope] = React.useState<"global" | "organization">("global");
  const [orgId, setOrgId] = React.useState("");
  const orgs = useLoad(() => adminApi.orgs.list({ page: 1, pageSize: 200, sort: "name" }), []);
  return (
    <ActionDialog open onOpenChange={(v) => !v && onClose()} title="Add a suppression" description="Takes effect on the next send attempt on every route." confirmLabel="Suppress address" tone="danger"
      validate={() => {
        const x: Record<string, string> = {};
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) x.email = "Enter a full email address.";
        if (scope === "organization" && !orgId) x.orgId = "Choose the organization.";
        return x;
      }}
      onSubmit={async (x) => { await adminApi.suppressions.add({ ...x, email, reasonCode: code, scope, orgId: scope === "organization" ? orgId : undefined }); onDone(); return "Address suppressed"; }}>
      <EmailInput value={email} onChange={setEmail} />
      <Field label="Suppression reason">{(p) => <Select {...p} value={code} onValueChange={(v) => setCode(v as SuppressionReason)} options={REASONS.map((x) => ({ value: x, label: reasonName[x] }))} />}</Field>
      <RadioGroup name="scope" value={scope} onValueChange={(v) => setScope(v as typeof scope)} options={[{ value: "global", label: "All organizations", description: "For addresses that must never receive email from Mailer, such as spam traps and legal requests." }, { value: "organization", label: "One organization", description: "For example an unsubscribe the customer couldn't record themselves." }]} />
      {scope === "organization" && <OrgPicker value={orgId} onChange={setOrgId} options={(orgs.data?.items ?? []).map((o) => ({ value: o.id, label: o.name }))} />}
    </ActionDialog>
  );
}
function EmailInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const err = useFieldError("email");
  return <Field label="Email address" error={err} required>{(p) => <Input {...p} type="email" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />}</Field>;
}
function OrgPicker({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  const err = useFieldError("orgId");
  return <Field label="Organization" error={err} required>{(p) => <Select {...p} value={value || undefined} placeholder="Choose an organization" onValueChange={onChange} options={options} />}</Field>;
}

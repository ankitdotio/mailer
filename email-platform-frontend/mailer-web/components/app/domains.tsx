"use client";

import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  ChevronDown,
  Clock,
  FlaskConical,
  Globe,
  History,
  Info,
  MoreHorizontal,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  CopyButton,
  DataTable,
  DropdownContent,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  Select,
  Skeleton,
  Spinner,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tooltip,
  cn,
  useToast,
  type Column,
} from "@mailer/ui";
import { API_MODE, api, type ApiError, type Domain, type DomainCheckRun, type DomainDnsRecord, type DomainRemovalImpact } from "@/lib/api";
import { demoControls } from "@/lib/api/demo";
import { domainError, domainStatusInfo, formatDateTime, formatDay, normalizeDomain, recordKindInfo, recordStatusInfo } from "@/lib/audience";
import { useOrg } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { DemoDataBadge, fmt } from "./common";

const rate = (v: number, dp = 1) => `${(v * 100).toFixed(dp)}%`;
import { PageTitle } from "./shell";
import { BackLink, ErrorNotice, Facts, Loader, StatTile, asApiError, fieldErrors, useBase, usePathSegment } from "./kit";

/* ================================================================== */
/* Shared                                                             */
/* ================================================================== */

export function DomainStatusBadge({ d }: { d: Pick<Domain, "status"> }) {
  const i = domainStatusInfo[d.status];
  return (
    <Badge tone={i.tone === "neutral" ? "neutral" : i.tone} dot>
      {i.label}
    </Badge>
  );
}

function RecordBadge({ r }: { r: Pick<DomainDnsRecord, "status" | "required"> }) {
  const i = recordStatusInfo[r.status];
  return (
    <Badge tone={i.tone === "neutral" ? "neutral" : i.tone} size="sm" dot>
      {r.status === "optional" && !r.required ? "Recommended" : i.label}
    </Badge>
  );
}

const dkimFound = (d: Domain) => d.records.filter((r) => r.kind === "dkim" && r.status === "verified").length;

function rel(iso?: string) {
  if (!iso) return "—";
  const ms = Date.parse(iso) - Date.now();
  const abs = Math.abs(ms);
  const unit = abs < 3_600_000 ? [Math.max(1, Math.round(abs / 60_000)), "min"] : abs < 86_400_000 ? [Math.round(abs / 3_600_000), "hr"] : [Math.round(abs / 86_400_000), "day"];
  const label = `${unit[0]} ${unit[1]}${unit[1] === "day" && unit[0] !== 1 ? "s" : ""}`;
  return ms >= 0 ? `in ${label}` : `${label} ago`;
}

/* ================================================================== */
/* Overview                                                           */
/* ================================================================== */

const filters = [
  { value: "all", label: "All" },
  { value: "verified", label: "Verified" },
  { value: "pending", label: "Pending" },
  { value: "issues", label: "Needs attention" },
] as const;
type Filter = (typeof filters)[number]["value"];

const matches = (d: Domain, f: Filter) => f === "all" || (f === "verified" ? d.status === "verified" : f === "pending" ? d.status === "pending" : d.status === "failed" || d.status === "temporary_failure");

export function DomainsPage() {
  const { summary, can } = useOrg();
  const base = useBase();
  const router = useRouter();
  const params = useSearchParams();
  const initial = (params.get("status") as Filter) ?? "all";
  const [filter, setFilter] = React.useState<Filter>(filters.some((f) => f.value === initial) ? initial : "all");
  const [adding, setAdding] = React.useState(false);
  const r = useLoad(() => api.domains.list(summary.id), [summary.id]);
  const manage = can("manage");

  const columns: Column<Domain>[] = [
    {
      id: "domain",
      header: "Domain",
      sortValue: (d) => d.domain,
      cell: (d) => (
        <Link href={`${base}/domains/${d.id}`} className="font-mono text-[13px] font-medium text-fg hover:text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
          {d.domain}
        </Link>
      ),
    },
    { id: "status", header: "Status", sortValue: (d) => d.status, cell: (d) => <DomainStatusBadge d={d} /> },
    {
      id: "dkim",
      header: "DKIM",
      hideBelow: "md",
      cell: (d) => <span className={cn("tabular text-sm", dkimFound(d) === 3 ? "text-success-fg" : "text-fg-muted")}>{dkimFound(d)} of 3 found</span>,
    },
    {
      id: "rp",
      header: "Return-path",
      hideBelow: "lg",
      cell: (d) => <span className="text-sm text-fg-muted">{d.mailFromDomain ? (d.health.mailFrom === "success" ? "Aligned" : d.health.mailFrom === "failed" ? "Failing" : "Waiting") : "Amazon SES default"}</span>,
    },
    {
      id: "dmarc",
      header: "DMARC",
      hideBelow: "lg",
      cell: (d) => <span className="text-sm text-fg-muted">{d.health.dmarc.status === "present" ? `p=${d.health.dmarc.policy ?? "?"}` : d.health.dmarc.status === "invalid" ? "Invalid" : "Missing"}</span>,
    },
    {
      id: "check",
      header: "Checks",
      hideBelow: "xl",
      cell: (d) =>
        d.autoCheck.active ? (
          <span className="inline-flex items-center gap-1.5 text-sm text-fg-muted">
            <RefreshCw className="size-3.5 text-accent" aria-hidden /> Auto-checking
          </span>
        ) : (
          <span className="text-sm text-fg-muted">Last {rel(d.lastCheckedAt)}</span>
        ),
    },
    { id: "added", header: "Added", hideBelow: "sm", sortValue: (d) => d.createdAt, cell: (d) => <span className="text-sm text-fg-muted">{formatDay(d.createdAt)}</span> },
  ];

  const changeFilter = (f: Filter) => {
    setFilter(f);
    router.replace(f === "all" ? `${base}/domains` : `${base}/domains?status=${f}`);
  };

  return (
    <>
      <PageTitle
        title="Sending domains"
        badge={<DemoDataBadge />}
        description="Domains you own and send from through Amazon SES. A domain is verified only when Amazon SES finds its DKIM records."
        actions={
          <Tooltip content={manage ? "Add a domain you own" : "Only Owners and Admins can add domains"}>
            <span>
              <Button leadingIcon={<Plus />} onClick={() => setAdding(true)} disabled={!manage}>
                Add domain
              </Button>
            </span>
          </Tooltip>
        }
      />
      <Loader r={r} what="domains" skeleton={<Skeleton className="h-72 w-full" />}>
        {(domains) => {
          const counts = {
            verified: domains.filter((d) => d.status === "verified").length,
            pending: domains.filter((d) => d.status === "pending").length,
            issues: domains.filter((d) => matches(d, "issues")).length,
          };
          const rows = domains.filter((d) => matches(d, filter));
          return (
            <>
              {domains.length > 0 && (
                <div className="mb-5 grid grid-cols-3 gap-3">
                  <StatTile label="Verified" value={counts.verified} tone="success" />
                  <StatTile label="Pending" value={counts.pending} />
                  <StatTile label="Needs attention" value={counts.issues} tone={counts.issues ? "danger" : undefined} />
                </div>
              )}
              <Card padding="none">
                {domains.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle px-4 py-3">
                    <Tabs value={filter} onValueChange={(v) => changeFilter(v as Filter)}>
                      <TabsList variant="segmented" aria-label="Filter domains by status">
                        {filters.map((f) => (
                          <TabsTrigger key={f.value} value={f.value}>
                            {f.label}
                          </TabsTrigger>
                        ))}
                      </TabsList>
                    </Tabs>
                    <p className="text-sm text-fg-subtle">
                      {rows.length} of {domains.length}
                    </p>
                  </div>
                )}
                <DataTable
                  caption="Sending domains"
                  columns={columns}
                  rows={rows}
                  rowId={(d) => d.id}
                  onRowClick={(d) => router.push(`${base}/domains/${d.id}`)}
                  empty={
                    domains.length === 0 ? (
                      <EmptyState
                        icon={<Globe />}
                        title="No sending domains yet"
                        description="Add a domain you own, like mail.yourbrand.com. Mailer creates it in Amazon SES and gives you the DNS records to publish."
                        action={
                          <Button leadingIcon={<Plus />} onClick={() => setAdding(true)} disabled={!manage}>
                            Add domain
                          </Button>
                        }
                      />
                    ) : (
                      <EmptyState compact icon={<Globe />} title="No domains match this filter" action={<Button variant="secondary" size="sm" onClick={() => changeFilter("all")}>Show all</Button>} />
                    )
                  }
                />
              </Card>
              <p className="mt-4 flex items-start gap-2 text-sm text-fg-muted">
                <Info className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden />
                Connected Gmail, Microsoft and Zoho mailboxes don&apos;t need a domain here. They send through the provider and are managed in{" "}
                <Link href={`${base}/integrations`} className="text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
                  Integrations
                </Link>
                .
              </p>
            </>
          );
        }}
      </Loader>
      <AddDomainModal open={adding} onOpenChange={setAdding} onAdded={(d) => router.push(`${base}/domains/${d.id}`)} />
    </>
  );
}

function AddDomainModal({ open, onOpenChange, onAdded }: { open: boolean; onOpenChange: (o: boolean) => void; onAdded: (d: Domain) => void }) {
  const { summary } = useOrg();
  const { toast } = useToast();
  const [domain, setDomain] = React.useState("");
  const [mailFrom, setMailFrom] = React.useState(true);
  const [sub, setSub] = React.useState("bounce");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [err, setErr] = React.useState<ApiError | null>(null);
  const [busy, setBusy] = React.useState(false);

  useOnChange([open], () => {
    if (open) {
      setDomain("");
      setMailFrom(true);
      setSub("bounce");
      setErrors({});
      setErr(null);
    }
  });

  const d = normalizeDomain(domain);
  const apex = d && d.split(".").length === 2;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fe: Record<string, string> = {};
    const de = domainError(domain);
    if (de) fe.domain = de;
    if (mailFrom && !/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/i.test(sub.trim())) fe.mailFromSubdomain = "Use letters, numbers and hyphens only, like bounce.";
    setErrors(fe);
    if (Object.keys(fe).length) return;
    setBusy(true);
    setErr(null);
    try {
      const created = await api.domains.add(summary.id, { domain: d, mailFromSubdomain: mailFrom ? sub.trim().toLowerCase() : null });
      toast({ tone: "success", title: `${created.domain} added`, description: "Publish the DNS records to verify it." });
      onOpenChange(false);
      onAdded(created);
    } catch (x) {
      const fe2 = fieldErrors(x);
      if (Object.keys(fe2).length) setErrors(fe2);
      else setErr(asApiError(x));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      busy={busy}
      title="Add a sending domain"
      description="Mailer creates the domain in Amazon SES (Asia Pacific, Mumbai) and shows the DNS records to publish."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="add-domain" loading={busy}>
            Add domain
          </Button>
        </>
      }
    >
      <form id="add-domain" onSubmit={submit} noValidate className="space-y-5">
        <ErrorNotice error={err} onClose={() => setErr(null)} forbiddenTitle="Only Owners and Admins can add domains" />
        <Field label="Domain" required error={errors.domain} hint="Use a subdomain such as mail.yourbrand.com to keep bulk mail separate from your team's email.">
          {(p) => <Input {...p} value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="mail.yourbrand.com" autoComplete="off" spellCheck={false} autoFocus />}
        </Field>
        {apex && !errors.domain && (
          <Alert tone="info" title="You're adding your main domain">
            That works, but a subdomain (like mail.{d}) keeps campaign reputation separate from everyday email.
          </Alert>
        )}
        <div className="rounded-lg border border-line p-4">
          <Switch
            checked={mailFrom}
            onCheckedChange={setMailFrom}
            label="Use a custom return-path (MAIL FROM)"
            description="Recommended. Bounces return to a subdomain of yours, so SPF aligns with your domain for DMARC. Adds an MX and a TXT record."
          />
          {mailFrom && (
            <div className="mt-4">
              <Field label="Return-path subdomain" error={errors.mailFromSubdomain} hint={d ? `Return-path: ${sub.trim() || "…"}.${d}` : undefined}>
                {(p) => <Input {...p} value={sub} onChange={(e) => setSub(e.target.value)} trailing={d ? <span className="max-w-[45%] truncate pr-3 font-mono text-xs text-fg-subtle">.{d}</span> : undefined} />}
              </Field>
              <p className="mt-2 text-xs text-fg-subtle">Use a subdomain that isn&apos;t used for anything else. Its MX record only receives bounces.</p>
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}

/* ================================================================== */
/* Detail                                                             */
/* ================================================================== */

export function DomainDetailPage() {
  const { summary, can } = useOrg();
  const base = useBase();
  const id = usePathSegment(3);
  const r = useLoad(() => api.domains.get(summary.id, id), [summary.id, id]);
  const [domain, setDomain] = React.useState<Domain | null>(null);
  const [historyTick, setHistoryTick] = React.useState(0);
  useOnChange([r.data], () => setDomain(r.data));

  return (
    <>
      <BackLink href={`${base}/domains`} label="Sending domains" />
      <Loader r={r} what="domain" skeleton={<Skeleton className="h-96 w-full" />}>
        {() =>
          domain && (
            <DomainDetail
              d={domain}
              manage={can("manage")}
              onChange={(d) => {
                setDomain(d);
                setHistoryTick((t) => t + 1);
              }}
              reload={() => {
                r.reload();
                setHistoryTick((t) => t + 1);
              }}
              historyTick={historyTick}
            />
          )
        }
      </Loader>
    </>
  );
}

function DomainDetail({ d, manage, onChange, reload, historyTick }: { d: Domain; manage: boolean; onChange: (d: Domain) => void; reload: () => void; historyTick: number }) {
  const { summary } = useOrg();
  const base = useBase();
  const router = useRouter();
  const { toast } = useToast();
  const [checking, setChecking] = React.useState(false);
  const [err, setErr] = React.useState<ApiError | null>(null);
  const [removing, setRemoving] = React.useState(false);
  const [tab, setTab] = React.useState("records");

  const verify = async () => {
    setChecking(true);
    setErr(null);
    try {
      const next = await api.domains.verify(summary.id, d.id);
      onChange(next);
      if (next.status === "verified") toast({ tone: "success", title: `${next.domain} is verified`, description: "Amazon SES confirmed the DKIM records." });
      else toast({ tone: "warning", title: "Not verified yet", description: `${dkimFound(next)} of 3 DKIM records found. DNS changes can take a few hours to appear.` });
    } catch (e) {
      setErr(asApiError(e));
    } finally {
      setChecking(false);
    }
  };

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="break-all font-mono text-xl font-semibold tracking-[-0.01em] text-fg sm:text-2xl">{d.domain}</h1>
            <DomainStatusBadge d={d} />
            <DemoDataBadge />
          </div>
          <p className="mt-1 text-sm text-fg-muted">
            Amazon SES · {d.region} · added {formatDay(d.createdAt)}
            {d.senderCount > 0 && (
              <>
                {" · "}
                <Link href={`${base}/senders`} className="text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
                  {d.senderCount} sender identit{d.senderCount === 1 ? "y" : "ies"}
                </Link>
              </>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Tooltip content={manage ? "Look up DNS and ask Amazon SES for the status now" : "Only Owners and Admins can verify domains"}>
            <span>
              <Button leadingIcon={<RefreshCw />} onClick={verify} loading={checking} disabled={!manage} variant={d.status === "verified" ? "secondary" : "primary"}>
                {d.status === "failed" ? "Verify again" : d.status === "verified" ? "Re-check" : "Verify now"}
              </Button>
            </span>
          </Tooltip>
          <DropdownMenu>
            <DropdownTrigger asChild>
              <IconButton label="More domain actions" icon={<MoreHorizontal />} variant="secondary" />
            </DropdownTrigger>
            <DropdownContent align="end">
              <DropdownItem icon={<History />} onSelect={() => setTab("history")}>
                Verification history
              </DropdownItem>
              <DropdownItem icon={<Trash2 />} danger disabled={!manage} onSelect={() => setRemoving(true)}>
                Remove domain
              </DropdownItem>
            </DropdownContent>
          </DropdownMenu>
        </div>
      </div>

      <ErrorNotice error={err} onClose={() => setErr(null)} forbiddenTitle="Only Owners and Admins can verify domains" />
      <StatusPanel d={d} checking={checking} onVerify={verify} manage={manage} />

      <Tabs value={tab} onValueChange={setTab} className="mt-6">
        <TabsList aria-label="Domain sections" className="max-w-full overflow-x-auto">
          <TabsTrigger value="records" count={d.records.length}>
            DNS records
          </TabsTrigger>
          <TabsTrigger value="health">Health</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>
        <TabsContent value="records" className="space-y-6 pt-5">
          <DnsRecords d={d} />
          <ProviderInstructions d={d} />
        </TabsContent>
        <TabsContent value="health" className="pt-5">
          <HealthPanel d={d} />
        </TabsContent>
        <TabsContent value="history" className="pt-5">
          <VerificationHistory d={d} tick={historyTick} />
        </TabsContent>
      </Tabs>

      {API_MODE === "demo" && manage && <SimulatePanel d={d} onDone={reload} />}

      <RemoveDomainDialog d={d} open={removing} onOpenChange={setRemoving} onRemoved={() => router.push(`${base}/domains`)} />
    </>
  );
}

function StatusPanel({ d, checking, onVerify, manage }: { d: Domain; checking: boolean; onVerify: () => void; manage: boolean }) {
  if (checking)
    return (
      <div role="status" className="flex items-center gap-3 rounded-lg border border-accent-border bg-accent-soft px-4 py-3 text-sm text-fg">
        <Spinner size={18} label="Checking" /> Looking up DNS and asking Amazon SES for the domain&apos;s status…
      </div>
    );
  if (d.status === "verified")
    return (
      <Alert tone="success" title={`Verified by Amazon SES${d.verifiedAt ? ` on ${formatDay(d.verifiedAt)}` : ""}`}>
        You can create sender identities with any address @{d.domain}. Mailer keeps checking the records daily and warns you if one disappears. Last check {rel(d.lastCheckedAt)}.
      </Alert>
    );
  if (d.status === "failed")
    return (
      <Alert
        tone="danger"
        title="Verification failed"
        actions={
          manage && (
            <Button size="sm" variant="secondary" leadingIcon={<RefreshCw />} onClick={onVerify}>
              Verify again
            </Button>
          )
        }
      >
        {d.statusReason ?? "Amazon SES couldn't find the DKIM records."} Look for records marked “Value doesn&apos;t match” or “Not found” below.
      </Alert>
    );
  if (d.status === "temporary_failure")
    return (
      <Alert tone="warning" title="The last check couldn't finish" actions={manage && <Button size="sm" variant="secondary" onClick={onVerify}>Retry</Button>}>
        {d.statusReason ?? "Amazon SES or DNS didn't answer. This is usually temporary."}
      </Alert>
    );
  return (
    <Alert tone="warning" title={`Waiting for DNS · ${dkimFound(d)} of 3 DKIM records found`}>
      <p>Publish the records below at your DNS provider. Changes usually appear within an hour but can take up to 48 hours.</p>
      {d.autoCheck.active ? (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5">
          <RefreshCw className="size-3.5" aria-hidden /> Checking automatically: last {rel(d.autoCheck.lastAt)}, next {rel(d.autoCheck.nextAt)}. Amazon SES stops looking{" "}
          {d.autoCheck.endsAt ? `on ${formatDateTime(d.autoCheck.endsAt)}` : "72 hours after the domain was added"}.
        </p>
      ) : (
        <p className="mt-1.5">Automatic checks have stopped. Use Verify now after publishing the records.</p>
      )}
    </Alert>
  );
}

/* ------------------------------------------------------------------ */
/* DNS records                                                         */
/* ------------------------------------------------------------------ */

function recordsText(d: Domain) {
  return ["Type\tHost\tValue\tPriority", ...d.records.map((r) => [r.type, r.host, r.value, r.priority ?? ""].join("\t"))].join("\n");
}

/** The part of a host before the zone, for DNS providers that append the domain themselves. */
function relativeHost(host: string, zone: string) {
  return host === zone ? "@" : host.endsWith(`.${zone}`) ? host.slice(0, -zone.length - 1) : host;
}

function zoneOf(d: Domain) {
  const dm = d.records.find((r) => r.kind === "dmarc");
  return dm ? dm.host.replace(/^_dmarc\./, "") : d.domain;
}

function DnsRecords({ d }: { d: Domain }) {
  const [open, setOpen] = React.useState<Set<string>>(() => new Set(d.records.filter((r) => r.status === "mismatch").map((r) => r.id)));
  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const zone = zoneOf(d);
  const required = d.records.filter((r) => r.required);
  const optional = d.records.filter((r) => !r.required);

  return (
    <Card padding="none">
      <CardHeader
        className="border-b border-line-subtle px-5 py-4"
        title="DNS records"
        description={`Add these at the DNS provider for ${zone}. DKIM records are required; return-path and DMARC are recommended.`}
        actions={<CopyButton value={recordsText(d)} label="Copy all records" />}
      />
      {[
        { title: "Required for verification", rows: required },
        { title: "Recommended", rows: optional },
      ].map(
        (g) =>
          g.rows.length > 0 && (
            <div key={g.title}>
              <p className="border-b border-line-subtle bg-subtle px-5 py-2 text-xs font-medium uppercase tracking-[0.06em] text-fg-subtle">{g.title}</p>
              <ul className="divide-y divide-line-subtle">
                {g.rows.map((r) => (
                  <RecordRow key={r.id} r={r} zone={zone} open={open.has(r.id)} onToggle={() => toggle(r.id)} />
                ))}
              </ul>
            </div>
          ),
      )}
    </Card>
  );
}

function RecordRow({ r, zone, open, onToggle }: { r: DomainDnsRecord; zone: string; open: boolean; onToggle: () => void }) {
  const info = recordKindInfo[r.kind];
  const panel = `rec-${r.id}`;
  return (
    <li className={cn(r.status === "mismatch" && "bg-danger-soft/40")}>
      <div className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-2 px-5 py-3 md:grid-cols-[72px_minmax(0,1.1fr)_minmax(0,1.4fr)_150px_32px] md:items-center">
        <div className="flex items-center gap-2 md:block">
          <span className="rounded-xs bg-subtle px-1.5 py-0.5 font-mono text-[12px] font-medium text-fg ring-1 ring-inset ring-line">{r.type}</span>
          <span className="text-xs text-fg-subtle md:hidden">{info.label}</span>
        </div>
        <div className="col-span-2 min-w-0 md:col-span-1">
          <p className="text-2xs font-medium uppercase tracking-[0.06em] text-fg-subtle md:hidden">Host / name</p>
          <div className="flex min-w-0 items-center gap-1">
            <code className="min-w-0 truncate font-mono text-[12.5px] text-fg" title={r.host}>
              {r.host}
            </code>
            <CopyButton value={r.host} label={`Copy host for ${info.label}`} />
          </div>
        </div>
        <div className="col-span-2 min-w-0 md:col-span-1">
          <p className="text-2xs font-medium uppercase tracking-[0.06em] text-fg-subtle md:hidden">Value</p>
          <div className="flex min-w-0 items-center gap-1">
            <code className="min-w-0 truncate font-mono text-[12.5px] text-fg" title={r.value}>
              {r.priority !== undefined && <span className="text-fg-subtle">{r.priority} </span>}
              {r.value}
            </code>
            <CopyButton value={r.value} label={`Copy value for ${info.label}`} />
          </div>
        </div>
        <div className="row-start-1 col-start-2 md:col-start-auto md:row-start-auto">
          <RecordBadge r={r} />
        </div>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={panel}
          aria-label={`${open ? "Hide" : "Show"} details for ${info.label} record`}
          className="col-span-2 inline-flex items-center gap-1 justify-self-start rounded-md text-xs font-medium text-fg-muted hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent md:col-span-1 md:size-8 md:justify-center md:justify-self-end"
        >
          <span className="md:hidden">{open ? "Hide details" : "Details"}</span>
          <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      </div>
      {open && (
        <div id={panel} className="space-y-3 border-t border-line-subtle bg-subtle/50 px-5 py-4 text-sm">
          <p className="text-fg">
            <span className="font-medium">{info.label}.</span> {info.purpose}
          </p>
          <p className="text-fg-muted">{info.detail}</p>
          <Facts
            cols={3}
            items={[
              ["Type", r.type],
              ["If your provider adds the domain itself, enter host", <code key="h" className="font-mono text-[12.5px]">{relativeHost(r.host, zone)}</code>],
              ...(r.priority !== undefined ? ([["Priority", String(r.priority)]] as [string, string][]) : []),
              ["TTL", "Your provider's default (e.g. 3600) is fine"],
            ]}
          />
          {r.status === "mismatch" && r.found && (
            <Alert tone="danger" title="Found a different value at this host">
              <code className="block break-all font-mono text-[12.5px]">{r.found.join("\n")}</code>
              <span className="mt-1 block">
                {r.found.some((f) => f.endsWith(`.${zone}`)) ? "Your DNS provider added the domain to the end. Enter the value exactly as shown above, or add a trailing dot." : "Replace it with the value shown above."}
              </span>
            </Alert>
          )}
          {r.kind === "dmarc" && r.status === "verified" && r.found && (
            <p className="text-fg-muted">
              Existing record: <code className="break-all font-mono text-[12.5px]">{r.found[0]}</code>. Keep it; don&apos;t add a second DMARC record.
            </p>
          )}
        </div>
      )}
    </li>
  );
}

const providers: Record<string, { label: string; steps: string[]; note?: string }> = {
  cloudflare: {
    label: "Cloudflare",
    steps: ["Open your domain in the Cloudflare dashboard and go to DNS → Records.", "Choose Add record, pick the type, and paste the host into Name and the value into Target or Content.", "For CNAME records, set Proxy status to DNS only (grey cloud). Proxied DKIM records can't be verified.", "Save each record."],
    note: "Cloudflare accepts the full host name and shortens it for you.",
  },
  godaddy: {
    label: "GoDaddy",
    steps: ["Go to My Products → your domain → DNS → Manage DNS.", "Select Add new record and choose the type.", "In Name, enter only the part before your domain (shown under Details as “enter host”).", "Paste the value, keep the default TTL and save."],
    note: "GoDaddy adds your domain to the Name automatically, so don't paste the full host.",
  },
  namecheap: {
    label: "Namecheap",
    steps: ["Go to Domain List → Manage → Advanced DNS.", "Select Add new record under Host records (use Mail settings → Custom MX for MX records).", "In Host, enter only the part before your domain.", "Paste the value and save with the green tick."],
  },
  hostinger: {
    label: "Hostinger",
    steps: ["In hPanel, open Domains → your domain → DNS / Nameservers.", "Under Manage DNS records, choose the type.", "In Name, enter only the part before your domain.", "Paste the value into Points to / Target and select Add record."],
  },
  route53: {
    label: "Amazon Route 53",
    steps: ["Open Route 53 → Hosted zones → your domain.", "Choose Create record and pick the type.", "Enter the part before your domain in Record name; Route 53 shows the full name.", "Paste the value. TXT values must keep their double quotes. For MX, enter “10 feedback-smtp…”."],
  },
  google: {
    label: "Google Cloud DNS / Squarespace Domains",
    steps: ["Open your domain's DNS settings (Squarespace: Domains → DNS; Google Cloud: Cloud DNS → your zone).", "Add a custom record with the type shown.", "Enter the host as your provider asks: Squarespace wants only the part before your domain; Cloud DNS takes the full name.", "Paste the value and save."],
  },
  other: {
    label: "Another provider",
    steps: ["Sign in where your domain's DNS is hosted (often your registrar or web host).", "Find DNS records, DNS zone or Advanced DNS.", "Add each record with the type, host and value shown. If the host field already shows your domain, enter only the part before it.", "Save, then come back and choose Verify now."],
  },
};

function ProviderInstructions({ d }: { d: Domain }) {
  const [p, setP] = React.useState("cloudflare");
  const info = providers[p]!;
  return (
    <Card>
      <CardHeader title="How to add the records" description="Steps for common DNS providers. Not sure which you use? It's usually where you bought the domain." />
      <div className="mt-4 max-w-sm">
        <Field label="DNS provider">{(fp) => <Select {...fp} value={p} onValueChange={setP} options={Object.entries(providers).map(([k, v]) => ({ value: k, label: v.label }))} />}</Field>
      </div>
      <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-sm text-fg">
        {info.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      {info.note && <p className="mt-3 text-sm text-fg-muted">{info.note}</p>}
      <p className="mt-3 text-sm text-fg-muted">
        Already have an SPF or DMARC record on {zoneOf(d)}? Keep it. Mailer&apos;s SPF record only goes on the return-path subdomain{d.mailFromDomain ? ` (${d.mailFromDomain})` : ""}.
      </p>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Health                                                              */
/* ------------------------------------------------------------------ */

function HealthRow({ ok, warn, label, value, help }: { ok: boolean; warn?: boolean; label: string; value: string; help: string }) {
  const Icon = ok ? CheckCircle2 : warn ? Clock : XCircle;
  return (
    <li className="flex gap-3 py-3">
      <Icon className={cn("mt-0.5 size-4 shrink-0", ok ? "text-success" : warn ? "text-warning" : "text-danger")} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
          <span className="font-medium text-fg">{label}</span>
          <span className="text-fg-muted">{value}</span>
        </p>
        <p className="mt-0.5 text-xs text-fg-subtle">{help}</p>
      </div>
    </li>
  );
}

function HealthPanel({ d }: { d: Domain }) {
  const h = d.health;
  return (
    <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
      <Card>
        <CardHeader title="Authentication" description="What receiving mail servers check on mail from this domain." />
        <ul className="mt-2 divide-y divide-line-subtle">
          <HealthRow ok={h.dkim === "pass"} warn={h.dkim === "pending"} label="DKIM" value={h.dkim === "pass" ? "Signing" : h.dkim === "pending" ? "Waiting for records" : "Failing"} help="Amazon SES signs every message with your domain's keys." />
          <HealthRow
            ok={h.spf === "aligned"}
            warn={h.spf === "pending" || h.spf === "not_aligned"}
            label="SPF alignment"
            value={h.spf === "aligned" ? "Aligned" : h.spf === "pending" ? "Waiting for records" : h.spf === "fail" ? "Failing" : "Not aligned"}
            help={h.spf === "not_aligned" ? "Without a custom return-path, SPF passes for amazonses.com, not your domain. DKIM still aligns, which satisfies DMARC." : "The return-path uses your subdomain, so SPF aligns with your domain."}
          />
          <HealthRow
            ok={h.mailFrom === "success"}
            warn={h.mailFrom === "pending" || h.mailFrom === "not_configured"}
            label="Return-path (MAIL FROM)"
            value={d.mailFromDomain ?? "Amazon SES default"}
            help={h.mailFrom === "not_configured" ? "Optional. Add a custom return-path by removing and re-adding the domain, or ask support." : h.mailFrom === "success" ? "MX and SPF records found." : "Waiting for the MX and TXT records."}
          />
          <HealthRow
            ok={h.dmarc.status === "present"}
            warn={h.dmarc.status === "missing"}
            label="DMARC"
            value={h.dmarc.status === "present" ? `p=${h.dmarc.policy ?? "?"}${h.dmarc.inherited ? " (from parent domain)" : ""}` : h.dmarc.status === "invalid" ? "Invalid record" : "Missing"}
            help={h.dmarc.status === "missing" ? "Gmail and Yahoo require DMARC for bulk senders. Add the recommended record." : h.dmarc.policy === "none" ? "Monitoring only. Consider quarantine once reports look clean." : "Receivers can act on unauthenticated mail."}
          />
        </ul>
      </Card>
      <Card>
        <CardHeader title="Sending, last 30 days" description="Through Amazon SES from this domain." />
        {h.last30d ? (
          <div className="mt-4 space-y-4">
            <Facts
              items={[
                ["Sent", fmt(h.last30d.sent)],
                ["Bounce rate", rate(h.last30d.bounceRate)],
                ["Complaint rate", rate(h.last30d.complaintRate, 2)],
              ]}
            />
            <p className="text-xs text-fg-subtle">Amazon SES reviews sending accounts at a 5% bounce rate or 0.1% complaint rate. See Deliverability for Mailer&apos;s own thresholds.</p>
          </div>
        ) : (
          <EmptyState compact icon={<ShieldCheck />} title="Nothing sent yet" description={d.status === "verified" ? "Rates appear after the first campaign from this domain." : "Rates appear once the domain is verified and used."} />
        )}
      </Card>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* History                                                             */
/* ------------------------------------------------------------------ */

function VerificationHistory({ d, tick }: { d: Domain; tick: number }) {
  const { summary } = useOrg();
  const r = useLoad(() => api.domains.history(summary.id, d.id), [summary.id, d.id, tick]);
  const label = (id: string) => {
    const rec = d.records.find((x) => x.id === id);
    return rec ? `${recordKindInfo[rec.kind].label}${rec.kind === "dkim" ? ` ${rec.id.slice(-1)}` : ""}` : id;
  };
  return (
    <Card padding="none">
      <CardHeader className="border-b border-line-subtle px-5 py-4" title="Verification history" description="Every check of this domain: when you added it, checks you ran, and automatic checks." />
      <Loader r={r} what="history" skeleton={<Skeleton className="m-5 h-40" />}>
        {(runs: DomainCheckRun[]) =>
          runs.length === 0 ? (
            <EmptyState compact icon={<History />} title="No checks yet" />
          ) : (
            <ol className="divide-y divide-line-subtle">
              {runs.map((run) => (
                <li key={run.id} className="px-5 py-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <DomainStatusBadge d={{ status: run.result }} />
                    <Badge tone="neutral" size="sm">
                      {run.trigger === "created" ? "Domain added" : run.trigger === "manual" ? "Checked manually" : "Automatic check"}
                    </Badge>
                    <time dateTime={run.at} className="ml-auto text-xs text-fg-subtle">
                      {formatDateTime(run.at)}
                    </time>
                  </div>
                  {run.message && <p className="mt-1.5 text-sm text-fg">{run.message}</p>}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {run.records.map((x) => (
                      <span key={x.recordId} className="inline-flex items-center gap-1 rounded-full bg-subtle px-2 py-0.5 text-2xs text-fg-muted">
                        <span className={cn("size-1.5 rounded-full", x.status === "verified" ? "bg-success" : x.status === "optional" ? "bg-fg-subtle" : x.status === "pending" ? "bg-warning" : "bg-danger")} aria-hidden />
                        {label(x.recordId)}: {recordStatusInfo[x.status].label.toLowerCase()}
                      </span>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          )
        }
      </Loader>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Removal                                                             */
/* ------------------------------------------------------------------ */

function RemoveDomainDialog({ d, open, onOpenChange, onRemoved }: { d: Domain; open: boolean; onOpenChange: (o: boolean) => void; onRemoved: () => void }) {
  const { summary } = useOrg();
  const { toast } = useToast();
  const [impact, setImpact] = React.useState<DomainRemovalImpact | null>(null);
  const [err, setErr] = React.useState<string | null>(null);
  useOnChange([open, summary.id, d.id], () => {
    if (open) {
      setImpact(null);
      setErr(null);
    }
  });
  React.useEffect(() => {
    if (!open) return;
    api.domains.removalImpact(summary.id, d.id).then(setImpact, (e) => setErr(asApiError(e).message));
  }, [open, summary.id, d.id]);

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      tone="danger"
      title={`Remove ${d.domain}?`}
      confirmText={d.domain}
      confirmLabel="Remove domain"
      description={
        <div className="space-y-3">
          <p>Mailer deletes the domain&apos;s identity from Amazon SES. You can&apos;t send from it until you add and verify it again, which creates new DKIM keys.</p>
          {err ? (
            <p className="text-danger-fg">Couldn&apos;t check what uses this domain: {err}</p>
          ) : !impact ? (
            <p className="flex items-center gap-2 text-fg-muted">
              <Spinner size={14} label="Checking" /> Checking what uses this domain…
            </p>
          ) : impact.senders.length ? (
            <Alert tone="warning" title={`${impact.senders.length} sender identit${impact.senders.length === 1 ? "y stops" : "ies stop"} working`}>
              {impact.senders.map((s) => s.fromEmail).join(", ")}
              {impact.scheduledCampaigns > 0 && ` · ${impact.scheduledCampaigns} scheduled campaign${impact.scheduledCampaigns > 1 ? "s" : ""} will fail to send`}
            </Alert>
          ) : (
            <p className="text-fg-muted">No sender identities use this domain.</p>
          )}
          <p>You can delete the DNS records at your provider afterwards.</p>
          <p>
            Type <code className="font-mono text-fg">{d.domain}</code> to confirm.
          </p>
        </div>
      }
      onConfirm={async () => {
        try {
          await api.domains.remove(summary.id, d.id);
          toast({ tone: "success", title: `${d.domain} removed` });
          onRemoved();
        } catch (e) {
          toast({ tone: "danger", title: "Couldn't remove the domain", description: asApiError(e).message });
          throw e;
        }
      }}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Demo only                                                           */
/* ------------------------------------------------------------------ */

function SimulatePanel({ d, onDone }: { d: Domain; onDone: () => void }) {
  const { summary } = useOrg();
  const go = (o: "verified" | "failed" | "mismatch") => {
    demoControls.simulateDomain(summary.id, d.id, o);
    onDone();
  };
  return (
    <div className="mt-8 rounded-lg border border-dashed border-warning-border bg-warning-soft/40 p-4">
      <p className="flex items-center gap-2 text-sm font-medium text-fg">
        <FlaskConical className="size-4 text-warning" aria-hidden /> Demo only: simulate Amazon SES&apos;s answer
      </p>
      <p className="mt-1 text-sm text-fg-muted">Demo mode can&apos;t look up DNS. In production this status comes only from Amazon SES.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => go("verified")}>
          SES verifies the domain
        </Button>
        <Button size="sm" variant="secondary" onClick={() => go("mismatch")}>
          A DKIM value doesn&apos;t match
        </Button>
        <Button size="sm" variant="secondary" onClick={() => go("failed")}>
          72-hour window ends
        </Button>
      </div>
    </div>
  );
}

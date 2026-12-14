"use client";

import * as React from "react";
import { useNow } from "@/lib/use-now";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Check, Download, KeyRound, Minus, ScrollText, ShieldCheck } from "lucide-react";
import { Alert, Badge, Button, DataTable, Drawer, EmptyState, Input, Pagination, SearchInput, Select, Skeleton, useToast, type Column, ScrollRegion } from "@mailer/ui";
import { adminApi, type AdminRole, type AuditAction, type AuditEntry } from "@/lib/admin";
import { actionName, roleName } from "@/lib/admin/labels";
import { useAdmin } from "@/lib/admin/session";
import { saveFile, SaveCancelled } from "@/lib/save-file";
import { useLoad } from "@/lib/use-load";
import { PageTitle } from "@/components/admin/shared";
import { Facts, Loader } from "@/components/admin/shared";
import { useDebounced } from "@/components/admin/shared";
import { ActionDialog, FilterBar, Panel, RoleNote, ago, asApiError, fmtDateTime } from "./kit";

const resultTone = { success: "success", denied: "warning", failed: "danger" } as const;

export function AuditPage() {
  const sp = useSearchParams();
  const { toast } = useToast();
  const [q, setQ] = React.useState(sp?.get("q") ?? "");
  const [adminId, setAdminId] = React.useState("");
  const [action, setAction] = React.useState<AuditAction | "">("");
  const [result, setResult] = React.useState<AuditEntry["result"] | "">("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [open, setOpen] = React.useState<AuditEntry | null>(null);
  const [exporting, setExporting] = React.useState(false);
  const dq = useDebounced(q);
  const pageSize = 25;
  const filters = { q: dq || undefined, adminId: adminId || undefined, action: action || undefined, result: result || undefined, from: from ? new Date(`${from}T00:00:00+05:30`).toISOString() : undefined, to: to ? new Date(`${to}T23:59:59+05:30`).toISOString() : undefined };
  useOnChange([dq, adminId, action, result, from, to], () => setPage(1));
  const admins = useLoad(() => adminApi.auth.admins(), []);
  const r = useLoad(() => adminApi.audit.list({ ...filters, page, pageSize }), [dq, adminId, action, result, from, to, page]);
  const rangeBad = !!(from && to && from > to);
  const cols: Column<AuditEntry>[] = [
    { id: "t", header: "When", cell: (a) => <div><p className="whitespace-nowrap text-xs text-fg">{fmtDateTime(a.at)}</p><p className="text-xs text-fg-subtle">{ago(a.at)}</p></div> },
    { id: "a", header: "Admin", cell: (a) => <div className="min-w-0"><p className="truncate text-sm text-fg">{a.admin.name}</p><p className="text-xs text-fg-muted">{roleName[a.admin.role]}</p></div> },
    { id: "x", header: "Action", cell: (a) => <div className="min-w-0"><p className="text-sm text-fg">{a.summary}</p><p className="font-mono text-xs text-fg-subtle">{a.action}</p></div> },
    { id: "o", header: "Organization", cell: (a) => (a.orgId ? <Link href={`/admin/organizations/${a.orgId}?tab=history`} onClick={(e) => e.stopPropagation()} className="text-sm text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">{a.orgName}</Link> : <span className="text-xs text-fg-subtle">—</span>), hideBelow: "md" },
    { id: "r", header: "Reason", cell: (a) => <span className="line-clamp-2 block max-w-xs text-xs text-fg-muted">{a.reason ?? "—"}</span>, hideBelow: "lg" },
    { id: "s", header: "Result", cell: (a) => <Badge size="sm" tone={resultTone[a.result]}>{a.result}</Badge> },
  ];
  const exportCsv = async () => {
    setExporting(true);
    try {
      const blob = await adminApi.audit.exportCsv(filters);
      await saveFile(`mailer-admin-audit-${new Date().toISOString().slice(0, 10)}.csv`, blob);
    } catch (e) {
      if (!(e instanceof SaveCancelled)) toast({ tone: "danger", title: "Couldn't export", description: asApiError(e).message });
    } finally {
      setExporting(false);
    }
  };
  return (
    <>
      <PageTitle title="Audit log" description="Every admin sign-in, change and denied attempt, written by the admin API. Entries can't be edited or deleted from here or anywhere else." actions={<Button variant="secondary" leadingIcon={<Download />} loading={exporting} onClick={exportCsv}>Export CSV</Button>} />
      <FilterBar active={!!(q || adminId || action || result || from || to)} onClear={() => { setQ(""); setAdminId(""); setAction(""); setResult(""); setFrom(""); setTo(""); }}>
        <div className="w-full sm:w-64"><SearchInput aria-label="Search audit log" placeholder="Summary, reason, organization or ID" value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} /></div>
        <div className="w-44"><Select aria-label="Admin" value={adminId || "all"} onValueChange={(v) => setAdminId(v === "all" ? "" : v)} options={[{ value: "all", label: "Any admin" }, ...(admins.data ?? []).map((a) => ({ value: a.id, label: a.name }))]} /></div>
        <div className="w-52"><Select aria-label="Action" value={action || "all"} onValueChange={(v) => setAction(v === "all" ? "" : (v as AuditAction))} options={[{ value: "all", label: "Any action" }, ...(Object.keys(actionName) as AuditAction[]).map((k) => ({ value: k, label: actionName[k] }))]} /></div>
        <div className="w-36"><Select aria-label="Result" value={result || "all"} onValueChange={(v) => setResult(v === "all" ? "" : (v as AuditEntry["result"]))} options={[{ value: "all", label: "Any result" }, { value: "success", label: "Success" }, { value: "denied", label: "Denied" }, { value: "failed", label: "Failed" }]} /></div>
        <label htmlFor="audit-from" className="text-xs text-fg-muted">From<Input id="audit-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 w-40" /></label>
        <label htmlFor="audit-to" className="text-xs text-fg-muted">To<Input id="audit-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 w-40" /></label>
      </FilterBar>
      {rangeBad && <Alert tone="warning" title="The start date is after the end date." className="mb-4" />}
      <Loader r={r} what="the audit log">
        {(d) => (
          <div className="rounded-xl border border-line bg-surface shadow-xs">
            <DataTable columns={cols} rows={d.items} rowId={(a) => a.id} density="compact" caption="Audit log" onRowClick={setOpen} empty={<EmptyState compact icon={<ScrollText />} title="No entries match" />} />
            {d.total > pageSize && <div className="border-t border-line-subtle p-3"><Pagination page={page} pageCount={Math.ceil(d.total / pageSize)} totalItems={d.total} pageSize={pageSize} onPageChange={setPage} /></div>}
          </div>
        )}
      </Loader>
      <Drawer open={!!open} onOpenChange={(v) => !v && setOpen(null)} title={open?.summary ?? ""} description={open ? `${open.id} · ${fmtDateTime(open.at)}` : undefined} width={480}>
        {open && (
          <div className="space-y-5 text-sm">
            <Facts cols={2} items={[
              ["Admin", `${open.admin.name} (${roleName[open.admin.role]})`],
              ["Email", open.admin.email],
              ["Action", <span key="a" className="font-mono text-xs">{open.action}</span>],
              ["Result", <Badge key="r" size="sm" tone={resultTone[open.result]}>{open.result}</Badge>],
              ["Organization", open.orgName ?? "—"],
              ["IP (masked)", open.ip],
              ["Session", <span key="s" className="font-mono text-xs">{open.sessionId}</span>],
              ["Time", fmtDateTime(open.at)],
            ]} />
            <div><p className="text-xs font-medium text-fg-muted">Reason</p><p className="mt-1 text-fg">{open.reason ?? "None recorded (not required for this action)"}</p></div>
            <div>
              <p className="text-xs font-medium text-fg-muted">Operation details</p>
              {Object.keys(open.details).length === 0 ? <p className="mt-1 text-fg-muted">None</p> : (
                <dl className="mt-1 divide-y divide-line-subtle rounded-lg border border-line-subtle">
                  {Object.entries(open.details).map(([k, v]) => <div key={k} className="flex gap-3 px-3 py-1.5"><dt className="w-32 shrink-0 font-mono text-xs text-fg-muted">{k}</dt><dd className="break-all font-mono text-xs text-fg">{v === null ? "null" : String(v)}</dd></div>)}
                </dl>
              )}
            </div>
          </div>
        )}
      </Drawer>
    </>
  );
}

/* ================================================================== */
/* Access and security                                                 */
/* ================================================================== */

const ROLES: AdminRole[] = ["super_admin", "operations", "trust_safety", "billing", "support"];

export function SecurityPage() {
  const { session, can } = useAdmin();
  const [tick, setTick] = React.useState(0);
  const roles = useLoad(() => adminApi.auth.roles(), []);
  const sessions = useLoad(() => adminApi.auth.sessions(), [tick]);
  const [revoke, setRevoke] = React.useState<string | null>(null);
  const now = useNow();
  if (!session) return null;
  return (
    <>
      <PageTitle title="Access and security" description="How admin access is controlled. These rules are enforced by the admin API; the console only reflects them." />
      <div className="mb-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        <Panel title="Your session">
          <Facts items={[
            ["Signed in as", `${session.admin.name} · ${session.admin.email}`],
            ["Role", roleName[session.admin.role]],
            ["Second factor", `${session.mfa.method === "webauthn" ? "Security key" : "Authenticator app"}, ${ago(session.mfa.verifiedAt)}`],
            ["High-risk actions", session.stepUpValidUntil && Date.parse(session.stepUpValidUntil) > now ? `Verified until ${fmtDateTime(session.stepUpValidUntil)}` : "Need a fresh code"],
            ["Session ends", fmtDateTime(session.expiresAt)],
            ["Idle sign-out", `${session.idleTimeoutMinutes} minutes`],
            ["IP", session.ip],
          ]} />
        </Panel>
        <Panel title="Controls">
          <ul className="space-y-2 text-sm text-fg-muted">
            {[
              "Admin routes live under /admin and are served only on the internal admin host; the customer app never links to them.",
              "A separate admin API with its own HttpOnly session cookie and CSRF token. Customer sessions are never accepted.",
              "MFA at every sign-in (authenticator app or security key) and a fresh code for high-risk actions.",
              "Sessions end after 8 hours and after 30 minutes idle; super admins can revoke any session.",
              "Every request is checked against the admin's role on the server. Denied attempts are audited.",
              "Customer OAuth tokens, refresh tokens, API keys and provider secrets are never returned to the console.",
              "Email addresses are masked by default; revealing one needs a reason and is audited.",
            ].map((t) => <li key={t} className="flex gap-2"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />{t}</li>)}
          </ul>
        </Panel>
      </div>
      <Panel title="Roles and permissions" description="Step-up marks actions that need a fresh authenticator code." flush>
        <Loader r={roles} what="roles" skeleton={<Skeleton className="m-5 h-64" />}>
          {(rows) => (
            <ScrollRegion label="Audit details">
              <table className="w-full min-w-[44rem] text-sm" aria-label="Admin roles and permissions">
                <thead><tr className="border-b border-line-subtle text-left text-xs text-fg-muted"><th className="px-5 py-2 font-medium">Permission</th>{ROLES.map((r) => <th key={r} className="px-3 py-2 text-center font-medium">{roleName[r]}</th>)}<th className="px-3 py-2 text-center font-medium">Step-up</th></tr></thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.permission} className="border-b border-line-subtle last:border-0">
                      <td className="px-5 py-2"><p className="text-fg">{p.label}</p><p className="font-mono text-xs text-fg-subtle">{p.permission}</p></td>
                      {ROLES.map((r) => <td key={r} className="px-3 py-2 text-center">{p.roles[r] ? <Check className="mx-auto size-4 text-success" aria-label="Allowed" /> : <Minus className="mx-auto size-4 text-fg-subtle" aria-label="Not allowed" />}</td>)}
                      <td className="px-3 py-2 text-center">{p.stepUp ? <KeyRound className="mx-auto size-4 text-warning" aria-label="Needs step-up" /> : <Minus className="mx-auto size-4 text-fg-subtle" aria-label="No step-up" />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollRegion>
          )}
        </Loader>
      </Panel>
      <Panel className="mt-6" title="Active admin sessions" flush>
        <Loader r={sessions} what="sessions" skeleton={<Skeleton className="m-5 h-32" />}>
          {(rows) => (
            <ul className="divide-y divide-line-subtle">
              {rows.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="text-fg">{s.admin.name} <span className="text-xs text-fg-muted">· {roleName[s.admin.role]}</span>{s.current && <Badge size="sm" tone="success" className="ml-2">This session</Badge>}</p>
                    <p className="text-xs text-fg-muted">{s.userAgent} · {s.ip} · started {ago(s.startedAt)} · active {ago(s.lastActiveAt)}</p>
                  </div>
                  {!s.current && can("admins.manage") && <Button size="xs" variant="ghost" onClick={() => setRevoke(s.id)}>Revoke</Button>}
                </li>
              ))}
            </ul>
          )}
        </Loader>
        <div className="px-5 py-3"><RoleNote perm="admins.manage">Only super admins can revoke other admins&apos; sessions.</RoleNote></div>
      </Panel>
      <ActionDialog open={!!revoke} onOpenChange={(v) => !v && setRevoke(null)} title="Revoke this admin session?" description="The admin is signed out on their next request and must sign in again with MFA." confirmLabel="Revoke session" tone="danger"
        onSubmit={async (x) => { await adminApi.auth.revokeSession(revoke!, x); setTick((t) => t + 1); return "Session revoked"; }} />
    </>
  );
}

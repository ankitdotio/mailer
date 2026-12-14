"use client";

/**
 * Organization settings: profile, sending defaults, a review of every integration, and data and
 * privacy. Every status shown here comes from the API; nothing is marked connected or verified
 * in the browser.
 */
import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { Download, FileArchive, Globe, Mail, ShieldAlert, Trash2 } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  ConfirmDialog,
  DataTable,
  EmptyState,
  Field,
  Input,
  Modal,
  ProviderLogo,
  RadioGroup,
  Skeleton,
  Switch,
  useToast,
  type Column,
} from "@mailer/ui";
import { api, type ApiError, type DataExport, type DeletionCheck, type ExportPart, type MailboxConnection, type PrivacySettings } from "@/lib/api";
import { domainStatusInfo, senderStatusInfo } from "@/lib/audience";
import { missingPermissions, needsAction, permissionFor, statusInfo } from "@/lib/integrations";
import { newIdempotencyKey } from "@/lib/sending";
import { saveFile, SaveCancelled } from "@/lib/save-file";
import { useOrg } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { PageTitle } from "./shell";
import { providerName } from "./common";
import { ErrorNotice, Loader, SubNav, asApiError, useBase } from "./kit";
import { OrgProfilePage, OrgSettingsPage } from "./pages";

const fmtDate = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "—");
const fmtBytes = (b: number | null) => (b === null ? "—" : b < 1_048_576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1_048_576).toFixed(1)} MB`);

function SettingsNav({ active }: { active: "profile" | "sending" | "integrations" | "privacy" }) {
  const base = useBase();
  return (
    <SubNav
      items={[
        { href: `${base}/settings`, label: "Organization profile", active: active === "profile" },
        { href: `${base}/settings/sending`, label: "Sending defaults", active: active === "sending" },
        { href: `${base}/settings/integrations`, label: "Integrations", active: active === "integrations" },
        { href: `${base}/settings/privacy`, label: "Data and privacy", active: active === "privacy" },
      ]}
    />
  );
}

function Title() {
  const { summary } = useOrg();
  return <PageTitle title="Organization settings" description={`Settings for ${summary.name} only. Other organizations keep their own. Your own sign-in and notifications are in Personal settings.`} />;
}

export function SettingsPage() {
  return (
    <>
      <Title />
      <SettingsNav active="profile" />
      <OrgProfilePage embedded />
    </>
  );
}

export function SendingDefaultsPage() {
  return (
    <>
      <Title />
      <SettingsNav active="sending" />
      <OrgSettingsPage embedded />
    </>
  );
}

/* ================================================================== */
/* Integrations review                                                 */
/* ================================================================== */

export function IntegrationSettingsPage() {
  const { summary, can } = useOrg();
  const base = useBase();
  const { toast } = useToast();
  const [tick, setTick] = React.useState(0);
  const ov = useLoad(() => api.integrations.overview(summary.id), [summary.id, tick]);
  const domains = useLoad(() => api.domains.list(summary.id), [summary.id]);
  const senders = useLoad(() => api.senders.list(summary.id), [summary.id]);
  const [disconnecting, setDisconnecting] = React.useState<MailboxConnection | null>(null);
  const manage = can("manage");
  return (
    <>
      <Title />
      <SettingsNav active="integrations" />
      <Alert tone="info" title="A connected account doesn't authorize marketing" className="mb-6">
        Connecting a mailbox or verifying a domain only lets Mailer send through it. Whether a contact may receive marketing depends on their consent and suppression status, which are checked on every send.
      </Alert>
      <Loader r={ov} what="integrations" skeleton={<Skeleton className="h-72" />}>
        {(o) => (
          <div className="space-y-6">
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <ProviderLogo provider="ses" size={28} />
                  <div>
                    <p className="font-medium text-fg">Amazon SES</p>
                    <p className="text-sm text-fg-muted">Sends from your verified domains through Mailer&apos;s SES account.</p>
                  </div>
                </div>
                <Badge tone={statusInfo[o.ses.status].tone}>{statusInfo[o.ses.status].label}</Badge>
              </div>
              <p className="mt-3 text-sm text-fg-muted">
                {o.ses.verifiedDomains} verified domain{o.ses.verifiedDomains === 1 ? "" : "s"}
                {o.ses.pendingDomains ? `, ${o.ses.pendingDomains} pending` : ""}
                {o.ses.lastSuccessfulCheckAt ? ` · last confirmed ${fmtDate(o.ses.lastSuccessfulCheckAt)}` : ""}
              </p>
              {o.ses.statusReason && <p className="mt-1 text-sm text-fg-muted">{o.ses.statusReason}</p>}
              <Link href={`${base}/integrations/ses`} className="mt-3 inline-block text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Open Amazon SES</Link>
            </Card>

            <Card padding="none">
              <div className="p-5 pb-3">
                <h2 className="text-base font-semibold text-fg">Connected mailboxes</h2>
                <p className="mt-0.5 text-sm text-fg-muted">Permissions are what the provider actually granted. Mailer never shows or stores tokens in the browser.</p>
              </div>
              {o.connections.length === 0 ? (
                <EmptyState compact icon={<Mail />} title="No mailboxes connected" description="Connect Gmail, Microsoft Outlook or Zoho Mail from Integrations." action={<Link href={`${base}/integrations`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Go to Integrations</Link>} />
              ) : (
                <ul className="divide-y divide-line-subtle border-t border-line-subtle">
                  {o.connections.map((c) => {
                    const st = statusInfo[c.status];
                    const missing = missingPermissions(c);
                    return (
                      <li key={c.id} className="px-5 py-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <ProviderLogo provider={c.provider} size={22} />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-fg">{c.email}</p>
                              <p className="text-xs text-fg-muted">{providerName[c.provider]} · connected by {c.connectedBy.name} on {fmtDate(c.connectedAt)}</p>
                            </div>
                          </div>
                          <Badge tone={st.tone}>{st.label}</Badge>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {c.grantedScopes.map((s) => (
                            <span key={s} title={permissionFor(c.provider, s).why} className="rounded-md border border-line-subtle bg-subtle px-1.5 py-0.5 text-xs text-fg-muted">{permissionFor(c.provider, s).label}</span>
                          ))}
                        </div>
                        {missing.length > 0 && <p className="mt-2 text-xs text-warning-fg">Missing: {missing.map((m) => m.label).join(", ")}. Reconnect and approve them.</p>}
                        {needsAction(c.status) && <p className="mt-2 text-xs text-fg-muted">{c.statusReason ?? st.explain} {st.recovery}</p>}
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Link href={`${base}/integrations/${c.provider}`} className="inline-flex h-7 items-center rounded-md border border-line px-2.5 text-xs font-medium text-fg hover:bg-hover">
                            {c.status === "expired" || c.status === "revoked" || c.status === "needs_reauth" || missing.length ? "Reauthorize" : c.status === "error" ? "Check connection" : "Manage"}
                          </Link>
                          {manage && <Button size="xs" variant="ghost" onClick={() => setDisconnecting(c)}>Disconnect</Button>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </div>
        )}
      </Loader>

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        <Card padding="none">
          <div className="flex items-center justify-between p-5 pb-3">
            <h2 className="text-base font-semibold text-fg">Domains</h2>
            <Link href={`${base}/domains`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Manage</Link>
          </div>
          <Loader r={domains} what="domains" skeleton={<Skeleton className="m-5 h-24" />}>
            {(list) => list.length === 0 ? <EmptyState compact icon={<Globe />} title="No domains" /> : (
              <ul className="divide-y divide-line-subtle border-t border-line-subtle">
                {list.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-2 px-5 py-2.5 text-sm">
                    <span className="truncate text-fg">{d.domain}</span>
                    <Badge size="sm" tone={domainStatusInfo[d.status].tone}>{domainStatusInfo[d.status].label}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Loader>
        </Card>
        <Card padding="none">
          <div className="flex items-center justify-between p-5 pb-3">
            <h2 className="text-base font-semibold text-fg">Sender identities</h2>
            <Link href={`${base}/senders`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Manage</Link>
          </div>
          <Loader r={senders} what="senders" skeleton={<Skeleton className="m-5 h-24" />}>
            {(list) => list.length === 0 ? <EmptyState compact icon={<Mail />} title="No senders" /> : (
              <ul className="divide-y divide-line-subtle border-t border-line-subtle">
                {list.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 px-5 py-2.5 text-sm">
                    <span className="min-w-0"><span className="block truncate text-fg">{s.fromName}</span><span className="block truncate text-xs text-fg-muted">{s.fromEmail} · {providerName[s.provider]}</span></span>
                    <Badge size="sm" tone={senderStatusInfo[s.status].tone}>{senderStatusInfo[s.status].label}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Loader>
        </Card>
      </div>

      <ConfirmDialog
        open={!!disconnecting}
        onOpenChange={(o) => !o && setDisconnecting(null)}
        title={`Disconnect ${disconnecting?.email}?`}
        description="Mailer revokes access at the provider where it supports that, then deletes the stored tokens. Senders and scheduled campaigns that use this mailbox stop until you connect it again."
        tone="danger"
        confirmLabel="Disconnect"
        onConfirm={async () => {
          await api.integrations.disconnect(summary.id, disconnecting!.id);
          toast({ tone: "success", title: "Mailbox disconnected" });
          setTick((t) => t + 1);
        }}
      />
    </>
  );
}

/* ================================================================== */
/* Data and privacy                                                    */
/* ================================================================== */

const partLabel: Record<ExportPart, string> = {
  contacts: "Contacts and consent records",
  lists: "Lists and segments",
  campaigns: "Campaigns",
  templates: "Templates",
  message_events: "Message events",
  suppressions: "Suppression list",
  team: "Team members and roles",
  billing: "Invoices and payments",
};
const exportStatus: Record<DataExport["status"], [string, "info" | "success" | "neutral" | "danger"]> = {
  queued: ["Queued", "info"],
  running: ["Preparing", "info"],
  ready: ["Ready", "success"],
  expired: ["Expired", "neutral"],
  failed: ["Failed", "danger"],
};

export function PrivacyPage() {
  const { summary, can } = useOrg();
  const base = useBase();
  const { toast } = useToast();
  const owner = can("billing");
  const manage = can("manage");
  const [tick, setTick] = React.useState(0);
  const settings = useLoad(() => api.privacy.settings(summary.id), [summary.id]);
  const exports = useLoad(() => (manage ? api.privacy.exports(summary.id) : Promise.resolve([] as DataExport[])), [summary.id, tick]);
  const [draft, setDraft] = React.useState<PrivacySettings | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [exporting, setExporting] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [dpa, setDpa] = React.useState(false);
  useOnChange([settings.data], () => setDraft(settings.data ?? null));
  const dirty = !!draft && !!settings.data && JSON.stringify(draft) !== JSON.stringify(settings.data);
  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const s = await api.privacy.updateSettings(summary.id, { doubleOptIn: draft.doubleOptIn, eventRetentionDays: draft.eventRetentionDays, anonymizeIp: draft.anonymizeIp });
      settings.reload();
      setDraft(s);
      toast({ tone: "success", title: "Privacy settings saved" });
    } catch (e) {
      toast({ tone: "danger", title: "Couldn't save", description: asApiError(e).message });
    } finally {
      setSaving(false);
    }
  };
  const download = async (x: DataExport) => {
    try {
      const blob = await api.privacy.downloadExport(summary.id, x.id);
      await saveFile(`mailer-export-${x.id}.zip`, blob);
    } catch (e) {
      if (!(e instanceof SaveCancelled)) toast({ tone: asApiError(e).code === "demo_unavailable" ? "info" : "danger", title: "Couldn't download the export", description: asApiError(e).message });
    }
  };
  const cols: Column<DataExport>[] = [
    { id: "r", header: "Requested", cell: (x) => <div><p className="whitespace-nowrap text-sm text-fg">{fmtDate(x.requestedAt)}</p><p className="text-xs text-fg-muted">{x.requestedBy}</p></div> },
    { id: "p", header: "Contains", cell: (x) => <span className="text-xs text-fg-muted">{x.parts.map((p) => partLabel[p]).join(", ")}</span>, hideBelow: "md" },
    { id: "s", header: "Status", cell: (x) => <Badge size="sm" tone={exportStatus[x.status][1]}>{exportStatus[x.status][0]}</Badge> },
    { id: "e", header: "Available until", cell: (x) => <span className="whitespace-nowrap text-xs text-fg-muted">{x.status === "ready" ? fmtDate(x.expiresAt) : "—"}</span>, hideBelow: "lg" },
    { id: "z", header: "Size", align: "right", cell: (x) => <span className="tabular whitespace-nowrap text-xs text-fg-muted">{fmtBytes(x.sizeBytes)}</span>, hideBelow: "lg" },
    { id: "d", header: <span className="sr-only">Download</span>, cell: (x) => (x.status === "ready" ? <Button size="xs" variant="ghost" leadingIcon={<Download />} onClick={() => download(x)}>Download</Button> : null) },
  ];
  return (
    <>
      <Title />
      <SettingsNav active="privacy" />
      <div className="space-y-6">
        <Loader r={settings} what="privacy settings" skeleton={<Skeleton className="h-64" />}>
          {() =>
            draft && (
              <Card>
                <CardHeader title="Consent and tracking" description="Rules for this organization's contacts. They apply on every send, whichever provider sends it." />
                <div className="mt-4 space-y-4">
                  <div className="flex items-start gap-3 rounded-lg border border-line-subtle bg-subtle p-3 text-sm">
                    <ShieldAlert className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden />
                    <p className="text-fg-muted"><span className="font-medium text-fg">Consent is always required.</span> Marketing goes only to contacts with recorded consent who aren&apos;t unsubscribed or suppressed. This can&apos;t be turned off, and connecting a mailbox doesn&apos;t change it.</p>
                  </div>
                  <Switch label="Double opt-in for new sign-ups" description="People who sign up through forms or the API confirm by email before they count as subscribed." checked={draft.doubleOptIn} disabled={!manage} onCheckedChange={(v) => setDraft({ ...draft, doubleOptIn: v })} />
                  <Switch label="Anonymize IP addresses in events" description="Stores only a truncated IP for opens and clicks." checked={draft.anonymizeIp} disabled={!manage} onCheckedChange={(v) => setDraft({ ...draft, anonymizeIp: v })} />
                  <div>
                    <p className="text-sm font-medium text-fg">Keep message events for</p>
                    <p className="text-xs text-fg-muted">Older opens, clicks and delivery events are deleted. Totals in reports stay.</p>
                    <RadioGroup className="mt-2" name="retention" value={String(draft.eventRetentionDays)} disabled={!manage} onValueChange={(v) => setDraft({ ...draft, eventRetentionDays: Number(v) as 30 | 90 | 365 })} options={[{ value: "30", label: "30 days" }, { value: "90", label: "90 days" }, { value: "365", label: "1 year" }]} />
                  </div>
                  {manage && (
                    <div className="flex gap-2">
                      <Button onClick={save} loading={saving} disabled={!dirty}>Save</Button>
                      {dirty && <Button variant="ghost" onClick={() => setDraft(settings.data!)}>Discard</Button>}
                    </div>
                  )}
                </div>
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle pt-4">
                  <div>
                    <p className="text-sm font-medium text-fg">Data processing agreement</p>
                    <p className="text-xs text-fg-muted">{draft.dpa.accepted ? `Version ${draft.dpa.version}, accepted by ${draft.dpa.by} on ${fmtDate(draft.dpa.at)}` : `Version ${draft.dpa.version} not accepted yet`}</p>
                  </div>
                  {draft.dpa.accepted ? <Badge tone="success">Accepted</Badge> : owner ? <Button size="sm" variant="secondary" onClick={() => setDpa(true)}>Review and accept</Button> : <Badge tone="warning">Owner must accept</Badge>}
                </div>
              </Card>
            )
          }
        </Loader>

        <Card padding="none">
          <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-3">
            <div>
              <h2 className="text-base font-semibold text-fg">Export data</h2>
              <p className="mt-0.5 text-sm text-fg-muted">A ZIP of CSV files, prepared in the background. Download links last 7 days. Owners and Admins only.</p>
            </div>
            {manage && <Button size="sm" leadingIcon={<FileArchive />} onClick={() => setExporting(true)}>Request export</Button>}
          </div>
          {!manage ? (
            <p className="border-t border-line-subtle px-5 py-4 text-sm text-fg-muted">Only Owners and Admins can export organization data.</p>
          ) : exports.error && !exports.data ? (
            <div className="p-5"><ErrorNotice error={exports.error} onClose={exports.reload} /></div>
          ) : (
            <DataTable columns={cols} rows={exports.data ?? []} rowId={(x) => x.id} loading={exports.loading && !exports.data} density="compact" caption="Data exports" empty={<EmptyState compact icon={<FileArchive />} title="No exports yet" />} />
          )}
        </Card>

        <Card className="border-danger/40">
          <CardHeader title="Danger zone" />
          <div className="mt-4 space-y-4 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><p className="font-medium text-fg">Disconnect integrations</p><p className="text-fg-muted">Revoke Mailer&apos;s access to each connected mailbox.</p></div>
              <Link href={`${base}/settings/integrations`} className="inline-flex h-8 items-center rounded-md border border-line px-3 text-sm font-medium text-fg hover:bg-hover">Review integrations</Link>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle pt-4">
              <div><p className="font-medium text-fg">Delete organization</p><p className="text-fg-muted">{owner ? "Deletes contacts, campaigns, templates, domains and connections after a grace period." : "Only Owners can delete the organization."}</p></div>
              <Button variant="danger-soft" size="sm" leadingIcon={<Trash2 />} disabled={!owner} onClick={() => setDeleting(true)}>Delete organization</Button>
            </div>
          </div>
        </Card>
      </div>

      <ExportDialog open={exporting} onOpenChange={setExporting} onDone={() => setTick((t) => t + 1)} />
      {deleting && <DeleteOrgDialog onClose={() => setDeleting(false)} />}
      <ConfirmDialog open={dpa} onOpenChange={setDpa} title="Accept the data processing agreement?" description={`You accept version ${draft?.dpa.version} on behalf of ${summary.name}. The full text is at /legal/dpa.`} confirmLabel="Accept"
        onConfirm={async () => {
          const s = await api.privacy.acceptDpa(summary.id);
          settings.reload();
          setDraft(s);
          toast({ tone: "success", title: "Agreement accepted" });
        }} />
    </>
  );
}

function ExportDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const { summary, can } = useOrg();
  const { toast } = useToast();
  const allParts = (Object.keys(partLabel) as ExportPart[]).filter((p) => p !== "billing" || can("billing"));
  const [parts, setParts] = React.useState<ExportPart[]>([]);
  const [err, setErr] = React.useState<string | undefined>();
  const [error, setError] = React.useState<ApiError | null>(null);
  const [busy, setBusy] = React.useState(false);
  const key = React.useRef("");
  useOnChange([open], () => {
    if (open) {
      setParts(["contacts", "lists", "campaigns", "templates", "suppressions"]);
      setErr(undefined);
      setError(null);
    }
  });
  React.useEffect(() => {
    if (open) key.current = newIdempotencyKey("export");
  }, [open]);
  const go = async () => {
    if (!parts.length) return setErr("Choose at least one kind of data.");
    setBusy(true);
    setError(null);
    try {
      await api.privacy.requestExport(summary.id, { scope: "organization", parts, idempotencyKey: key.current });
      toast({ tone: "success", title: "Export requested", description: "We'll email you and show it here when it's ready." });
      onOpenChange(false);
      onDone();
    } catch (e) {
      setError(asApiError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onOpenChange={onOpenChange} busy={busy} title="Export organization data" description="Contact data includes personal information. Store the file securely."
      footer={<><Button variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button><Button onClick={go} loading={busy}>Request export</Button></>}>
      <div className="space-y-3">
        <ErrorNotice error={error} onClose={() => setError(null)} />
        <fieldset className="space-y-2.5">
          <legend className="mb-2 text-sm font-medium text-fg">Include</legend>
          {allParts.map((p) => (
            <Checkbox key={p} label={partLabel[p]} checked={parts.includes(p)} onCheckedChange={(v) => { setErr(undefined); setParts(v ? [...parts, p] : parts.filter((x) => x !== p)); }} />
          ))}
        </fieldset>
        {err && <p className="text-sm text-danger-fg" role="alert">{err}</p>}
      </div>
    </Modal>
  );
}

function DeleteOrgDialog({ onClose }: { onClose: () => void }) {
  const { summary } = useOrg();
  const chk = useLoad<DeletionCheck>(() => api.privacy.orgDeletionCheck(summary.id), [summary.id]);
  const [name, setName] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<ApiError | null>(null);
  const [busy, setBusy] = React.useState(false);
  const blocked = !!chk.data?.blockers.length;
  const go = async () => {
    const x: Record<string, string> = {};
    if (name !== summary.name) x.name = `Type ${summary.name} exactly.`;
    if (!password) x.password = "Enter your password.";
    setErrs(x);
    if (Object.keys(x).length) return;
    setBusy(true);
    setError(null);
    try {
      await api.privacy.deleteOrg(summary.id, { confirmName: name, password });
    } catch (e) {
      setError(asApiError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onOpenChange={(o) => !o && !busy && onClose()} busy={busy} title={`Delete ${summary.name}?`}
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button variant="danger" onClick={go} loading={busy} disabled={!chk.data || blocked}>Delete organization</Button></>}>
      {chk.loading && !chk.data ? <Skeleton className="h-32" /> : chk.error ? <ErrorNotice error={chk.error} onClose={chk.reload} /> : chk.data && (
        <div className="space-y-4 text-sm">
          <ErrorNotice error={error} onClose={() => setError(null)} />
          {blocked && (
            <Alert tone="warning" title="Sort these out first">
              <ul className="list-disc space-y-1 pl-4">{chk.data.blockers.map((b) => <li key={b.text}>{b.href ? <Link href={b.href} className="underline">{b.text}</Link> : b.text}</li>)}</ul>
            </Alert>
          )}
          <ul className="list-disc space-y-1 pl-4 text-fg-muted">{chk.data.effects.map((e) => <li key={e}>{e}</li>)}</ul>
          <p className="text-fg-muted">Deletion starts after a {chk.data.graceDays}-day grace period, during which an Owner can cancel it. After that it can&apos;t be undone.</p>
          <Field label={`Type ${summary.name} to confirm`} error={errs.name} required>
            {(p) => <Input {...p} value={name} autoComplete="off" disabled={blocked} onChange={(e) => setName(e.target.value)} />}
          </Field>
          <Field label="Your password" error={errs.password} required>
            {(p) => <Input {...p} type="password" autoComplete="current-password" value={password} disabled={blocked} onChange={(e) => setPassword(e.target.value)} />}
          </Field>
        </div>
      )}
    </Modal>
  );
}

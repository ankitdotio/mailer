"use client";

import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { AtSign, Globe, Inbox, Info, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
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
  ProviderLogo,
  RadioGroup,
  Select,
  Skeleton,
  Spinner,
  Tooltip,
  useToast,
  type Column,
} from "@mailer/ui";
import { api, type ApiError, type Domain, type MailboxConnection, type Sender } from "@/lib/api";
import { formatDay, fromNameError, isEmail, senderStatusInfo } from "@/lib/audience";
import { providerInfo } from "@/lib/integrations";
import { useOrg } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { DemoDataBadge } from "./common";
import { PageTitle } from "./shell";
import { ErrorNotice, Loader, asApiError, fieldErrors, useBase } from "./kit";

function SenderStatusBadge({ s }: { s: Sender }) {
  const i = senderStatusInfo[s.status];
  const badge = (
    <Badge tone={i.tone === "neutral" ? "neutral" : i.tone} dot>
      {i.label}
    </Badge>
  );
  return s.statusReason ? (
    <Tooltip content={s.statusReason}>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- tooltip trigger: focusable so keyboard users can open the tooltip */}
      <span tabIndex={0} className="inline-flex rounded-full outline-none focus-visible:shadow-[var(--ring-focus)]">
        {badge}
      </span>
    </Tooltip>
  ) : (
    badge
  );
}

export function SendersPage() {
  const { summary, can } = useOrg();
  const base = useBase();
  const edit = can("edit");
  const { toast } = useToast();
  const r = useLoad(() => api.senders.list(summary.id), [summary.id]);
  const [modal, setModal] = React.useState<{ sender?: Sender; kind?: "domain" | "mailbox" } | null>(null);
  const [removing, setRemoving] = React.useState<Sender | null>(null);

  const columns = (kind: "domain" | "mailbox"): Column<Sender>[] => [
    {
      id: "from",
      header: "From",
      sortValue: (s) => s.fromName.toLowerCase(),
      cell: (s) => (
        <div className="min-w-0 max-w-[110px] sm:max-w-[280px]">
          <p className="truncate text-sm font-medium text-fg">{s.fromName}</p>
          <p className="truncate font-mono text-[12.5px] text-fg-muted">{s.fromEmail}</p>
        </div>
      ),
    },
    { id: "reply", header: "Reply-to", hideBelow: "wide", cell: (s) => <span className="text-sm text-fg-muted">{s.replyTo ?? "Same as From"}</span> },
    {
      id: "source",
      header: kind === "domain" ? "Sending domain" : "Connected mailbox",
      hideBelow: "xl",
      cell: (s) =>
        s.source.kind === "domain" ? (
          <Link href={`${base}/domains/${s.source.domainId}`} className="font-mono text-[12.5px] text-fg hover:text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
            {s.source.domain}
          </Link>
        ) : (
          <Link href={`${base}/integrations/${s.source.provider}`} className="inline-flex min-w-0 items-center gap-2 text-sm text-fg hover:text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
            <ProviderLogo provider={s.source.provider} size={20} />
            <span className="truncate font-mono text-[12.5px]">{s.source.mailbox}</span>
            <span className="text-fg-subtle">· {providerInfo[s.source.provider].short}</span>
          </Link>
        ),
    },
    ...(kind === "mailbox" ? [] : ([{
      id: "provider",
      header: "Sends through",
      hideBelow: "sm",
      cell: (s) => (
        <span className="inline-flex items-center gap-1.5 text-sm text-fg-muted">
          <ProviderLogo provider={s.provider} size={18} /> {s.provider === "ses" ? "Amazon SES" : providerInfo[s.provider].short}
        </span>
      ),
    }] as Column<Sender>[])),
    { id: "status", header: "Status", sortValue: (s) => s.status, cell: (s) => <SenderStatusBadge s={s} /> },
    {
      id: "actions",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      cell: (s) => (
        <DropdownMenu>
          <DropdownTrigger asChild>
            <IconButton label={`Actions for ${s.fromName} <${s.fromEmail}>`} icon={<MoreHorizontal />} variant="ghost" size="sm" />
          </DropdownTrigger>
          <DropdownContent align="end">
            <DropdownItem icon={<Pencil />} disabled={!edit} onSelect={() => setModal({ sender: s })}>
              Edit
            </DropdownItem>
            <DropdownItem icon={<Trash2 />} danger disabled={!edit} onSelect={() => setRemoving(s)}>
              Remove
            </DropdownItem>
          </DropdownContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <>
      <PageTitle
        title="Sender identities"
        badge={<DemoDataBadge />}
        description="The name and address recipients see. Each identity sends either through Amazon SES from a verified domain, or through one of your connected mailboxes."
        actions={
          <Tooltip content={edit ? "Add a From name and address" : "Viewers can't add sender identities"}>
            <span>
              <Button leadingIcon={<Plus />} onClick={() => setModal({})} disabled={!edit}>
                New sender identity
              </Button>
            </span>
          </Tooltip>
        }
      />
      <Loader r={r} what="sender identities" skeleton={<Skeleton className="h-80 w-full" />}>
        {(senders) => {
          const groups = [
            {
              kind: "domain" as const,
              icon: <Globe />,
              title: "Domain identities · Amazon SES",
              description: "Any address on a verified domain. Use these for campaigns and transactional email at volume.",
              rows: senders.filter((s) => s.source.kind === "domain"),
              empty: { title: "No domain identities", description: "Verify a domain, then add an address on it, like news@mail.yourbrand.com.", href: `${base}/domains`, cta: "Sending domains" },
            },
            {
              kind: "mailbox" as const,
              icon: <Inbox />,
              title: "Mailbox identities · Gmail, Outlook, Zoho",
              description: "Send as a connected mailbox, through that provider. For one-to-one and small outreach; the provider's own limits apply.",
              rows: senders.filter((s) => s.source.kind === "mailbox"),
              empty: { title: "No mailbox identities", description: "Connect a Gmail, Microsoft or Zoho mailbox, then add it here with the name recipients should see.", href: `${base}/integrations`, cta: "Integrations" },
            },
          ];
          return (
            <div className="space-y-6">
              {groups.map((g) => (
                <Card key={g.kind} padding="none">
                  <CardHeader
                    className="border-b border-line-subtle px-5 py-4"
                    title={
                      <span className="flex items-center gap-2">
                        <span className="text-fg-subtle [&_svg]:size-4" aria-hidden>
                          {g.icon}
                        </span>
                        {g.title}
                        <span className="tabular rounded-full bg-subtle px-1.5 text-xs font-normal text-fg-subtle">{g.rows.length}</span>
                      </span>
                    }
                    description={g.description}
                    actions={
                      <Button size="sm" variant="secondary" leadingIcon={<Plus />} disabled={!edit} onClick={() => setModal({ kind: g.kind })}>
                        Add
                      </Button>
                    }
                  />
                  <DataTable
                    caption={g.title}
                    density="compact"
                    columns={columns(g.kind)}
                    rows={g.rows}
                    rowId={(s) => s.id}
                    empty={<EmptyState compact icon={g.icon} title={g.empty.title} description={g.empty.description} action={<Link href={g.empty.href} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Go to {g.empty.cta}</Link>} />}
                  />
                </Card>
              ))}
              <p className="flex items-start gap-2 text-sm text-fg-muted">
                <Info className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden />
                A sender identity decides who mail is from. It doesn&apos;t give permission to email anyone: marketing goes only to contacts with recorded consent who aren&apos;t suppressed.
              </p>
            </div>
          );
        }}
      </Loader>

      <SenderModal
        open={!!modal}
        sender={modal?.sender}
        initialKind={modal?.kind}
        onOpenChange={(o) => !o && setModal(null)}
        onSaved={(s, created) => {
          toast({ tone: "success", title: created ? "Sender identity added" : "Sender identity updated", description: `${s.fromName} <${s.fromEmail}>` });
          setModal(null);
          r.reload();
        }}
      />
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        tone="danger"
        title={`Remove ${removing?.fromEmail ?? ""}?`}
        confirmLabel="Remove"
        description={
          removing?.usage.scheduledCampaigns
            ? `${removing.usage.scheduledCampaigns} scheduled campaign${removing.usage.scheduledCampaigns > 1 ? "s use" : " uses"} this identity. Change their sender first.`
            : `Draft campaigns that use “${removing?.fromName ?? ""}” will need a new sender. The ${removing?.source.kind === "domain" ? "domain" : "connected mailbox"} itself isn't affected.`
        }
        onConfirm={async () => {
          if (!removing) return;
          try {
            await api.senders.remove(summary.id, removing.id);
            toast({ tone: "success", title: `${removing.fromEmail} removed` });
            r.reload();
          } catch (e) {
            toast({ tone: "danger", title: "Couldn't remove the sender", description: asApiError(e).message });
            throw e;
          }
        }}
      />
    </>
  );
}

/* ================================================================== */
/* Create / edit                                                      */
/* ================================================================== */

function SenderModal({
  open,
  sender,
  initialKind,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  sender?: Sender;
  initialKind?: "domain" | "mailbox";
  onOpenChange: (o: boolean) => void;
  onSaved: (s: Sender, created: boolean) => void;
}) {
  const { summary } = useOrg();
  const base = useBase();
  const editing = !!sender;
  const [kind, setKind] = React.useState<"domain" | "mailbox">("domain");
  const [domainId, setDomainId] = React.useState("");
  const [connectionId, setConnectionId] = React.useState("");
  const [local, setLocal] = React.useState("");
  const [fromName, setFromName] = React.useState("");
  const [replyTo, setReplyTo] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [err, setErr] = React.useState<ApiError | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [sources, setSources] = React.useState<{ domains: Domain[]; connections: MailboxConnection[] } | null>(null);
  const [sourceErr, setSourceErr] = React.useState<string | null>(null);

  useOnChange([open, sender, initialKind, summary.id, summary.name], () => {
    if (!open) return;
    setErrors({});
    setErr(null);
    setSources(null);
    setSourceErr(null);
    setKind(sender?.source.kind ?? initialKind ?? "domain");
    setFromName(sender?.fromName ?? summary.name);
    setReplyTo(sender?.replyTo ?? "");
    setDomainId(sender?.source.kind === "domain" ? sender.source.domainId : "");
    setConnectionId(sender?.source.kind === "mailbox" ? sender.source.connectionId : "");
    setLocal(sender?.source.kind === "domain" ? sender.fromEmail.split("@")[0]! : "");
  });
  React.useEffect(() => {
    if (!open) return;
    Promise.all([api.domains.list(summary.id), api.integrations.overview(summary.id)]).then(
      ([domains, ov]) => {
        setSources({ domains, connections: ov.connections });
        if (!sender) {
          const firstDomain = domains.find((d) => d.status === "verified");
          const firstConn = ov.connections.find((c) => c.status === "connected");
          if (firstDomain) setDomainId(firstDomain.id);
          if (firstConn) setConnectionId(firstConn.id);
        }
      },
      (e) => setSourceErr(asApiError(e).message),
    );
  }, [open, sender, initialKind, summary.id, summary.name]);

  const domain = sources?.domains.find((d) => d.id === domainId) ?? (sender?.source.kind === "domain" ? { domain: sender.source.domain } : undefined);
  const conn = sources?.connections.find((c) => c.id === connectionId);
  const mailbox = conn?.sendingIdentity ?? (sender?.source.kind === "mailbox" ? sender.source.mailbox : "");
  const fromEmail = kind === "domain" ? (domain ? `${local.trim()}@${domain.domain}` : "") : mailbox;
  const verifiedDomains = sources?.domains.filter((d) => d.status === "verified") ?? [];
  const okConnections = sources?.connections.filter((c) => c.status === "connected") ?? [];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fe: Record<string, string> = {};
    const n = fromNameError(fromName);
    if (n) fe.fromName = n;
    if (kind === "domain") {
      if (!domain) fe.source = "Choose a verified domain.";
      else if (!local.trim() || !isEmail(fromEmail)) fe.fromEmail = "Enter the part before @, like news or hello.";
    } else if (!mailbox) fe.source = "Choose a connected mailbox.";
    if (replyTo.trim() && !isEmail(replyTo)) fe.replyTo = "Enter a valid email address, or leave this empty.";
    setErrors(fe);
    if (Object.keys(fe).length) return;
    setBusy(true);
    setErr(null);
    try {
      const input = { fromName: fromName.trim(), fromEmail: fromEmail.toLowerCase(), replyTo: replyTo.trim() || null };
      const saved = editing
        ? await api.senders.update(summary.id, sender!.id, input)
        : await api.senders.create(summary.id, { ...input, source: kind === "domain" ? { kind: "domain", domainId } : { kind: "mailbox", connectionId } });
      onSaved(saved, !editing);
    } catch (x) {
      const f = fieldErrors(x);
      if (Object.keys(f).length) setErrors(f);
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
      size="lg"
      title={editing ? "Edit sender identity" : "New sender identity"}
      description={editing ? "The sending route can't change. To use a different domain or mailbox, add a new identity." : "Choose how this identity sends, then the name and address recipients see."}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="sender-form" loading={busy} disabled={!sources && !sourceErr}>
            {editing ? "Save changes" : "Add sender identity"}
          </Button>
        </>
      }
    >
      <form id="sender-form" onSubmit={submit} noValidate className="space-y-5">
        <ErrorNotice error={err} onClose={() => setErr(null)} forbiddenTitle="Your role can't change sender identities" />
        {!editing && (
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-fg">Sends through</legend>
            <RadioGroup
              variant="card"
              value={kind}
              onValueChange={(v) => {
                setKind(v as "domain" | "mailbox");
                setErrors({});
              }}
              options={[
                { value: "domain", label: "Verified domain · Amazon SES", description: "Any address on a domain you've verified. For campaigns and transactional email." },
                { value: "mailbox", label: "Connected mailbox · Gmail, Outlook, Zoho", description: "Sends as the mailbox, through its provider. For one-to-one and small outreach." },
              ]}
            />
          </fieldset>
        )}

        {sourceErr ? (
          <Alert tone="danger" title="Couldn't load your domains and mailboxes">
            {sourceErr}
          </Alert>
        ) : !sources ? (
          <p className="flex items-center gap-2 text-sm text-fg-muted">
            <Spinner size={16} label="Loading" /> Loading your domains and mailboxes…
          </p>
        ) : kind === "domain" ? (
          <>
            {editing ? (
              <Field label="Sending domain">{(p) => <Input {...p} value={domain?.domain ?? ""} readOnly />}</Field>
            ) : verifiedDomains.length === 0 ? (
              <Alert tone="warning" title="No verified domain yet">
                Sender identities can use verified domains only.{" "}
                <Link href={`${base}/domains`} className="font-medium underline">
                  Add or verify a domain
                </Link>
                .
              </Alert>
            ) : (
              <Field label="Sending domain" required error={errors.source} hint="Only domains Amazon SES has verified can be used.">
                {(p) => (
                  <Select
                    {...p}
                    value={domainId || undefined}
                    onValueChange={setDomainId}
                    placeholder="Choose a domain"
                    options={sources.domains.map((d) => ({
                      value: d.id,
                      label: d.domain,
                      description: d.status === "verified" ? "Verified" : d.status === "failed" ? "Verification failed" : "Not verified yet",
                      disabled: d.status !== "verified",
                    }))}
                  />
                )}
              </Field>
            )}
            <Field label="From address" required error={errors.fromEmail}>
              {(p) => (
                <Input
                  {...p}
                  value={local}
                  onChange={(e) => setLocal(e.target.value.replace(/@.*/, ""))}
                  placeholder="news"
                  leadingIcon={<AtSign />}
                  trailing={domain ? <span className="max-w-[55%] truncate pr-3 font-mono text-xs text-fg-subtle">@{domain.domain}</span> : undefined}
                  autoComplete="off"
                />
              )}
            </Field>
          </>
        ) : (
          <>
            {editing ? (
              <Field label="Connected mailbox">{(p) => <Input {...p} value={mailbox} readOnly />}</Field>
            ) : okConnections.length === 0 ? (
              <Alert tone="warning" title="No connected mailbox">
                <Link href={`${base}/integrations`} className="font-medium underline">
                  Connect a Gmail, Microsoft or Zoho mailbox
                </Link>{" "}
                first.
              </Alert>
            ) : (
              <Field label="Connected mailbox" required error={errors.source} hint="Mail is sent from this mailbox through its provider and appears in its Sent folder.">
                {(p) => (
                  <Select
                    {...p}
                    value={connectionId || undefined}
                    onValueChange={setConnectionId}
                    placeholder="Choose a mailbox"
                    options={sources.connections.map((c) => ({
                      value: c.id,
                      label: `${c.sendingIdentity} · ${providerInfo[c.provider].short}`,
                      description: c.status === "connected" ? "Connected" : "Needs reconnecting in Integrations",
                      disabled: c.status !== "connected",
                    }))}
                  />
                )}
              </Field>
            )}
            <Field label="From address" error={errors.fromEmail} hint="Set by the mailbox. Send-as aliases aren't supported yet.">
              {(p) => <Input {...p} value={mailbox} readOnly placeholder="Choose a mailbox" />}
            </Field>
          </>
        )}

        <Field label="From name" required error={errors.fromName} hint="Usually your brand or a person's name. Recipients see it before the subject.">
          {(p) => <Input {...p} value={fromName} onChange={(e) => setFromName(e.target.value)} maxLength={64} />}
        </Field>
        <Field label="Reply-to address" optional error={errors.replyTo} hint="Where replies go. Leave empty to use the From address.">
          {(p) => <Input {...p} type="email" value={replyTo} onChange={(e) => setReplyTo(e.target.value)} placeholder={fromEmail || "hello@yourbrand.com"} />}
        </Field>

        {fromEmail && fromName.trim() && (
          <div className="rounded-lg border border-line bg-subtle px-4 py-3">
            <p className="text-xs font-medium text-fg-subtle">Recipients see</p>
            <p className="mt-1 break-all text-sm text-fg">
              <span className="font-semibold">{fromName.trim()}</span> <span className="font-mono text-[12.5px] text-fg-muted">&lt;{fromEmail.toLowerCase()}&gt;</span>
            </p>
            <p className="mt-1 text-xs text-fg-subtle">
              Sent through {kind === "domain" ? "Amazon SES" : conn ? providerInfo[conn.provider].name : "the mailbox's provider"}
              {replyTo.trim() && ` · replies to ${replyTo.trim()}`}
            </p>
          </div>
        )}
        {editing && sender && (
          <p className="text-xs text-fg-subtle">
            Added {formatDay(sender.createdAt)} · last changed {formatDay(sender.updatedAt)}
          </p>
        )}
      </form>
    </Modal>
  );
}

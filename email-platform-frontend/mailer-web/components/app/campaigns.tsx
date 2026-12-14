"use client";

import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Ban,
  CalendarClock,
  CheckCircle2,
  Copy,
  Eye,
  Info,
  Mail,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Undo2,
  Users,
  X,
  XCircle,
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  ConfirmDialog,
  CampaignStatusBadge,
  DataTable,
  DropdownContent,
  DropdownItem,
  DropdownMenu,
  DropdownSeparator,
  DropdownTrigger,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  Pagination,
  ProgressBar,
  ProviderBadge,
  ProviderLogo,
  RadioGroup,
  SearchInput,
  Select,
  Skeleton,
  Spinner,
  Tabs,
  TabsList,
  TabsTrigger,
  cn,
  useToast,
  type Column,
} from "@mailer/ui";
import {
  api,
  ApiError,
  type Campaign,
  type CampaignSending,
  type CampaignPatch,
  type CampaignQuery,
  type CampaignState,
  type CampaignType,
  type ContactList,
  type PreflightReport,
  type ProviderKey,
  type RecipientEstimate,
  type Segment,
  type SendingOption,
  type TestRecipient,
  type TestSend,
} from "@/lib/api";
import { contactName, formatDateTime, isEmail, senderStatusInfo, suppressionInfo } from "@/lib/audience";
import { analyzeHtml } from "@/lib/email";
import { categoryInfo } from "@/lib/starter-templates";
import { useOrg } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { SaveIndicator, useAutosave } from "./autosave";
import { DemoDataBadge, fmt, pct } from "./common";
import { ConsentBadge, ContactStatusBadge } from "./contacts";
import { EmailEditor, EmailPreviewPane, useEditorData } from "./email-editor";
import { PageTitle } from "./shell";
import { Thumb } from "./templates";
import { ReportGlance } from "./analytics";
import { CampaignSendingPanel } from "./sending";
import { newIdempotencyKey } from "@/lib/sending";
import { BackLink, ErrorNotice, Facts, Loader, asApiError, fieldErrors, useBase, usePathSegment } from "./kit";

const providerNames: Record<ProviderKey, string> = { ses: "Amazon SES", gmail: "Gmail", microsoft: "Microsoft Outlook", zoho: "Zoho Mail" };
const typeInfo: Record<CampaignType, { label: string; description: string }> = {
  broadcast: { label: "Broadcast", description: "Marketing to lists and segments, such as newsletters and promotions. Sent through Amazon SES from a verified domain." },
  outreach: { label: "Outreach", description: "A small, person-to-person send. Can go from a connected Gmail, Outlook or Zoho mailbox, within that provider's daily limit." },
};
const stateTabs: { value: CampaignState | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "draft", label: "Drafts" },
  { value: "scheduled", label: "Scheduled" },
  { value: "queued", label: "Queued" },
  { value: "sending", label: "Sending" },
  { value: "sent", label: "Sent" },
  { value: "partially_sent", label: "Partially sent" },
  { value: "paused", label: "Paused" },
  { value: "cancelled", label: "Cancelled" },
  { value: "failed", label: "Failed" },
];
const tzOptions = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "Europe/Berlin", "America/New_York", "America/Los_Angeles", "Australia/Sydney", "UTC"];

const editHref = (base: string, c: Pick<Campaign, "id" | "state">) => `${base}/campaigns/${c.id}${c.state === "draft" ? "/edit" : ""}`;

/* ================================================================== */
/* Campaign actions                                                    */
/* ================================================================== */

type Action = "duplicate" | "delete" | "pause" | "resume" | "cancel" | "unschedule";

function useCampaignActions(onDone: (c: Campaign | null, a: Action) => void) {
  const { summary, can } = useOrg();
  const { toast } = useToast();
  const [confirm, setConfirm] = React.useState<{ c: Campaign; a: Action } | null>(null);
  // One idempotency key per resume intent, reused if that same request is retried after an error.
  const resumeKeys = React.useRef(new Map<string, string>());
  const edit = can("edit");
  const labels: Record<Action, string> = { duplicate: "Duplicate", delete: "Delete", pause: "Pause", resume: "Resume", cancel: "Cancel campaign", unschedule: "Unschedule and edit" };
  const run = async (c: Campaign, a: Action) => {
    try {
      let res: Campaign | void;
      if (a === "resume") {
        const key = resumeKeys.current.get(c.id) ?? newIdempotencyKey("resume");
        resumeKeys.current.set(c.id, key);
        res = await api.campaigns.resume(summary.id, c.id, key);
        resumeKeys.current.delete(c.id);
      } else {
        const fn = { duplicate: api.campaigns.duplicate, delete: api.campaigns.remove, pause: api.campaigns.pause, cancel: api.campaigns.cancel, unschedule: api.campaigns.unschedule }[a];
        res = (await fn(summary.id, c.id)) as Campaign | void;
      }
      toast({ tone: "success", title: { duplicate: "Campaign duplicated", delete: "Campaign deleted", pause: "Campaign paused", resume: "Sending resumed", cancel: "Campaign cancelled", unschedule: "Back to draft" }[a], description: a === "duplicate" && res ? res.name : c.name });
      onDone(res || null, a);
    } catch (e) {
      toast({ tone: "danger", title: `Couldn't ${labels[a].toLowerCase()}`, description: asApiError(e).message });
      throw e;
    }
  };
  const ask = (c: Campaign, a: Action) => (a === "duplicate" || a === "resume" ? run(c, a).catch(() => undefined) : setConfirm({ c, a }));
  const dialog = (
    <ConfirmDialog
      open={!!confirm}
      onOpenChange={(o) => !o && setConfirm(null)}
      tone={confirm?.a === "delete" || confirm?.a === "cancel" ? "danger" : "default"}
      title={confirm ? `${labels[confirm.a]}: ${confirm.c.name}?` : ""}
      confirmLabel={confirm ? labels[confirm.a] : ""}
      description={
        confirm?.a === "delete"
          ? "The campaign and its content are deleted. This can't be undone."
          : confirm?.a === "cancel"
            ? confirm.c.state === "scheduled"
              ? "It won't be sent. You can duplicate it later."
              : "No more messages are sent. Messages already sent can't be recalled."
            : confirm?.a === "pause"
              ? "Mailer stops sending after the messages already in progress. You can resume later; the same provider and sender are used."
              : "The campaign goes back to draft and won't send at the scheduled time until you schedule it again."
      }
      onConfirm={() => run(confirm!.c, confirm!.a)}
    />
  );
  const menu = (c: Campaign, base: string, router: ReturnType<typeof useRouter>) => (
    <DropdownMenu>
      <DropdownTrigger asChild>
        <IconButton label={`Actions for ${c.name}`} icon={<MoreHorizontal />} variant="ghost" size="sm" />
      </DropdownTrigger>
      <DropdownContent align="end">
        {c.state === "draft" ? (
          <DropdownItem icon={<Pencil />} disabled={!edit} onSelect={() => router.push(editHref(base, c))}>
            Edit
          </DropdownItem>
        ) : (
          <DropdownItem icon={<Eye />} onSelect={() => router.push(`${base}/campaigns/${c.id}`)}>
            View
          </DropdownItem>
        )}
        {c.state === "scheduled" && (
          <DropdownItem icon={<Undo2 />} disabled={!edit} onSelect={() => ask(c, "unschedule")}>
            Unschedule and edit
          </DropdownItem>
        )}
        {(c.state === "sending" || c.state === "queued") && (
          <DropdownItem icon={<Pause />} disabled={!edit} onSelect={() => ask(c, "pause")}>
            Pause
          </DropdownItem>
        )}
        {c.state === "paused" && (
          <DropdownItem icon={<Play />} disabled={!edit} onSelect={() => ask(c, "resume")}>
            Resume
          </DropdownItem>
        )}
        <DropdownItem icon={<Copy />} disabled={!edit} onSelect={() => ask(c, "duplicate")}>
          Duplicate
        </DropdownItem>
        {(c.state === "scheduled" || c.state === "queued" || c.state === "sending" || c.state === "paused") && (
          <>
            <DropdownSeparator />
            <DropdownItem icon={<Ban />} danger disabled={!edit} onSelect={() => ask(c, "cancel")}>
              Cancel campaign
            </DropdownItem>
          </>
        )}
        {(c.state === "draft" || c.state === "cancelled" || c.state === "failed") && (
          <>
            <DropdownSeparator />
            <DropdownItem icon={<Trash2 />} danger disabled={!edit} onSelect={() => ask(c, "delete")}>
              Delete
            </DropdownItem>
          </>
        )}
      </DropdownContent>
    </DropdownMenu>
  );
  return { ask, dialog, menu };
}

/* ================================================================== */
/* New campaign                                                       */
/* ================================================================== */

function NewCampaignModal({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { summary } = useOrg();
  const base = useBase();
  const router = useRouter();
  const [name, setName] = React.useState("");
  const [type, setType] = React.useState<CampaignType>("broadcast");
  const [error, setError] = React.useState<string>();
  const [err, setErr] = React.useState<ApiError | null>(null);
  const [busy, setBusy] = React.useState(false);
  useOnChange([open], () => {
    if (open) {
      setName("");
      setType("broadcast");
      setError(undefined);
      setErr(null);
    }
  });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Name the campaign. Only your team sees this name.");
    setBusy(true);
    try {
      const c = await api.campaigns.create(summary.id, { name: name.trim(), type });
      onOpenChange(false);
      router.push(`${base}/campaigns/${c.id}/edit?step=2`);
    } catch (x) {
      const f = fieldErrors(x);
      if (f.name) setError(f.name);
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
      title="New campaign"
      description="You can change these later. The draft saves as you go."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="new-campaign" loading={busy} trailingIcon={<ArrowRight />}>
            Create draft
          </Button>
        </>
      }
    >
      <form id="new-campaign" onSubmit={submit} noValidate className="space-y-5">
        <ErrorNotice error={err} onClose={() => setErr(null)} forbiddenTitle="Viewers can't create campaigns" />
        <InfoStepFields name={name} setName={setName} type={type} setType={setType} error={error} />
      </form>
    </Modal>
  );
}

function InfoStepFields({ name, setName, type, setType, error }: { name: string; setName: (v: string) => void; type: CampaignType; setType: (t: CampaignType) => void; error?: string }) {
  return (
    <>
      <Field label="Internal campaign name" required error={error} hint="Only your team sees this. Recipients see the subject line.">
        {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="December newsletter" autoFocus />}
      </Field>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-fg">Campaign type</legend>
        <RadioGroup variant="card" value={type} onValueChange={(v) => setType(v as CampaignType)} options={(Object.keys(typeInfo) as CampaignType[]).map((k) => ({ value: k, label: typeInfo[k].label, description: typeInfo[k].description }))} />
      </fieldset>
      <p className="text-xs text-fg-subtle">
        Both types are marketing email: only contacts with consent who haven&apos;t unsubscribed get them, with your footer and an unsubscribe link, whichever route sends them. Receipts, password resets and other transactional email go through the API instead.
      </p>
    </>
  );
}

/* ================================================================== */
/* Campaign list                                                      */
/* ================================================================== */

function useDebounced<T>(v: T, ms = 300) {
  const [d, setD] = React.useState(v);
  React.useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

function dateLabel(c: Campaign) {
  if (c.state === "scheduled" && c.schedule) return `Scheduled ${formatDateTime(c.schedule.sendAt)}`;
  if (c.state === "queued") return `Queued ${formatDateTime(c.updatedAt)}`;
  if (c.sentAt) return `${c.state === "sending" ? "Started" : c.state === "partially_sent" ? "Finished" : "Sent"} ${formatDateTime(c.sentAt)}`;
  if (c.state === "failed" && c.failure) return `Failed ${formatDateTime(c.failure.at)}`;
  return `Edited ${formatDateTime(c.updatedAt)}`;
}

export function CampaignsPage() {
  const { summary, can } = useOrg();
  const base = useBase();
  const router = useRouter();
  const params = useSearchParams();
  const initial = params.get("status") as CampaignState | null;
  const [state, setState] = React.useState<CampaignState | "all">(initial && stateTabs.some((s) => s.value === initial) ? initial : "all");
  const [q, setQ] = React.useState("");
  const dq = useDebounced(q);
  const [provider, setProvider] = React.useState<ProviderKey | "">("");
  const [type, setType] = React.useState<CampaignType | "">("");
  const [sort, setSort] = React.useState("updated:desc");
  const [page, setPage] = React.useState(1);
  const [tick, setTick] = React.useState(0);
  const [creating, setCreating] = React.useState(false);
  const [sk, sd] = sort.split(":") as [CampaignQuery["sort"], CampaignQuery["dir"]];
  const key = JSON.stringify([state, dq, provider, type, sort]);
  useOnChange([key], () => setPage(1));
  const r = useLoad(
    () => api.campaigns.list(summary.id, { q: dq.trim() || undefined, state: state === "all" ? undefined : state, provider: provider || undefined, type: type || undefined, sort: sk, dir: sd, page, pageSize: 20 }),
    [summary.id, key, page, tick],
  );
  const actions = useCampaignActions((c, a) => {
    if (a === "duplicate" && c) router.push(editHref(base, c));
    else if (a === "unschedule" && c) router.push(editHref(base, c));
    else setTick((t) => t + 1);
  });
  const filtered = !!(dq || provider || type);
  const total = r.data ? Object.values(r.data.counts).reduce((a, b) => a + b, 0) : 0;

  const columns: Column<Campaign>[] = [
    {
      id: "name",
      header: "Campaign",
      cell: (c) => (
        <div className="min-w-0 max-w-[200px] sm:max-w-[320px]">
          <Link href={editHref(base, c)} className="block truncate text-sm font-medium text-fg hover:text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
            {c.name}
          </Link>
          <p className="truncate text-xs text-fg-subtle">{c.content.subject || "No subject yet"}</p>
        </div>
      ),
    },
    { id: "state", header: "Status", cell: (c) => <CampaignStatusBadge state={c.state} /> },
    { id: "type", header: "Type", hideBelow: "xl", cell: (c) => <span className="text-sm text-fg-muted">{typeInfo[c.type].label}</span> },
    {
      id: "route",
      header: "Sent via",
      hideBelow: "md",
      cell: (c) =>
        c.provider ? (
          <div className="min-w-0 max-w-[200px]">
            <ProviderBadge provider={c.provider} />
            {c.sender && <p className="mt-0.5 truncate text-xs text-fg-subtle">{c.sender.fromEmail}</p>}
          </div>
        ) : (
          <span className="text-sm text-fg-subtle">Not chosen</span>
        ),
    },
    { id: "recipients", header: "Recipients", align: "right", hideBelow: "sm", cell: (c) => <span className="tabular text-sm text-fg">{c.recipientCount === null ? "—" : fmt(c.recipientCount)}</span> },
    {
      id: "engagement",
      header: "Opens · clicks",
      align: "right",
      hideBelow: "lg",
      cell: (c) => <span className="tabular whitespace-nowrap text-sm text-fg-muted">{c.stats && c.stats.delivered ? `${pct(c.stats.opens, c.stats.delivered)} · ${pct(c.stats.clicks, c.stats.delivered)}` : "—"}</span>,
    },
    { id: "date", header: "Date", hideBelow: "wide", cell: (c) => <span className="whitespace-nowrap text-sm text-fg-muted">{dateLabel(c)}</span> },
    { id: "actions", header: <span className="sr-only">Actions</span>, align: "right", cell: (c) => actions.menu(c, base, router) },
  ];

  return (
    <>
      <PageTitle
        title="Campaigns"
        badge={<DemoDataBadge />}
        actions={
          <Button leadingIcon={<Plus />} onClick={() => setCreating(true)} disabled={!can("edit")}>
            New campaign
          </Button>
        }
      />
      <div className="mb-4 overflow-x-auto">
        <Tabs value={state} onValueChange={(v) => setState(v as CampaignState | "all")}>
          <TabsList aria-label="Filter campaigns by state" className="max-w-full overflow-x-auto">
            {stateTabs.map((s) => (
              <TabsTrigger key={s.value} value={s.value} count={r.data ? (s.value === "all" ? total : r.data.counts[s.value]) : undefined}>
                {s.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      <Card padding="none">
        <div className="flex flex-col gap-3 border-b border-line-subtle p-4 lg:flex-row lg:items-center">
          <SearchInput value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} placeholder="Search name or subject" aria-label="Search campaigns" className="lg:max-w-xs" />
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:[&>button]:w-44">
            <Select aria-label="Filter by provider" size="sm" value={provider || "all"} onValueChange={(v) => setProvider(v === "all" ? "" : (v as ProviderKey))} options={[{ value: "all", label: "All providers" }, ...(Object.keys(providerNames) as ProviderKey[]).map((p) => ({ value: p, label: providerNames[p] }))]} />
            <Select aria-label="Filter by type" size="sm" value={type || "all"} onValueChange={(v) => setType(v === "all" ? "" : (v as CampaignType))} options={[{ value: "all", label: "All types" }, { value: "broadcast", label: "Broadcast" }, { value: "outreach", label: "Outreach" }]} />
            <Select
              aria-label="Sort campaigns"
              size="sm"
              value={sort}
              onValueChange={setSort}
              options={[
                { value: "updated:desc", label: "Recently edited" },
                { value: "date:desc", label: "Send date, newest" },
                { value: "date:asc", label: "Send date, oldest" },
                { value: "name:asc", label: "Name A–Z" },
                { value: "recipients:desc", label: "Most recipients" },
              ]}
            />
          </div>
          {filtered && (
            <Button size="sm" variant="ghost" leadingIcon={<X />} className="lg:ml-auto" onClick={() => { setQ(""); setProvider(""); setType(""); }}>
              Clear filters
            </Button>
          )}
        </div>
        {r.error && !r.data ? (
          <EmptyState compact title="Couldn't load campaigns" description={r.error.message} action={<Button size="sm" variant="secondary" onClick={r.reload}>Try again</Button>} />
        ) : (
          <div className={cn(r.loading && r.data && "opacity-60")} aria-busy={r.loading}>
            <DataTable
              caption="Campaigns"
              density="compact"
              columns={columns}
              rows={r.data?.items ?? []}
              rowId={(c) => c.id}
              loading={r.loading && !r.data}
              onRowClick={(c) => router.push(editHref(base, c))}
              empty={
                total === 0 && !filtered ? (
                  <EmptyState icon={<Send />} title="No campaigns yet" description="Create a campaign, choose who receives it and how it's sent, then review and schedule it." action={<Button leadingIcon={<Plus />} onClick={() => setCreating(true)} disabled={!can("edit")}>New campaign</Button>} />
                ) : (
                  <EmptyState compact icon={<Send />} title="No campaigns match" description="Try another status, search or filter." />
                )
              }
            />
          </div>
        )}
        {r.data && r.data.total > r.data.pageSize && (
          <div className="border-t border-line-subtle px-4 py-3">
            <Pagination page={r.data.page} pageCount={Math.ceil(r.data.total / r.data.pageSize)} onPageChange={setPage} totalItems={r.data.total} pageSize={r.data.pageSize} />
          </div>
        )}
      </Card>
      <NewCampaignModal open={creating} onOpenChange={setCreating} />
      {actions.dialog}
    </>
  );
}

/* ================================================================== */
/* Campaign detail                                                    */
/* ================================================================== */

export function CampaignDetailPage() {
  const { summary } = useOrg();
  const base = useBase();
  const router = useRouter();
  const id = usePathSegment(3);
  const [tick, setTick] = React.useState(0);
  const [sendState, setSendState] = React.useState<CampaignSending | null>(null);
  const r = useLoad(() => api.campaigns.get(summary.id, id), [summary.id, id, tick]);
  const lists = useLoad(() => Promise.all([api.lists.list(summary.id), api.segments.list(summary.id)]), [summary.id]);
  const data = useEditorData();
  const actions = useCampaignActions((c, a) => {
    if ((a === "duplicate" || a === "unschedule") && c) router.push(editHref(base, c));
    else if (a === "delete") router.push(`${base}/campaigns`);
    else setTick((t) => t + 1);
  });
  return (
    <>
      <BackLink href={`${base}/campaigns`} label="Campaigns" />
      <Loader r={r} what="campaign" skeleton={<Skeleton className="h-96 w-full" />}>
        {(c) => {
          const audience = lists.data ? [...c.audience.listIds.map((x) => lists.data![0].find((l) => l.id === x)?.name), ...c.audience.segmentIds.map((x) => lists.data![1].find((g) => g.id === x)?.name)].filter(Boolean).join(", ") : "…";
          const s = c.stats;
          return (
            <>
              <PageTitle
                title={c.name}
                description={`${typeInfo[c.type].label} · ${dateLabel(c)}`}
                badge={
                  <>
                    <CampaignStatusBadge state={c.state} />
                    <DemoDataBadge />
                  </>
                }
                actions={
                  <>
                    {c.state === "draft" && <Button leadingIcon={<Pencil />} onClick={() => router.push(editHref(base, c))}>Continue editing</Button>}
                    {c.state === "scheduled" && <Button variant="secondary" leadingIcon={<Undo2 />} onClick={() => actions.ask(c, "unschedule")}>Unschedule and edit</Button>}
                    {(c.state === "sending" || c.state === "queued") && <Button variant="secondary" leadingIcon={<Pause />} onClick={() => actions.ask(c, "pause")}>Pause</Button>}
                    {c.state === "paused" && (
                      <Button leadingIcon={<Play />} disabled={sendState?.campaignId === c.id && sendState.account.status !== "ready"} title={sendState?.campaignId === c.id && sendState.account.status !== "ready" ? `${sendState.account.label} can't send. Fix it first.` : undefined} onClick={() => actions.ask(c, "resume")}>
                        Resume
                      </Button>
                    )}
                    {actions.menu(c, base, router)}
                  </>
                }
              />
              {c.state === "scheduled" && c.schedule && (
                <Alert tone="info" title={`Scheduled for ${new Date(c.schedule.sendAt).toLocaleString("en-IN", { timeZone: c.schedule.timezone, dateStyle: "medium", timeStyle: "short" })} (${c.schedule.timezone})`} className="mb-6">
                  {fmt(c.recipientCount ?? 0)} recipients, through {providerNames[c.provider!]} from {c.sender?.fromEmail}. Mailer re-checks recipients, consent and the provider just before sending.
                </Alert>
              )}
              {c.state === "paused" && sendState?.campaignId === c.id && !sendState.issue && (
                <Alert tone="warning" title="Sending is paused" className="mb-4">
                  {c.pausedReason ?? "Paused."} Resume to continue on {providerNames[c.provider!]}; Mailer won&apos;t send through any other provider.
                </Alert>
              )}
              {c.state !== "draft" && c.state !== "scheduled" && c.provider && <CampaignSendingPanel campaignId={c.id} tick={tick} onChanged={() => setTick((t) => t + 1)} onStatus={setSendState} />}
              {(c.state === "sending" || c.state === "paused" || c.state === "sent" || c.state === "partially_sent") && s && <ReportGlance campaignId={c.id} />}
              <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                <Card>
                  <CardHeader title="Summary" />
                  <Facts
                    className="mt-4"
                    cols={2}
                    items={[
                      ["Subject", c.content.subject || "—"],
                      ["Preview text", c.content.previewText || "—"],
                      ["From", c.sender ? `${c.sender.fromName} <${c.sender.fromEmail}>` : "Not chosen"],
                      ["Sent through", c.provider ? providerNames[c.provider] : "Not chosen"],
                      ["Recipients", audience || "None chosen"],
                      ["Recipient count", c.recipientCount === null ? "—" : fmt(c.recipientCount)],
                      ["Last edited", `${formatDateTime(c.updatedAt)}${c.updatedBy ? ` by ${c.updatedBy}` : ""}`],
                    ]}
                  />
                </Card>
                {data.data && c.content.html ? (
                  <EmailPreviewPane html={c.content.html} subject={c.content.subject} previewText={c.content.previewText} fromName={c.sender?.fromName ?? ""} fromEmail={c.sender?.fromEmail ?? ""} provider={c.provider} fields={data.data.fields} contacts={data.data.contacts} frameHeight={460} />
                ) : (
                  <Card padding="none">
                    <EmptyState compact icon={<Mail />} title="No content yet" />
                  </Card>
                )}
              </div>
              {actions.dialog}
            </>
          );
        }}
      </Loader>
    </>
  );
}

/* ================================================================== */
/* Wizard                                                             */
/* ================================================================== */

const steps = [
  { id: "info", label: "Campaign" },
  { id: "recipients", label: "Recipients" },
  { id: "sending", label: "Provider & sender" },
  { id: "content", label: "Content" },
  { id: "review", label: "Review" },
  { id: "test", label: "Test" },
  { id: "send", label: "Schedule or send" },
];

type Draft = Pick<Campaign, "name" | "type" | "audience" | "provider" | "senderId" | "content">;
const draftOf = (c: Campaign): Draft => ({ name: c.name, type: c.type, audience: c.audience, provider: c.provider, senderId: c.senderId, content: c.content });

export function CampaignWizardPage() {
  const { summary } = useOrg();
  const base = useBase();
  const id = usePathSegment(3);
  const [tick, setTick] = React.useState(0);
  const r = useLoad(() => api.campaigns.get(summary.id, id), [summary.id, id, tick]);
  return (
    <Loader r={r} what="campaign" skeleton={<Skeleton className="h-[600px] w-full" />}>
      {(c) =>
        c.state !== "draft" ? (
          <>
            <BackLink href={`${base}/campaigns`} label="Campaigns" />
            <Alert tone="info" title={`${c.name} is ${c.state}`} actions={<Link href={`${base}/campaigns/${c.id}`} className="text-sm font-medium underline">Open campaign</Link>}>
              {c.state === "scheduled" ? "Unschedule it from the campaign page to make changes." : "Only drafts can be edited. Duplicate it to start a new draft."}
            </Alert>
          </>
        ) : (
          <Wizard key={`${c.id}:${tick}`} initial={c} onReload={() => setTick((t) => t + 1)} />
        )
      }
    </Loader>
  );
}

function Wizard({ initial, onReload }: { initial: Campaign; onReload: () => void }) {
  const { summary, can } = useOrg();
  const base = useBase();
  const router = useRouter();
  const params = useSearchParams();
  const edit = can("edit");
  const startStep = Math.min(Math.max(Number(params.get("step") ?? 1) - 1, 0), steps.length - 1);
  const [step, setStep] = React.useState(startStep);
  const [furthest, setFurthest] = React.useState(Math.max(startStep, initial.content.html ? 3 : initial.provider ? 2 : initial.audience.listIds.length + initial.audience.segmentIds.length ? 1 : 0));
  const [d, setD] = React.useState<Draft>(draftOf(initial));
  const rules = useLoad(() => api.sending.rules(summary.id), [summary.id]);
  const rev = React.useRef(initial.revision);
  const [conflict, setConflict] = React.useState(false);
  const [stepError, setStepError] = React.useState<string | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [moving, setMoving] = React.useState(false);
  const [estimate, setEstimate] = React.useState<RecipientEstimate | null>(null);
  const [preflight, setPreflight] = React.useState<PreflightReport | null>(null);

  const save = useAutosave(
    d,
    async (v) => {
      const patch: CampaignPatch = { ...v };
      const saved = await api.campaigns.update(summary.id, initial.id, patch, rev.current);
      rev.current = saved.revision;
    },
    { enabled: edit },
  );
  useOnChange([save.status], () => {
    if (save.status === "conflict") setConflict(true);
  });

  const set = (p: Partial<Draft>) => {
    setD((x) => ({ ...x, ...p }));
    setStepError(null);
    setErrors({});
    setPreflight(null);
  };

  const validate = (i: number): string | null => {
    const fe: Record<string, string> = {};
    let msg: string | null = null;
    if (i === 0 && !d.name.trim()) fe.name = msg = "Name the campaign.";
    if (i === 1) {
      if (!d.audience.listIds.length && !d.audience.segmentIds.length) msg = "Choose at least one list or segment.";
      else if (estimate && estimate.eligible === 0) msg = "No one in this selection can receive marketing email. Choose another list or segment.";
    }
    if (i === 2) {
      if (!d.provider) msg = "Choose how this campaign is sent.";
      else if (!d.senderId) msg = "Choose a sender identity.";
    }
    if (i === 3) {
      if (!d.content.subject.trim()) fe.subject = msg = "Add a subject line.";
      else if (!d.content.html.trim()) msg = "Add the email's content: pick a template, paste HTML or upload a file.";
      else {
        const errs = analyzeHtml(d.content.html, []).issues.filter((x) => x.severity === "error" && x.id !== "unknown-tags");
        if (errs.length) msg = `Fix in the HTML first: ${errs.map((x) => x.message.toLowerCase()).join(", ")}.`;
      }
    }
    if (i === 4 && preflight && !preflight.ready) msg = "Fix the failed checks before testing or sending.";
    setErrors(fe);
    setStepError(msg);
    return msg;
  };

  const go = async (to: number) => {
    if (to > step) {
      for (let i = step; i < to; i++) if (validate(i)) return setStep(i);
    } else {
      setStepError(null);
    }
    setMoving(true);
    const ok = await save.flush();
    setMoving(false);
    if (!ok && save.status !== "conflict") {
      setStepError("Your latest changes aren't saved yet. Retry saving, then continue.");
      return;
    }
    setStep(to);
    setFurthest((f) => Math.max(f, to));
    router.replace(`${base}/campaigns/${initial.id}/edit?step=${to + 1}`);
    window.scrollTo?.({ top: 0 });
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link href={`${base}/campaigns`} onClick={async (e) => { if (save.status === "dirty" || save.status === "saving") { e.preventDefault(); await save.flush(); router.push(`${base}/campaigns`); } }} className="inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg">
          <ArrowLeft className="size-3.5" aria-hidden /> Campaigns
        </Link>
        <div className="flex items-center gap-3">
          <DemoDataBadge />
          <SaveIndicator a={save} onReload={() => setConflict(true)} />
        </div>
      </div>
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="min-w-0 truncate text-2xl font-semibold tracking-[-0.02em] text-fg">{d.name || "Untitled campaign"}</h1>
        <Badge tone="neutral">Draft · {typeInfo[d.type].label}</Badge>
      </div>
      <nav aria-label="Campaign steps" className="mb-6 overflow-x-auto">
        <ol className="flex min-w-[720px] gap-1">
          {steps.map((s, i) => {
            const state = i === step ? "current" : i <= furthest ? "visited" : "todo";
            return (
              <li key={s.id} className="flex-1">
                <button
                  type="button"
                  disabled={state === "todo" || moving}
                  onClick={() => go(i)}
                  aria-current={i === step ? "step" : undefined}
                  className={cn(
                    "flex w-full flex-col gap-1.5 rounded-md px-1 pb-1 pt-0 text-left text-sm transition-colors disabled:cursor-default",
                    state === "current" ? "text-fg" : state === "visited" ? "text-fg-muted hover:text-fg" : "text-fg-subtle",
                  )}
                >
                  <span className={cn("h-1 rounded-full", i < step || (state === "visited" && i !== step) ? "bg-accent" : i === step ? "bg-accent" : "bg-line")} />
                  <span className="flex items-center gap-1.5 font-medium">
                    <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full text-[11px]", i === step ? "bg-accent text-fg-on-accent" : i <= furthest ? "bg-accent-soft text-accent-fg" : "bg-subtle text-fg-subtle")}>{i + 1}</span>
                    {s.label}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      {!edit && <Alert tone="warning" title="Viewers can't edit campaigns" className="mb-4">You can look through the steps, but changes won&apos;t be saved.</Alert>}
      {stepError && (
        <Alert tone="danger" title={stepError} className="mb-4" onDismiss={() => setStepError(null)} />
      )}

      {step === 0 && (
        <Card>
          <div className="max-w-2xl space-y-5">
            <InfoStepFields name={d.name} setName={(name) => set({ name })} type={d.type} setType={(type) => set({ type })} error={errors.name} />
            {d.provider && rules.data && !rules.data.find((x) => x.provider === d.provider)?.route.allowedTypes.includes(d.type) && (
              <Alert tone="warning" title={`${providerNames[d.provider]} can't send ${typeInfo[d.type].label.toLowerCase()} campaigns`}>
                You&apos;ll choose another provider in step 3. Mailer never switches providers for you.
              </Alert>
            )}
          </div>
        </Card>
      )}
      {step === 1 && <RecipientsStep d={d} set={set} estimate={estimate} setEstimate={setEstimate} />}
      {step === 2 && <SendingStep campaignId={initial.id} d={d} set={set} flush={save.flush} goTo={go} />}
      {step === 3 && <ContentStep d={d} set={set} errors={errors} />}
      {step === 4 && <ReviewStep campaignId={initial.id} d={d} flush={save.flush} report={preflight} setReport={setPreflight} goTo={go} estimate={estimate} />}
      {step === 5 && <TestStep campaignId={initial.id} d={d} />}
      {step === 6 && <SendStep campaign={initial} d={d} flush={save.flush} rev={rev} goTo={go} onLaunched={(c) => router.push(`${base}/campaigns/${c.id}`)} />}

      {step < 6 && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <Button variant="ghost" leadingIcon={<ArrowLeft />} onClick={() => go(step - 1)} disabled={step === 0 || moving}>
            Back
          </Button>
          <Button trailingIcon={<ArrowRight />} onClick={() => go(step + 1)} loading={moving}>
            {step === 4 ? "Continue to test" : step === 5 ? "Continue to send" : "Continue"}
          </Button>
        </div>
      )}
      {step === 6 && (
        <div className="mt-6">
          <Button variant="ghost" leadingIcon={<ArrowLeft />} onClick={() => go(5)}>
            Back
          </Button>
        </div>
      )}

      <Modal
        open={conflict}
        onOpenChange={setConflict}
        title="This campaign changed elsewhere"
        description={save.error?.message ?? "A teammate saved a newer version."}
        footer={
          <>
            <Button variant="secondary" onClick={() => { setConflict(false); onReload(); }}>
              Discard mine and reload
            </Button>
            <Button
              onClick={async () => {
                const latest = await api.campaigns.get(summary.id, initial.id);
                if (latest.state !== "draft") {
                  setConflict(false);
                  onReload();
                  return;
                }
                rev.current = latest.revision;
                setConflict(false);
                save.retry();
              }}
            >
              Keep mine and overwrite
            </Button>
          </>
        }
      >
        <p className="text-sm text-fg-muted">Your edits are still on this page. Choose which version to keep.</p>
      </Modal>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Step 2: recipients                                                  */
/* ------------------------------------------------------------------ */

function RecipientsStep({ d, set, estimate, setEstimate }: { d: Draft; set: (p: Partial<Draft>) => void; estimate: RecipientEstimate | null; setEstimate: (e: RecipientEstimate | null) => void }) {
  const { summary } = useOrg();
  const base = useBase();
  const src = useLoad(() => Promise.all([api.lists.list(summary.id), api.segments.list(summary.id)]), [summary.id]);
  const [err, setErr] = React.useState<string | null>(null);
  // The audience the last estimate answered; "loading" is whatever differs from the current audience.
  const [settledFor, setSettledFor] = React.useState<string | null>(null);
  const key = JSON.stringify(d.audience);
  const empty = !d.audience.listIds.length && !d.audience.segmentIds.length;
  const sig = `${summary.id}|${key}`;
  const loading = !empty && settledFor !== sig;
  React.useEffect(() => {
    if (empty) {
      setEstimate(null);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      api.campaigns.recipients(summary.id, d.audience).then(
        (e) => live && (setEstimate(e), setErr(null), setSettledFor(sig)),
        (e) => live && (setErr(asApiError(e).message), setSettledFor(sig)),
      );
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);
  const toggle = (kind: "listIds" | "segmentIds", id: string, on: boolean) => set({ audience: { ...d.audience, [kind]: on ? [...d.audience[kind], id] : d.audience[kind].filter((x) => x !== id) } });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <Card>
        <CardHeader title="Who receives it" description="Choose lists, segments or both. Anyone in more than one gets it once." />
        {!src.data ? (
          <Skeleton className="mt-4 h-48" />
        ) : (
          <div className="mt-4 space-y-5">
            {(
              [
                ["Lists", "listIds", src.data[0] as (ContactList | Segment)[]],
                ["Segments", "segmentIds", src.data[1] as (ContactList | Segment)[]],
              ] as const
            ).map(([title, kind, items]) => (
              <fieldset key={kind}>
                <legend className="mb-2 text-sm font-medium text-fg">{title}</legend>
                {items.length === 0 ? (
                  <p className="text-sm text-fg-muted">
                    None yet.{" "}
                    <Link href={`${base}/contacts/${kind === "listIds" ? "lists" : "segments"}`} className="text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
                      Create one
                    </Link>
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {items.map((x) => (
                      <li key={x.id} className="flex items-center justify-between gap-3 rounded-md border border-line px-3 py-2">
                        <Checkbox label={x.name} checked={d.audience[kind].includes(x.id)} onCheckedChange={(on) => toggle(kind, x.id, on === true)} />
                        <span className="tabular shrink-0 text-xs text-fg-subtle">{fmt(x.contactCount)} contacts</span>
                      </li>
                    ))}
                  </ul>
                )}
              </fieldset>
            ))}
          </div>
        )}
      </Card>
      <div className="space-y-4">
        <Card>
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-fg-muted">Eligible recipients</p>
              <p className="tabular mt-1 flex items-center gap-2 text-3xl font-semibold tracking-[-0.02em] text-fg" aria-live="polite">
                {estimate ? fmt(estimate.eligible) : "—"}
                {loading && <Spinner size={16} label="Counting" />}
              </p>
              <p className="mt-1 text-xs text-fg-subtle">Active contacts with marketing consent. Counted again when the campaign sends.</p>
            </div>
            <Users className="size-6 text-fg-subtle" aria-hidden />
          </div>
          {err && <p className="mt-3 text-sm text-danger-fg">{err}</p>}
          {estimate && (
            <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-line-subtle pt-4 text-sm sm:grid-cols-4">
              <div>
                <dt className="text-xs text-fg-subtle">In selection</dt>
                <dd className="tabular font-medium text-fg">{fmt(estimate.matched)}</dd>
              </div>
              <div>
                <dt className="text-xs text-fg-subtle">Suppressed</dt>
                <dd className="tabular font-medium text-danger-fg">{fmt(estimate.excluded.suppressed)}</dd>
              </div>
              <div>
                <dt className="text-xs text-fg-subtle">No consent</dt>
                <dd className="tabular font-medium text-warning-fg">{fmt(estimate.excluded.noConsent)}</dd>
              </div>
              <div>
                <dt className="text-xs text-fg-subtle">In more than one</dt>
                <dd className="tabular font-medium text-fg">{fmt(estimate.overlaps)}</dd>
              </div>
            </dl>
          )}
        </Card>
        {!estimate && !loading && (
          <Card padding="none">
            <EmptyState compact icon={<Users />} title="Choose a list or segment" description="You'll see who's eligible, and who's left out and why." />
          </Card>
        )}
        {estimate && (
          <>
            <Card padding="none">
              <CardHeader className="border-b border-line-subtle px-5 py-3" title="Will receive it" description={estimate.eligible > estimate.sample.length ? `First ${estimate.sample.length} of ${fmt(estimate.eligible)}` : undefined} />
              {estimate.sample.length ? (
                <ul className="divide-y divide-line-subtle">
                  {estimate.sample.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-2">
                      <span className="min-w-0">
                        <span className="block truncate text-sm text-fg">{c.email}</span>
                        <span className="block truncate text-xs text-fg-subtle">{contactName(c) || "No name"}</span>
                      </span>
                      <ConsentBadge status={c.consent.status} size="sm" />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 py-4 text-sm text-fg-muted">No eligible contacts in this selection.</p>
              )}
            </Card>
            {estimate.excluded.suppressed > 0 && (
              <Card padding="none">
                <CardHeader
                  className="border-b border-line-subtle px-5 py-3"
                  title="Suppressed: won't receive it"
                  description={Object.entries(estimate.excluded.bySuppressionReason)
                    .map(([k, n]) => `${fmt(n!)} ${suppressionInfo[k as keyof typeof suppressionInfo].label.toLowerCase()}`)
                    .join(" · ")}
                />
                <ul className="divide-y divide-line-subtle">
                  {estimate.suppressedSample.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-2">
                      <span className="truncate text-sm text-fg-muted line-through decoration-fg-subtle">{c.email}</span>
                      <ContactStatusBadge c={c} size="sm" />
                    </li>
                  ))}
                </ul>
              </Card>
            )}
            {estimate.excluded.noConsent > 0 && (
              <p className="flex items-start gap-2 text-sm text-fg-muted">
                <Info className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden />
                {fmt(estimate.excluded.noConsent)} active contact{estimate.excluded.noConsent > 1 ? "s have" : " has"} no recorded marketing consent and won&apos;t receive this campaign. Connecting a mailbox doesn&apos;t change that.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Step 3: provider and sender                                         */
/* ------------------------------------------------------------------ */

function CapacityLine({ a, need, capacity = true }: { a: SendingOption["accounts"][number]; need: number; capacity?: boolean }) {
  const c = a.capacity;
  const over = c.remainingToday !== null && need > c.remainingToday;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="truncate font-mono text-[12px] text-fg">{a.label}</span>
        <Badge size="sm" tone={a.status === "ready" ? "success" : a.status === "attention" ? "danger" : "neutral"} dot>
          {a.status === "ready" ? "Ready" : a.statusReason ?? "Unavailable"}
        </Badge>
      </div>
      {!capacity ? null : c.dailyLimit !== null ? (
        <>
          <ProgressBar size="sm" tone={over ? "danger" : "accent"} value={(Math.min(c.dailyLimit, c.sentToday + need) / c.dailyLimit) * 100} label="Today's capacity" />
          <p className={cn("text-[11px]", over ? "text-danger-fg" : "text-fg-subtle")}>
            {fmt(c.sentToday)} sent today + {fmt(need)} for this campaign, of {fmt(c.dailyLimit)}
          </p>
        </>
      ) : (
        <p className="text-[11px] text-fg-subtle">Sent today: {fmt(c.sentToday)}. No fixed daily limit is known.</p>
      )}
      {capacity && <p className="text-[11px] text-fg-subtle">{c.basis}</p>}
    </div>
  );
}

function SendingStep({ campaignId, d, set, flush, goTo }: { campaignId: string; d: Draft; set: (p: Partial<Draft>) => void; flush: () => Promise<boolean>; goTo: (i: number) => void }) {
  const { summary } = useOrg();
  const base = useBase();
  // The last answer, tagged with the inputs it was for: a different tag (or a retry) shows the skeleton again.
  const [res, setRes] = React.useState<{ sig: string; opts: SendingOption[] | null; need: number; err: string | null } | null>(null);
  const [tick, setTick] = React.useState(0);
  const sig = JSON.stringify([d.type, d.audience, tick, summary.id, campaignId]);
  const cur = res?.sig === sig ? res : null;
  const opts = cur?.opts ?? null;
  const need = cur?.need ?? 0;
  const err = cur?.err ?? null;
  React.useEffect(() => {
    let live = true;
    (async () => {
      await flush();
      try {
        const [o, est] = await Promise.all([api.campaigns.sendingOptions(summary.id, campaignId), api.campaigns.recipients(summary.id, d.audience)]);
        if (live) setRes({ sig, opts: o, need: est.eligible, err: null });
      } catch (e) {
        if (live) setRes({ sig, opts: null, need: 0, err: asApiError(e).message });
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  if (err)
    return (
      <Alert tone="danger" title="Couldn't load sending options" actions={<Button size="sm" variant="secondary" onClick={() => setTick((t) => t + 1)}>Retry</Button>}>
        {err}
      </Alert>
    );
  if (!opts) return <Skeleton className="h-96 w-full" />;
  const chosen = opts.find((o) => o.provider === d.provider);
  const chosenBroken = chosen && !chosen.eligible;
  const sender = chosen?.senders.find((s) => s.id === d.senderId);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="How it's sent"
          description={`${fmt(need)} eligible recipient${need === 1 ? "" : "s"} · ${typeInfo[d.type].label} campaign. Mailer sends only through the provider you choose here and never switches it.`}
          actions={<Button size="sm" variant="ghost" onClick={() => goTo(0)}>Change type</Button>}
        />
        {chosenBroken && (
          <Alert tone="danger" title={`${providerNames[d.provider!]} can't send this campaign`} className="mt-4">
            {chosen!.blockers.join(" ")}
            {chosen!.alternative && ` ${chosen!.alternative.reason}`}
          </Alert>
        )}
        <div role="radiogroup" aria-label="Sending provider" className="mt-4 grid gap-3 md:grid-cols-2">
          {opts.map((o) => {
            const selected = d.provider === o.provider;
            return (
              <div key={o.provider} className={cn("flex flex-col rounded-lg border p-4 transition-colors", selected ? "border-accent ring-1 ring-accent" : "border-line", !o.eligible && "bg-subtle/50")}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-disabled={!o.eligible}
                  onClick={() => o.eligible && set({ provider: o.provider, senderId: o.senders.find((s) => s.status === "ready")?.id ?? null })}
                  className={cn("flex items-start gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent", !o.eligible && "cursor-not-allowed")}
                >
                  <ProviderLogo provider={o.provider} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-fg">{providerNames[o.provider]}</span>
                      <Badge size="sm" tone={o.eligible ? "success" : "neutral"} dot>
                        {o.eligible ? "Eligible" : "Not eligible"}
                      </Badge>
                    </span>
                    <span className="mt-0.5 block text-xs text-fg-subtle">Sends from a {o.route.accountNoun}</span>
                  </span>
                  <span className={cn("mt-1 flex size-4 shrink-0 items-center justify-center rounded-full border", selected ? "border-accent bg-accent" : "border-line-strong")} aria-hidden>
                    {selected && <span className="size-1.5 rounded-full bg-white" />}
                  </span>
                </button>
                {o.blockers.length > 0 && (
                  <ul className="mt-3 space-y-1">
                    {o.blockers.map((b) => (
                      <li key={b} className="flex gap-1.5 text-xs text-danger-fg">
                        <XCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                        {b}
                      </li>
                    ))}
                  </ul>
                )}
                {o.alternative && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded-md bg-accent-soft/60 px-2.5 py-2 text-xs text-fg">
                    <span className="flex-1">{o.alternative.reason}</span>
                    {opts.find((x) => x.provider === o.alternative!.provider)?.eligible ? (
                      <Button size="xs" variant="secondary" onClick={() => { const alt = opts.find((x) => x.provider === o.alternative!.provider)!; set({ provider: alt.provider, senderId: alt.senders.find((s) => s.status === "ready")?.id ?? null }); }}>
                        Use {providerNames[o.alternative.provider]}
                      </Button>
                    ) : (
                      <Link href={opts.find((x) => x.provider === o.alternative!.provider)?.route.kind === "domain" ? `${base}/domains` : `${base}/integrations/${o.alternative.provider}`} className="font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
                        Set up {providerNames[o.alternative.provider]}
                      </Link>
                    )}
                  </div>
                )}
                <div className="mt-3 space-y-3 border-t border-line-subtle pt-3">
                  {o.accounts.length ? o.accounts.map((a) => <CapacityLine key={a.id} a={a} need={need} capacity={a.status === "ready" && (o.route.capacityScope === "per_account" || a.id === o.accounts.find((x) => x.status === "ready")?.id)} />) : <p className="text-xs text-fg-subtle">No {o.route.accountNoun} yet.</p>}
                </div>
                <details className="mt-3 text-xs text-fg-muted">
                  <summary className="cursor-pointer select-none font-medium text-fg-muted hover:text-fg">Restrictions</summary>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4">
                    {o.restrictions.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </details>
              </div>
            );
          })}
        </div>
      </Card>

      {d.provider && chosen && (
        <Card>
          <CardHeader title="Sender identity" description={`Who it's from. Only ${providerNames[d.provider]} identities are shown.`} actions={<Link href={`${base}/senders`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Manage</Link>} />
          {chosen.senders.length ? (
            <div className="mt-4 max-w-xl space-y-4">
              <Field label="From" required>
                {(p) => (
                  <Select
                    {...p}
                    value={d.senderId ?? undefined}
                    onValueChange={(v) => set({ senderId: v })}
                    placeholder="Choose a sender identity"
                    options={chosen.senders.map((s) => ({ value: s.id, label: `${s.fromName} <${s.fromEmail}>`, description: s.status === "ready" ? (s.source.kind === "domain" ? `Verified domain ${s.source.domain}` : `Connected mailbox`) : senderStatusInfo[s.status].label, disabled: s.status !== "ready" }))}
                  />
                )}
              </Field>
              {sender && (
                <ul className="space-y-1.5 text-sm">
                  <li className="flex items-center gap-2 text-fg">
                    <CheckCircle2 className="size-4 text-success" aria-hidden />
                    {sender.source.kind === "domain" ? `${sender.source.domain} is verified in Amazon SES` : `${sender.fromEmail} is connected and Mailer can send as it`}
                  </li>
                  <li className="flex items-center gap-2 text-fg">
                    <CheckCircle2 className="size-4 text-success" aria-hidden />
                    Replies go to {sender.replyTo ?? sender.fromEmail}
                  </li>
                </ul>
              )}
            </div>
          ) : (
            <p className="mt-3 text-sm text-fg-muted">
              No sender identities for {providerNames[d.provider]}.{" "}
              <Link href={`${base}/senders`} className="text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
                Add one
              </Link>
              .
            </p>
          )}
        </Card>
      )}
      <p className="flex items-start gap-2 text-sm text-fg-muted">
        <ShieldCheck className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden />
        A connected mailbox decides how mail is sent, not who you may email. Every campaign goes only to contacts with recorded consent.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Step 4: content                                                     */
/* ------------------------------------------------------------------ */

function ContentStep({ d, set, errors }: { d: Draft; set: (p: Partial<Draft>) => void; errors: Record<string, string> }) {
  const { summary } = useOrg();
  const sendersR = useLoad(() => api.senders.list(summary.id), [summary.id]);
  const templates = useLoad(() => api.templates.list(summary.id), [summary.id]);
  const sender = sendersR.data?.find((s) => s.id === d.senderId);
  const setContent = (p: Partial<Draft["content"]>) => set({ content: { ...d.content, ...p } });
  const [picking, setPicking] = React.useState(false);
  return (
    <div className="space-y-5">
      <Card>
        <div className="grid gap-4 lg:grid-cols-2">
          <Field label="Subject" required error={errors.subject} hint={`${d.content.subject.length} characters. Merge tags work, e.g. {{first_name | default: "there"}}.`}>
            {(p) => <Input {...p} value={d.content.subject} onChange={(e) => setContent({ subject: e.target.value })} maxLength={200} placeholder="What's new this month" />}
          </Field>
          <Field label="Preview text" optional hint="Shown after the subject in most inboxes. Aim for 40–90 characters.">
            {(p) => <Input {...p} value={d.content.previewText} onChange={(e) => setContent({ previewText: e.target.value })} maxLength={200} />}
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line-subtle pt-4">
          <span className="text-sm text-fg-muted">
            {d.content.templateId ? `Started from “${templates.data?.find((t) => t.id === d.content.templateId)?.name ?? "a template"}”. Your copy is independent.` : "Start from a template, or write the HTML below."}
          </span>
          <Button size="sm" variant="secondary" onClick={() => setPicking(true)}>
            Choose a template
          </Button>
        </div>
      </Card>
      <EmailEditor
        html={d.content.html}
        onChange={(html) => setContent({ html })}
        subject={d.content.subject}
        previewText={d.content.previewText}
        fromName={sender?.fromName ?? ""}
        fromEmail={sender?.fromEmail ?? ""}
        provider={d.provider}
        onTemplate={(t) => setContent({ html: t.html, templateId: t.id, subject: d.content.subject || t.subject, previewText: d.content.previewText || t.previewText })}
      />
      <Modal open={picking} onOpenChange={setPicking} size="xl" title="Choose a template" description={d.content.html.trim() ? "The template replaces the current HTML. Subject and preview text are kept if you've written them." : undefined}>
        {!templates.data ? (
          <Skeleton className="h-64" />
        ) : (
          <ul className="grid max-h-[60vh] gap-3 overflow-y-auto sm:grid-cols-2 lg:grid-cols-3">
            {templates.data.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => {
                    setContent({ html: t.html, templateId: t.id, subject: d.content.subject || t.subject, previewText: d.content.previewText || t.previewText });
                    setPicking(false);
                  }}
                  className="block w-full overflow-hidden rounded-lg border border-line text-left transition-colors hover:border-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <Thumb html={t.html} className="h-36 w-full" />
                  <span className="block border-t border-line-subtle px-3 py-2">
                    <span className="block truncate text-sm font-medium text-fg">{t.name}</span>
                    <span className="text-xs text-fg-subtle">
                      {categoryInfo[t.category].label}
                      {t.starter && " · Starter"}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Step 5: review                                                      */
/* ------------------------------------------------------------------ */

const checkIcon = { pass: CheckCircle2, warn: AlertTriangle, fail: XCircle, info: Info };
const checkTone = { pass: "text-success", warn: "text-warning", fail: "text-danger", info: "text-fg-subtle" };
const groupLabel = { content: "Content", recipients: "Recipients", sending: "Provider and sender", compliance: "Compliance" };

function ReviewStep({
  campaignId,
  d,
  flush,
  report,
  setReport,
  goTo,
  estimate,
}: {
  campaignId: string;
  d: Draft;
  flush: () => Promise<boolean>;
  report: PreflightReport | null;
  setReport: (r: PreflightReport | null) => void;
  goTo: (i: number) => void;
  estimate: RecipientEstimate | null;
}) {
  const { summary } = useOrg();
  const data = useEditorData();
  const sendersR = useLoad(() => api.senders.list(summary.id), [summary.id]);
  const [err, setErr] = React.useState<string | null>(null);
  const [running, setRunning] = React.useState(!report); // the first check starts on mount
  const [sample, setSample] = React.useState<RecipientEstimate | null>(estimate);
  const check = React.useCallback(
    () =>
      flush()
        .then(() => Promise.all([api.campaigns.preflight(summary.id, campaignId), api.campaigns.recipients(summary.id, d.audience)]))
        .then(([r, est]) => {
          setReport(r);
          setSample(est);
        })
        .catch((e) => setErr(asApiError(e).message))
        .finally(() => setRunning(false)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [summary.id, campaignId],
  );
  const run = () => {
    setRunning(true);
    setErr(null);
    void check();
  };
  React.useEffect(() => {
    if (!report) void check();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const sender = sendersR.data?.find((s) => s.id === d.senderId);
  const stepFor = { content: 3, recipients: 1, sending: 2, compliance: 3 } as const;
  const fails = report?.checks.filter((c) => c.status === "fail").length ?? 0;
  const warns = report?.checks.filter((c) => c.status === "warn").length ?? 0;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="space-y-4">
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-sm font-medium text-fg-muted">Pre-send checks</p>
              {report ? (
                <p className={cn("mt-1 text-lg font-semibold", fails ? "text-danger-fg" : "text-fg")} aria-live="polite">
                  {fails ? `${fails} to fix` : "Ready to send"}
                  {warns > 0 && <span className="ml-2 text-sm font-normal text-warning-fg">{warns} to check</span>}
                </p>
              ) : (
                <p className="mt-1 flex items-center gap-2 text-sm text-fg-muted">
                  <Spinner size={14} label="Checking" /> Running checks…
                </p>
              )}
              {report && <p className="text-xs text-fg-subtle">Checked {formatDateTime(report.checkedAt)}</p>}
            </div>
            <Button size="sm" variant="secondary" leadingIcon={<RefreshCw />} onClick={run} loading={running}>
              Run again
            </Button>
          </div>
          {err && <Alert tone="danger" title="Checks couldn't run" className="mt-3">{err}</Alert>}
        </Card>
        {report &&
          (["recipients", "sending", "content", "compliance"] as const).map((g) => (
            <Card key={g} padding="none">
              <div className="flex items-center justify-between border-b border-line-subtle px-5 py-3">
                <h3 className="text-sm font-semibold text-fg">{groupLabel[g]}</h3>
                <Button size="xs" variant="ghost" onClick={() => goTo(stepFor[g])}>
                  Edit
                </Button>
              </div>
              <ul className="divide-y divide-line-subtle">
                {report.checks
                  .filter((c) => c.group === g)
                  .map((c) => {
                    const Icon = checkIcon[c.status];
                    return (
                      <li key={c.id} className="flex gap-3 px-5 py-2.5">
                        <Icon className={cn("mt-0.5 size-4 shrink-0", checkTone[c.status])} aria-label={c.status === "pass" ? "Passed" : c.status === "fail" ? "Failed" : c.status === "warn" ? "Warning" : "Note"} />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-fg">{c.label}</p>
                          <p className="break-words text-xs text-fg-muted">{c.detail}</p>
                        </div>
                      </li>
                    );
                  })}
              </ul>
            </Card>
          ))}
      </div>
      <div className="space-y-3 xl:sticky xl:top-20 xl:self-start">
        <Card padding="sm">
          <Facts
            cols={2}
            items={[
              ["From", sender ? `${sender.fromName} <${sender.fromEmail}>` : "—"],
              ["Through", d.provider ? providerNames[d.provider] : "—"],
              ["Recipients", sample ? fmt(sample.eligible) : "—"],
              ["Subject", d.content.subject || "—"],
            ]}
          />
        </Card>
        {data.data && (
          <EmailPreviewPane
            html={d.content.html}
            subject={d.content.subject}
            previewText={d.content.previewText}
            fromName={sender?.fromName ?? ""}
            fromEmail={sender?.fromEmail ?? ""}
            provider={d.provider}
            fields={data.data.fields}
            contacts={sample?.sample.length ? sample.sample : data.data.contacts}
            frameHeight={520}
          />
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Step 6: test                                                        */
/* ------------------------------------------------------------------ */

function TestStep({ campaignId, d }: { campaignId: string; d: Draft }) {
  const { summary, can } = useOrg();
  const allowed = useLoad(() => api.campaigns.testRecipients(summary.id), [summary.id]);
  const [list, setList] = React.useState<string[]>([]);
  const [input, setInput] = React.useState("");
  const [inputErr, setInputErr] = React.useState<string>();
  const [sending, setSending] = React.useState(false);
  const [err, setErr] = React.useState<ApiError | null>(null);
  const [test, setTest] = React.useState<TestSend | null>(null);
  useOnChange([allowed.data], () => {
    if (allowed.data && !list.length && allowed.data[0]) setList([allowed.data[0].email]);
  });
  React.useEffect(() => {
    if (!test || test.status !== "queued") return;
    const t = setTimeout(() => api.campaigns.getTest(summary.id, campaignId, test.id).then(setTest, () => undefined), 1500);
    return () => clearTimeout(t);
  }, [test, summary.id, campaignId]);

  const add = () => {
    const e = input.trim().toLowerCase();
    if (!isEmail(e)) return setInputErr("Enter a valid email address.");
    if (!allowed.data?.some((a) => a.email.toLowerCase() === e)) return setInputErr("Tests go only to your team members and verified test addresses, so they can't be used to email anyone else.");
    if (list.includes(e)) return setInputErr("Already added.");
    if (list.length >= 5) return setInputErr("Up to 5 test recipients at a time.");
    setList([...list, e]);
    setInput("");
    setInputErr(undefined);
  };
  const send = async () => {
    setSending(true);
    setErr(null);
    setTest(null);
    try {
      setTest(await api.campaigns.sendTest(summary.id, campaignId, list));
    } catch (e) {
      setErr(asApiError(e));
    } finally {
      setSending(false);
    }
  };
  return (
    <Card>
      <CardHeader title="Send a test" description={`Sent through ${d.provider ? providerNames[d.provider] : "the chosen provider"} from the campaign's sender, exactly as recipients will get it, with [TEST] added to the subject. Optional, but recommended.`} />
      <div className="mt-5 max-w-xl space-y-4">
        <Field label="Add a test recipient" error={inputErr} hint="Team members and test addresses verified by the Mailer API.">
          {(p) => (
            <div className="flex gap-2">
              <Input {...p} type="email" value={input} onChange={(e) => { setInput(e.target.value); setInputErr(undefined); }} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())} list="test-recipients" placeholder="name@yourcompany.com" />
              <datalist id="test-recipients">{allowed.data?.map((a: TestRecipient) => <option key={a.email} value={a.email} />)}</datalist>
              <Button variant="secondary" onClick={add}>
                Add
              </Button>
            </div>
          )}
        </Field>
        <ul className="flex flex-wrap gap-2" aria-label="Test recipients">
          {list.map((e) => (
            <li key={e} className="inline-flex items-center gap-1 rounded-full border border-line bg-subtle py-0.5 pl-3 pr-1 text-sm">
              {e}
              <button type="button" aria-label={`Remove ${e}`} onClick={() => setList(list.filter((x) => x !== e))} className="rounded-full p-1 text-fg-subtle hover:bg-hover hover:text-fg">
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
        <Button leadingIcon={<Send />} onClick={send} loading={sending} disabled={!list.length || !can("edit")}>
          Send test to {list.length || "…"} recipient{list.length === 1 ? "" : "s"}
        </Button>
        {err && (err.code === "demo_unavailable" ? <Alert tone="warning" title="Needs the Mailer API">{err.message}</Alert> : <Alert tone="danger" title="The test wasn't sent">{err.message}</Alert>)}
        {test && (
          <Alert tone={test.status === "failed" ? "danger" : test.status === "sent" ? "success" : "info"} title={test.status === "queued" ? "Test queued, waiting for the provider…" : test.status === "sent" ? `Accepted by ${d.provider ? providerNames[d.provider] : "the provider"}` : "The provider rejected the test"}>
            {test.status === "sent" ? `Message id ${test.providerMessageId}. Check ${test.recipients.join(", ")}; delivery can take a minute.` : test.status === "failed" ? test.error : "The result appears here once the provider responds."}
          </Alert>
        )}
        <p className="text-xs text-fg-subtle">Mailer shows a result only after the provider confirms it. A test doesn&apos;t count against your plan.</p>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Step 7: schedule or send                                            */
/* ------------------------------------------------------------------ */

function localParts(date: Date, tz: string) {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour === "24" ? "00" : p.hour}:${p.minute}` };
}

/** Converts a wall-clock date and time in `tz` to a UTC ISO string. */
function zonedToIso(date: string, time: string, tz: string) {
  const guess = new Date(`${date}T${time}:00Z`);
  const shown = localParts(guess, tz);
  const diff = Date.parse(`${shown.date}T${shown.time}:00Z`) - guess.getTime();
  return new Date(guess.getTime() - diff).toISOString();
}

/** The date 24 hours from now in `tz`, as the default for a scheduled send. */
const tomorrowIn = (tz: string) => localParts(new Date(Date.now() + 24 * 3600e3), tz).date;
const isSoonerThan = (iso: string, minutes: number) => Date.parse(iso) < Date.now() + minutes * 60e3;

function SendStep({ campaign, d, flush, rev, goTo, onLaunched }: { campaign: Campaign; d: Draft; flush: () => Promise<boolean>; rev: React.MutableRefObject<number>; goTo: (i: number) => void; onLaunched: (c: Campaign) => void }) {
  const { summary, detail, can } = useOrg();
  const tz0 = detail?.settings.timezone || "Asia/Kolkata";
  const [mode, setMode] = React.useState<"now" | "schedule">("schedule");
  const [date, setDate] = React.useState(() => tomorrowIn(tz0));
  const [time, setTime] = React.useState("10:00");
  const [tz, setTz] = React.useState(tz0);
  const [consent, setConsent] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [confirming, setConfirming] = React.useState(false);
  const [err, setErr] = React.useState<ApiError | null>(null);
  const [ctx, setCtx] = React.useState<{ report: PreflightReport; opts: SendingOption[]; est: RecipientEstimate; usage: { used: number; limit: number } } | null>(null);
  const [loadErr, setLoadErr] = React.useState<string | null>(null);
  React.useEffect(() => {
    let live = true;
    (async () => {
      try {
        await flush();
        const [report, opts, est, ov] = await Promise.all([api.campaigns.preflight(summary.id, campaign.id), api.campaigns.sendingOptions(summary.id, campaign.id), api.campaigns.recipients(summary.id, d.audience), api.workspace.overview(summary.id, "30d")]);
        if (live) setCtx({ report, opts, est, usage: { used: ov.usage.used, limit: ov.usage.limit } });
      } catch (e) {
        if (live) setLoadErr(asApiError(e).message);
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary.id, campaign.id]);

  if (loadErr) return <Alert tone="danger" title="Couldn't prepare the send">{loadErr}</Alert>;
  if (!ctx) return <Skeleton className="h-96 w-full" />;
  const opt = ctx.opts.find((o) => o.provider === d.provider);
  const sender = opt?.senders.find((s) => s.id === d.senderId);
  const n = ctx.est.eligible;
  const accountId = sender ? (sender.source.kind === "domain" ? sender.source.domainId : sender.source.connectionId) : null;
  const acct = opt?.accounts.find((a) => a.id === accountId);
  const sendAt = mode === "schedule" && date && time ? zonedToIso(date, time, tz) : null;

  const check = () => {
    const fe: Record<string, string> = {};
    if (mode === "schedule") {
      if (!date || !time) fe.schedule = "Choose a date and time.";
      else if (isSoonerThan(sendAt!, 5)) fe.schedule = "Choose a time at least 5 minutes from now.";
    }
    if (!consent) fe.consent = "Confirm the recipients agreed to receive this email.";
    setErrors(fe);
    return !Object.keys(fe).length;
  };
  const launch = async () => {
    setErr(null);
    await flush();
    try {
      const c = await api.campaigns.launch(summary.id, campaign.id, { mode, schedule: mode === "schedule" ? { sendAt: sendAt!, timezone: tz } : undefined, consentConfirmed: true, revision: rev.current });
      onLaunched(c);
    } catch (e) {
      // Close the confirmation and explain in the page; the draft is unchanged.
      const f = fieldErrors(e);
      if (f.schedule) setErrors({ schedule: f.schedule });
      setErr(asApiError(e));
    }
  };

  if (!ctx.report.ready)
    return (
      <Alert tone="danger" title="This campaign can't be sent yet" actions={<Button size="sm" variant="secondary" onClick={() => goTo(4)}>Go to review</Button>}>
        {ctx.report.checks
          .filter((c) => c.status === "fail")
          .map((c) => `${c.label}: ${c.detail}`)
          .join(" · ")}
      </Alert>
    );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <Card>
        <CardHeader title="When to send" />
        <div className="mt-4 space-y-5">
          <RadioGroup
            variant="card"
            value={mode}
            onValueChange={(v) => setMode(v as "now" | "schedule")}
            options={[
              { value: "schedule", label: "Schedule", description: "Pick a date, time and timezone." },
              { value: "now", label: "Send now", description: "Starts within a minute of confirming." },
            ]}
          />
          {mode === "schedule" && (
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Date" error={errors.schedule}>
                {(p) => <Input {...p} type="date" value={date} min={localParts(new Date(), tz).date} onChange={(e) => setDate(e.target.value)} />}
              </Field>
              <Field label="Time">{(p) => <Input {...p} type="time" value={time} onChange={(e) => setTime(e.target.value)} />}</Field>
              <Field label="Timezone">{(p) => <Select {...p} value={tz} onValueChange={setTz} options={[...new Set([tz0, ...tzOptions])].map((z) => ({ value: z, label: z === tz0 ? `${z} (organization)` : z }))} />}</Field>
              {sendAt && <p className="text-xs text-fg-subtle sm:col-span-3">That&apos;s {new Date(sendAt).toLocaleString("en-IN", { timeZone: tz0, dateStyle: "full", timeStyle: "short" })} in {tz0}.</p>}
            </div>
          )}
          <div className="space-y-2 border-t border-line-subtle pt-4">
            <Checkbox checked={consent} onCheckedChange={(c) => setConsent(c === true)} invalid={!!errors.consent} label={`I confirm the ${fmt(n)} recipients agreed to receive email like this from ${detail?.profile.name ?? summary.name}.`} />
            {errors.consent && <p className="text-sm text-danger-fg">{errors.consent}</p>}
          </div>
          {err && (err.code === "demo_unavailable" ? <Alert tone="warning" title="Needs the Mailer API">{err.message}</Alert> : err.code === "conflict" ? <Alert tone="warning" title="The campaign changed" actions={<Button size="sm" variant="secondary" onClick={() => goTo(4)}>Review again</Button>}>{err.message}</Alert> : <Alert tone="danger" title="Not sent">{err.message}</Alert>)}
          <Button size="lg" leadingIcon={mode === "now" ? <Send /> : <CalendarClock />} disabled={!can("edit")} onClick={() => check() && setConfirming(true)}>
            {mode === "now" ? `Send to ${fmt(n)} now` : "Schedule campaign"}
          </Button>
        </div>
      </Card>
      <div className="space-y-4">
        <Card>
          <CardHeader title="Summary" />
          <Facts
            className="mt-4"
            cols={2}
            items={[
              ["Provider", d.provider ? providerNames[d.provider] : "—"],
              [opt ? opt.route.accountNoun[0]!.toUpperCase() + opt.route.accountNoun.slice(1) : "Account", acct?.label ?? "—"],
              ["From", sender ? `${sender.fromName} <${sender.fromEmail}>` : "—"],
              ["Recipients", `${fmt(n)} eligible`],
              ["Excluded", `${fmt(ctx.est.excluded.suppressed)} suppressed · ${fmt(ctx.est.excluded.noConsent)} no consent`],
              ["Subject", d.content.subject],
            ]}
          />
        </Card>
        <Card>
          <CardHeader title="Usage estimate" />
          <div className="mt-4 space-y-4 text-sm">
            {(
              <div>
                <ProgressBar size="sm" value={(Math.min(ctx.usage.limit, ctx.usage.used + n) / ctx.usage.limit) * 100} label="Plan usage after this campaign" />
                <p className="mt-1.5 text-xs text-fg-muted">
                  {fmt(ctx.usage.used)} used this month + {fmt(n)} = {fmt(ctx.usage.used + n)} of {fmt(ctx.usage.limit)} on your plan
                </p>
              </div>
            )}
            {opt?.route.limitNote && <p className="text-xs text-fg-muted">{opt.route.limitNote}</p>}
            {acct && <CapacityLine a={acct} need={n} />}
          </div>
        </Card>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={mode === "now" ? `Send “${d.name}” now?` : `Schedule “${d.name}”?`}
        confirmLabel={mode === "now" ? "Send now" : "Schedule"}
        description={
          <div className="space-y-2">
            <p>
              {fmt(n)} recipients · through {d.provider ? providerNames[d.provider] : ""} from {sender?.fromEmail}.
            </p>
            {mode === "schedule" && sendAt && (
              <p>
                {new Date(sendAt).toLocaleString("en-IN", { timeZone: tz, dateStyle: "full", timeStyle: "short" })} ({tz})
              </p>
            )}
            <p>Mailer re-checks consent, suppressions and the provider just before sending. Messages that have been sent can&apos;t be recalled.</p>
          </div>
        }
        onConfirm={launch}
      />
    </div>
  );
}

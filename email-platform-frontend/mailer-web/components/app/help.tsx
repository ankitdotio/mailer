"use client";

/** Notification centre, and help: guides, FAQs, contact support and support tickets. */
import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, BookOpen, CheckCheck, ChevronDown, LifeBuoy, MessageSquare, ShieldCheck, Ticket } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  DataTable,
  EmptyState,
  Field,
  Input,
  Pagination,
  Select,
  Skeleton,
  Switch,
  Textarea,
  cn,
  useToast,
  type Column,
} from "@mailer/ui";
import { api, type ApiError, type NotificationCategory, type SupportTicket, type SupportTicketInput } from "@/lib/api";
import { useOrg } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { PageTitle } from "./shell";
import { NOTIFICATIONS_CHANGED } from "./notifications";
import { BackLink, ErrorNotice, Loader, SubNav, asApiError, fieldErrors, useBase, usePathSegment } from "./kit";

/** API timestamps are ISO; older notification feeds send display text, which is shown as is. */
const fmtAt = (d: string) => (Number.isNaN(Date.parse(d)) ? d : fmtWhen(d));
const fmtWhen = (d: string) => new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

/* ================================================================== */
/* Notification centre                                                 */
/* ================================================================== */

export const categoryLabel: Record<NotificationCategory, string> = {
  quota: "Quota",
  payment: "Payments",
  campaign: "Campaigns",
  provider: "Provider connections",
  domain: "Domain verification",
  deliverability: "Deliverability",
  account_review: "Account review",
  team: "Team",
};
const kindTone = { info: "info", success: "success", warning: "warning", danger: "danger" } as const;

export function NotificationsPage() {
  const { summary } = useOrg();
  const base = useBase();
  const { toast } = useToast();
  const [category, setCategory] = React.useState<NotificationCategory | "all">("all");
  const [unreadOnly, setUnreadOnly] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [tick, setTick] = React.useState(0);
  const pageSize = 20;
  const r = useLoad(() => api.workspace.notificationCentre(summary.id, { category: category === "all" ? undefined : category, unreadOnly, page, pageSize }), [summary.id, category, unreadOnly, page, tick]);
  useOnChange([category, unreadOnly], () => setPage(1));
  const markRead = async (id: string) => {
    try {
      await api.workspace.markNotificationsRead(summary.id, [id]);
      setTick((t) => t + 1);
      window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
    } catch {
      /* opening the link still works; the read state catches up on the next load */
    }
  };
  return (
    <>
      <PageTitle
        title="Notifications"
        description="Alerts for this organization. Choose which ones you also get by email in Personal settings."
        actions={
          <Button variant="secondary" leadingIcon={<CheckCheck />} disabled={!r.data?.unread} onClick={async () => {
            try {
              await api.workspace.markAllNotificationsRead(summary.id);
              toast({ tone: "success", title: "All marked as read" });
              setTick((t) => t + 1);
              window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED));
            } catch (e) {
              toast({ tone: "danger", title: "Couldn't mark as read", description: asApiError(e).message });
            }
          }}>Mark all as read</Button>
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-4">
        <div className="w-56">
          <Select aria-label="Category" value={category} onValueChange={(v) => setCategory(v as NotificationCategory | "all")}
            options={[{ value: "all", label: "All categories" }, ...(Object.keys(categoryLabel) as NotificationCategory[]).map((c) => ({ value: c, label: `${categoryLabel[c]}${r.data?.counts[c] ? ` (${r.data.counts[c]})` : ""}` }))]} />
        </div>
        <Switch label="Unread only" checked={unreadOnly} onCheckedChange={setUnreadOnly} />
        {r.data && <span className="text-sm text-fg-muted">{r.data.unread} unread</span>}
      </div>
      <Loader r={r} what="notifications" skeleton={<Skeleton className="h-96" />}>
        {(p) =>
          p.items.length === 0 ? (
            <Card><EmptyState icon={<Bell />} title={unreadOnly || category !== "all" ? "Nothing matches these filters" : "No notifications"} description="Alerts about quota, payments, campaigns, connections, domains and deliverability appear here." /></Card>
          ) : (
            <Card padding="none">
              <ul className="divide-y divide-line-subtle">
                {p.items.map((n) => (
                  <li key={n.id} className={cn("flex gap-3 px-5 py-4", !n.read && "bg-accent/5")}>
                    <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-accent")} {...(n.read ? { "aria-hidden": true } : { role: "img", "aria-label": "Unread" })} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className={cn("text-sm text-fg", !n.read && "font-medium")}>{n.title}</p>
                        <Badge size="sm" tone={kindTone[n.kind]}>{categoryLabel[n.category]}</Badge>
                      </div>
                      <p className="mt-0.5 text-sm text-fg-muted">{n.body}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-fg-subtle">
                        <span>{fmtAt(n.at)}</span>
                        {n.href && <Link href={n.href.startsWith("/") && !n.href.startsWith("/app") ? `${base}${n.href}` : n.href} onClick={() => !n.read && markRead(n.id)} className="font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Open</Link>}
                        {!n.read && <button type="button" onClick={() => markRead(n.id)} className="hover:text-fg">Mark as read</button>}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              {p.total > pageSize && <div className="border-t border-line-subtle p-3"><Pagination page={page} pageSize={pageSize} totalItems={p.total} pageCount={Math.ceil(p.total / pageSize)} onPageChange={setPage} /></div>}
            </Card>
          )
        }
      </Loader>
    </>
  );
}

/* ================================================================== */
/* Help                                                                */
/* ================================================================== */

function HelpNav({ active }: { active: "help" | "tickets" }) {
  const base = useBase();
  return <SubNav items={[{ href: `${base}/help`, label: "Help and contact", active: active === "help" }, { href: `${base}/help/tickets`, label: "Your tickets", active: active === "tickets" }]} />;
}

const FAQS: { q: string; a: string }[] = [
  { q: "Why does a domain stay pending?", a: "Amazon SES verifies a domain only after it finds the DKIM records in public DNS. DNS changes can take up to 72 hours. Mailer re-checks automatically and only marks the domain verified when SES confirms it." },
  { q: "Does connecting Gmail or Outlook let me email my whole contact list?", a: "No. A connected mailbox is only a way to send. Marketing still goes only to contacts with recorded consent who aren't unsubscribed or suppressed, and each mailbox provider applies its own daily limit." },
  { q: "Why are provider limits shown separately from my plan?", a: "Your plan sets how many emails Mailer sends for you each month. Gmail, Microsoft, Zoho and Amazon SES each enforce their own limits on their own accounts. They don't add up to one number, and buying credits doesn't raise them." },
  { q: "What happens when I reach my monthly email limit?", a: "Mailer uses your credits, if you have any, then stops sending until the month resets or you upgrade. Queued campaigns wait; nothing is dropped." },
  { q: "My payment failed. Was I charged?", a: "A failed payment doesn't change your plan. If money left your account but Razorpay reported a failure, it's normally refunded by your bank within 5–7 working days. Pending UPI payments confirm within minutes; don't pay twice." },
  { q: "Who can change roles or billing?", a: "Owners can do everything. Admins manage the team (except Owners) and settings. Editors send campaigns; Viewers only read. Mailer's API checks the role on every request." },
  { q: "How do I get a GST invoice?", a: "Add your GSTIN in Organization settings before paying. Every successful payment produces an invoice under Plan and billing → Invoices and payments." },
];

export function HelpPage() {
  const { summary } = useOrg();
  const base = useBase();
  const { toast } = useToast();
  const router = useRouter();
  const [v, setV] = React.useState<SupportTicketInput>({ topic: "sending", subject: "", message: "" });
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<ApiError | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [open, setOpen] = React.useState<number | null>(0);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const x: Record<string, string> = {};
    if (v.subject.trim().length < 4) x.subject = "Add a short subject.";
    if (v.message.trim().length < 20) x.message = "Describe the problem in a little more detail (at least 20 characters).";
    setErrs(x);
    if (Object.keys(x).length) return;
    setBusy(true);
    setError(null);
    try {
      const t = await api.workspace.createTicket(summary.id, { ...v, subject: v.subject.trim(), message: v.message.trim() });
      toast({ tone: "success", title: "Ticket sent", description: `Reference ${t.id}. We reply by email and here.` });
      router.push(`${base}/help/tickets/${t.id}`);
    } catch (e2) {
      setErrs(fieldErrors(e2));
      setError(asApiError(e2));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <PageTitle title="Help and support" description="Guides, answers to common questions, and a direct line to our team." />
      <HelpNav active="help" />
      <div className="mb-8 grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-3">
        {[
          { href: `/docs`, icon: BookOpen, title: "Documentation", body: "Quickstart, sending routes, API and webhooks." },
          { href: `/resources#authentication`, icon: ShieldCheck, title: "Email authentication", body: "SPF, DKIM and DMARC explained." },
          { href: `${base}/deliverability`, icon: LifeBuoy, title: "Deliverability Centre", body: "Bounces, complaints and suppression for this organization." },
        ].map((c) => (
          <Link key={c.title} href={c.href} className="rounded-xl border border-line bg-surface p-5 shadow-xs hover:border-line-strong">
            <c.icon className="size-5 text-accent" aria-hidden />
            <p className="mt-3 font-medium text-fg">{c.title}</p>
            <p className="mt-1 text-sm text-fg-muted">{c.body}</p>
          </Link>
        ))}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card padding="none">
          <div className="p-5 pb-3"><h2 className="text-base font-semibold text-fg">Frequently asked questions</h2></div>
          <ul className="divide-y divide-line-subtle border-t border-line-subtle">
            {FAQS.map((f, i) => (
              <li key={f.q}>
                <button type="button" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)} className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-sm font-medium text-fg hover:bg-hover">
                  {f.q}
                  <ChevronDown className={cn("size-4 shrink-0 text-fg-subtle transition-transform", open === i && "rotate-180")} aria-hidden />
                </button>
                {open === i && <p className="px-5 pb-4 text-sm text-fg-muted">{f.a}</p>}
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Contact support" description={`Sent from ${summary.name}. We reply by email, usually within one working day.`} />
          <form onSubmit={submit} className="mt-4 space-y-4" noValidate>
            <ErrorNotice error={error} onClose={() => setError(null)} />
            <Field label="Topic">
              {(p) => (
                <Select {...p} value={v.topic} onValueChange={(t) => setV({ ...v, topic: t as SupportTicketInput["topic"] })}
                  options={[{ value: "sending", label: "Sending and campaigns" }, { value: "domains", label: "Domains and DNS" }, { value: "billing", label: "Billing and payments" }, { value: "account", label: "Account and access" }, { value: "other", label: "Something else" }]} />
              )}
            </Field>
            <Field label="Subject" error={errs.subject} required>
              {(p) => <Input {...p} value={v.subject} maxLength={120} onChange={(e) => { setV({ ...v, subject: e.target.value }); setErrs({}); }} />}
            </Field>
            <Field label="Message" error={errs.message} hint="Include campaign names, message IDs or the time something failed. Never include passwords." required>
              {(p) => <Textarea {...p} rows={6} value={v.message} onChange={(e) => { setV({ ...v, message: e.target.value }); setErrs({}); }} />}
            </Field>
            <Button type="submit" loading={busy} leadingIcon={<MessageSquare />}>Send to support</Button>
          </form>
        </Card>
      </div>
      <p className="mt-6 flex items-center gap-2 text-sm text-fg-subtle"><LifeBuoy className="size-4" aria-hidden />Received spam sent through Mailer? Report it to abuse@mailer.example.</p>
    </>
  );
}

const ticketStatus: Record<SupportTicket["status"], [string, "info" | "warning" | "neutral"]> = {
  open: ["Waiting for support", "info"],
  awaiting_you: ["Waiting for you", "warning"],
  closed: ["Closed", "neutral"],
};

export function TicketsPage() {
  const { summary } = useOrg();
  const base = useBase();
  const router = useRouter();
  const r = useLoad(() => api.support.tickets(summary.id), [summary.id]);
  const cols: Column<SupportTicket>[] = [
    { id: "s", header: "Subject", cell: (t) => <div className="min-w-0"><p className="truncate text-sm font-medium text-fg">{t.subject}</p><p className="font-mono text-xs text-fg-muted">{t.id}</p></div> },
    { id: "st", header: "Status", cell: (t) => <Badge size="sm" tone={ticketStatus[t.status][1]}>{ticketStatus[t.status][0]}</Badge> },
    { id: "b", header: "Opened by", cell: (t) => <span className="text-xs text-fg-muted">{t.createdBy}</span>, hideBelow: "lg" },
    { id: "u", header: "Updated", cell: (t) => <span className="whitespace-nowrap text-xs text-fg-muted">{fmtWhen(t.updatedAt)}</span>, hideBelow: "md" },
  ];
  return (
    <>
      <PageTitle title="Help and support" description="Support tickets for this organization." />
      <HelpNav active="tickets" />
      <Loader r={r} what="tickets" skeleton={<Skeleton className="h-48" />}>
        {(list) => (
          <Card padding="none">
            <DataTable columns={cols} rows={list} rowId={(t) => t.id} density="compact" onRowClick={(t) => router.push(`${base}/help/tickets/${t.id}`)} caption="Support tickets"
              empty={<EmptyState compact icon={<Ticket />} title="No tickets" description="Contact support from Help and contact." action={<Link href={`${base}/help`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Contact support</Link>} />} />
          </Card>
        )}
      </Loader>
    </>
  );
}

export function TicketPage() {
  const { summary } = useOrg();
  const base = useBase();
  const { toast } = useToast();
  const id = usePathSegment(4);
  const [tick, setTick] = React.useState(0);
  const r = useLoad(() => api.support.ticket(summary.id, id), [summary.id, id, tick]);
  const [reply, setReply] = React.useState("");
  const [err, setErr] = React.useState<string | undefined>();
  const [busy, setBusy] = React.useState(false);
  const [closing, setClosing] = React.useState(false);
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reply.trim().length < 2) return setErr("Write a reply first.");
    setBusy(true);
    try {
      await api.support.reply(summary.id, id, reply.trim());
      setReply("");
      setTick((t) => t + 1);
    } catch (e2) {
      setErr(asApiError(e2).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <BackLink href={`${base}/help/tickets`} label="Your tickets" />
      <Loader r={r} what="ticket" skeleton={<Skeleton className="h-72" />}>
        {(t) => (
          <>
            <PageTitle title={t.subject} description={`${t.id} · opened ${fmtWhen(t.createdAt)} by ${t.createdBy}`} badge={<Badge tone={ticketStatus[t.status][1]}>{ticketStatus[t.status][0]}</Badge>}
              actions={t.status !== "closed" ? <Button variant="secondary" onClick={() => setClosing(true)}>Close ticket</Button> : undefined} />
            <ol className="space-y-3">
              {t.messages.map((m) => (
                <li key={m.id} className={cn("rounded-xl border p-4", m.from === "support" ? "border-line bg-surface" : "border-accent/30 bg-accent/5")}>
                  <p className="text-xs text-fg-muted"><span className="font-medium text-fg">{m.author}</span>{m.from === "support" && " · Mailer support"} · {fmtWhen(m.at)}</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-fg">{m.body}</p>
                </li>
              ))}
            </ol>
            {t.status === "closed" ? (
              <Alert tone="info" title="This ticket is closed" className="mt-6">Replying isn&apos;t possible. <Link href={`${base}/help`} className="underline">Open a new ticket</Link> if you still need help.</Alert>
            ) : (
              <Card className="mt-6">
                <form onSubmit={send} className="space-y-3" noValidate>
                  <Field label="Reply" error={err}>
                    {(p) => <Textarea {...p} rows={4} value={reply} onChange={(e) => { setReply(e.target.value); setErr(undefined); }} />}
                  </Field>
                  <Button type="submit" loading={busy} leadingIcon={<MessageSquare />}>Send reply</Button>
                </form>
              </Card>
            )}
            <ConfirmDialog open={closing} onOpenChange={setClosing} title="Close this ticket?" description="Close it once your question is answered. You can open a new one any time." confirmLabel="Close ticket"
              onConfirm={async () => {
                await api.support.close(summary.id, id);
                toast({ tone: "success", title: "Ticket closed" });
                setTick((x) => x + 1);
              }} />
          </>
        )}
      </Loader>
    </>
  );
}

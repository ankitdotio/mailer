"use client";

/**
 * Billing and subscriptions. Prices, limits and every computed amount come from the API
 * (plan catalogue, change preview). Payments run in Razorpay Checkout; this file never handles
 * card or UPI details. A plan only changes after the API confirms Razorpay's payment.
 */
import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, CreditCard, Download, FileText, Plus, Receipt, Wallet } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  Modal,
  ProviderLogo,
  QuotaMeter,
  Select,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
  Textarea,
  cn,
  useToast,
  type Column, ScrollRegion} from "@mailer/ui";
import {
  api,
  API_MODE,
  type ApiError,
  type BillingInterval,
  type CheckoutResult,
  type Invoice,
  type Payment,
  type PaymentMethod,
  type PlanCatalog,
  type PlanChangePreview,
  type PlanConfig,
  type PlanId,
  type Subscription,
  type UsageMeter,
  type UsageSummary,
} from "@/lib/api";
import { rupees, limitLines } from "@/lib/plan-config";
import { newIdempotencyKey } from "@/lib/sending";
import { saveFile, SaveCancelled } from "@/lib/save-file";
import { useOrg, useSession } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { PageTitle } from "./shell";
import { DemoDataBadge, providerName } from "./common";
import { ErrorNotice, Loader, SubNav, asApiError, useBase } from "./kit";

const fmtDate = (d: string | null) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "—");
const fmtN = (n: number) => n.toLocaleString("en-IN");
const statusWord: Record<Subscription["status"], [string, "success" | "warning" | "danger" | "neutral" | "info"]> = {
  none: ["Free plan", "neutral"],
  active: ["Active", "success"],
  pending: ["Payment pending", "info"],
  past_due: ["Payment overdue", "danger"],
  cancelled: ["Cancelled", "neutral"],
};
const paymentTone: Record<Payment["status"], "success" | "danger" | "info" | "neutral"> = { succeeded: "success", failed: "danger", pending: "info", refunded: "neutral" };
const paymentWord: Record<Payment["status"], string> = { succeeded: "Successful", failed: "Failed", pending: "Pending", refunded: "Refunded" };

function BillingNav({ active }: { active: "overview" | "plans" | "history" }) {
  const base = useBase();
  return (
    <SubNav
      items={[
        { href: `${base}/billing`, label: "Overview", active: active === "overview" },
        { href: `${base}/billing/plans`, label: "Plans", active: active === "plans" },
        { href: `${base}/billing/history`, label: "Invoices and payments", active: active === "history" },
      ]}
    />
  );
}

function PriceNote({ c }: { c: PlanCatalog }) {
  return c.pricesFinal ? null : (
    <Alert tone="info" title="Placeholder prices" className="mb-6">
      Prices and limits shown here come from Mailer&apos;s billing configuration and aren&apos;t final yet. Razorpay Checkout always shows the exact amount before you pay. {c.taxNote}
    </Alert>
  );
}

/* ================================================================== */
/* Checkout                                                            */
/* ================================================================== */

type Outcome = { status: "succeeded" } | { status: "failed"; message: string } | { status: "pending"; message: string } | { status: "dismissed" };

interface RazorpayResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}
type RazorpayCtor = new (opts: Record<string, unknown>) => { open(): void; on(ev: string, cb: (r: { error?: { description?: string } }) => void): void };

function loadRazorpay(): Promise<RazorpayCtor> {
  const w = window as unknown as { Razorpay?: RazorpayCtor };
  if (w.Razorpay) return Promise.resolve(w.Razorpay);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = () => (w.Razorpay ? resolve(w.Razorpay) : reject(new Error("Razorpay didn't load.")));
    s.onerror = () => reject(new Error("Couldn't load Razorpay Checkout. Check your connection and try again."));
    document.head.appendChild(s);
  });
}

/**
 * Opens Razorpay Checkout for an order created by the API, then asks the API to verify the
 * payment signature. In demo mode a labelled stand-in lets you choose the outcome.
 */
function useCheckout() {
  const { summary } = useOrg();
  const { refresh } = useSession();
  const [demo, setDemo] = React.useState<{ order: CheckoutResult; label: string; resolve: (o: Outcome) => void } | null>(null);
  const confirm = async (orderId: string, paymentId: string, signature: string): Promise<Outcome> => {
    try {
      await api.billing.confirmPayment(summary.id, { orderId, paymentId, signature });
      await refresh();
      return { status: "succeeded" };
    } catch (e) {
      const err = asApiError(e);
      if (err.code === "payment_pending") return { status: "pending", message: err.message };
      return { status: "failed", message: err.message };
    }
  };
  const pay = async (order: CheckoutResult, label: string): Promise<Outcome> => {
    if (API_MODE === "demo") {
      const choice = await new Promise<Outcome>((resolve) => setDemo({ order, label, resolve }));
      return choice;
    }
    const Rz = await loadRazorpay();
    return new Promise<Outcome>((resolve) => {
      const rz = new Rz({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amountPaise,
        currency: order.currency,
        name: "Mailer",
        description: label,
        handler: async (r: RazorpayResponse) => resolve(await confirm(r.razorpay_order_id, r.razorpay_payment_id, r.razorpay_signature)),
        modal: { ondismiss: () => resolve({ status: "dismissed" }) },
      });
      rz.on("payment.failed", (r) => resolve({ status: "failed", message: r.error?.description ?? "The payment didn't go through. No money was taken." }));
      rz.open();
    });
  };
  const choose = async (signature: "demo_ok" | "demo_fail" | "demo_pending" | null) => {
    const d = demo!;
    setDemo(null);
    if (!signature) return d.resolve({ status: "dismissed" });
    d.resolve(await confirm(d.order.orderId, "pay_demo", signature));
  };
  const element = demo ? (
    <Modal
      open
      onOpenChange={(o) => !o && choose(null)}
      size="sm"
      title="Demo checkout"
      description="Stands in for Razorpay Checkout. No payment is taken in demo mode."
      footer={
        <div className="flex w-full flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={() => choose(null)}>Close</Button>
          <Button variant="danger-soft" onClick={() => choose("demo_fail")}>Simulate failed payment</Button>
          <Button variant="secondary" onClick={() => choose("demo_pending")}>Simulate pending UPI payment</Button>
          <Button onClick={() => choose("demo_ok")}>Simulate successful payment</Button>
        </div>
      }
    >
      <p className="tabular text-3xl font-semibold text-fg">{rupees(demo.order.amountPaise)}</p>
      <p className="mt-1 text-sm text-fg-muted">{demo.label} · including GST · order {demo.order.orderId}</p>
    </Modal>
  ) : null;
  return { pay, element };
}

function OutcomeAlert({ o, onClose, retry }: { o: Outcome | null; onClose: () => void; retry?: () => void }) {
  if (!o || o.status === "dismissed") return null;
  if (o.status === "succeeded") return <Alert tone="success" title="Payment successful" className="mb-6" onDismiss={onClose}>Razorpay confirmed the payment. Your invoice is in Invoices and payments.</Alert>;
  if (o.status === "pending")
    return (
      <Alert tone="info" title="Payment pending" className="mb-6" onDismiss={onClose}>
        {o.message} You don&apos;t need to pay again. We&apos;ll update this page and email you when Razorpay confirms it.
      </Alert>
    );
  return (
    <Alert tone="danger" title="Payment failed" className="mb-6" onDismiss={onClose} actions={retry ? <Button size="xs" onClick={retry}>Try again</Button> : undefined}>
      {o.message} Your plan hasn&apos;t changed.
    </Alert>
  );
}

/* ================================================================== */
/* Overview                                                            */
/* ================================================================== */

export function BillingOverviewPage() {
  const { summary, can } = useOrg();
  const base = useBase();
  const { toast } = useToast();
  const owner = can("billing");
  const [tick, setTick] = React.useState(0);
  const sub = useLoad(() => (can("manage") ? api.billing.subscription(summary.id) : Promise.resolve(null)), [summary.id, tick]);
  const usage = useLoad(() => api.billing.usage(summary.id), [summary.id, tick]);
  const cat = useLoad(() => api.billing.catalog(summary.id), [summary.id]);
  const methods = useLoad(() => (can("manage") ? api.billing.paymentMethods(summary.id) : Promise.resolve([] as PaymentMethod[])), [summary.id, tick]);
  const [cancelling, setCancelling] = React.useState(false);
  const [buying, setBuying] = React.useState(false);
  const [outcome, setOutcome] = React.useState<Outcome | null>(null);
  const checkout = useCheckout();
  const reload = () => setTick((t) => t + 1);
  return (
    <>
      <PageTitle title="Plan and billing" description="Your subscription, usage, credits and payment methods. Payments run through Razorpay." badge={<DemoDataBadge />} />
      <BillingNav active="overview" />
      {!can("manage") && <Alert tone="info" title="Only Owners and Admins can see billing details, and only Owners can change them." className="mb-6" />}
      {cat.data && <PriceNote c={cat.data} />}
      <OutcomeAlert o={outcome} onClose={() => setOutcome(null)} />
      {usage.data && usage.data.quotaState !== "ok" && (
        <Alert
          tone={usage.data.quotaState === "exceeded" ? "danger" : "warning"}
          title={usage.data.quotaState === "exceeded" ? "You've reached this month's email limit" : "You're close to this month's email limit"}
          className="mb-6"
          actions={owner ? <Link href={`${base}/billing/plans`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Compare plans</Link> : undefined}
        >
          {usage.data.quotaState === "exceeded" ? "Campaigns and API sends stop until the month resets, you add credits or you upgrade. Queued campaigns wait; nothing is dropped." : "When the plan allowance runs out Mailer uses your credits, then stops sending until the month resets."}
        </Alert>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        {can("manage") && (
          <Loader r={sub} what="subscription" skeleton={<Skeleton className="h-64" />}>
            {(s) => s && cat.data && <SubscriptionCard s={s} c={cat.data} owner={owner} onCancel={() => setCancelling(true)} onKeep={async () => {
              try {
                await api.billing.keepSubscription(summary.id);
                toast({ tone: "success", title: "Change undone", description: "Your subscription continues as before." });
                reload();
              } catch (e) {
                toast({ tone: "danger", title: "Couldn't undo the change", description: asApiError(e).message });
              }
            }} />}
          </Loader>
        )}
        <Loader r={usage} what="usage" skeleton={<Skeleton className="h-64" />}>
          {(u) => <UsageCard u={u} />}
        </Loader>
      </div>
      {usage.data && <ProviderUsageCard u={usage.data} />}
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
        {usage.data && cat.data && (
          <Card>
            <CardHeader title="Email credits" description="Used after your monthly plan allowance runs out. Credits don't raise any provider's own sending limit." />
            <p className="tabular mt-4 text-2xl font-semibold text-fg">{fmtN(usage.data.credits.balance)}</p>
            <p className="text-sm text-fg-muted">{usage.data.credits.expiring ? `${fmtN(usage.data.credits.expiring.amount)} expire on ${fmtDate(usage.data.credits.expiring.at)}` : "No credits"}</p>
            {owner && <Button className="mt-4" size="sm" variant="secondary" leadingIcon={<Plus />} onClick={() => setBuying(true)}>Buy credits</Button>}
          </Card>
        )}
        {can("manage") && (
          <Loader r={methods} what="payment methods" skeleton={<Skeleton className="h-48" />}>
            {(m) => <PaymentMethodsCard methods={m} owner={owner} onChanged={reload} />}
          </Loader>
        )}
      </div>
      {sub.data && <CancelDialog open={cancelling} onOpenChange={setCancelling} s={sub.data} onDone={reload} />}
      {cat.data && <CreditsDialog open={buying} onOpenChange={setBuying} c={cat.data} pay={checkout.pay} onOutcome={(o) => { setOutcome(o); reload(); }} />}
      {checkout.element}
    </>
  );
}

function SubscriptionCard({ s, c, owner, onCancel, onKeep }: { s: Subscription; c: PlanCatalog; owner: boolean; onCancel: () => void; onKeep: () => void }) {
  const base = useBase();
  const plan = c.plans.find((p) => p.id === s.plan)!;
  const price = plan.prices[s.interval];
  const [w, tone] = statusWord[s.status];
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm text-fg-muted">Current plan</p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-semibold text-fg">{plan.name}<Badge tone={tone}>{w}</Badge>{s.cancelAtPeriodEnd && <Badge tone="warning">Cancels {fmtDate(s.currentPeriodEnd)}</Badge>}</p>
          <p className="mt-1 text-sm text-fg-muted">{price === null ? "Price set by contract" : price === 0 ? "No charge" : `${rupees(price)} ${s.interval === "annual" ? "a year" : "a month"} + GST`}{!c.pricesFinal && price ? " · placeholder price" : ""}</p>
        </div>
        {owner && <Link href={`${base}/billing/plans`} className="inline-flex h-9 items-center rounded-md border border-line px-3 text-sm font-medium text-fg hover:bg-hover">Change plan</Link>}
      </div>
      <dl className="mt-5 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
        <div><dt className="text-xs text-fg-subtle">Billing</dt><dd className="text-fg">{s.status === "none" ? "—" : s.interval === "annual" ? "Annual" : "Monthly"}</dd></div>
        <div><dt className="text-xs text-fg-subtle">Next billing date</dt><dd className="text-fg">{s.cancelAtPeriodEnd ? "None: cancelled" : fmtDate(s.nextBillingDate)}</dd></div>
        <div><dt className="text-xs text-fg-subtle">Current period</dt><dd className="text-fg">{s.currentPeriodStart ? `${fmtDate(s.currentPeriodStart)} – ${fmtDate(s.currentPeriodEnd)}` : "—"}</dd></div>
        <div><dt className="text-xs text-fg-subtle">Pays with</dt><dd className="text-fg">{s.paymentMethod?.label ?? "—"}</dd></div>
        <div className="sm:col-span-2"><dt className="text-xs text-fg-subtle">Last payment</dt><dd className="text-fg">{s.lastPayment ? <>{rupees(s.lastPayment.amountPaise)} · {fmtDate(s.lastPayment.at)} · <Badge size="sm" tone={paymentTone[s.lastPayment.status]}>{paymentWord[s.lastPayment.status]}</Badge></> : "—"}</dd></div>
      </dl>
      {s.scheduledChange && (
        <Alert tone="info" title={s.scheduledChange.plan === "free" && s.cancelAtPeriodEnd ? "Subscription cancelled" : `Changing to ${c.plans.find((p) => p.id === s.scheduledChange!.plan)?.name}`} className="mt-5" actions={owner ? <Button size="xs" variant="secondary" onClick={onKeep}>{s.cancelAtPeriodEnd ? "Keep subscription" : "Undo change"}</Button> : undefined}>
          {s.cancelAtPeriodEnd ? `You keep ${plan.name} until ${fmtDate(s.scheduledChange.effectiveAt)}, then move to Free. No more payments are taken.` : `Takes effect on ${fmtDate(s.scheduledChange.effectiveAt)}.`}
        </Alert>
      )}
      {owner && s.status === "active" && !s.cancelAtPeriodEnd && (
        <button type="button" onClick={onCancel} className="mt-5 text-sm font-medium text-danger-fg hover:underline">Cancel subscription</button>
      )}
    </Card>
  );
}

function Meter({ label, m, unit }: { label: string; m: UsageMeter; unit: string }) {
  if (m.limit === null) return <div className="text-sm"><p className="text-fg-muted">{label}</p><p className="tabular text-fg">{fmtN(m.used)} {unit} · no plan limit</p></div>;
  return <QuotaMeter label={label} used={m.used} limit={m.limit} unit={unit} compact />;
}

function UsageCard({ u }: { u: UsageSummary }) {
  return (
    <Card>
      <CardHeader title="Plan usage" description={`This billing month: ${fmtDate(u.period.start)} – ${fmtDate(u.period.end)}. Mailbox sends count toward your plan too.`} />
      <div className="mt-4 space-y-4">
        <Meter label="Emails sent" m={u.emails} unit="emails" />
        <Meter label="Contacts" m={u.contacts} unit="contacts" />
        <Meter label="Team members (incl. invitations)" m={u.teamMembers} unit="members" />
        <Meter label="Sending domains" m={u.sendingDomains} unit="domains" />
        <Meter label="Connected mailboxes" m={u.mailboxes} unit="mailboxes" />
      </div>
    </Card>
  );
}

/** Each sending route's own limit, shown separately: these never add up to one number. */
function ProviderUsageCard({ u }: { u: UsageSummary }) {
  return (
    <Card className="mt-6" padding="none">
      <div className="p-5 pb-3">
        <h2 className="text-base font-semibold text-fg">Daily limits by sending route</h2>
        <p className="mt-0.5 text-sm text-fg-muted">Separate from your plan. Each provider enforces its own limit on its own account, so they aren&apos;t added together, and credits or upgrades don&apos;t raise them.</p>
      </div>
      <ul className="divide-y divide-line-subtle border-t border-line-subtle">
        <li className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
          <span className="text-fg">Mailer daily limit <span className="text-xs text-fg-muted">· from account review</span></span>
          <span className="tabular text-fg-muted">{u.orgDailyLimit.limit === null ? "Set after account review" : `${fmtN(u.orgDailyLimit.sentToday)} of ${fmtN(u.orgDailyLimit.limit)} today`}</span>
        </li>
        {u.providers.length === 0 && <li className="px-5 py-4 text-sm text-fg-muted">No sending routes set up yet.</li>}
        {u.providers.map((p) => (
          <li key={p.provider + p.account} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
            <span className="flex min-w-0 items-center gap-2"><ProviderLogo provider={p.provider} size={18} /><span className="text-fg">{providerName[p.provider]}</span><span className="truncate text-xs text-fg-muted">{p.account}</span></span>
            <span className="tabular text-right text-fg-muted">{p.dailyLimit === null ? <>{fmtN(p.sentToday)} today · <span className="text-xs">{p.basis}</span></> : `${fmtN(p.sentToday)} of ${fmtN(p.dailyLimit)} today`}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function PaymentMethodsCard({ methods, owner, onChanged }: { methods: PaymentMethod[]; owner: boolean; onChanged: () => void }) {
  const { summary } = useOrg();
  const { toast } = useToast();
  const [removing, setRemoving] = React.useState<PaymentMethod | null>(null);
  const [adding, setAdding] = React.useState(false);
  const add = async () => {
    setAdding(true);
    try {
      await api.billing.addPaymentMethod(summary.id);
    } catch (e) {
      toast({ tone: asApiError(e).code === "demo_unavailable" ? "info" : "danger", title: "Couldn't open Razorpay", description: asApiError(e).message });
    } finally {
      setAdding(false);
    }
  };
  return (
    <Card>
      <CardHeader title="Payment methods" description="Saved in Razorpay. Mailer only stores a label, never card or UPI details." />
      {methods.length === 0 ? (
        <EmptyState compact icon={<CreditCard />} title="No saved payment methods" description="One is saved the first time you pay." />
      ) : (
        <ul className="mt-4 divide-y divide-line-subtle">
          {methods.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
              {m.type === "upi" ? <Wallet className="size-4 text-fg-subtle" aria-hidden /> : <CreditCard className="size-4 text-fg-subtle" aria-hidden />}
              <span className="min-w-0 flex-1 text-fg">{m.label}{m.expires && <span className="ml-2 text-xs text-fg-muted">Expires {m.expires}</span>}</span>
              {m.isDefault ? <Badge size="sm" tone="neutral">Default</Badge> : owner && (
                <Button size="xs" variant="ghost" onClick={async () => {
                  try {
                    await api.billing.setDefaultPaymentMethod(summary.id, m.id);
                    toast({ tone: "success", title: `${m.label} is now the default` });
                    onChanged();
                  } catch (e) {
                    toast({ tone: "danger", title: "Couldn't change the default", description: asApiError(e).message });
                  }
                }}>Make default</Button>
              )}
              {owner && <Button size="xs" variant="ghost" onClick={() => setRemoving(m)}>Remove</Button>}
            </li>
          ))}
        </ul>
      )}
      {owner && <Button className="mt-4" size="sm" variant="secondary" leadingIcon={<Plus />} loading={adding} onClick={add}>Add payment method</Button>}
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title={`Remove ${removing?.label}?`}
        description="Razorpay deletes the saved token. You can add it again later."
        tone="danger"
        confirmLabel="Remove"
        onConfirm={async () => {
          await api.billing.removePaymentMethod(summary.id, removing!.id);
          toast({ tone: "success", title: "Payment method removed" });
          onChanged();
        }}
      />
    </Card>
  );
}

const CANCEL_REASONS = ["Too expensive", "Missing a feature", "Sending volume dropped", "Moving to another service", "Something else"];

function CancelDialog({ open, onOpenChange, s, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; s: Subscription; onDone: () => void }) {
  const { summary } = useOrg();
  const { toast } = useToast();
  const [reason, setReason] = React.useState("");
  const [detail, setDetail] = React.useState("");
  const [err, setErr] = React.useState<string | undefined>();
  const [error, setError] = React.useState<ApiError | null>(null);
  const [busy, setBusy] = React.useState(false);
  useOnChange([open], () => {
    if (open) {
      setReason("");
      setDetail("");
      setErr(undefined);
      setError(null);
    }
  });
  const go = async () => {
    if (!reason) return setErr("Choose a reason.");
    setBusy(true);
    try {
      await api.billing.cancelSubscription(summary.id, { reason: detail ? `${reason}: ${detail}` : reason });
      toast({ tone: "success", title: "Subscription cancelled", description: `You keep your plan until ${fmtDate(s.currentPeriodEnd)}.` });
      onOpenChange(false);
      onDone();
    } catch (e) {
      setError(asApiError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onOpenChange={onOpenChange} busy={busy} title="Cancel your subscription?" description={`You keep everything until ${fmtDate(s.currentPeriodEnd)}. After that you move to Free and no more payments are taken. Data over Free's limits is kept but can't be sent to until you upgrade again.`}
      footer={<><Button variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>Keep subscription</Button><Button variant="danger" onClick={go} loading={busy}>Cancel subscription</Button></>}>
      <div className="space-y-4">
        <ErrorNotice error={error} onClose={() => setError(null)} />
        <Field label="Why are you cancelling?" error={err} required>
          {(p) => <Select {...p} value={reason || undefined} placeholder="Choose a reason" onValueChange={(v) => { setReason(v); setErr(undefined); }} options={CANCEL_REASONS.map((r) => ({ value: r, label: r }))} />}
        </Field>
        <Field label="Anything else?" optional>
          {(p) => <Textarea {...p} rows={3} value={detail} onChange={(e) => setDetail(e.target.value)} />}
        </Field>
      </div>
    </Modal>
  );
}

function CreditsDialog({ open, onOpenChange, c, pay, onOutcome }: { open: boolean; onOpenChange: (o: boolean) => void; c: PlanCatalog; pay: (o: CheckoutResult, label: string) => Promise<Outcome>; onOutcome: (o: Outcome) => void }) {
  const { summary } = useOrg();
  const [pack, setPack] = React.useState<string>("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<ApiError | null>(null);
  const key = React.useRef("");
  useOnChange([open, c], () => {
    if (open) {
      setPack(c.creditPacks.find((p) => p.pricePaise !== null)?.id ?? "");
      setError(null);
    }
  });
  React.useEffect(() => {
    if (open) key.current = newIdempotencyKey("credits");
  }, [open, c]);
  const priced = c.creditPacks.some((p) => p.pricePaise !== null);
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      const p = c.creditPacks.find((x) => x.id === pack)!;
      const order = await api.billing.buyCredits(summary.id, { packId: pack, idempotencyKey: key.current });
      onOpenChange(false);
      onOutcome(await pay(order, `${fmtN(p.emails)} email credits`));
    } catch (e) {
      setError(asApiError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onOpenChange={onOpenChange} busy={busy} title="Buy email credits" description="Credits are used after your monthly allowance and expire after a year. They don't change any provider's daily limit."
      footer={<><Button variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button><Button onClick={go} loading={busy} disabled={!priced || !pack}>Continue to payment</Button></>}>
      <div className="space-y-3">
        <ErrorNotice error={error} onClose={() => setError(null)} />
        {!priced && <Alert tone="info" title="Credit pack prices aren't set yet">They&apos;re part of billing configuration. Until then, packs can&apos;t be bought.</Alert>}
        <ul className="space-y-2" role="radiogroup" aria-label="Credit pack">
          {c.creditPacks.map((p) => (
            <li key={p.id}>
              <button type="button" role="radio" aria-checked={pack === p.id} disabled={p.pricePaise === null} onClick={() => setPack(p.id)} className={cn("flex w-full items-center justify-between rounded-lg border px-4 py-3 text-left text-sm disabled:opacity-60", pack === p.id ? "border-accent bg-accent/10" : "border-line hover:bg-hover")}>
                <span className="text-fg">{fmtN(p.emails)} emails <span className="text-xs text-fg-muted">· valid {p.validDays} days</span></span>
                <span className="tabular text-fg-muted">{p.pricePaise === null ? "Price not set" : `${rupees(p.pricePaise)} + GST`}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}

/* ================================================================== */
/* Plans                                                               */
/* ================================================================== */

export function PlansPage() {
  const { summary, can } = useOrg();
  const { toast } = useToast();
  const base = useBase();
  const owner = can("billing");
  const [tick, setTick] = React.useState(0);
  const cat = useLoad(() => api.billing.catalog(summary.id), [summary.id]);
  const sub = useLoad(() => (can("manage") ? api.billing.subscription(summary.id) : Promise.resolve(null)), [summary.id, tick]);
  const [interval, setInterval] = React.useState<BillingInterval>("monthly");
  const [target, setTarget] = React.useState<PlanConfig | null>(null);
  const [outcome, setOutcome] = React.useState<Outcome | null>(null);
  const [lastTarget, setLastTarget] = React.useState<PlanConfig | null>(null);
  const checkout = useCheckout();
  const current = sub.data?.plan ?? summary.plan;
  const annualAny = !!cat.data?.plans.some((p) => p.prices.annual !== null && p.prices.annual > 0);
  return (
    <>
      <PageTitle title="Plans" description="Compare plans and change yours. Upgrades apply once Razorpay confirms the payment; downgrades apply at the end of the paid period." badge={<DemoDataBadge />} />
      <BillingNav active="plans" />
      {!owner && <Alert tone="info" title="Only Owners can change the plan." className="mb-6" />}
      {cat.data && <PriceNote c={cat.data} />}
      <OutcomeAlert o={outcome} onClose={() => setOutcome(null)} retry={lastTarget ? () => { setOutcome(null); setTarget(lastTarget); } : undefined} />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Tabs value={interval} onValueChange={(v) => setInterval(v as BillingInterval)}>
          <TabsList variant="segmented" aria-label="Billing interval">
            <TabsTrigger value="monthly">Monthly</TabsTrigger>
            <TabsTrigger value="annual">Annual</TabsTrigger>
          </TabsList>
        </Tabs>
        {interval === "annual" && !annualAny && <p className="text-sm text-fg-muted">Annual prices aren&apos;t configured yet, so paid plans can only be billed monthly for now.</p>}
      </div>
      <Loader r={cat} what="plans" skeleton={<div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-96" />)}</div>}>
        {(c) => (
          <>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2 xl:grid-cols-4">
              {c.plans.map((p) => {
                const price = p.prices[interval];
                const isCurrent = p.id === current && (sub.data ? sub.data.interval === interval || p.id === "free" : true);
                const pending = sub.data?.scheduledChange?.plan === p.id;
                return (
                  <div key={p.id} className={cn("flex flex-col rounded-xl border bg-surface p-5 shadow-xs", isCurrent ? "border-accent ring-1 ring-accent" : "border-line")}>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-semibold text-fg">{p.name}</h2>
                      {isCurrent && <Badge tone="success" dot>Current</Badge>}
                      {pending && !isCurrent && <Badge tone="info">Scheduled</Badge>}
                    </div>
                    <p className="mt-1 min-h-10 text-sm text-fg-muted">{p.description}</p>
                    <p className="mt-3 flex items-baseline gap-1">
                      <span className="tabular text-3xl font-semibold tracking-[-0.02em] text-fg">{p.contactSales ? "Custom" : price === null ? "—" : rupees(price)}</span>
                      <span className="text-sm text-fg-subtle">{p.contactSales ? "by contract" : price === null ? `${interval} not available` : price === 0 ? "" : interval === "annual" ? "a year + GST" : "a month + GST"}</span>
                    </p>
                    <ul className="mt-4 flex-1 space-y-1.5 text-sm text-fg-muted">
                      {[...limitLines(p), ...p.features].map((f) => (
                        <li key={f} className="flex gap-2"><CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden />{f}</li>
                      ))}
                    </ul>
                    {p.contactSales ? (
                      <Link href="/contact?topic=sales" className="mt-5 inline-flex h-9 items-center justify-center rounded-md border border-line text-sm font-medium text-fg hover:bg-hover">Talk to sales</Link>
                    ) : (
                      <Button className="mt-5" variant={isCurrent || rankOf(p.id) < rankOf(current) ? "secondary" : "primary"} disabled={!owner || isCurrent || price === null} onClick={() => setTarget(p)}>
                        {isCurrent ? "Current plan" : price === null ? "Not available" : rankOf(p.id) > rankOf(current) ? `Upgrade to ${p.name}` : `Switch to ${p.name}`}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="mt-4 text-xs text-fg-subtle">{c.taxNote}</p>
            <ComparisonTable c={c} />
          </>
        )}
      </Loader>
      {target && sub.data !== undefined && (
        <ChangeDialog
          plan={target}
          interval={interval}
          onClose={() => setTarget(null)}
          pay={checkout.pay}
          onDone={(o, msg) => {
            setLastTarget(o?.status === "failed" ? target : null);
            setTarget(null);
            setTick((t) => t + 1);
            if (o) setOutcome(o);
            if (msg) toast({ tone: "success", title: msg });
          }}
        />
      )}
      {checkout.element}
      <p className="mt-6 text-sm text-fg-subtle">Questions about plans? <Link href={`${base}/help`} className="text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Contact support</Link>.</p>
    </>
  );
}

const rankOf = (p: PlanId) => ["free", "starter", "growth", "scale"].indexOf(p);

function ComparisonTable({ c }: { c: PlanCatalog }) {
  const rows: [string, (p: PlanConfig) => string][] = [
    ["Emails a month", (p) => (p.limits.emailsPerMonth === null ? "Custom" : fmtN(p.limits.emailsPerMonth))],
    ["Contacts", (p) => (p.limits.contacts === null ? "Custom" : fmtN(p.limits.contacts))],
    ["Team members", (p) => (p.limits.teamMembers === null ? "Custom" : fmtN(p.limits.teamMembers))],
    ["Verified domains", (p) => (p.limits.sendingDomains === null ? "Custom" : fmtN(p.limits.sendingDomains))],
    ["Connected mailboxes", (p) => (p.limits.mailboxes === null ? "Custom" : fmtN(p.limits.mailboxes))],
    ["Monthly price", (p) => (p.contactSales ? "Custom" : p.prices.monthly === null ? "—" : rupees(p.prices.monthly))],
    ["Annual price", (p) => (p.contactSales ? "Custom" : p.prices.annual === null ? "Not configured" : rupees(p.prices.annual))],
  ];
  return (
    <Card padding="none" className="mt-8">
      <div className="p-5 pb-3"><h2 className="text-base font-semibold text-fg">Compare plans</h2><p className="mt-0.5 text-sm text-fg-muted">Plan limits are Mailer&apos;s. Each mailbox provider and Amazon SES also apply their own daily limits.</p></div>
      <ScrollRegion label="Billing table">
        <table className="w-full min-w-[40rem] text-sm" aria-label="Plan comparison">
          <thead><tr className="border-y border-line-subtle text-left text-xs text-fg-muted"><th className="px-5 py-2 font-medium">Limit</th>{c.plans.map((p) => <th key={p.id} className="px-5 py-2 font-medium">{p.name}</th>)}</tr></thead>
          <tbody>
            {rows.map(([label, f]) => (
              <tr key={label} className="border-b border-line-subtle last:border-0"><th scope="row" className="px-5 py-2.5 text-left font-normal text-fg-muted">{label}</th>{c.plans.map((p) => <td key={p.id} className="tabular px-5 py-2.5 text-fg">{f(p)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </Card>
  );
}

function ChangeDialog({ plan, interval, onClose, pay, onDone }: { plan: PlanConfig; interval: BillingInterval; onClose: () => void; pay: (o: CheckoutResult, label: string) => Promise<Outcome>; onDone: (o: Outcome | null, msg?: string) => void }) {
  const { summary } = useOrg();
  const key = React.useRef(newIdempotencyKey("plan"));
  const pv = useLoad<PlanChangePreview>(() => api.billing.previewChange(summary.id, { plan: plan.id, interval }), [summary.id, plan.id, interval]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<ApiError | null>(null);
  const p = pv.data;
  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.billing.changePlan(summary.id, { plan: plan.id, interval, idempotencyKey: key.current });
      if (res.kind === "checkout") {
        const o = await pay(res.checkout, `${plan.name} plan, ${interval}`);
        if (o.status === "dismissed") {
          setBusy(false);
          return;
        }
        onDone(o);
      } else onDone(null, res.kind === "scheduled" ? `${plan.name} starts on ${fmtDate(res.subscription.scheduledChange?.effectiveAt ?? null)}` : `You're on ${plan.name}`);
    } catch (e) {
      setError(asApiError(e));
      setBusy(false);
    }
  };
  const title = !p ? `Change to ${plan.name}` : p.kind === "upgrade" ? `Upgrade to ${plan.name}` : p.kind === "downgrade" ? `Downgrade to ${plan.name}` : `Switch to ${interval} billing`;
  return (
    <Modal open onOpenChange={(o) => !o && !busy && onClose()} busy={busy} title={title}
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button onClick={go} loading={busy} disabled={!p || p.blockers.length > 0 || p.kind === "same"}>{p?.kind === "upgrade" || p?.kind === "interval_change" ? (p.amountDuePaise ? `Pay ${rupees(p.amountDuePaise)}` : "Confirm") : "Schedule change"}</Button></>}>
      {pv.loading && !p ? (
        <Skeleton className="h-32" />
      ) : pv.error ? (
        <ErrorState title="Couldn't price this change" description={pv.error.message} onRetry={pv.reload} />
      ) : p ? (
        <div className="space-y-4 text-sm">
          <ErrorNotice error={error} onClose={() => setError(null)} />
          {p.blockers.length > 0 && (
            <Alert tone="warning" title="This change can't go ahead yet">
              <ul className="list-disc space-y-1 pl-4">{p.blockers.map((b) => <li key={b}>{b}</li>)}</ul>
            </Alert>
          )}
          <dl className="grid gap-3 sm:grid-cols-2">
            <div><dt className="text-xs text-fg-subtle">Takes effect</dt><dd className="text-fg">{p.effective === "now" ? "As soon as the payment is confirmed" : fmtDate(p.effectiveAt)}</dd></div>
            <div><dt className="text-xs text-fg-subtle">Due now</dt><dd className="tabular text-fg">{p.amountDuePaise ? `${rupees(p.amountDuePaise)} incl. GST` : "Nothing"}</dd></div>
          </dl>
          <ul className="space-y-1 text-fg-muted">{p.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          <p className="text-xs text-fg-subtle">Amounts are calculated by Mailer&apos;s billing service. Razorpay shows the final amount before you pay.</p>
        </div>
      ) : null}
    </Modal>
  );
}

/* ================================================================== */
/* Invoices and payments                                               */
/* ================================================================== */

export function BillingHistoryPage() {
  const { summary, can } = useOrg();
  const { toast } = useToast();
  const inv = useLoad(() => (can("manage") ? api.billing.invoices(summary.id) : Promise.resolve([] as Invoice[])), [summary.id]);
  const pay = useLoad(() => (can("manage") ? api.billing.payments(summary.id) : Promise.resolve([] as Payment[])), [summary.id]);
  const [downloading, setDownloading] = React.useState<string | null>(null);
  const download = async (i: Invoice) => {
    setDownloading(i.id);
    try {
      const blob = await api.billing.downloadInvoice(summary.id, i.id);
      await saveFile(`${i.number.replace(/\//g, "-")}.pdf`, blob);
    } catch (e) {
      if (!(e instanceof SaveCancelled)) toast({ tone: asApiError(e).code === "demo_unavailable" ? "info" : "danger", title: "Couldn't download the invoice", description: asApiError(e).message });
    } finally {
      setDownloading(null);
    }
  };
  const invCols: Column<Invoice>[] = [
    { id: "n", header: "Invoice", cell: (i) => <div className="min-w-0"><p className="font-mono text-[13px] text-fg">{i.number}</p><p className="truncate text-xs text-fg-muted">{i.description}</p></div> },
    { id: "d", header: "Date", cell: (i) => <span className="whitespace-nowrap text-sm text-fg-muted">{fmtDate(i.issuedAt)}</span>, hideBelow: "md" },
    { id: "a", header: "Total", align: "right", cell: (i) => <span className="tabular text-sm text-fg">{rupees(i.totalPaise)}</span> },
    { id: "g", header: "GST", align: "right", cell: (i) => <span className="tabular text-xs text-fg-muted">{rupees(i.gstPaise)}</span>, hideBelow: "lg" },
    { id: "s", header: "Status", cell: (i) => <Badge size="sm" tone={i.status === "paid" ? "success" : i.status === "open" ? "warning" : "neutral"}>{i.status === "paid" ? "Paid" : i.status === "open" ? "Open" : "Void"}</Badge>, hideBelow: "md" },
    { id: "x", header: <span className="sr-only">Download</span>, cell: (i) => <Button size="xs" variant="ghost" leadingIcon={<Download />} loading={downloading === i.id} onClick={(e) => { e.stopPropagation(); download(i); }} aria-label={`Download ${i.number}`}>PDF</Button> },
  ];
  const payCols: Column<Payment>[] = [
    { id: "d", header: "Date", cell: (p) => <span className="whitespace-nowrap text-sm text-fg-muted">{fmtDate(p.at)}</span> },
    { id: "w", header: "For", cell: (p) => <div className="min-w-0"><p className="truncate text-sm text-fg">{p.description}</p>{p.failureReason && <p className="text-xs text-danger-fg">{p.failureReason}</p>}{p.status === "pending" && <p className="text-xs text-fg-muted">Waiting for Razorpay to confirm. Don&apos;t pay again.</p>}</div> },
    { id: "m", header: "Method", cell: (p) => <span className="whitespace-nowrap text-xs text-fg-muted">{p.method ?? "—"}</span>, hideBelow: "lg" },
    { id: "a", header: "Amount", align: "right", cell: (p) => <span className="tabular text-sm text-fg">{rupees(p.amountPaise)}</span> },
    { id: "s", header: "Status", cell: (p) => <Badge size="sm" tone={paymentTone[p.status]}>{paymentWord[p.status]}</Badge> },
    { id: "r", header: "Razorpay ID", cell: (p) => <span className="font-mono text-xs text-fg-muted">{p.razorpayPaymentId ?? "—"}</span>, hideBelow: "xl" },
  ];
  return (
    <>
      <PageTitle title="Invoices and payments" description="GST invoices for every successful payment, and every payment attempt through Razorpay." badge={<DemoDataBadge />} />
      <BillingNav active="history" />
      {!can("manage") ? (
        <Alert tone="info" title="Only Owners and Admins can see invoices and payments." />
      ) : (
        <div className="space-y-6">
          <Card padding="none">
            <div className="p-5 pb-3"><h2 className="text-base font-semibold text-fg">Invoices</h2><p className="mt-0.5 text-sm text-fg-muted">The organization&apos;s GSTIN from Settings is printed on new invoices.</p></div>
            {inv.error && !inv.data ? <ErrorState title="Couldn't load invoices" description={inv.error.message} onRetry={inv.reload} /> : (
              <DataTable columns={invCols} rows={inv.data ?? []} rowId={(i) => i.id} loading={inv.loading && !inv.data} density="compact" caption="Invoices" empty={<EmptyState compact icon={<FileText />} title="No invoices yet" description="Invoices appear after your first payment." />} />
            )}
          </Card>
          <Card padding="none">
            <div className="p-5 pb-3"><h2 className="text-base font-semibold text-fg">Payment history</h2><p className="mt-0.5 text-sm text-fg-muted">Successful, failed and pending payments, as Razorpay reported them.</p></div>
            {pay.error && !pay.data ? <ErrorState title="Couldn't load payments" description={pay.error.message} onRetry={pay.reload} /> : (
              <DataTable columns={payCols} rows={pay.data ?? []} rowId={(p) => p.id} loading={pay.loading && !pay.data} density="compact" caption="Payments" empty={<EmptyState compact icon={<Receipt />} title="No payments yet" />} />
            )}
          </Card>
          <p className="flex items-center gap-2 text-xs text-fg-subtle"><AlertTriangle className="size-3.5" aria-hidden />A failed payment never changes your plan or takes money. Pending UPI and netbanking payments confirm within minutes; don&apos;t pay twice.</p>
        </div>
      )}
    </>
  );
}


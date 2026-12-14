"use client";

import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Receipt } from "lucide-react";
import { Alert, Badge, Button, DataTable, EmptyState, Field, Input, Pagination, Select, Tabs, TabsList, TabsTrigger, type Column } from "@mailer/ui";
import { adminApi, type AdminInvoice, type AdminPayment, type AdminSubscription, type BillingAdjustment } from "@/lib/admin";
import { subName, subTone } from "@/lib/admin/labels";
import { useAdmin } from "@/lib/admin/session";
import { planById } from "@/lib/plan-config";
import { useLoad } from "@/lib/use-load";
import { PageTitle } from "@/components/admin/shared";
import { Loader } from "@/components/admin/shared";
import { ActionDialog, Kpi, RoleNote, fmtDate, fmtDateTime, fmtN, rupees, useFieldError } from "./kit";

type Tab = "subscriptions" | "payments" | "invoices" | "adjustments";
const payTone = { succeeded: "success", failed: "danger", pending: "info", refunded: "neutral", partially_refunded: "warning" } as const;
const payName = { succeeded: "Succeeded", failed: "Failed", pending: "Pending", refunded: "Refunded", partially_refunded: "Partly refunded" } as const;
const adjName = { refund: "Refund", credit_note: "Credit note", email_credits: "Email credits" } as const;

export function BillingOpsPage() {
  const sp = useSearchParams();
  const { can } = useAdmin();
  const [tab, setTab] = React.useState<Tab>("payments");
  const [org, setOrg] = React.useState(sp?.get("org") ?? "");
  const [payStatus, setPayStatus] = React.useState("");
  const [page, setPage] = React.useState(1);
  useOnChange([tab, org, payStatus], () => setPage(1));
  const [tick, setTick] = React.useState(0);
  const r = useLoad(() => adminApi.billing.ops(), [tick]);
  const [refund, setRefund] = React.useState<AdminPayment | null>(null);
  const [credit, setCredit] = React.useState<AdminInvoice | null>(null);
  const reload = () => setTick((t) => t + 1);
  if (!can("billing.view"))
    return (
      <>
        <PageTitle title="Billing operations" />
        <Alert tone="warning" title="Your role can't view billing">The admin API refuses billing requests for this role. Ask a super admin if you need access.</Alert>
      </>
    );
  const of = <T extends { orgId: string }>(l: T[]) => (org ? l.filter((x) => x.orgId === org) : l);
  const subCols: Column<AdminSubscription>[] = [
    { id: "o", header: "Organization", cell: (s) => <Link href={`/admin/organizations/${s.orgId}?tab=billing`} className="text-sm font-medium text-fg hover:underline">{s.orgName}</Link> },
    { id: "p", header: "Plan", cell: (s) => <span className="text-sm">{planById(s.plan)?.name} · {s.interval}</span> },
    { id: "s", header: "Status", cell: (s) => <Badge size="sm" tone={subTone[s.status]}>{subName[s.status]}</Badge> },
    { id: "m", header: "Monthly", align: "right", cell: (s) => <span className="tabular text-sm">{s.mrrPaise === null ? "Contract" : rupees(s.mrrPaise)}</span> },
    { id: "n", header: "Next billing", cell: (s) => <span className="text-xs text-fg-muted">{s.cancelAtPeriodEnd ? "Cancels" : fmtDate(s.nextBillingDate)}</span>, hideBelow: "md" },
  ];
  const payCols: Column<AdminPayment>[] = [
    { id: "d", header: "Date", cell: (p) => <span className="whitespace-nowrap text-xs text-fg-muted">{fmtDateTime(p.at)}</span> },
    { id: "o", header: "Organization", cell: (p) => <div className="min-w-0"><Link href={`/admin/organizations/${p.orgId}?tab=billing`} className="text-sm text-fg hover:underline">{p.orgName}</Link><p className="truncate text-xs text-fg-muted">{p.description}</p></div> },
    { id: "a", header: "Amount", align: "right", cell: (p) => <div className="text-right"><p className="tabular text-sm text-fg">{rupees(p.amountPaise)}</p>{p.refundedPaise > 0 && <p className="tabular text-xs text-fg-muted">{rupees(p.refundedPaise)} refunded</p>}</div> },
    { id: "s", header: "Status", cell: (p) => <div><Badge size="sm" tone={payTone[p.status]}>{payName[p.status]}</Badge>{p.failureReason && <p className="mt-0.5 text-xs text-danger-fg">{p.failureReason}</p>}</div> },
    { id: "m", header: "Method", cell: (p) => <span className="text-xs text-fg-muted">{p.method ?? "—"}</span>, hideBelow: "lg" },
    { id: "r", header: "Razorpay ID", cell: (p) => <span className="font-mono text-xs text-fg-muted">{p.razorpayPaymentId ?? "—"}</span>, hideBelow: "xl" },
    { id: "x", header: <span className="sr-only">Actions</span>, cell: (p) => (can("billing.refund") && (p.status === "succeeded" || p.status === "partially_refunded") ? <Button size="xs" variant="ghost" onClick={() => setRefund(p)}>Refund</Button> : null) },
  ];
  const invCols: Column<AdminInvoice>[] = [
    { id: "n", header: "Invoice", cell: (i) => <span className="font-mono text-xs text-fg">{i.number}</span> },
    { id: "o", header: "Organization", cell: (i) => <Link href={`/admin/organizations/${i.orgId}?tab=billing`} className="text-sm text-fg hover:underline">{i.orgName}</Link> },
    { id: "d", header: "Issued", cell: (i) => <span className="text-xs text-fg-muted">{fmtDate(i.issuedAt)}</span>, hideBelow: "md" },
    { id: "t", header: "Total", align: "right", cell: (i) => <span className="tabular text-sm">{rupees(i.totalPaise)}</span> },
    { id: "g", header: "GST", align: "right", cell: (i) => <span className="tabular text-xs text-fg-muted">{rupees(i.gstPaise)}</span>, hideBelow: "lg" },
    { id: "gs", header: "GSTIN", cell: (i) => <span className="font-mono text-xs text-fg-muted">{i.gstin ?? "—"}</span>, hideBelow: "xl" },
    { id: "s", header: "Status", cell: (i) => <Badge size="sm" tone={i.status === "paid" ? "success" : i.status === "credited" ? "warning" : "neutral"}>{i.status}</Badge> },
    { id: "x", header: <span className="sr-only">Actions</span>, cell: (i) => (can("billing.adjust") && i.status === "paid" ? <Button size="xs" variant="ghost" onClick={() => setCredit(i)}>Credit note</Button> : null) },
  ];
  const adjCols: Column<BillingAdjustment>[] = [
    { id: "d", header: "Requested", cell: (a) => <div><p className="whitespace-nowrap text-xs text-fg">{fmtDateTime(a.requestedAt)}</p><p className="text-xs text-fg-muted">{a.requestedBy}</p></div> },
    { id: "k", header: "Kind", cell: (a) => <Badge size="sm" tone="neutral">{adjName[a.kind]}</Badge> },
    { id: "o", header: "Organization", cell: (a) => <Link href={`/admin/organizations/${a.orgId}`} className="text-sm text-fg hover:underline">{a.orgName}</Link> },
    { id: "a", header: "Amount", align: "right", cell: (a) => <span className="tabular text-sm">{a.amountPaise !== null ? rupees(a.amountPaise) : `${a.emails! > 0 ? "+" : ""}${fmtN(a.emails!)} emails`}</span> },
    { id: "r", header: "Reason", cell: (a) => <span className="block max-w-sm text-xs text-fg-muted">{a.reason}</span>, hideBelow: "md" },
    { id: "s", header: "Status", cell: (a) => <div><Badge size="sm" tone={a.status === "processed" ? "success" : a.status === "pending" ? "info" : "danger"}>{a.status === "pending" ? "Waiting for Razorpay" : a.status}</Badge>{a.razorpayRefundId && <p className="font-mono text-xs text-fg-subtle">{a.razorpayRefundId}</p>}</div> },
    { id: "au", header: "Audit", cell: (a) => <Link href={`/admin/audit?q=${a.auditId}`} className="font-mono text-xs text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">{a.auditId}</Link>, hideBelow: "lg" },
  ];
  return (
    <>
      <PageTitle title="Billing operations" description="Subscriptions, payments and GST invoices from Razorpay, and every refund or adjustment made by staff." />
      <Loader r={r} what="billing">
        {(b) => {
          const orgs = Array.from(new Map(b.subscriptions.map((s) => [s.orgId, s.orgName])).entries()).sort((x, y) => x[1].localeCompare(y[1]));
          const pays = of(b.payments).filter((p) => !payStatus || p.status === payStatus);
          const PS = 20;
          const pg = <T,>(l: T[]) => l.slice((page - 1) * PS, page * PS);
          const count = tab === "payments" ? pays.length : tab === "invoices" ? of(b.invoices).length : tab === "subscriptions" ? of(b.subscriptions).length : of(b.adjustments).length;
          return (
            <>
              <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
                <Kpi label="Monthly recurring (excl. GST)" value={rupees(b.totals.mrrPaise)} hint="Placeholder plan prices" />
                <Kpi label="Active subscriptions" value={fmtN(b.totals.activeSubscriptions)} />
                <Kpi label="Past due" value={fmtN(b.totals.pastDue)} tone={b.totals.pastDue ? "danger" : undefined} />
                <Kpi label="Failed payments, 30 days" value={fmtN(b.totals.failedPayments30d)} tone={b.totals.failedPayments30d ? "warning" : undefined} />
                <Kpi label="Refunded, 30 days" value={rupees(b.totals.refunds30dPaise)} />
              </div>
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)} className="min-w-0 max-w-full">
                  <TabsList aria-label="Billing sections" className="max-w-full overflow-x-auto">
                    <TabsTrigger value="payments">Payments</TabsTrigger>
                    <TabsTrigger value="subscriptions">Subscriptions</TabsTrigger>
                    <TabsTrigger value="invoices">Invoices</TabsTrigger>
                    <TabsTrigger value="adjustments">Refunds and adjustments</TabsTrigger>
                  </TabsList>
                </Tabs>
                <div className="w-56"><Select aria-label="Organization" value={org || "all"} onValueChange={(v) => setOrg(v === "all" ? "" : v)} options={[{ value: "all", label: "All organizations" }, ...orgs.map(([id, name]) => ({ value: id, label: name }))]} /></div>
                {tab === "payments" && <div className="w-44"><Select aria-label="Payment status" value={payStatus || "all"} onValueChange={(v) => setPayStatus(v === "all" ? "" : v)} options={[{ value: "all", label: "Any status" }, ...Object.entries(payName).map(([v, l]) => ({ value: v, label: l }))]} /></div>}
              </div>
              <div className="rounded-xl border border-line bg-surface shadow-xs">
                {tab === "subscriptions" && <DataTable columns={subCols} rows={pg(of(b.subscriptions))} rowId={(s) => s.orgId} density="compact" caption="Subscriptions" empty={<EmptyState compact title="No subscriptions" />} />}
                {tab === "payments" && <DataTable columns={payCols} rows={pg(pays)} rowId={(p) => p.id} density="compact" caption="Payments" empty={<EmptyState compact icon={<Receipt />} title="No payments match" />} />}
                {tab === "invoices" && <DataTable columns={invCols} rows={pg(of(b.invoices))} rowId={(i) => i.id} density="compact" caption="Invoices" empty={<EmptyState compact title="No invoices" />} />}
                {tab === "adjustments" && <DataTable columns={adjCols} rows={pg(of(b.adjustments))} rowId={(a) => a.id} density="compact" caption="Refunds and adjustments" empty={<EmptyState compact title="No refunds or adjustments" />} />}
                {count > PS && <div className="border-t border-line-subtle p-3"><Pagination page={page} pageCount={Math.ceil(count / PS)} totalItems={count} pageSize={PS} onPageChange={setPage} /></div>}
              </div>
              <div className="mt-3 space-y-1">
                <p className="text-xs text-fg-subtle">Refunds are created in Razorpay by the billing service and stay &quot;Waiting for Razorpay&quot; until its refund webhook confirms them. Mailer never shows a refund as done before that.</p>
                <RoleNote perm="billing.refund">Only Billing and super admins can refund or adjust.</RoleNote>
              </div>
            </>
          );
        }}
      </Loader>
      {refund && <RefundDialog p={refund} onClose={() => setRefund(null)} onDone={() => { reload(); setTab("adjustments"); }} />}
      {credit && <CreditNoteDialog i={credit} onClose={() => setCredit(null)} onDone={() => { reload(); setTab("adjustments"); }} />}
    </>
  );
}

function AmountField({ value, onChange, max }: { value: string; onChange: (v: string) => void; max: number }) {
  const err = useFieldError("amount");
  return (
    <Field label="Amount in rupees (incl. GST)" error={err} hint={`Up to ${rupees(max)}`} required>
      {(p) => <Input {...p} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ""))} />}
    </Field>
  );
}
const toPaise = (v: string) => Math.round(Number(v) * 100);

function RefundDialog({ p, onClose, onDone }: { p: AdminPayment; onClose: () => void; onDone: () => void }) {
  const left = p.amountPaise - p.refundedPaise;
  const [amt, setAmt] = React.useState((left / 100).toFixed(2));
  return (
    <ActionDialog open onOpenChange={(v) => !v && onClose()} title={`Refund ${p.orgName}`} tone="danger" confirmLabel={`Refund ${Number(amt) > 0 ? rupees(toPaise(amt)) : ""}`} confirmText="REFUND"
      description={<>Payment {p.razorpayPaymentId} of {rupees(p.amountPaise)} on {fmtDate(p.at)}{p.refundedPaise ? `, ${rupees(p.refundedPaise)} already refunded` : ""}. Razorpay returns the money to the original method; the customer gets a GST credit note.</>}
      validate={() => (toPaise(amt) >= 100 && toPaise(amt) <= left ? null : { amount: `Enter between ₹1.00 and ${rupees(left)}.` })}
      onSubmit={async (x) => { await adminApi.billing.refund(p.id, { ...x, amountPaise: toPaise(amt) }); onDone(); return "Refund requested from Razorpay"; }}>
      <AmountField value={amt} onChange={setAmt} max={left} />
    </ActionDialog>
  );
}

function CreditNoteDialog({ i, onClose, onDone }: { i: AdminInvoice; onClose: () => void; onDone: () => void }) {
  const [amt, setAmt] = React.useState("");
  return (
    <ActionDialog open onOpenChange={(v) => !v && onClose()} title={`Credit note against ${i.number}`} confirmLabel="Issue credit note"
      description={`Invoice total ${rupees(i.totalPaise)} for ${i.orgName}. A credit note reduces what they owe; it doesn't move money. Use a refund to return a payment.`}
      validate={() => (toPaise(amt) >= 100 && toPaise(amt) <= i.totalPaise ? null : { amount: `Enter between ₹1.00 and ${rupees(i.totalPaise)}.` })}
      onSubmit={async (x) => { await adminApi.billing.creditNote(i.id, { ...x, amountPaise: toPaise(amt) }); onDone(); return "Credit note issued"; }}>
      <AmountField value={amt} onChange={setAmt} max={i.totalPaise} />
    </ActionDialog>
  );
}


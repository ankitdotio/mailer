"use client";

/**
 * Admin console frame and shared pieces: shell, step-up prompt, the reasoned-action dialog every
 * audited change goes through, and small display helpers.
 */
import { useDrawerFocus } from "@/lib/use-drawer-focus";
import * as React from "react";
import { useNow } from "@/lib/use-now";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BadgeCheck,
  Building2,
  CreditCard,
  FlaskConical,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  ScrollText,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { Alert, Badge, Button, Field, Input, Modal, NavItem, Textarea, cn, useToast } from "@mailer/ui";
import { API_MODE } from "@/lib/api/mode";
import { ApiError } from "@/lib/api/types";
import { adminApi, type AdminPermission } from "@/lib/admin";
import { roleName } from "@/lib/admin/labels";
import { useAdmin } from "@/lib/admin/session";
import { newIdempotencyKey } from "@/lib/sending";
import { ThemeToggle } from "@/components/theme-toggle";

export const asApiError = (e: unknown) => (e instanceof ApiError ? e : new ApiError("server", "Something went wrong."));

const NAV: { href: string; label: string; icon: React.ReactNode; perm?: AdminPermission }[] = [
  { href: "/admin", label: "Overview", icon: <LayoutDashboard /> },
  { href: "/admin/organizations", label: "Organizations", icon: <Building2 /> },
  { href: "/admin/reviews", label: "Account review", icon: <UserCheck /> },
  { href: "/admin/abuse", label: "Abuse and compliance", icon: <ShieldAlert /> },
  { href: "/admin/suppressions", label: "Global suppression", icon: <ShieldBan /> },
  { href: "/admin/providers", label: "Provider operations", icon: <Activity /> },
  { href: "/admin/billing", label: "Billing operations", icon: <CreditCard />, perm: "billing.view" },
  { href: "/admin/audit", label: "Audit log", icon: <ScrollText />, perm: "audit.view" },
  { href: "/admin/security", label: "Access and security", icon: <KeyRound /> },
];

function Sidebar() {
  const path = usePathname() ?? "";
  const { can } = useAdmin();
  return (
    <nav aria-label="Admin" className="flex flex-col gap-0.5 p-3">
      {NAV.filter((n) => !n.perm || can(n.perm)).map((n) => (
        <NavItem key={n.href} href={n.href} icon={n.icon} label={n.label} active={n.href === "/admin" ? path === "/admin" || path === "/admin/" : path.startsWith(n.href)} />
      ))}
    </nav>
  );
}

function useCountdown(until: string | null) {
  const now = useNow(15_000);
  if (!until) return null;
  const ms = Date.parse(until) - now;
  return ms > 0 ? Math.ceil(ms / 60_000) : null;
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const { state, session, signOut } = useAdmin();
  const [mobile, setMobile] = React.useState(false);
  const closeMobile = React.useCallback(() => setMobile(false), []);
  const drawerRef = useDrawerFocus(mobile, closeMobile);
  const path = usePathname();
  useOnChange([path], () => setMobile(false));
  const stepUpLeft = useCountdown(session?.stepUpValidUntil ?? null);
  const sessionLeft = useCountdown(session?.expiresAt ?? null);

  if (state.status !== "signed_in" || !session)
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas text-sm text-fg-muted" role="status">
        {state.status === "loading" ? "Checking your admin session…" : "Redirecting to admin sign-in…"}
      </div>
    );

  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <div className="flex items-center justify-center gap-2 bg-[#7C2D12] px-4 py-1.5 text-center text-xs font-medium text-white">
        <ShieldCheck className="size-3.5" aria-hidden />
        Mailer internal admin. Every action is recorded in the audit log with your name and reason.
        {API_MODE === "demo" && <span className="ml-2 inline-flex items-center gap-1 rounded bg-white/15 px-1.5 py-0.5"><FlaskConical className="size-3" aria-hidden />Demo data</span>}
      </div>
      <div className="flex min-h-0 flex-1">
        <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col border-r border-line bg-subtle lg:flex" aria-label="Admin sidebar">
          <Brand />
          <Sidebar />
        </aside>
        {mobile && (
          <div ref={drawerRef} className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
            <div aria-hidden="true" className="absolute inset-0 bg-overlay" onClick={() => setMobile(false)} />
            <aside className="absolute inset-y-0 left-0 flex w-[280px] flex-col border-r border-line bg-subtle shadow-xl">
              <button onClick={() => setMobile(false)} aria-label="Close navigation" className="absolute right-3 top-3.5 flex size-8 items-center justify-center rounded-md text-fg-muted hover:bg-hover">
                <X className="size-4" />
              </button>
              <Brand />
              <Sidebar />
            </aside>
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-line bg-canvas/85 px-3 backdrop-blur-md sm:px-5">
            <button onClick={() => setMobile(true)} aria-label="Open navigation" className="flex size-9 items-center justify-center rounded-md text-fg hover:bg-hover lg:hidden">
              <Menu className="size-5" />
            </button>
            <div className="ml-auto flex items-center gap-2 text-xs">
              <span className="hidden items-center gap-1 rounded-md border border-line px-2 py-1 text-fg-muted md:inline-flex" title="High-risk actions need a recent authenticator check">
                <BadgeCheck className={cn("size-3.5", stepUpLeft ? "text-success" : "text-fg-subtle")} aria-hidden />
                {stepUpLeft ? `Verified for ${stepUpLeft} min` : "Step-up needed for high-risk actions"}
              </span>
              <span className="hidden rounded-md border border-line px-2 py-1 text-fg-muted sm:inline" title="Admin sessions end after a fixed time, and after inactivity">
                Session ends in {sessionLeft ? (sessionLeft > 90 ? `${Math.round(sessionLeft / 60)} h` : `${sessionLeft} min`) : "under a minute"}
              </span>
              <ThemeToggle />
              <div className="hidden text-right leading-tight sm:block">
                <p className="text-sm font-medium text-fg">{session.admin.name}</p>
                <p className="text-fg-subtle">{roleName[session.admin.role]}</p>
              </div>
              <Button size="sm" variant="ghost" leadingIcon={<LogOut />} onClick={() => signOut()}>Sign out</Button>
            </div>
          </header>
          <main id="main" className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
        </div>
      </div>
      <StepUpDialog />
    </div>
  );
}

function Brand() {
  return (
    <Link href="/admin" className="flex h-14 items-center gap-2 border-b border-line px-5">
      <span className="flex size-7 items-center justify-center rounded-md bg-[#7C2D12] text-white"><ShieldCheck className="size-4" aria-hidden /></span>
      <span className="font-semibold text-fg">Mailer Admin</span>
      <Badge size="sm" tone="warning">Internal</Badge>
    </Link>
  );
}

/** Prompts for an authenticator code when the API answers step_up_required. */
function StepUpDialog() {
  const { registerStepUp, setSession } = useAdmin();
  const [open, setOpen] = React.useState(false);
  const [code, setCode] = React.useState("");
  const [err, setErr] = React.useState<string | undefined>();
  const [busy, setBusy] = React.useState(false);
  const resolver = React.useRef<((ok: boolean) => void) | null>(null);
  React.useEffect(() => {
    registerStepUp(
      () =>
        new Promise<boolean>((resolve) => {
          resolver.current = resolve;
          setCode("");
          setErr(undefined);
          setOpen(true);
        }),
    );
    return () => registerStepUp(null);
  }, [registerStepUp]);
  const close = (ok: boolean) => {
    setOpen(false);
    resolver.current?.(ok);
    resolver.current = null;
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) return setErr("Enter the 6-digit code from your authenticator app.");
    setBusy(true);
    try {
      setSession(await adminApi.auth.stepUp(code));
      close(true);
    } catch (x) {
      setErr(asApiError(x).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onOpenChange={(o) => !o && close(false)} busy={busy} size="sm" title="Confirm it's you" description="This is a high-risk action. Enter a fresh code from your authenticator app. It covers high-risk actions for the next 5 minutes."
      footer={<><Button variant="secondary" onClick={() => close(false)} disabled={busy}>Cancel</Button><Button type="submit" form="step-up" loading={busy}>Verify</Button></>}>
      <form id="step-up" onSubmit={submit} noValidate>
        <Field label="Authenticator code" error={err} hint={API_MODE === "demo" ? "Demo: 123456" : undefined}>
          {(p) => <Input {...p} autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => { setCode(e.target.value); setErr(undefined); }} />}
        </Field>
      </form>
    </Modal>
  );
}

/**
 * Every audited change: a reason (stored in the audit log), an idempotency key per opening,
 * optional typed confirmation, step-up MFA when the API asks for it.
 */
export function ActionDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  tone = "default",
  confirmText,
  children,
  validate,
  onSubmit,
  reasonLabel = "Reason (stored in the audit log)",
  reasonHint,
  disabled,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: React.ReactNode;
  confirmLabel: string;
  tone?: "default" | "danger";
  confirmText?: string;
  children?: React.ReactNode;
  validate?: () => Record<string, string> | null;
  onSubmit: (x: { reason: string; idempotencyKey: string }) => Promise<string | void>;
  reasonLabel?: string;
  reasonHint?: string;
  disabled?: boolean;
}) {
  const { withStepUp } = useAdmin();
  const { toast } = useToast();
  const [reason, setReason] = React.useState("");
  const [typed, setTyped] = React.useState("");
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<ApiError | null>(null);
  const [busy, setBusy] = React.useState(false);
  const key = React.useRef("");
  useOnChange([open], () => {
    if (open) {
      setReason("");
      setTyped("");
      setErrs({});
      setError(null);
    }
  });
  React.useEffect(() => {
    if (open) key.current = newIdempotencyKey("adm");
  }, [open]);
  const go = async () => {
    const x: Record<string, string> = { ...(validate?.() ?? {}) };
    if (reason.trim().length < 10) x.reason = "Give a reason of at least 10 characters.";
    if (confirmText && typed !== confirmText) x.typed = `Type ${confirmText} exactly.`;
    setErrs(x);
    if (Object.keys(x).length) return;
    setBusy(true);
    setError(null);
    try {
      const msg = await withStepUp(() => onSubmit({ reason: reason.trim(), idempotencyKey: key.current }));
      onOpenChange(false);
      if (msg) toast({ tone: "success", title: msg, description: "Recorded in the audit log." });
    } catch (e) {
      const ae = asApiError(e);
      setError(ae);
      if (ae.fields) setErrs((p) => ({ ...p, ...ae.fields, ...(ae.fields!.amount ? { amount: ae.fields!.amount } : {}) }));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onOpenChange={onOpenChange} busy={busy} title={title} description={description}
      footer={<><Button variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button><Button variant={tone === "danger" ? "danger" : "primary"} onClick={go} loading={busy} disabled={disabled}>{confirmLabel}</Button></>}>
      <div className="space-y-4">
        {error && (
          <Alert tone={error.code === "forbidden" ? "warning" : "danger"} title={error.code === "forbidden" ? "Not allowed for your role" : error.code === "step_up_required" ? "Not verified" : "Couldn't complete this"} onDismiss={() => setError(null)}>
            {error.message}
          </Alert>
        )}
        <FieldErrors.Provider value={errs}>{children}</FieldErrors.Provider>
        <Field label={reasonLabel} error={errs.reason} hint={reasonHint ?? "Be specific: what you saw and why this action fixes it. Reviewers and auditors read this."} required>
          {(p) => <Textarea {...p} rows={3} value={reason} onChange={(e) => { setReason(e.target.value); setErrs((x) => ({ ...x, reason: "" })); }} />}
        </Field>
        {confirmText && (
          <Field label={`Type ${confirmText} to confirm`} error={errs.typed} required>
            {(p) => <Input {...p} autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />}
          </Field>
        )}
      </div>
    </Modal>
  );
}

/** Field-level errors from ActionDialog validation, for the fields passed as children. */
export const FieldErrors = React.createContext<Record<string, string>>({});
export const useFieldError = (k: string) => React.useContext(FieldErrors)[k] || undefined;

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

export const fmtN = (n: number) => n.toLocaleString("en-IN");
export const fmtPct = (n: number | null | undefined, d = 2) => (n === null || n === undefined ? "—" : `${(n * 100).toFixed(d)}%`);
export const rupees = (p: number | null | undefined) => (p === null || p === undefined ? "—" : `₹${(p / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
export const fmtDate = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "—");
export const fmtDateTime = (d: string | null | undefined) => (d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "—");
export function ago(d: string | null | undefined) {
  if (!d) return "—";
  const m = (Date.now() - Date.parse(d)) / 60_000;
  if (m < 1) return "just now";
  if (m < 60) return `${Math.round(m)} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
}
export const fmtAge = (s: number) => (s < 60 ? `${s}s` : s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`);

/** Shown in place of a control the session's role can't use. The API enforces the same rule. */
export function RoleNote({ perm, children }: { perm: AdminPermission; children?: React.ReactNode }) {
  const { can, session } = useAdmin();
  if (can(perm)) return null;
  return <p className="text-xs text-fg-subtle">{children ?? `Your role (${session ? roleName[session.admin.role] : ""}) can't do this. The admin API refuses it too.`}</p>;
}

export function Panel({ title, description, actions, children, className, flush }: { title: string; description?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cn("rounded-xl border border-line bg-surface shadow-xs", className)}>
      <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-fg">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-fg-muted">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      <div className={flush ? "border-t border-line-subtle" : "px-5 pb-5"}>{children}</div>
    </section>
  );
}

export function Kpi({ label, value, hint, tone, href }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: "danger" | "warning" | "success"; href?: string }) {
  const body = (
    <>
      <p className="text-xs text-fg-muted">{label}</p>
      <p className={cn("tabular mt-1 text-2xl font-semibold tracking-[-0.02em]", tone === "danger" ? "text-danger-fg" : tone === "warning" ? "text-warning-fg" : "text-fg")}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-fg-subtle">{hint}</p>}
    </>
  );
  const cls = "block rounded-xl border border-line bg-surface p-4 shadow-xs";
  return href ? <Link href={href} className={cn(cls, "hover:border-line-strong")}>{body}</Link> : <div className={cls}>{body}</div>;
}

export function FilterBar({ children, onClear, active }: { children: React.ReactNode; onClear?: () => void; active?: boolean }) {
  return (
    <div className="mb-4 flex flex-wrap items-end gap-3">
      {children}
      {active && onClear && <Button variant="ghost" size="sm" onClick={onClear}>Clear filters</Button>}
    </div>
  );
}

export function useReveal() {
  const [shown, setShown] = React.useState<Record<string, string>>({});
  return { shown, set: (id: string, v: string) => setShown((s) => ({ ...s, [id]: v })) };
}

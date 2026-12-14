"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, Eye, EyeOff, FlaskConical, ShieldCheck } from "lucide-react";
import { Alert, Input, ProviderLogo, cn, type InputProps } from "@mailer/ui";
import { API_MODE } from "@/lib/api";
import { Logo } from "@/components/marketing/logo";
import { ThemeToggle } from "@/components/theme-toggle";

/** Visible on every screen when the in-memory demo transport is active. */
export function DemoBanner() {
  if (API_MODE !== "demo") return null;
  return (
    <div role="note" className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-warning-border bg-warning-soft px-4 py-2 text-center text-xs text-fg">
      <FlaskConical className="size-3.5 text-warning" aria-hidden />
      <span>
        <strong>Demo mode:</strong> no real account is created and nothing is sent. Codes: <code className="font-mono">123456</code> works,{" "}
        <code className="font-mono">000000</code> is expired. Existing account: <code className="font-mono">demo@mailer.example</code> /{" "}
        <code className="font-mono">Demo#Pass2026</code>.
      </span>
    </div>
  );
}

export function AuthShell({ title, description, children, footer, wide }: { title: string; description?: React.ReactNode; children: React.ReactNode; footer?: React.ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <DemoBanner />
      <div className="grid flex-1 lg:grid-cols-[1fr_minmax(0,560px)]">
        <div className="flex flex-col px-5 py-6 sm:px-10">
          <div className="flex items-center justify-between">
            <Link href="/" aria-label="Mailer home" className="rounded-md outline-none focus-visible:shadow-[var(--ring-focus)]">
              <Logo />
            </Link>
            <ThemeToggle />
          </div>
          <main id="main" className="flex flex-1 items-center justify-center py-10">
            <div className={cn("w-full animate-slide-up", wide ? "max-w-[560px]" : "max-w-[400px]")}>
              <h1 className="text-2xl font-semibold tracking-[-0.02em] text-fg">{title}</h1>
              {description && <p className="mt-2 text-base leading-6 text-fg-muted">{description}</p>}
              <div className="mt-8">{children}</div>
              {footer && <div className="mt-8 text-center text-sm text-fg-muted">{footer}</div>}
            </div>
          </main>
          <p className="text-center text-xs text-fg-subtle">
            <Link href="/legal/terms" className="hover:text-fg">Terms</Link> · <Link href="/legal/privacy" className="hover:text-fg">Privacy</Link> ·{" "}
            <Link href="/legal/acceptable-use" className="hover:text-fg">Anti-spam policy</Link>
          </p>
        </div>
        <BrandPanel />
      </div>
    </div>
  );
}

function BrandPanel() {
  return (
    <aside aria-hidden className="relative hidden overflow-hidden border-l border-line bg-[#0B0F19] lg:block">
      <div className="absolute inset-0 bg-[radial-gradient(70%_60%_at_70%_0%,rgb(99_102_241/0.45),transparent_70%)]" />
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgb(255_255_255/0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.05)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_80%_70%_at_70%_0%,#000,transparent)]" />
      <div className="relative flex h-full flex-col justify-center gap-8 p-12 text-white">
        <p className="max-w-sm text-3xl font-semibold leading-tight tracking-[-0.025em]">Know exactly how every email is sent.</p>
        <div className="space-y-3">
          {(
            [
              ["ses", "Amazon SES", "news@mail.yourbrand.com", "Verified domain"],
              ["gmail", "Gmail", "you@yourbrand.com", "Connected mailbox"],
              ["microsoft", "Outlook", "sales@yourbrand.com", "Connected mailbox"],
            ] as const
          ).map(([p, n, e, m], i) => (
            <div
              key={p}
              className="flex max-w-sm items-center gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3 backdrop-blur"
              style={{ animation: `slide-up 400ms ${i * 120}ms var(--ease-enter) both` }}
            >
              <ProviderLogo provider={p} size={36} className="ring-white/10" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{n}</p>
                <p className="truncate text-xs text-white/60">{e}</p>
              </div>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-2xs text-white/80">{m}</span>
            </div>
          ))}
        </div>
        <ul className="space-y-2 text-sm text-white/70">
          <li className="flex items-center gap-2"><CheckCircle2 className="size-4 text-[#a5b4fc]" /> Free plan, no card required</li>
          <li className="flex items-center gap-2"><ShieldCheck className="size-4 text-[#a5b4fc]" /> Hosted in AWS Mumbai · DPDP-ready</li>
        </ul>
      </div>
    </aside>
  );
}

/** Password input with show/hide and a caps-lock hint. Never autocompletes into storage beyond the browser's own password manager. */
export const PasswordInput = React.forwardRef<HTMLInputElement, InputProps & { newPassword?: boolean }>(function PasswordInput(
  { newPassword, onKeyUp, ...props },
  ref,
) {
  const [show, setShow] = React.useState(false);
  const [caps, setCaps] = React.useState(false);
  return (
    <div>
      <div className="relative">
        <Input
          ref={ref}
          type={show ? "text" : "password"}
          autoComplete={newPassword ? "new-password" : "current-password"}
          onKeyUp={(e) => {
            setCaps(e.getModifierState?.("CapsLock") ?? false);
            onKeyUp?.(e);
          }}
          {...props}
          className="[&_input]:pr-10"
        />
        <button
          type="button"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? "Hide password" : "Show password"}
          aria-pressed={show}
          className="absolute right-1.5 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-sm text-fg-subtle outline-none hover:bg-hover hover:text-fg focus-visible:shadow-[var(--ring-focus)]"
        >
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      {caps && <p className="mt-1 text-xs text-warning-fg">Caps Lock is on.</p>}
    </div>
  );
});

export function passwordRules(pw: string, email = "") {
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  return [
    { ok: pw.length >= 10, label: "At least 10 characters" },
    { ok: /[a-z]/i.test(pw) && /\d/.test(pw), label: "Letters and a number" },
    { ok: /[^a-z0-9]/i.test(pw), label: "A symbol, like # or !" },
    { ok: !local || local.length < 3 || !pw.toLowerCase().includes(local), label: "Doesn't contain your email name" },
  ];
}

export function PasswordStrength({ password, email }: { password: string; email?: string }) {
  const rules = passwordRules(password, email);
  const score = rules.filter((r) => r.ok).length;
  const tone = score <= 1 ? "bg-danger" : score <= 3 ? "bg-warning" : "bg-success";
  const label = score <= 1 ? "Weak" : score <= 3 ? "Almost there" : "Strong";
  if (!password) return null;
  return (
    <div className="mt-2" aria-live="polite">
      <div className="flex items-center gap-2">
        <div className="flex flex-1 gap-1">
          {rules.map((_, i) => (
            <span key={i} className={cn("h-1 flex-1 rounded-full transition-colors", i < score ? tone : "bg-muted")} />
          ))}
        </div>
        <span className="text-xs font-medium text-fg-muted">{label}</span>
      </div>
      <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
        {rules.map((r) => (
          <li key={r.label} className={cn("flex items-center gap-1.5 text-xs", r.ok ? "text-success-fg" : "text-fg-subtle")}>
            <CheckCircle2 className={cn("size-3.5", !r.ok && "opacity-40")} aria-hidden />
            {r.label}
            <span className="sr-only">{r.ok ? "(met)" : "(not met)"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function FormError({ error }: { error?: string | null }) {
  if (!error) return null;
  return (
    <Alert tone="danger" title={error} className="mb-5" />
  );
}

export function GoogleButton({ label = "Continue with Google", href }: { label?: string; href: string }) {
  // Real mode: an absolute API URL (full-page redirect into Google OAuth). Demo: an in-app path.
  const A = href.startsWith("/") ? Link : "a";
  return (
    <A
      href={href}
      className="flex h-10 w-full items-center justify-center gap-2.5 rounded-md border border-line bg-surface text-base font-medium text-fg shadow-xs outline-none transition-colors hover:border-line-strong hover:bg-subtle focus-visible:shadow-[var(--ring-focus)]"
    >
      <span className="flex size-5 items-center justify-center rounded-full bg-gmail-soft text-xs font-bold text-gmail" aria-hidden>
        G
      </span>
      {label}
    </A>
  );
}

export function Divider({ label }: { label: string }) {
  return (
    <div className="my-6 flex items-center gap-3 text-xs text-fg-subtle">
      <span className="h-px flex-1 bg-line" />
      {label}
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

export const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e.trim());

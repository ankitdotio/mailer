"use client";

/** Small layout and form pieces the console uses (kept here so the admin app shares no code with the customer app). */
import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { Card, ErrorState, Input, Skeleton, cn, type InputProps } from "@mailer/ui";
import type { Loaded } from "@/lib/use-load";

export function PageTitle({ title, description, actions, badge }: { title: string; description?: React.ReactNode; actions?: React.ReactNode; badge?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-4 sm:mb-8">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-fg">{title}</h1>
          {badge}
        </div>
        {description && <p className="mt-1 text-base text-fg-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Loader<T>({ r, what, skeleton, children }: { r: Loaded<T>; what: string; skeleton?: React.ReactNode; children: (d: T) => React.ReactNode }) {
  if (r.error && !r.data)
    return (
      <Card padding="none">
        <ErrorState
          title={r.error.code === "not_found" ? `${what[0]!.toUpperCase()}${what.slice(1)} not found` : r.error.code === "forbidden" ? "No access" : `Couldn't load ${what}`}
          description={r.error.message}
          onRetry={r.error.code === "not_found" || r.error.code === "forbidden" ? undefined : r.reload}
        />
      </Card>
    );
  if (!r.data) return <>{skeleton ?? <Skeleton className="h-64 w-full" />}</>;
  return <>{children(r.data)}</>;
}

export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="mb-4 inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg">
      <ArrowLeft className="size-3.5" aria-hidden /> {label}
    </Link>
  );
}

export function Facts({ items, className, cols = 2 }: { items: [React.ReactNode, React.ReactNode][]; className?: string; cols?: 2 | 3 }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-3", cols === 3 ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2", className)}>
      {items.map(([k, v], i) => (
        <div key={i} className="min-w-0">
          <dt className="text-xs font-medium text-fg-subtle">{k}</dt>
          <dd className="mt-0.5 break-words text-sm text-fg">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function useDebounced<T>(v: T, ms = 300) {
  const [d, setD] = React.useState(v);
  React.useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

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

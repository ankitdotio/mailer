"use client";

/** Small shared pieces for the domain, sender and contact modules. */
import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Alert, Card, ErrorState, Skeleton, cn } from "@mailer/ui";
import { ApiError } from "@/lib/api";
import { useOrg } from "@/lib/session";
import type { Loaded } from "@/lib/use-load";

export const asApiError = (e: unknown) => (e instanceof ApiError ? e : new ApiError("server", "Something went wrong. Please try again."));

export function useBase() {
  const { summary } = useOrg();
  return `/app/${summary.slug}`;
}

/** /app/<org>/<section>/<id>/<sub>: segment 0 is "app", 2 the section, 3 its id. */
export function usePathSegment(n: number) {
  return (usePathname() ?? "").split("/").filter(Boolean)[n] ?? "";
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

/** Error banner for page-level actions. Field errors are shown on the fields themselves. */
export function ErrorNotice({ error, onClose, forbiddenTitle }: { error: ApiError | null; onClose: () => void; forbiddenTitle?: string }) {
  if (!error) return null;
  if (error.code === "demo_unavailable")
    return (
      <Alert tone="warning" title="Needs the Mailer API" onDismiss={onClose} className="mb-4">
        {error.message}
      </Alert>
    );
  if (error.code === "forbidden")
    return (
      <Alert tone="danger" title={forbiddenTitle ?? "Your role can't do this"} onDismiss={onClose} className="mb-4">
        {error.message}
      </Alert>
    );
  return <Alert tone="danger" title={error.message} onDismiss={onClose} className="mb-4" />;
}

export function StatTile({ label, value, hint, href, tone }: { label: string; value: React.ReactNode; hint?: React.ReactNode; href?: string; tone?: "danger" | "success" }) {
  const body = (
    <>
      <p className="text-sm font-medium text-fg-muted">{label}</p>
      <p className={cn("tabular mt-1 text-2xl font-semibold tracking-[-0.02em]", tone === "danger" ? "text-danger-fg" : tone === "success" ? "text-success-fg" : "text-fg")}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-fg-subtle">{hint}</p>}
    </>
  );
  return href ? (
    <Link href={href} className="block rounded-lg border border-line bg-surface p-4 shadow-xs transition-colors hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
      {body}
    </Link>
  ) : (
    <div className="rounded-lg border border-line bg-surface p-4 shadow-xs">{body}</div>
  );
}

/** Field-level errors from an ApiError of code "validation". */
export function fieldErrors(e: unknown): Record<string, string> {
  return e instanceof ApiError && e.code === "validation" && e.fields ? e.fields : {};
}

export function SubNav({ items }: { items: { href: string; label: string; active: boolean; count?: number }[] }) {
  return (
    <nav aria-label="Section" className="-mt-2 mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={i.active ? "page" : undefined}
          className={cn(
            "-mb-px inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium transition-colors",
            i.active ? "border-accent text-fg" : "border-transparent text-fg-muted hover:text-fg",
          )}
        >
          {i.label}
          {i.count !== undefined && <span className="tabular rounded-full bg-subtle px-1.5 text-xs text-fg-subtle">{i.count.toLocaleString("en-IN")}</span>}
        </Link>
      ))}
    </nav>
  );
}

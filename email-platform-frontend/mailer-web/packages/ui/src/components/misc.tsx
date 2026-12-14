"use client";

import * as React from "react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { Check, ChevronLeft, ChevronRight, Copy, MoreHorizontal } from "lucide-react";
import { cn, focusRing, transition } from "../lib/cn";
import { useLinkComponent } from "../lib/link";

/* ---------- Kbd ---------- */
export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-xs border border-line bg-subtle px-1 font-sans text-2xs font-medium text-fg-subtle shadow-[inset_0_-1px_0_var(--border-default)]",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

/* ---------- Badge ---------- */
export type BadgeTone = "neutral" | "accent" | "success" | "warning" | "danger" | "info" | "secondary";

const badgeTones: Record<BadgeTone, { soft: string; dot: string }> = {
  neutral: { soft: "bg-subtle text-fg-muted ring-line", dot: "bg-fg-subtle" },
  accent: { soft: "bg-accent-soft text-accent-fg ring-accent-border", dot: "bg-accent" },
  secondary: { soft: "bg-secondary-soft text-secondary-fg ring-secondary-soft", dot: "bg-secondary" },
  success: { soft: "bg-success-soft text-success-fg ring-success-border", dot: "bg-success" },
  warning: { soft: "bg-warning-soft text-warning-fg ring-warning-border", dot: "bg-warning" },
  danger: { soft: "bg-danger-soft text-danger-fg ring-danger-border", dot: "bg-danger" },
  info: { soft: "bg-info-soft text-info-fg ring-info-border", dot: "bg-info" },
};

export interface BadgeProps {
  tone?: BadgeTone;
  dot?: boolean;
  /** Animated dot for live states (Sending, Syncing). */
  pulse?: boolean;
  icon?: React.ReactNode;
  size?: "sm" | "md";
  className?: string;
  children: React.ReactNode;
}

export function Badge({ tone = "neutral", dot, pulse, icon, size = "md", className, children }: BadgeProps) {
  const t = badgeTones[tone];
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full font-medium ring-1 ring-inset",
        size === "sm" ? "h-5 px-1.5 text-2xs" : "h-6 px-2 text-xs",
        t.soft,
        "[&_svg]:size-3.5",
        className,
      )}
    >
      {dot && (
        <span className="relative flex size-1.5">
          {pulse && <span className={cn("absolute inline-flex size-full animate-ping rounded-full opacity-60", t.dot)} />}
          <span className={cn("relative inline-flex size-1.5 rounded-full", t.dot)} />
        </span>
      )}
      {icon}
      {children}
    </span>
  );
}

/* ---------- Avatar ---------- */
export function Avatar({ name, size = 28, className }: { name: string; size?: number; className?: string }) {
  const initials = name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const hue = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return (
    <span
      aria-hidden
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white", className)}
      style={{ width: size, height: size, fontSize: size * 0.4, background: `oklch(0.5 0.13 ${hue})` /* white initials stay above 4.5:1 for every hue */ }}
    >
      {initials}
    </span>
  );
}

export function Divider({ className, vertical }: { className?: string; vertical?: boolean }) {
  return <div role="separator" className={cn(vertical ? "h-full w-px" : "h-px w-full", "bg-line", className)} />;
}

/* ---------- Card ---------- */
export function Card({
  className,
  interactive,
  selected,
  padding = "md",
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean; selected?: boolean; padding?: "none" | "sm" | "md" | "lg" }) {
  return (
    <div
      className={cn(
        "rounded-lg border border-line bg-surface shadow-xs",
        padding === "sm" && "p-4",
        padding === "md" && "p-5",
        padding === "lg" && "p-6",
        interactive && cn(transition, "cursor-pointer is-hover:border-line-strong is-hover:shadow-sm"),
        selected && "border-accent ring-1 ring-accent",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  description,
  actions,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      <div className="min-w-0">
        <h3 className="text-base font-semibold tracking-[-0.005em] text-fg">{title}</h3>
        {description && <p className="mt-0.5 text-sm text-fg-muted">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ---------- Tooltip ---------- */
export function TooltipProvider({ children }: { children: React.ReactNode }) {
  return <TooltipPrimitive.Provider delayDuration={300} skipDelayDuration={150}>{children}</TooltipPrimitive.Provider>;
}

export function Tooltip({
  content,
  side = "top",
  children,
  open,
}: {
  content: React.ReactNode;
  side?: "top" | "right" | "bottom" | "left";
  children: React.ReactElement;
  open?: boolean;
}) {
  return (
    <TooltipPrimitive.Root open={open}>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={6}
          className="z-[90] max-w-64 animate-pop-in rounded-sm bg-inverse px-2 py-1 text-xs font-medium text-fg-inverse shadow-md"
        >
          {content}
          <TooltipPrimitive.Arrow className="fill-[var(--bg-inverse)]" width={10} height={5} />
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

/* ---------- Breadcrumbs ---------- */
export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  const A = useLinkComponent();
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1 text-sm">
        {items.map((it, i) => {
          const last = i === items.length - 1;
          return (
            <li key={`${it.label}-${i}`} className="flex items-center gap-1">
              {last || !it.href ? (
                <span aria-current={last ? "page" : undefined} className={cn(last ? "font-medium text-fg" : "text-fg-subtle")}>
                  {it.label}
                </span>
              ) : (
                <A href={it.href} className={cn("rounded-xs text-fg-subtle is-hover:text-fg", transition, focusRing)}>
                  {it.label}
                </A>
              )}
              {!last && (
                <span aria-hidden className="text-fg-placeholder">
                  /
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/* ---------- Pagination ---------- */
function pageList(page: number, total: number): (number | "…")[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  if (page <= 4) return [1, 2, 3, 4, 5, "…", total];
  if (page >= total - 3) return [1, "…", total - 4, total - 3, total - 2, total - 1, total];
  return [1, "…", page - 1, page, page + 1, "…", total];
}

export function Pagination({
  page,
  pageCount,
  onPageChange,
  totalItems,
  pageSize,
}: {
  page: number;
  pageCount: number;
  onPageChange: (p: number) => void;
  totalItems?: number;
  pageSize?: number;
}) {
  const btn = cn(
    "inline-flex h-8 min-w-8 items-center justify-center rounded-md px-2 text-sm font-medium text-fg-muted",
    transition,
    focusRing,
    "is-hover:bg-hover is-hover:text-fg disabled:pointer-events-none disabled:opacity-40",
  );
  const from = totalItems && pageSize ? (page - 1) * pageSize + 1 : undefined;
  const to = totalItems && pageSize ? Math.min(page * pageSize, totalItems) : undefined;
  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3">
      {totalItems !== undefined ? (
        <p className="tabular text-sm text-fg-subtle">
          <span className="font-medium text-fg">{from?.toLocaleString("en-IN")}–{to?.toLocaleString("en-IN")}</span> of{" "}
          {totalItems.toLocaleString("en-IN")}
        </p>
      ) : (
        <span />
      )}
      <div className="flex items-center gap-1">
        <button className={btn} onClick={() => onPageChange(page - 1)} disabled={page <= 1} aria-label="Previous page">
          <ChevronLeft className="size-4" />
        </button>
        {pageList(page, pageCount).map((p, i) =>
          p === "…" ? (
            <span key={`e${i}`} className="inline-flex size-8 items-center justify-center text-fg-subtle" aria-hidden>
              <MoreHorizontal className="size-4" />
            </span>
          ) : (
            <button
              key={p}
              className={cn(btn, "tabular", p === page && "bg-accent-soft text-accent-fg is-hover:bg-accent-soft is-hover:text-accent-fg")}
              aria-current={p === page ? "page" : undefined}
              aria-label={`Page ${p}`}
              onClick={() => onPageChange(p)}
            >
              {p}
            </button>
          ),
        )}
        <button className={btn} onClick={() => onPageChange(page + 1)} disabled={page >= pageCount} aria-label="Next page">
          <ChevronRight className="size-4" />
        </button>
      </div>
    </nav>
  );
}

/* ---------- Skeleton ---------- */
export function Skeleton({ className, rounded = "md" }: { className?: string; rounded?: "sm" | "md" | "full" }) {
  return (
    <div
      aria-hidden
      className={cn(
        "animate-shimmer bg-[linear-gradient(90deg,var(--bg-muted)_0%,var(--bg-subtle)_50%,var(--bg-muted)_100%)] bg-[length:200%_100%]",
        rounded === "sm" && "rounded-sm",
        rounded === "md" && "rounded-md",
        rounded === "full" && "rounded-full",
        className,
      )}
    />
  );
}

/* ---------- Copy field ---------- */
export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
        } catch {
          /* clipboard may be blocked in some contexts */
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      aria-label={copied ? "Copied" : label}
      className={cn(
        "relative inline-flex size-7 shrink-0 items-center justify-center rounded-sm text-fg-subtle",
        transition,
        focusRing,
        "is-hover:bg-hover is-hover:text-fg",
        copied && "text-success",
      )}
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied" : ""}
      </span>
    </button>
  );
}

export function CopyField({ value, mono = true, className }: { value: string; mono?: boolean; className?: string }) {
  return (
    <div className={cn("flex h-9 min-w-0 items-center gap-1 rounded-md border border-line bg-subtle pl-3 pr-1", className)}>
      <span className={cn("min-w-0 flex-1 truncate text-sm text-fg", mono && "font-mono text-[12.5px]")} title={value}>
        {value}
      </span>
      <CopyButton value={value} />
    </div>
  );
}

/* ---------- Scroll region ---------- */
/**
 * A sideways-scrolling container. When its content is wider than the container it becomes a focusable,
 * labelled region, so keyboard users can scroll it with the arrow keys (WCAG 2.1.1). Otherwise it adds no
 * tab stop.
 */
export function ScrollRegion({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [scrolls, setScrolls] = React.useState(false);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setScrolls(el.scrollWidth > el.clientWidth + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      className={cn("overflow-x-auto", scrolls && "rounded-[inherit] outline-none focus-visible:shadow-[var(--ring-focus)]", className)}
      {...(scrolls ? { tabIndex: 0, role: "region", "aria-label": `${label} (scrolls sideways)` } : {})}
    >
      {children}
    </div>
  );
}

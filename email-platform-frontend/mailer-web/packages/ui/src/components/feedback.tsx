"use client";

import * as React from "react";
import { AlertCircle, AlertTriangle, CheckCircle2, Info, RefreshCw, X } from "lucide-react";
import { cn, focusRing, transition } from "../lib/cn";
import { Button } from "./button";

type Tone = "info" | "success" | "warning" | "danger" | "neutral";

const toneMap: Record<Tone, { box: string; icon: string; Icon: React.ComponentType<{ className?: string }> }> = {
  info: { box: "bg-info-soft border-info-border", icon: "text-info", Icon: Info },
  success: { box: "bg-success-soft border-success-border", icon: "text-success", Icon: CheckCircle2 },
  warning: { box: "bg-warning-soft border-warning-border", icon: "text-warning", Icon: AlertTriangle },
  danger: { box: "bg-danger-soft border-danger-border", icon: "text-danger", Icon: AlertCircle },
  neutral: { box: "bg-subtle border-line", icon: "text-fg-subtle", Icon: Info },
};

/* ---------- Alert (inline, in-page) ---------- */
export interface AlertProps {
  tone?: Tone;
  title: React.ReactNode;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  onDismiss?: () => void;
  className?: string;
}

export function Alert({ tone = "info", title, children, actions, onDismiss, className }: AlertProps) {
  const t = toneMap[tone];
  return (
    <div
      role={tone === "danger" || tone === "warning" ? "alert" : "status"}
      className={cn("flex gap-3 rounded-lg border p-3.5 pr-3", t.box, className)}
    >
      <t.Icon className={cn("mt-0.5 size-4 shrink-0", t.icon)} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-fg">{title}</p>
        {children && <div className="mt-0.5 text-sm text-fg-muted">{children}</div>}
        {actions && <div className="mt-2.5 flex flex-wrap gap-2">{actions}</div>}
      </div>
      {onDismiss && (
        <button
          onClick={onDismiss}
          aria-label="Dismiss"
          className={cn("-mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-sm text-fg-subtle is-hover:bg-hover is-hover:text-fg", transition, focusRing)}
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

/* ---------- Banner (full-width, page or app level) ---------- */
export function Banner({ tone = "warning", children, action }: { tone?: Tone; children: React.ReactNode; action?: React.ReactNode }) {
  const t = toneMap[tone];
  return (
    <div role="status" className={cn("flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b px-4 py-2 text-sm", t.box)}>
      <t.Icon className={cn("size-4 shrink-0", t.icon)} aria-hidden />
      <span className="text-fg">{children}</span>
      {action}
    </div>
  );
}

/* ---------- Toasts ---------- */
export interface ToastItem {
  id: number;
  tone: Exclude<Tone, "neutral">;
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
}

type ToastApi = { toast: (t: Omit<ToastItem, "id">) => void };
const ToastContext = React.createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = React.useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);
  const idRef = React.useRef(0);
  const dismiss = React.useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const toast = React.useCallback(
    (t: Omit<ToastItem, "id">) => {
      const id = ++idRef.current;
      setItems((xs) => [...xs.slice(-3), { ...t, id }]);
      // Errors stay until dismissed; others auto-dismiss after 5s.
      if (t.tone !== "danger") setTimeout(() => dismiss(id), 5000);
    },
    [dismiss],
  );
  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div
        aria-live="polite"
        aria-relevant="additions"
        className="pointer-events-none fixed bottom-4 right-4 z-[80] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2"
      >
        {items.map((t) => (
          <Toast key={t.id} item={t} onDismiss={() => dismiss(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function Toast({ item, onDismiss }: { item: Omit<ToastItem, "id">; onDismiss?: () => void }) {
  const t = toneMap[item.tone];
  return (
    <div
      role={item.tone === "danger" ? "alert" : "status"}
      className="pointer-events-auto flex animate-slide-up gap-3 rounded-lg border border-line bg-raised p-3.5 shadow-lg"
    >
      <t.Icon className={cn("mt-0.5 size-4 shrink-0", t.icon)} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-fg">{item.title}</p>
        {item.description && <p className="mt-0.5 text-sm text-fg-muted">{item.description}</p>}
        {item.action && (
          <button onClick={item.action.onClick} className={cn("mt-1.5 rounded-xs text-sm font-medium text-accent-fg is-hover:underline", focusRing)}>
            {item.action.label}
          </button>
        )}
      </div>
      {onDismiss && (
        <button
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className={cn("flex size-6 shrink-0 items-center justify-center rounded-sm text-fg-subtle is-hover:bg-hover is-hover:text-fg", transition, focusRing)}
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

/* ---------- Empty / error / success states ---------- */
export interface StateProps {
  icon?: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  className?: string;
  compact?: boolean;
}

export function EmptyState({ icon, title, description, action, secondaryAction, className, compact }: StateProps) {
  return (
    <div className={cn("flex flex-col items-center text-center", compact ? "px-4 py-8" : "px-6 py-14", className)}>
      {icon && (
        <div className="relative mb-4">
          <div className="absolute inset-0 -m-3 rounded-full bg-[image:var(--gradient-glow)]" aria-hidden />
          <div className="relative flex size-12 items-center justify-center rounded-xl border border-line bg-surface text-accent shadow-sm [&_svg]:size-5">
            {icon}
          </div>
        </div>
      )}
      <h3 className="text-base font-semibold text-fg">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-fg-muted">{description}</p>}
      {(action || secondaryAction) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}

export function ErrorState({
  title = "Something went wrong",
  description = "We couldn't load this. Your data is safe — try again in a moment.",
  onRetry,
  reference,
  className,
}: {
  title?: string;
  description?: React.ReactNode;
  onRetry?: () => void;
  reference?: string;
  className?: string;
}) {
  return (
    <div role="alert" className={cn("flex flex-col items-center px-6 py-12 text-center", className)}>
      <div className="mb-4 flex size-12 items-center justify-center rounded-xl bg-danger-soft text-danger">
        <AlertCircle className="size-5" />
      </div>
      <h3 className="text-base font-semibold text-fg">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-fg-muted">{description}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" className="mt-5" leadingIcon={<RefreshCw />} onClick={onRetry}>
          Try again
        </Button>
      )}
      {reference && <p className="mt-3 font-mono text-2xs text-fg-subtle">Ref: {reference}</p>}
    </div>
  );
}

export function SuccessState({ title, description, action, className }: Omit<StateProps, "icon">) {
  return (
    <div role="status" className={cn("flex flex-col items-center px-6 py-12 text-center", className)}>
      <div className="mb-4 flex size-12 animate-pop-in items-center justify-center rounded-full bg-success-soft text-success ring-8 ring-success-soft/50">
        <CheckCircle2 className="size-6" />
      </div>
      <h3 className="text-base font-semibold text-fg">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-fg-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

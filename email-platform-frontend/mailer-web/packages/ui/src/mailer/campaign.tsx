"use client";

import * as React from "react";
import * as SelectPrimitive from "@radix-ui/react-select";
import {
  AlertTriangle,
  Ban,
  Check,
  ChevronDown,
  CircleDot,
  Clock,
  Monitor,
  MousePointerClick,
  Moon,
  PauseCircle,
  Send,
  ShieldAlert,
  Smartphone,
  Sun,
  UserMinus,
  XCircle,
} from "lucide-react";
import { cn } from "../lib/cn";
import { Avatar, Badge, type BadgeTone } from "../components/misc";
import { controlBase } from "../components/form";
import { ProviderBadge, ProviderLogo, providers, type ProviderId } from "./providers";

/* ------------------------------------------------------------------ */
/* SenderIdentitySelector                                              */
/* ------------------------------------------------------------------ */

export interface SenderIdentity {
  id: string;
  fromName: string;
  fromEmail: string;
  provider: ProviderId;
  disabledReason?: string;
}

export function SenderIdentitySelector({
  senders,
  value,
  onValueChange,
  id,
  invalid,
}: {
  senders: SenderIdentity[];
  value?: string;
  onValueChange?: (v: string) => void;
  id?: string;
  invalid?: boolean;
}) {
  const current = senders.find((s) => s.id === value);
  return (
    <SelectPrimitive.Root value={value} onValueChange={onValueChange}>
      <SelectPrimitive.Trigger
        id={id}
        aria-invalid={invalid || undefined}
        aria-label="Sender identity"
        className={cn(controlBase, "group flex h-auto min-h-12 items-center gap-3 px-3 py-2 text-left")}
      >
        {current ? (
          <>
            <Avatar name={current.fromName} size={30} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base font-medium text-fg">{current.fromName}</span>
              <span className="block truncate text-sm text-fg-muted">{current.fromEmail}</span>
            </span>
            <ProviderBadge provider={current.provider} className="hidden sm:inline-flex" />
          </>
        ) : (
          <span className="flex-1 text-fg-placeholder">Choose who this email is from</span>
        )}
        <ChevronDown className="size-4 shrink-0 text-fg-subtle transition-transform group-data-[state=open]:rotate-180" />
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          className="z-[70] w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg border border-line bg-raised p-1 shadow-lg data-[state=open]:animate-pop-in"
        >
          <SelectPrimitive.Viewport>
            {senders.map((s) => (
              <SelectPrimitive.Item
                key={s.id}
                value={s.id}
                disabled={!!s.disabledReason}
                className="relative flex cursor-default select-none items-center gap-3 rounded-md px-2 py-2 outline-none data-[disabled]:cursor-not-allowed data-[highlighted]:bg-hover"
              >
                <Avatar name={s.fromName} size={28} className={cn(s.disabledReason && "opacity-50")} />
                <span className="min-w-0 flex-1">
                  <SelectPrimitive.ItemText>
                    <span className={cn("block truncate text-base font-medium", s.disabledReason ? "text-fg-muted" : "text-fg")}>{s.fromName}</span>
                  </SelectPrimitive.ItemText>
                  <span className="block truncate text-sm text-fg-subtle">{s.fromEmail}</span>
                  {s.disabledReason && <span className="mt-0.5 block text-xs text-warning-fg">{s.disabledReason}</span>}
                </span>
                <ProviderLogo provider={s.provider} size={22} />
                <SelectPrimitive.ItemIndicator>
                  <Check className="size-4 text-accent" />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

/* ------------------------------------------------------------------ */
/* Campaign status                                                     */
/* ------------------------------------------------------------------ */

export type CampaignState = "draft" | "scheduled" | "queued" | "sending" | "partially_sent" | "paused" | "sent" | "cancelled" | "failed";

const campaignMap: Record<CampaignState, { tone: BadgeTone; label: string; pulse?: boolean }> = {
  draft: { tone: "neutral", label: "Draft" },
  scheduled: { tone: "info", label: "Scheduled" },
  queued: { tone: "info", label: "Queued" },
  sending: { tone: "accent", label: "Sending", pulse: true },
  partially_sent: { tone: "warning", label: "Partially sent" },
  paused: { tone: "warning", label: "Paused" },
  sent: { tone: "success", label: "Sent" },
  cancelled: { tone: "neutral", label: "Cancelled" },
  failed: { tone: "danger", label: "Failed" },
};

export function CampaignStatusBadge({ state }: { state: CampaignState }) {
  const s = campaignMap[state];
  return (
    <Badge tone={s.tone} dot pulse={s.pulse}>
      {s.label}
    </Badge>
  );
}

/**
 * Lifecycle rail: Draft → Scheduled → Queued → Sending → Sent. Paused, cancelled and failed
 * stop at the step they reached; "Partially sent" finishes with a warning.
 */
export function CampaignLifecycle({ state, stoppedAt }: { state: CampaignState; stoppedAt?: "scheduled" | "queued" | "sending" }) {
  const order: CampaignState[] = ["draft", "scheduled", "queued", "sending", "sent"];
  const branch = state === "paused" || state === "cancelled" || state === "failed";
  const finished = state === "sent" || state === "partially_sent";
  const idx = branch ? order.indexOf(stoppedAt ?? "sending") : finished ? order.length - 1 : order.indexOf(state);
  return (
    <ol className="flex items-center" aria-label="Campaign lifecycle">
      {order.map((s, i) => {
        const last = i === order.length - 1;
        const done = i < idx || (finished && last && state === "sent");
        const warnEnd = last && state === "partially_sent";
        const cur = i === idx && !finished;
        const label = cur && branch ? campaignMap[state].label : warnEnd ? campaignMap.partially_sent.label : campaignMap[s].label;
        return (
          <li key={s} className="flex flex-1 items-center last:flex-none" aria-current={cur || warnEnd ? "step" : undefined}>
            <span className="flex items-center gap-2">
              <span
                className={cn(
                  "flex size-6 items-center justify-center rounded-full text-2xs font-semibold",
                  done && "bg-accent text-fg-on-accent",
                  warnEnd && "bg-warning-soft text-warning-fg ring-2 ring-warning",
                  cur && !branch && "bg-accent-soft text-accent-fg ring-2 ring-accent",
                  cur && state === "paused" && "bg-warning-soft text-warning-fg ring-2 ring-warning",
                  cur && (state === "failed" || state === "cancelled") && "bg-danger-soft text-danger-fg ring-2 ring-danger",
                  !done && !cur && !warnEnd && "bg-subtle text-fg-subtle ring-1 ring-line",
                )}
              >
                {done ? <Check className="size-3.5" strokeWidth={3} /> : cur && state === "paused" ? <PauseCircle className="size-3.5" /> : warnEnd ? "!" : i + 1}
              </span>
              <span className={cn("hidden text-sm font-medium sm:inline", done || cur || warnEnd ? "text-fg" : "text-fg-subtle")}>{label}</span>
            </span>
            {!last && <span className={cn("mx-3 h-0.5 flex-1 rounded-full", i < idx ? "bg-accent" : "bg-muted")} />}
          </li>
        );
      })}
    </ol>
  );
}

/* ------------------------------------------------------------------ */
/* Quota & usage                                                       */
/* ------------------------------------------------------------------ */

export function QuotaMeter({
  label,
  used,
  limit,
  unit = "emails",
  period,
  action,
  compact,
}: {
  label: string;
  used: number;
  limit: number;
  unit?: string;
  period?: string;
  action?: React.ReactNode;
  compact?: boolean;
}) {
  const pct = Math.min(100, (used / limit) * 100);
  const state = pct >= 100 ? "over" : pct >= 80 ? "near" : "ok";
  const bar = state === "over" ? "bg-danger" : state === "near" ? "bg-warning" : "bg-accent";
  return (
    <div className={cn(!compact && "rounded-lg border border-line bg-surface p-4 shadow-xs")}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium text-fg-muted">{label}</p>
        {state !== "ok" && (
          <Badge tone={state === "over" ? "danger" : "warning"} size="sm">
            {state === "over" ? "Limit reached" : `${Math.round(pct)}% used`}
          </Badge>
        )}
      </div>
      <p className="tabular mt-1.5 text-sm">
        <span className={cn("font-semibold text-fg", !compact && "text-xl")}>{used.toLocaleString("en-IN")}</span>
        <span className="text-fg-subtle">
          {" "}
          / {limit.toLocaleString("en-IN")} {unit}
        </span>
      </p>
      <div
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={used}
      >
        <div className={cn("h-full rounded-full transition-[width] duration-500", bar)} style={{ width: `${pct}%` }} />
      </div>
      {(period || action) && (
        <div className="mt-2 flex items-center justify-between gap-2">
          {period && <p className="text-xs text-fg-subtle">{period}</p>}
          {action}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Deliverability                                                      */
/* ------------------------------------------------------------------ */

/**
 * Rate vs thresholds (e.g. bounce 2% warn / 5% pause). The scale is drawn to
 * the critical threshold ×1.5 so both markers are visible.
 */
export function DeliverabilityIndicator({
  label,
  value,
  warnAt,
  criticalAt,
  sample,
  description,
}: {
  label: string;
  value: number; // percent
  warnAt: number;
  criticalAt: number;
  sample?: string;
  description?: string;
}) {
  const max = criticalAt * 1.5;
  const pos = (v: number) => `${Math.min(100, (v / max) * 100)}%`;
  const state = value >= criticalAt ? "critical" : value >= warnAt ? "warning" : "healthy";
  const meta = {
    healthy: { tone: "success" as const, label: "Healthy", Icon: Check, color: "var(--success)" },
    warning: { tone: "warning" as const, label: "At risk", Icon: AlertTriangle, color: "var(--warning)" },
    critical: { tone: "danger" as const, label: "Sending paused", Icon: ShieldAlert, color: "var(--danger)" },
  }[state];
  return (
    <div className="rounded-lg border border-line bg-surface p-4 shadow-xs">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-fg-muted">{label}</p>
          <p className="tabular mt-1 text-2xl font-semibold tracking-[-0.015em] text-fg">{value.toFixed(2)}%</p>
        </div>
        <Badge tone={meta.tone} icon={<meta.Icon />}>
          {meta.label}
        </Badge>
      </div>
      <div className="relative mt-4 h-2" role="meter" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
        <div className="absolute inset-0 overflow-hidden rounded-full">
          <div className="absolute inset-y-0 left-0 bg-success-soft" style={{ width: pos(warnAt) }} />
          <div className="absolute inset-y-0 bg-warning-soft" style={{ left: pos(warnAt), width: `calc(${pos(criticalAt)} - ${pos(warnAt)})` }} />
          <div className="absolute inset-y-0 right-0 bg-danger-soft" style={{ left: pos(criticalAt) }} />
        </div>
        <div
          className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface shadow-sm"
          style={{ left: pos(value), background: meta.color }}
        />
      </div>
      <div className="tabular relative mt-1.5 h-4 text-2xs text-fg-subtle">
        <span className="absolute -translate-x-1/2" style={{ left: pos(warnAt) }}>
          {warnAt}% warn
        </span>
        <span className="absolute -translate-x-1/2" style={{ left: pos(criticalAt) }}>
          {criticalAt}% pause
        </span>
      </div>
      {(description || sample) && (
        <p className="mt-2 text-xs text-fg-subtle">
          {description}
          {sample && <span className="block">{sample}</span>}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Email preview                                                       */
/* ------------------------------------------------------------------ */

export function EmailPreview({
  fromName,
  fromEmail,
  subject,
  previewText,
  html,
  provider,
  defaultDevice = "desktop",
}: {
  fromName: string;
  fromEmail: string;
  subject: string;
  previewText?: string;
  html: string;
  provider: ProviderId;
  defaultDevice?: "desktop" | "mobile";
}) {
  const [device, setDevice] = React.useState(defaultDevice);
  const [dark, setDark] = React.useState(false);
  const doc = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;${
    dark ? "background:#111;color:#eee;filter:invert(0.92) hue-rotate(180deg);" : ""
  }}</style></head><body>${html}</body></html>`;
  const seg = (on: boolean) =>
    cn(
      "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors",
      on ? "bg-surface text-fg shadow-sm" : "text-fg-subtle hover:text-fg",
    );
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-subtle shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface px-3 py-2">
        <div className="flex gap-0.5 rounded-lg bg-muted p-0.5" role="group" aria-label="Preview device">
          <button className={seg(device === "desktop")} onClick={() => setDevice("desktop")} aria-pressed={device === "desktop"}>
            <Monitor className="size-3.5" /> Desktop
          </button>
          <button className={seg(device === "mobile")} onClick={() => setDevice("mobile")} aria-pressed={device === "mobile"}>
            <Smartphone className="size-3.5" /> Mobile
          </button>
        </div>
        <div className="flex items-center gap-2">
          <ProviderBadge provider={provider} identity={fromEmail} className="hidden md:inline-flex" />
          <button
            className={seg(false) + " border border-line"}
            onClick={() => setDark((d) => !d)}
            aria-pressed={dark}
            aria-label="Toggle dark-mode preview"
          >
            {dark ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />} {dark ? "Light" : "Dark"}
          </button>
        </div>
      </div>
      <div className="flex justify-center p-4 sm:p-6">
        <div
          className={cn(
            "w-full overflow-hidden border border-line bg-surface shadow-md transition-[max-width] duration-300 ease-[var(--ease-standard)]",
            device === "mobile" ? "max-w-[375px] rounded-[28px]" : "max-w-[720px] rounded-lg",
          )}
        >
          <div className="flex items-start gap-3 border-b border-line-subtle px-4 py-3">
            <Avatar name={fromName} size={36} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <p className="truncate text-sm font-semibold text-fg">{fromName}</p>
                <p className="shrink-0 text-xs text-fg-subtle">10:24</p>
              </div>
              <p className="truncate text-xs text-fg-subtle">
                {fromEmail} · via {providers[provider].short}
              </p>
              <p className="mt-1 truncate text-sm font-medium text-fg">{subject}</p>
              {previewText && <p className="truncate text-sm text-fg-subtle">{previewText}</p>}
            </div>
          </div>
          <iframe
            title={`Email preview: ${subject}`}
            sandbox=""
            srcDoc={doc}
            className={cn("block w-full bg-white", device === "mobile" ? "h-[520px]" : "h-[460px]")}
          />
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Campaign activity timeline                                          */
/* ------------------------------------------------------------------ */

export type ActivityKind = "created" | "scheduled" | "started" | "progress" | "paused" | "bounce" | "complaint" | "unsubscribe" | "click" | "completed" | "failed" | "cancelled";

export interface ActivityEvent {
  id: string;
  kind: ActivityKind;
  title: string;
  detail?: string;
  time: string;
  actor?: string;
}

const activityMap: Record<ActivityKind, { Icon: React.ComponentType<{ className?: string }>; cls: string }> = {
  created: { Icon: CircleDot, cls: "bg-subtle text-fg-muted" },
  scheduled: { Icon: Clock, cls: "bg-info-soft text-info" },
  started: { Icon: Send, cls: "bg-accent-soft text-accent" },
  progress: { Icon: Send, cls: "bg-accent-soft text-accent" },
  paused: { Icon: PauseCircle, cls: "bg-warning-soft text-warning" },
  bounce: { Icon: Ban, cls: "bg-danger-soft text-danger" },
  complaint: { Icon: ShieldAlert, cls: "bg-danger-soft text-danger" },
  unsubscribe: { Icon: UserMinus, cls: "bg-subtle text-fg-muted" },
  click: { Icon: MousePointerClick, cls: "bg-secondary-soft text-secondary" },
  completed: { Icon: Check, cls: "bg-success-soft text-success" },
  failed: { Icon: XCircle, cls: "bg-danger-soft text-danger" },
  cancelled: { Icon: XCircle, cls: "bg-subtle text-fg-muted" },
};

export function CampaignActivityTimeline({ events }: { events: ActivityEvent[] }) {
  return (
    <ol className="relative" aria-label="Campaign activity">
      {events.map((e, i) => {
        const m = activityMap[e.kind];
        const last = i === events.length - 1;
        return (
          <li key={e.id} className="relative flex gap-3 pb-5 last:pb-0">
            {!last && <span className="absolute left-[13px] top-7 h-[calc(100%-20px)] w-px bg-line" aria-hidden />}
            <span className={cn("relative z-[1] flex size-7 shrink-0 items-center justify-center rounded-full ring-4 ring-surface", m.cls)}>
              <m.Icon className="size-3.5" />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="text-sm font-medium text-fg">{e.title}</p>
                <time className="tabular shrink-0 text-xs text-fg-subtle">{e.time}</time>
              </div>
              {e.detail && <p className="mt-0.5 text-sm text-fg-muted">{e.detail}</p>}
              {e.actor && <p className="mt-0.5 text-xs text-fg-subtle">by {e.actor}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

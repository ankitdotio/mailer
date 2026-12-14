"use client";

import * as React from "react";
import * as RadioPrimitive from "@radix-ui/react-radio-group";
import { AlertTriangle, ArrowRight, CheckCircle2, Clock, Globe, Inbox, Lock, RefreshCw, ShieldCheck, Unplug, XCircle } from "lucide-react";
import { cn, focusRing, transition } from "../lib/cn";
import { Badge, type BadgeTone } from "../components/misc";
import { Button } from "../components/button";
import { Spinner } from "../components/spinner";

/* ------------------------------------------------------------------ */
/* Provider registry                                                   */
/* ------------------------------------------------------------------ */

export type ProviderId = "ses" | "gmail" | "microsoft" | "zoho";
export type SendingModel = "domain" | "mailbox";

export const providers: Record<
  ProviderId,
  { name: string; short: string; model: SendingModel; modelLabel: string; glyph: string; tone: string; soft: string; blurb: string }
> = {
  ses: {
    name: "Amazon SES",
    short: "SES",
    model: "domain",
    modelLabel: "Verified domain",
    glyph: "SES",
    tone: "text-ses",
    soft: "bg-ses-soft",
    blurb: "High-volume campaigns and transactional email from your verified domain.",
  },
  gmail: {
    name: "Gmail / Google Workspace",
    short: "Gmail",
    model: "mailbox",
    modelLabel: "Connected mailbox",
    glyph: "G",
    tone: "text-gmail",
    soft: "bg-gmail-soft",
    blurb: "Send one-to-one and small outreach from your own Google mailbox.",
  },
  microsoft: {
    name: "Microsoft Outlook / 365",
    short: "Outlook",
    model: "mailbox",
    modelLabel: "Connected mailbox",
    glyph: "M",
    tone: "text-microsoft",
    soft: "bg-microsoft-soft",
    blurb: "Send one-to-one and small outreach from Outlook.com or Microsoft 365.",
  },
  zoho: {
    name: "Zoho Mail",
    short: "Zoho",
    model: "mailbox",
    modelLabel: "Connected mailbox",
    glyph: "Z",
    tone: "text-zoho",
    soft: "bg-zoho-soft",
    blurb: "Send one-to-one and small outreach from your Zoho mailbox.",
  },
};

/* ------------------------------------------------------------------ */
/* ProviderLogo                                                        */
/* ------------------------------------------------------------------ */

/**
 * Neutral provider mark. Pass `logoSrc` with the provider's official asset
 * (used under that provider's brand guidelines) when available; the monogram
 * tile is the fallback and the default in this design system.
 */
export function ProviderLogo({ provider, size = 32, logoSrc, className }: { provider: ProviderId; size?: number; logoSrc?: string; className?: string }) {
  const p = providers[provider];
  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center rounded-md ring-1 ring-inset ring-line", p.soft, className)}
      style={{ width: size, height: size }}
      aria-hidden
    >
      {logoSrc ? (
        <img src={logoSrc} alt="" width={size * 0.6} height={size * 0.6} />
      ) : (
        <span className={cn("font-semibold tracking-[-0.02em]", p.tone)} style={{ fontSize: p.glyph.length > 1 ? size * 0.3 : size * 0.48 }}>
          {p.glyph}
        </span>
      )}
    </span>
  );
}

/** Compact route label used on every sender, campaign and message row. */
export function ProviderBadge({ provider, identity, className }: { provider: ProviderId; identity?: string; className?: string }) {
  const p = providers[provider];
  return (
    <span
      className={cn(
        "inline-flex h-6 max-w-full items-center gap-1.5 rounded-full border border-line bg-surface pl-0.5 pr-2 text-xs font-medium text-fg",
        className,
      )}
      title={`${p.name}${identity ? ` · ${identity}` : ""}`}
    >
      <ProviderLogo provider={provider} size={20} className="rounded-full ring-0" />
      <span>{p.short}</span>
      {identity && (
        <>
          <span className="text-fg-placeholder" aria-hidden>
            ·
          </span>
          <span className="truncate font-normal text-fg-muted">{identity}</span>
        </>
      )}
    </span>
  );
}

export function SendingModelTag({ model }: { model: SendingModel }) {
  return model === "domain" ? (
    <Badge tone="neutral" size="sm" icon={<Globe />}>
      Verified domain
    </Badge>
  ) : (
    <Badge tone="neutral" size="sm" icon={<Inbox />}>
      Connected mailbox
    </Badge>
  );
}

/* ------------------------------------------------------------------ */
/* ConnectionStatus                                                    */
/* ------------------------------------------------------------------ */

export type ConnectionState =
  | "connected"
  | "connecting"
  | "verifying"
  | "pending"
  | "expiring"
  | "needs_reauth"
  | "expired"
  | "revoked"
  | "error"
  | "disconnected";

const connectionMap: Record<ConnectionState, { tone: BadgeTone; label: string; pulse?: boolean }> = {
  connected: { tone: "success", label: "Connected" },
  connecting: { tone: "info", label: "Connecting", pulse: true },
  verifying: { tone: "info", label: "Verifying", pulse: true },
  pending: { tone: "warning", label: "Pending DNS" },
  expiring: { tone: "warning", label: "Expires soon" },
  needs_reauth: { tone: "warning", label: "Needs reauthorization" },
  expired: { tone: "warning", label: "Expired" },
  revoked: { tone: "danger", label: "Revoked" },
  error: { tone: "danger", label: "Error" },
  disconnected: { tone: "neutral", label: "Not connected" },
};

export function ConnectionStatus({ state, label }: { state: ConnectionState; label?: string }) {
  const s = connectionMap[state];
  return (
    <Badge tone={s.tone} dot pulse={s.pulse}>
      {label ?? s.label}
    </Badge>
  );
}

/* ------------------------------------------------------------------ */
/* ProviderCard — connect / choose a provider                          */
/* ------------------------------------------------------------------ */

export function ProviderCard({
  provider,
  state = "disconnected",
  onConnect,
  connecting,
  detail,
}: {
  provider: ProviderId;
  state?: ConnectionState;
  onConnect?: () => void;
  connecting?: boolean;
  detail?: React.ReactNode;
}) {
  const p = providers[provider];
  const connected = state === "connected";
  return (
    <div
      className={cn(
        "group relative flex flex-col gap-4 rounded-lg border border-line bg-surface p-5 shadow-xs",
        transition,
        "hover:border-line-strong hover:shadow-sm",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <ProviderLogo provider={provider} size={40} />
        <ConnectionStatus state={state} />
      </div>
      <div>
        <h3 className="text-base font-semibold text-fg">{p.name}</h3>
        <p className="mt-1 text-sm text-fg-muted">{p.blurb}</p>
      </div>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-4">
        <SendingModelTag model={p.model} />
        {connected ? (
          <Button variant="secondary" size="sm">
            Manage
          </Button>
        ) : (
          <Button size="sm" variant={p.model === "domain" ? "primary" : "secondary"} loading={connecting} onClick={onConnect} trailingIcon={<ArrowRight />}>
            {p.model === "domain" ? "Add domain" : "Connect"}
          </Button>
        )}
      </div>
      {detail && <div className="text-xs text-fg-subtle">{detail}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* OAuthConnectionCard — a connected mailbox                           */
/* ------------------------------------------------------------------ */

export interface OAuthConnection {
  provider: Exclude<ProviderId, "ses">;
  email: string;
  state: ConnectionState;
  scopes: { scope: string; why: string }[];
  connectedAt: string;
  lastUsed?: string;
  sentToday: number;
  /** Mailer's per-mailbox cap. Omit until the cap is configured for the plan. */
  dailyLimit?: number;
  dataCenter?: string;
}

export function OAuthConnectionCard({
  connection,
  onReconnect,
  onDisconnect,
}: {
  connection: OAuthConnection;
  onReconnect?: () => void;
  onDisconnect?: () => void;
}) {
  const p = providers[connection.provider];
  const broken = connection.state === "needs_reauth" || connection.state === "expired" || connection.state === "revoked" || connection.state === "error";
  const pct = connection.dailyLimit ? Math.min(100, (connection.sentToday / connection.dailyLimit) * 100) : 0;
  return (
    <div className={cn("overflow-hidden rounded-lg border bg-surface shadow-xs", broken ? "border-danger-border" : "border-line")}>
      {broken && (
        <div className="flex items-center gap-2 border-b border-danger-border bg-danger-soft px-4 py-2 text-sm text-danger-fg">
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          <span className="flex-1">
            {p.short} stopped accepting Mailer&apos;s access. Sends from this mailbox are paused.
          </span>
        </div>
      )}
      <div className="flex flex-wrap items-start gap-4 p-5">
        <ProviderLogo provider={connection.provider} size={40} />
        <div className="min-w-[240px] flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate text-base font-semibold text-fg">{connection.email}</p>
            <ConnectionStatus state={connection.state} />
          </div>
          <p className="mt-0.5 text-sm text-fg-muted">
            {p.name} · Connected {connection.connectedAt}
            {connection.lastUsed && ` · Last send ${connection.lastUsed}`}
            {connection.dataCenter && ` · ${connection.dataCenter} data centre`}
          </p>
        </div>
        <div className="flex gap-2">
          {broken ? (
            <Button size="sm" leadingIcon={<RefreshCw />} onClick={onReconnect}>
              Reconnect
            </Button>
          ) : (
            <Button size="sm" variant="secondary" leadingIcon={<RefreshCw />} onClick={onReconnect}>
              Refresh access
            </Button>
          )}
          <Button size="sm" variant="ghost" leadingIcon={<Unplug />} onClick={onDisconnect}>
            Disconnect
          </Button>
        </div>
      </div>
      <div className="grid gap-px border-t border-line-subtle bg-line-subtle sm:grid-cols-2">
        <div className="bg-surface p-4">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-fg-subtle">
            <ShieldCheck className="size-3.5" aria-hidden /> Permissions granted
          </p>
          <ul className="space-y-1.5">
            {connection.scopes.map((s) => (
              <li key={s.scope} className="text-sm">
                <code className="rounded-xs bg-subtle px-1 py-0.5 font-mono text-[12px] text-fg">{s.scope}</code>
                <span className="ml-2 text-fg-muted">{s.why}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 flex items-center gap-1 text-xs text-fg-subtle">
            <Lock className="size-3" aria-hidden /> Mailer can send as you. It cannot read your inbox.
          </p>
        </div>
        <div className="bg-surface p-4">
          <p className="mb-2 text-xs font-medium text-fg-subtle">{connection.dailyLimit ? "Today's sending allowance" : "Sent today"}</p>
          {connection.dailyLimit ? (
            <>
              <QuotaBarInline used={connection.sentToday} limit={connection.dailyLimit} />
              <span className="sr-only">{Math.round(pct)}% used</span>
            </>
          ) : (
            <p className="tabular text-sm">
              <span className="font-semibold text-fg">{connection.sentToday.toLocaleString("en-IN")}</span>
              <span className="text-fg-subtle"> emails</span>
            </p>
          )}
          <p className="mt-2 text-xs text-fg-subtle">
            {p.short}&apos;s own sending limits and policies apply to this mailbox. For bulk campaigns, use a verified domain with Amazon SES.
          </p>
        </div>
      </div>
    </div>
  );
}

function QuotaBarInline({ used, limit }: { used: number; limit: number }) {
  const pct = Math.min(100, (used / limit) * 100);
  const tone = pct >= 100 ? "bg-danger" : pct >= 80 ? "bg-warning" : "bg-accent";
  return (
    <div>
      <p className="tabular text-sm">
        <span className="font-semibold text-fg">{used.toLocaleString("en-IN")}</span>
        <span className="text-fg-subtle"> / {limit.toLocaleString("en-IN")} emails</span>
      </p>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full transition-[width] duration-500", tone)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* SendingProviderSelector — choose the route for a campaign           */
/* ------------------------------------------------------------------ */

export type Eligibility =
  | { status: "eligible"; note?: string }
  | { status: "limited"; remaining: number; limit: number; note?: string }
  | { status: "blocked"; reason: string; fixLabel?: string; onFix?: () => void }
  | { status: "checking" };

export interface SendingRoute {
  id: string;
  provider: ProviderId;
  identity: string; // domain or mailbox address
  eligibility: Eligibility;
}

export function SendingProviderSelector({
  routes,
  value,
  onValueChange,
  recipientCount,
  fromAddress,
}: {
  routes: SendingRoute[];
  value?: string;
  onValueChange?: (id: string) => void;
  recipientCount: number;
  fromAddress?: string;
}) {
  const chosen = routes.find((r) => r.id === value);
  return (
    <div className="space-y-3">
      <RadioPrimitive.Root value={value} onValueChange={onValueChange} className="grid gap-2" aria-label="Sending route">
        {routes.map((r) => {
          const p = providers[r.provider];
          const e = r.eligibility;
          const disabled = e.status === "blocked" || e.status === "checking";
          return (
            <div key={r.id} className="relative">
              <RadioPrimitive.Item
                value={r.id}
                disabled={disabled}
                className={cn(
                  "group flex w-full items-center gap-3.5 rounded-lg border border-line bg-surface p-3.5 text-left",
                  transition,
                  focusRing,
                  "is-hover:border-line-strong",
                  "data-[state=checked]:border-accent data-[state=checked]:ring-1 data-[state=checked]:ring-accent",
                  "disabled:cursor-not-allowed disabled:bg-subtle",
                )}
              >
                <span className="flex size-4 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface group-data-[state=checked]:border-[5px] group-data-[state=checked]:border-accent group-disabled:opacity-40" />
                <ProviderLogo provider={r.provider} size={36} className={cn(disabled && "opacity-60")} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className={cn("text-base font-medium", disabled ? "text-fg-muted" : "text-fg")}>{p.name}</span>
                    <SendingModelTag model={p.model} />
                  </span>
                  <span className="mt-0.5 block truncate text-sm text-fg-muted">{r.identity}</span>
                </span>
                <EligibilityVerdict eligibility={e} recipients={recipientCount} />
              </RadioPrimitive.Item>
              {e.status === "blocked" && e.fixLabel && (
                // The fix action sits outside the disabled radio so it stays clickable.
                <div className="flex justify-end px-3.5 pt-1.5">
                  <Button variant="link" size="sm" onClick={e.onFix} trailingIcon={<ArrowRight />}>
                    {e.fixLabel}
                  </Button>
                </div>
              )}
            </div>
          );
        })}
      </RadioPrimitive.Root>
      {chosen && fromAddress && (
        <p className="flex items-start gap-2 rounded-md bg-subtle px-3 py-2.5 text-sm text-fg-muted">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
          <span>
            These <span className="tabular font-semibold text-fg">{recipientCount.toLocaleString("en-IN")}</span> emails will be sent by{" "}
            <span className="font-semibold text-fg">{providers[chosen.provider].name}</span> from{" "}
            <span className="font-medium text-fg">{fromAddress}</span>.
          </span>
        </p>
      )}
    </div>
  );
}

export function EligibilityVerdict({ eligibility: e, recipients }: { eligibility: Eligibility; recipients?: number }) {
  if (e.status === "checking")
    return (
      <span className="flex shrink-0 items-center gap-1.5 text-xs text-fg-subtle">
        <Spinner size={14} /> Checking
      </span>
    );
  if (e.status === "eligible")
    return (
      <span className="flex shrink-0 flex-col items-end gap-0.5 text-right">
        <Badge tone="success" icon={<CheckCircle2 />}>
          Eligible
        </Badge>
        {e.note && <span className="text-xs text-fg-subtle">{e.note}</span>}
      </span>
    );
  if (e.status === "limited") {
    const enough = recipients === undefined || recipients <= e.remaining;
    return (
      <span className="flex shrink-0 flex-col items-end gap-0.5 text-right">
        <Badge tone={enough ? "warning" : "danger"} icon={<Clock />}>
          {e.remaining.toLocaleString("en-IN")} of {e.limit.toLocaleString("en-IN")} left today
        </Badge>
        <span className="text-xs text-fg-subtle">{e.note ?? (enough ? "Within today's limit" : "Not enough for this send")}</span>
      </span>
    );
  }
  return (
    <span className="flex max-w-56 shrink-0 flex-col items-end gap-0.5 text-right">
      <Badge tone="neutral" icon={<XCircle />}>
        Not available
      </Badge>
      <span className="text-xs text-fg-subtle">{e.reason}</span>
    </span>
  );
}

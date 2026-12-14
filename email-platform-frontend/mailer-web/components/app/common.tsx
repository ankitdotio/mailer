"use client";

import * as React from "react";
import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { Badge, ConnectionStatus, Tooltip, cn, type ConnectionState } from "@mailer/ui";
import { API_MODE, type ProviderState } from "@/lib/api";
import { statusInfo } from "@/lib/integrations";

/** Shown wherever figures come from the demo transport rather than the API. */
export function DemoDataBadge() {
  if (API_MODE !== "demo") return null;
  return (
    <Tooltip content="Sample figures. Real data appears once the Mailer API is connected.">
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- tooltip trigger: focusable so keyboard users can open the tooltip */}
      <span tabIndex={0} className="inline-flex outline-none focus-visible:shadow-[var(--ring-focus)]">
        <Badge tone="warning" icon={<FlaskConical />}>
          Demo data
        </Badge>
      </span>
    </Tooltip>
  );
}

export const providerName = { ses: "Amazon SES", gmail: "Gmail", microsoft: "Microsoft Outlook", zoho: "Zoho Mail" } as const;

const stateMap: Record<ProviderState, ConnectionState> = {
  not_connected: "disconnected",
  connecting: "connecting",
  connected: "connected",
  expired: "expired",
  revoked: "revoked",
  needs_reauth: "needs_reauth",
  error: "error",
};

export function ProviderStateBadge({ state, isSes }: { state: ProviderState; isSes?: boolean }) {
  if (isSes && state === "not_connected") return <ConnectionStatus state="disconnected" label="No verified domain" />;
  return <ConnectionStatus state={stateMap[state]} label={statusInfo[state].label} />;
}

/** A card-shaped link with the standard interactive treatment. */
export function CardLink({ href, className, children, label }: { href: string; className?: string; children: React.ReactNode; label?: string }) {
  return (
    <Link
      href={href}
      className={cn(
        "group block rounded-lg outline-none transition-[transform,box-shadow] duration-150 hover:-translate-y-px focus-visible:shadow-[var(--ring-focus)] [&>*]:transition-[border-color,box-shadow] [&>*]:duration-150 hover:[&>*]:border-line-strong hover:[&>*]:shadow-sm",
        className,
      )}
    >
      {children}
      {label && <span className="sr-only">{label}</span>}
    </Link>
  );
}

export const fmt = (n: number) => n.toLocaleString("en-IN");
export const pct = (a: number, b: number) => (b ? `${((a / b) * 100).toFixed(1)}%` : "—");
export const delta = (now: number, before: number) => (before ? ((now - before) / before) * 100 : undefined);

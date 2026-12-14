"use client";

import { AlertCircle, CheckCircle2, Circle, Clock, RefreshCw } from "lucide-react";
import { cn } from "../lib/cn";
import { Badge, CopyButton, ScrollRegion } from "../components/misc";
import { Button } from "../components/button";
import { Spinner } from "../components/spinner";

export type CheckStatus = "verified" | "pending" | "failed" | "checking" | "recommended";

export interface DomainCheck {
  key: string;
  label: string;
  status: CheckStatus;
  detail: string;
  required: boolean;
}

export type DomainState = "verified" | "pending" | "partial" | "failed";

const domainState: Record<DomainState, { tone: "success" | "warning" | "danger" | "info"; label: string }> = {
  verified: { tone: "success", label: "Verified" },
  pending: { tone: "warning", label: "Pending DNS" },
  partial: { tone: "info", label: "Ready to send · improvements available" },
  failed: { tone: "danger", label: "Verification failed" },
};

function CheckIcon({ status }: { status: CheckStatus }) {
  switch (status) {
    case "verified":
      return <CheckCircle2 className="size-4 text-success" aria-label="Verified" />;
    case "failed":
      return <AlertCircle className="size-4 text-danger" aria-label="Failed" />;
    case "checking":
      return <Spinner size={16} className="text-info" label="Checking" />;
    case "pending":
      return <Clock className="size-4 text-warning" aria-label="Pending" />;
    default:
      return <Circle className="size-4 text-fg-placeholder" aria-label="Recommended" />;
  }
}

/** Summary card for a sending domain: overall state + each authentication check. */
export function DomainVerificationStatus({
  domain,
  state,
  checks,
  lastChecked,
  onRecheck,
  rechecking,
}: {
  domain: string;
  state: DomainState;
  checks: DomainCheck[];
  lastChecked: string;
  onRecheck?: () => void;
  rechecking?: boolean;
}) {
  const s = domainState[state];
  const done = checks.filter((c) => c.status === "verified").length;
  return (
    <div className="rounded-lg border border-line bg-surface shadow-xs">
      <div className="flex flex-wrap items-center gap-3 border-b border-line-subtle p-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-mono text-[15px] font-medium text-fg">{domain}</p>
            <Badge tone={s.tone} dot pulse={state === "pending"}>
              {s.label}
            </Badge>
          </div>
          <p className="mt-0.5 text-sm text-fg-subtle">
            <span className="tabular">{done} of {checks.length}</span> checks passing · Last checked {lastChecked}
          </p>
        </div>
        <Button variant="secondary" size="sm" leadingIcon={<RefreshCw />} loading={rechecking} onClick={onRecheck}>
          Check DNS now
        </Button>
      </div>
      <ul className="divide-y divide-line-subtle">
        {checks.map((c) => (
          <li key={c.key} className="flex items-start gap-3 px-4 py-3">
            <span className="mt-0.5">
              <CheckIcon status={c.status} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-sm font-medium text-fg">
                {c.label}
                {!c.required && (
                  <Badge size="sm" tone="neutral">
                    Recommended
                  </Badge>
                )}
              </p>
              <p className={cn("text-sm", c.status === "failed" ? "text-danger-fg" : "text-fg-muted")}>{c.detail}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export interface DnsRecord {
  type: "CNAME" | "TXT" | "MX";
  host: string;
  value: string;
  priority?: number;
  status: CheckStatus;
  purpose: string;
}

/** DNS records the customer must publish, with copy buttons and per-record status. */
export function DnsRecordTable({ records }: { records: DnsRecord[] }) {
  return (
    <ScrollRegion label="DNS records" className="relative rounded-lg border border-line bg-surface shadow-xs">
      <table className="w-full min-w-[720px] text-sm">
        <caption className="sr-only">DNS records to add at your DNS provider</caption>
        <thead className="bg-subtle">
          <tr className="border-b border-line text-left text-xs font-medium text-fg-subtle">
            <th scope="col" className="h-9 px-4">Status</th>
            <th scope="col" className="px-4">Type</th>
            <th scope="col" className="px-4">Host / name</th>
            <th scope="col" className="px-4">Value</th>
            <th scope="col" className="px-4">Purpose</th>
          </tr>
        </thead>
        <tbody>
          {records.map((r, i) => (
            <tr key={i} className="border-b border-line-subtle align-top last:border-0">
              <td className="px-4 py-3">
                <CheckIcon status={r.status} />
              </td>
              <td className="px-4 py-3">
                <span className="rounded-xs bg-subtle px-1.5 py-0.5 font-mono text-[12px] font-medium text-fg ring-1 ring-inset ring-line">{r.type}</span>
              </td>
              <td className="px-4 py-2">
                <div className="flex max-w-[220px] items-center gap-1">
                  <code className="truncate font-mono text-[12.5px] text-fg" title={r.host}>
                    {r.host}
                  </code>
                  <CopyButton value={r.host} label={`Copy host for ${r.type} record`} />
                </div>
              </td>
              <td className="px-4 py-2">
                <div className="flex max-w-[280px] items-center gap-1">
                  <code className="truncate font-mono text-[12.5px] text-fg-muted" title={r.value}>
                    {r.priority !== undefined && <span className="text-fg-subtle">{r.priority} </span>}
                    {r.value}
                  </code>
                  <CopyButton value={r.value} label={`Copy value for ${r.type} record`} />
                </div>
              </td>
              <td className="px-4 py-3 text-fg-muted">{r.purpose}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

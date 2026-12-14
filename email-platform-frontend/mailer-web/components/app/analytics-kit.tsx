"use client";

import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import { Check, ChevronDown, Download, Minus, Info } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DropdownContent,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger,
  Input,
  Tabs,
  TabsList,
  TabsTrigger,
  Tooltip,
  cn,
  useToast, ScrollRegion} from "@mailer/ui";
import { ApiError, type CapabilityKey, type DeliveryBreakdown, type ExportFormat, type MetricValue, type ProviderCapabilities, type ProviderKey, type RateReading, type Thresholds } from "@/lib/api";
import { addDays, capabilityLabels, daysBetween, fmtDateTime, fmtN, metricInfo, pctOf, presetRange, ratio, todayInTz, type RangePreset } from "@/lib/analytics";
import { saveFile, SaveCancelled } from "@/lib/save-file";
import { providerName } from "./common";

/* ---------- date range ---------- */

export interface RangeValue {
  preset: RangePreset;
  from: string;
  to: string;
}

export function useRange(initial: Exclude<RangePreset, "custom"> = "30d") {
  return React.useState<RangeValue>(() => ({ preset: initial, ...presetRange(initial) }));
}

/** Preset tabs plus a custom from/to. Only reports a custom range once it's valid. */
export function RangeControl({ value, onChange, maxDays = 366, minDate }: { value: RangeValue; onChange: (v: RangeValue) => void; maxDays?: number; minDate?: string }) {
  const today = todayInTz();
  const [draft, setDraft] = React.useState({ from: value.from, to: value.to });
  const [err, setErr] = React.useState<string | null>(null);
  useOnChange([value.from, value.to], () => setDraft({ from: value.from, to: value.to }));
  const apply = (from: string, to: string) => {
    setDraft({ from, to });
    if (!from || !to) return setErr("Choose both dates.");
    if (from > to) return setErr("The start date is after the end date.");
    if (to > today) return setErr("The range can't end in the future.");
    if (minDate && from < minDate) return setErr(`Data is kept from ${minDate}.`);
    if (daysBetween(from, to) > maxDays) return setErr(`Choose ${maxDays} days or fewer.`);
    setErr(null);
    onChange({ preset: "custom", from, to });
  };
  return (
    <div className="flex flex-wrap items-start gap-2">
      <Tabs
        value={value.preset}
        onValueChange={(v) => {
          if (v === "custom") return onChange({ ...value, preset: "custom" });
          setErr(null);
          onChange({ preset: v as RangePreset, ...presetRange(v as Exclude<RangePreset, "custom">) });
        }}
      >
        <TabsList variant="segmented" aria-label="Date range">
          <TabsTrigger value="7d">7 days</TabsTrigger>
          <TabsTrigger value="30d">30 days</TabsTrigger>
          {maxDays >= 90 && <TabsTrigger value="90d">90 days</TabsTrigger>}
          <TabsTrigger value="custom">Custom</TabsTrigger>
        </TabsList>
      </Tabs>
      {value.preset === "custom" && (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5">
            <Input type="date" aria-label="Start date" size="sm" value={draft.from} min={minDate} max={today} onChange={(e) => apply(e.target.value, draft.to)} className="w-[9.5rem]" />
            <span className="text-sm text-fg-subtle">to</span>
            <Input type="date" aria-label="End date" size="sm" value={draft.to} min={minDate} max={today} onChange={(e) => apply(draft.from, e.target.value)} className="w-[9.5rem]" aria-invalid={!!err} />
          </div>
          {err && <p role="alert" className="text-xs text-danger-fg">{err}</p>}
        </div>
      )}
    </div>
  );
}

export const rangeLabel = (r: { from: string; to: string }) => {
  const f = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return r.from === r.to ? f(r.from) : `${f(r.from)} – ${f(r.to)}`;
};

export { addDays };

/* ---------- metrics ---------- */

export function availabilityText(m: MetricValue, accepted?: number) {
  if (m.availability === "unavailable") return "Not reported by these providers";
  if (m.availability === "tracking_off") return "Tracking was off";
  if (m.availability === "partial") return `Amazon SES only · ${fmtN(m.notCovered)} mailbox message${m.notCovered === 1 ? "" : "s"} not covered`;
  void accepted;
  return null;
}

/** One metric. Shows "Not reported" rather than a number when no provider reports it. */
export function MetricTile({ m, rateOf, prev, invert, className }: { m: MetricValue; rateOf?: "basis"; prev?: number | null; invert?: boolean; className?: string }) {
  const info = metricInfo[m.key];
  const unavailable = m.value === null;
  const rate = rateOf && m.value !== null && m.basis ? ratio(m.value, m.basis, m.key === "complaints" ? 3 : m.key === "bounces" || m.key === "unsubscribes" || m.key === "failed" ? 2 : 1) : null;
  const note = availabilityText(m);
  const delta = !unavailable && prev !== undefined && prev !== null && prev > 0 ? ((m.value! - prev) / prev) * 100 : undefined;
  return (
    <div className={cn("flex min-w-0 flex-col rounded-lg border border-line bg-surface p-4", className)}>
      <div className="flex items-center gap-1.5">
        <p className="truncate text-sm text-fg-muted">{info.label}</p>
        <Tooltip content={<span className="block max-w-64">{info.help}</span>}>
          <button type="button" aria-label={`About ${info.label}`} className="text-fg-subtle hover:text-fg">
            <Info className="size-3.5" />
          </button>
        </Tooltip>
      </div>
      {unavailable ? (
        <p className="mt-1 text-lg font-semibold text-fg-subtle">Not reported</p>
      ) : (
        <div className="mt-1 flex items-baseline gap-2">
          <p className="tabular text-2xl font-semibold tracking-[-0.02em] text-fg">{rate ?? fmtN(m.value!)}</p>
          {rate && <p className="tabular text-sm text-fg-muted">{fmtN(m.value!)}</p>}
        </div>
      )}
      <div className="mt-1 space-y-0.5 text-xs text-fg-subtle">
        {rate && <p>of {fmtN(m.basis)} {m.key === "complaints" ? "delivered" : m.key === "delivered" || m.key === "bounces" ? "accepted by Amazon SES" : m.key === "accepted" || m.key === "failed" ? "attempted" : "delivered or accepted"}</p>}
        {m.total !== undefined && m.total !== m.value && <p>{fmtN(m.total)} in total, with repeats</p>}
        {note && <p className={cn(m.availability === "partial" && "text-warning-fg")}>{note}</p>}
        {delta !== undefined && Number.isFinite(delta) && (
          <p className={cn((invert ? delta < 0 : delta > 0) ? "text-success-fg" : delta === 0 ? "" : "text-fg-muted")}>
            {delta > 0 ? "+" : ""}
            {delta.toFixed(1)}% vs previous period
          </p>
        )}
      </div>
    </div>
  );
}

/* ---------- delivery breakdown ---------- */

const parts = [
  { key: "delivered", label: "Delivered", cls: "bg-success", help: "The recipient's server accepted it (Amazon SES)." },
  { key: "bounced", label: "Bounced", cls: "bg-danger", help: "Hard bounces and soft bounces SES stopped retrying." },
  { key: "deferred", label: "Delayed", cls: "bg-warning", help: "SES is still retrying." },
  { key: "awaiting", label: "Awaiting result", cls: "bg-fg-subtle/50", help: "Accepted by SES; no outcome yet." },
  { key: "notReported", label: "Accepted, outcome not reported", cls: "bg-accent/60", help: "Accepted by Gmail, Microsoft or Zoho, which don't report delivery." },
  { key: "failed", label: "Failed", cls: "bg-danger/50", help: "Refused before acceptance." },
] as const;

/** Submitted → accepted → outcome, keeping "accepted" and "delivered" apart. */
export function DeliveryBreakdownCard({ d, title = "Where messages ended up" }: { d: DeliveryBreakdown; title?: string }) {
  const total = d.submitted || 1;
  const unknown = d.awaiting + d.notReported;
  return (
    <Card>
      <CardHeader title={title} description="Acceptance by a provider isn't delivery. Only Amazon SES reports what happened after acceptance." />
      {d.submitted === 0 ? (
        <p className="mt-4 text-sm text-fg-muted">Nothing was submitted in this period.</p>
      ) : (
        <>
          <div className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-subtle" role="img" aria-label={parts.map((p) => `${p.label} ${fmtN(d[p.key])}`).join(", ")}>
            {parts.map((p) => (d[p.key] ? <div key={p.key} className={p.cls} style={{ width: `${(d[p.key] / total) * 100}%`, minWidth: 2 }} /> : null))}
          </div>
          <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <Row label="Submitted to provider" value={d.submitted} total={d.submitted} strong />
            <Row label="Accepted by provider" value={d.accepted} total={d.submitted} strong />
            {parts.map((p) => (
              <Row key={p.key} label={p.label} value={d[p.key]} total={d.submitted} dot={p.cls} help={p.help} />
            ))}
          </dl>
          <p className="mt-3 border-t border-line-subtle pt-3 text-xs text-fg-muted">
            Unknown or unavailable: <span className="tabular font-medium text-fg">{fmtN(unknown)}</span> ({fmtN(d.awaiting)} awaiting an Amazon SES result, {fmtN(d.notReported)} sent through mailbox providers that don&apos;t report delivery).
          </p>
        </>
      )}
    </Card>
  );
}

function Row({ label, value, total, dot, help, strong }: { label: string; value: number; total: number; dot?: string; help?: string; strong?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <dt className={cn("flex min-w-0 flex-1 items-center gap-2", strong ? "font-medium text-fg" : "text-fg-muted")} title={help}>
        {dot ? <span className={cn("size-2 shrink-0 rounded-[2px]", dot)} aria-hidden /> : <span className="w-2 shrink-0" aria-hidden />}
        <span className="truncate">{label}</span>
      </dt>
      <dd className="tabular text-fg">{fmtN(value)}</dd>
      <dd className="tabular w-14 text-right text-xs text-fg-subtle">{ratio(value, total)}</dd>
    </div>
  );
}

/* ---------- provider capabilities ---------- */

const capOrder: CapabilityKey[] = ["accepted", "failed", "delivered", "deferred", "bounces", "complaints", "opens", "clicks", "unsubscribes"];

export function SupportMark({ support }: { support: "provider" | "mailer" | "none" }) {
  if (support === "provider") return <span className="inline-flex items-center gap-1 text-success-fg"><Check className="size-3.5" aria-hidden />Provider</span>;
  if (support === "mailer") return <span className="inline-flex items-center gap-1 text-accent-fg"><Check className="size-3.5" aria-hidden />Mailer</span>;
  return <span className="inline-flex items-center gap-1 text-fg-subtle"><Minus className="size-3.5" aria-hidden />Not available</span>;
}

export function CapabilityTable({ caps, providers }: { caps: Record<ProviderKey, ProviderCapabilities>; providers?: ProviderKey[] }) {
  const list = providers ?? (Object.keys(caps) as ProviderKey[]);
  return (
    <ScrollRegion label="What each provider reports">
      <table className="w-full min-w-[560px] text-sm">
        <caption className="sr-only">What each provider reports</caption>
        <thead>
          <tr className="border-b border-line text-left text-xs text-fg-muted">
            <th scope="col" className="py-2 pr-3 font-medium">Event</th>
            {list.map((p) => (
              <th key={p} scope="col" className="px-3 py-2 font-medium">
                {providerName[p]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {capOrder.map((k) => (
            <tr key={k} className="border-b border-line-subtle last:border-0">
              <th scope="row" className="py-2 pr-3 text-left font-normal text-fg">
                {capabilityLabels[k]}
              </th>
              {list.map((p) => (
                <td key={p} className="px-3 py-2 text-xs">
                  <Tooltip content={<span className="block max-w-72">{caps[p][k].how}</span>}>
                    {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- tooltip trigger: focusable so keyboard users can open the tooltip */}
                    <span tabIndex={0} className="cursor-help rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent">
                      <SupportMark support={caps[p][k].support} />
                    </span>
                  </Tooltip>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-fg-muted">“Provider” figures come from the sending provider&apos;s events. “Mailer” figures come from Mailer&apos;s own tracking and unsubscribe handling. Hover or focus a cell for details.</p>
    </ScrollRegion>
  );
}

/* ---------- API-computed rates ---------- */

const rateTone = { healthy: "success", warning: "warning", critical: "danger", insufficient_data: "neutral" } as const;
const rateText = { healthy: "Healthy", warning: "Above warning level", critical: "Above pause level", insufficient_data: "Not enough volume" } as const;

/** Shows a rate and the status the API assigned. The browser doesn't judge it. */
export function RateCard({ title, reading, levels, thresholds, className }: { title: string; reading: RateReading; levels?: { warning: number; critical: number }; thresholds?: Thresholds; className?: string }) {
  return (
    <div className={cn("rounded-lg border border-line bg-surface p-4", className)}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm text-fg-muted">{title}</p>
        <Badge size="sm" tone={rateTone[reading.status]}>{rateText[reading.status]}</Badge>
      </div>
      <p className="tabular mt-1 text-2xl font-semibold tracking-[-0.02em] text-fg">{reading.value === null ? "—" : pctOf(reading.value)}</p>
      <p className="mt-1 text-xs text-fg-subtle">
        {reading.window} · {fmtN(reading.basis)} messages
      </p>
      {levels && thresholds && (
        <p className="mt-1 text-xs text-fg-subtle">
          Warning at {pctOf(levels.warning)}, pause at {pctOf(levels.critical)} · {thresholds.source}
        </p>
      )}
    </div>
  );
}

/* ---------- export ---------- */

export function ExportMenu({ label = "Export", run, sections }: { label?: string; run: (format: ExportFormat, section?: string) => Promise<{ blob: Blob; filename: string }>; sections?: { value: string; label: string }[] }) {
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const go = async (format: ExportFormat, section?: string) => {
    setBusy(true);
    try {
      const { blob, filename } = await run(format, section);
      await saveFile(filename, blob);
      toast({ tone: "success", title: "Export ready", description: filename });
    } catch (e) {
      if (e instanceof SaveCancelled) return;
      if (e instanceof ApiError && e.code === "demo_unavailable") toast({ tone: "warning", title: "Needs the Mailer API", description: e.message });
      else toast({ tone: "danger", title: "Export failed", description: e instanceof Error ? e.message : "Try again." });
    } finally {
      setBusy(false);
    }
  };
  return (
    <DropdownMenu>
      <DropdownTrigger asChild>
        <Button variant="secondary" size="sm" leadingIcon={<Download />} trailingIcon={<ChevronDown />} loading={busy}>
          {label}
        </Button>
      </DropdownTrigger>
      <DropdownContent align="end">
        {(sections ?? [{ value: "", label: "" }]).map((s) => (
          <React.Fragment key={s.value}>
            <DropdownItem onSelect={() => go("csv", s.value || undefined)}>{s.label ? `${s.label} · CSV` : "CSV"}</DropdownItem>
            {(!sections || s.value === "summary") && <DropdownItem onSelect={() => go("pdf", s.value || undefined)}>{s.label ? `${s.label} · PDF` : "PDF report"}</DropdownItem>}
          </React.Fragment>
        ))}
      </DropdownContent>
    </DropdownMenu>
  );
}

export function DataThrough({ at }: { at: string }) {
  return <p className="text-xs text-fg-subtle">Events processed up to {fmtDateTime(at)} IST. Later events appear on refresh.</p>;
}

export function useDebounced<T>(v: T, ms = 300) {
  const [d, setD] = React.useState(v);
  React.useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

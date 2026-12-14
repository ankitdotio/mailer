"use client";

import * as React from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { cn } from "../lib/cn";
import { chartPalette } from "../tokens/tokens";

/*
 * Dependency-free SVG charts.
 * Rules: series colours come from the categorical palette in order; every chart
 * has an accessible name and a visually hidden data table; values are never
 * conveyed by colour alone (legend labels + tooltip).
 */

export interface Series {
  name: string;
  values: number[];
  color?: string;
}

function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

const fmt = (n: number) =>
  n >= 1_00_00_000 ? `${(n / 1_00_00_000).toFixed(1)}Cr` : n >= 1_00_000 ? `${(n / 1_00_000).toFixed(1)}L` : n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : `${Number(n.toPrecision(3))}`;

const srFormat = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });

/** A table ignores width: 1px and grows to fit its cells, so the visually hidden wrapper is a div. */
function SrTable({ labels, series, format = srFormat }: { labels: string[]; series: Series[]; format?: (n: number) => string }) {
  return (
    <div className="sr-only">
    <table>
      <thead>
        <tr>
          <th>Period</th>
          {series.map((s) => (
            <th key={s.name}>{s.name}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {labels.map((l, i) => (
          <tr key={l}>
            <td>{l}</td>
            {series.map((s) => (
              <td key={s.name}>{s.values[i] === undefined ? "" : format(s.values[i]!)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
    </div>
  );
}

export function ChartLegend({ series }: { series: Series[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {series.map((s, i) => (
        <span key={s.name} className="inline-flex items-center gap-1.5 text-xs text-fg-muted">
          <span className="size-2 rounded-[2px]" style={{ background: s.color ?? chartPalette[i % chartPalette.length] }} />
          {s.name}
        </span>
      ))}
    </div>
  );
}

/* ---------- Area / line chart with hover crosshair ---------- */
export function AreaChart({
  labels,
  series,
  height = 220,
  title,
  area = true,
  formatValue = (n: number) => n.toLocaleString("en-IN"),
}: {
  labels: string[];
  series: Series[];
  height?: number;
  title: string;
  area?: boolean;
  formatValue?: (n: number) => string;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [w, setW] = React.useState(640);
  const [hover, setHover] = React.useState<number | null>(null);
  const gid = React.useId().replace(/:/g, "");

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const padL = 40, padR = 8, padT = 8, padB = 24;
  const max = niceMax(Math.max(...series.flatMap((s) => s.values)));
  const iw = Math.max(1, w - padL - padR);
  const ih = height - padT - padB;
  const x = (i: number) => padL + (labels.length <= 1 ? iw / 2 : (i / (labels.length - 1)) * iw);
  const y = (v: number) => padT + ih - (v / max) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * max);
  const step = Math.ceil(labels.length / Math.max(2, Math.floor(iw / 72)));

  const line = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join("");

  return (
    <div ref={ref} className="relative w-full">
      <svg
        width={w}
        height={height}
        role="img"
        aria-label={title}
        className="block overflow-visible"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const px = e.clientX - r.left - padL;
          const i = Math.round((px / iw) * (labels.length - 1));
          setHover(Math.max(0, Math.min(labels.length - 1, i)));
        }}
      >
        <defs>
          {series.map((s, si) => (
            <linearGradient key={s.name} id={`${gid}-g${si}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor={s.color ?? chartPalette[si % chartPalette.length]} stopOpacity={0.18} />
              <stop offset="100%" stopColor={s.color ?? chartPalette[si % chartPalette.length]} stopOpacity={0} />
            </linearGradient>
          ))}
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={w - padR} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" strokeDasharray={t === 0 ? undefined : "2 4"} />
            <text x={padL - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--fg-subtle)" className="tabular">
              {fmt(t)}
            </text>
          </g>
        ))}
        {labels.map((l, i) =>
          (i % step === 0 && (i === labels.length - 1 || labels.length - 1 - i >= step * 0.6)) || i === labels.length - 1 ? (
            <text key={l} x={x(i)} y={height - 6} textAnchor="middle" fontSize={11} fill="var(--fg-subtle)">
              {l}
            </text>
          ) : null,
        )}
        {series.map((s, si) => {
          const c = s.color ?? chartPalette[si % chartPalette.length];
          return (
            <g key={s.name}>
              {area && (
                <path d={`${line(s.values)}L${x(s.values.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill={`url(#${gid}-g${si})`} />
              )}
              <path d={line(s.values)} fill="none" stroke={c} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            </g>
          );
        })}
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + ih} stroke="var(--border-strong)" />
            {series.map((s, si) => (
              <circle
                key={s.name}
                cx={x(hover)}
                cy={y(s.values[hover] ?? 0)}
                r={4}
                fill="var(--bg-surface)"
                stroke={s.color ?? chartPalette[si % chartPalette.length]}
                strokeWidth={2}
              />
            ))}
          </g>
        )}
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute top-1 z-10 min-w-36 rounded-md border border-line bg-raised px-3 py-2 shadow-md"
          style={{ left: Math.min(x(hover) + 12, w - 160) }}
        >
          <p className="mb-1 text-xs font-medium text-fg">{labels[hover]}</p>
          {series.map((s, si) => (
            <p key={s.name} className="flex items-center justify-between gap-4 text-xs">
              <span className="inline-flex items-center gap-1.5 text-fg-muted">
                <span className="size-2 rounded-[2px]" style={{ background: s.color ?? chartPalette[si % chartPalette.length] }} />
                {s.name}
              </span>
              <span className="tabular font-medium text-fg">{formatValue(s.values[hover] ?? 0)}</span>
            </p>
          ))}
        </div>
      )}
      <SrTable labels={labels} series={series} format={formatValue} />
    </div>
  );
}

/* ---------- Bar chart (grouped) ---------- */
export function BarChart({ labels, series, height = 200, title }: { labels: string[]; series: Series[]; height?: number; title: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [w, setW] = React.useState(640);
  const [hover, setHover] = React.useState<number | null>(null);
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const padL = 40, padR = 8, padT = 8, padB = 24;
  const max = niceMax(Math.max(...series.flatMap((s) => s.values)));
  const iw = w - padL - padR;
  const ih = height - padT - padB;
  const band = iw / labels.length;
  const gap = Math.min(16, band * 0.3);
  const bw = Math.max(2, (band - gap) / series.length - 2);
  const y = (v: number) => padT + ih - (v / max) * ih;
  return (
    <div ref={ref} className="w-full">
      <svg width={w} height={height} role="img" aria-label={title} className="block">
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line x1={padL} x2={w - padR} y1={y(t * max)} y2={y(t * max)} stroke="var(--chart-grid)" strokeDasharray={t ? "2 4" : undefined} />
            <text x={padL - 8} y={y(t * max) + 4} textAnchor="end" fontSize={11} fill="var(--fg-subtle)">
              {fmt(t * max)}
            </text>
          </g>
        ))}
        {labels.map((l, i) => (
          <g key={l} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <rect x={padL + i * band} y={padT} width={band} height={ih} fill={hover === i ? "var(--bg-hover)" : "transparent"} />
            {series.map((s, si) => {
              const v = s.values[i] ?? 0;
              return (
                <rect
                  key={s.name}
                  x={padL + i * band + gap / 2 + si * (bw + 2)}
                  y={y(v)}
                  width={bw}
                  height={Math.max(0, y(0) - y(v))}
                  rx={Math.min(3, bw / 2)}
                  fill={s.color ?? chartPalette[si % chartPalette.length]}
                >
                  <title>{`${l} · ${s.name}: ${v.toLocaleString("en-IN")}`}</title>
                </rect>
              );
            })}
            <text x={padL + i * band + band / 2} y={height - 6} textAnchor="middle" fontSize={11} fill="var(--fg-subtle)">
              {l}
            </text>
          </g>
        ))}
      </svg>
      <SrTable labels={labels} series={series} />
    </div>
  );
}

/* ---------- Sparkline ---------- */
export function Sparkline({ values, color = "var(--chart-1)", width = 96, height = 28 }: { values: number[]; color?: string; width?: number; height?: number }) {
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * width, height - 2 - ((v - min) / span) * (height - 4)] as const);
  const d = pts.map(([px, py], i) => `${i ? "L" : "M"}${px},${py}`).join("");
  const last = pts.at(-1)!;
  return (
    <svg width={width} height={height} aria-hidden className="overflow-visible">
      <path d={`${d}L${width},${height}L0,${height}Z`} fill={color} fillOpacity={0.08} />
      <path d={d} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={last[0]} cy={last[1]} r={2.5} fill={color} />
    </svg>
  );
}

/* ---------- Bar list (ranked horizontal bars, e.g. top links) ---------- */
export function BarList({ items, valueLabel }: { items: { label: string; value: number; meta?: string }[]; valueLabel?: string }) {
  const max = Math.max(...items.map((i) => i.value)) || 1;
  return (
    <ul className="space-y-1.5" aria-label={valueLabel}>
      {items.map((it) => (
        <li key={it.label} className="relative flex h-8 items-center justify-between gap-3 overflow-hidden rounded-md px-2.5">
          <div className="absolute inset-y-0 left-0 rounded-md bg-accent-soft" style={{ width: `${(it.value / max) * 100}%` }} aria-hidden />
          <span className="relative truncate text-sm text-fg">{it.label}</span>
          <span className="tabular relative shrink-0 text-sm font-medium text-fg">
            {it.value.toLocaleString("en-IN")}
            {it.meta && <span className="ml-2 font-normal text-fg-subtle">{it.meta}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ---------- Metric card ---------- */
export interface MetricCardProps {
  label: string;
  value: string;
  /** Percent change vs previous period. */
  delta?: number;
  /** For rates where going up is bad (bounce, complaint). */
  invertDelta?: boolean;
  caption?: string;
  trend?: number[];
  icon?: React.ReactNode;
  loading?: boolean;
  className?: string;
}

export function MetricCard({ label, value, delta, invertDelta, caption, trend, icon, loading, className }: MetricCardProps) {
  const up = (delta ?? 0) >= 0;
  const good = invertDelta ? !up : up;
  return (
    <div className={cn("flex flex-col gap-3 rounded-lg border border-line bg-surface p-4 shadow-xs", className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-medium text-fg-muted [&_svg]:size-4 [&_svg]:text-fg-subtle">
          {icon}
          {label}
        </p>
        {delta !== undefined && !loading && (
          <span
            className={cn(
              "tabular inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-2xs font-semibold",
              good ? "bg-success-soft text-success-fg" : "bg-danger-soft text-danger-fg",
            )}
          >
            {up ? <ArrowUpRight className="size-3" aria-hidden /> : <ArrowDownRight className="size-3" aria-hidden />}
            <span className="sr-only">{up ? "Up" : "Down"}</span>
            {Math.abs(delta).toFixed(1)}%
          </span>
        )}
      </div>
      <div className="flex items-end justify-between gap-3">
        {loading ? (
          <div className="h-8 w-24 animate-shimmer rounded-md bg-[linear-gradient(90deg,var(--bg-muted)_0%,var(--bg-subtle)_50%,var(--bg-muted)_100%)] bg-[length:200%_100%]" />
        ) : (
          <p className="tabular text-[28px] font-semibold leading-8 tracking-[-0.02em] text-fg">{value}</p>
        )}
        {trend && !loading && <Sparkline values={trend} color={good ? "var(--chart-1)" : "var(--danger)"} />}
      </div>
      {caption && <p className="text-xs text-fg-subtle">{caption}</p>}
    </div>
  );
}

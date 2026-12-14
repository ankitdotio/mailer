import * as React from "react";
import { Check } from "lucide-react";
import { cn } from "../lib/cn";

type Tone = "accent" | "success" | "warning" | "danger";
const toneBar: Record<Tone, string> = {
  accent: "bg-accent",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
};
const toneStroke: Record<Tone, string> = {
  accent: "var(--accent)",
  success: "var(--success)",
  warning: "var(--warning)",
  danger: "var(--danger)",
};

export interface ProgressBarProps {
  value?: number; // 0–100; undefined = indeterminate
  tone?: Tone;
  size?: "sm" | "md";
  label?: string;
  showValue?: boolean;
  className?: string;
}

export function ProgressBar({ value, tone = "accent", size = "md", label, showValue, className }: ProgressBarProps) {
  const indeterminate = value === undefined;
  const pct = Math.max(0, Math.min(100, value ?? 0));
  return (
    <div className={cn("w-full", className)}>
      {(label || showValue) && (
        <div className="mb-1.5 flex items-center justify-between text-sm">
          {label && <span className="text-fg-muted">{label}</span>}
          {showValue && !indeterminate && <span className="tabular font-medium text-fg">{Math.round(pct)}%</span>}
        </div>
      )}
      <div
        role="progressbar"
        aria-label={label ?? "Progress"}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={indeterminate ? undefined : Math.round(pct)}
        className={cn("relative w-full overflow-hidden rounded-full bg-muted", size === "sm" ? "h-1.5" : "h-2")}
      >
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-500 ease-[var(--ease-standard)]",
            toneBar[tone],
            indeterminate && "absolute w-1/3 animate-[indeterminate_1.4s_ease-in-out_infinite]",
          )}
          style={indeterminate ? undefined : { width: `${pct}%` }}
        />
      </div>
      <style>{`@keyframes indeterminate{0%{left:-35%}100%{left:100%}}`}</style>
    </div>
  );
}

export function ProgressRing({
  value,
  size = 44,
  stroke = 4,
  tone = "accent",
  children,
  label = "Progress",
}: {
  value: number;
  size?: number;
  stroke?: number;
  tone?: Tone;
  children?: React.ReactNode;
  label?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      className="relative inline-flex items-center justify-center"
      style={{ width: size, height: size }}
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--bg-muted)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={toneStroke[tone]}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          className="transition-[stroke-dashoffset] duration-500 ease-[var(--ease-standard)]"
        />
      </svg>
      <span className="tabular absolute text-xs font-semibold text-fg">{children ?? `${Math.round(pct)}%`}</span>
    </div>
  );
}

export interface Step {
  id: string;
  label: string;
  description?: string;
}

/** Horizontal wizard stepper. Steps before `current` are complete. */
export function Stepper({ steps, current, className }: { steps: Step[]; current: number; className?: string }) {
  return (
    <ol className={cn("flex w-full items-start gap-2", className)} aria-label="Progress">
      {steps.map((s, i) => {
        const state = i < current ? "complete" : i === current ? "current" : "upcoming";
        return (
          <li key={s.id} className="flex min-w-0 flex-1 flex-col gap-2" aria-current={state === "current" ? "step" : undefined}>
            <div
              className={cn(
                "h-1 rounded-full transition-colors duration-300",
                state === "upcoming" ? "bg-muted" : "bg-accent",
              )}
            />
            <div className="flex items-start gap-2">
              <span
                className={cn(
                  "mt-px flex size-5 shrink-0 items-center justify-center rounded-full text-2xs font-semibold",
                  state === "complete" && "bg-accent text-fg-on-accent",
                  state === "current" && "bg-accent-soft text-accent-fg ring-1 ring-accent",
                  state === "upcoming" && "bg-subtle text-fg-subtle ring-1 ring-line",
                )}
              >
                {state === "complete" ? <Check className="size-3" strokeWidth={3} aria-hidden /> : i + 1}
              </span>
              <div className="min-w-0">
                <p className={cn("truncate text-sm font-medium", state === "upcoming" ? "text-fg-subtle" : "text-fg")}>{s.label}</p>
                {s.description && <p className="truncate text-xs text-fg-subtle">{s.description}</p>}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

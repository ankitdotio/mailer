"use client";

import * as React from "react";
import { cn } from "@mailer/ui";

/** Six-digit one-time code input: one box per digit, paste-aware, autofills from SMS/email on supporting devices. */
export function CodeInput({
  value,
  onChange,
  onComplete,
  invalid,
  disabled,
  label = "Verification code",
}: {
  value: string;
  onChange: (v: string) => void;
  onComplete?: (v: string) => void;
  invalid?: boolean;
  disabled?: boolean;
  label?: string;
}) {
  const refs = React.useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? "");

  const set = (next: string) => {
    const clean = next.replace(/\D/g, "").slice(0, 6);
    onChange(clean);
    if (clean.length === 6) onComplete?.(clean);
    return clean;
  };

  return (
    <div role="group" aria-label={label} className="flex justify-between gap-2">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          aria-label={`Digit ${i + 1} of 6`}
          aria-invalid={invalid || undefined}
          disabled={disabled}
          maxLength={i === 0 ? 6 : 1}
          value={d}
          onChange={(e) => {
            const v = e.target.value;
            if (v.length > 1) {
              const c = set(v);
              refs.current[Math.min(c.length, 5)]?.focus();
              return;
            }
            const arr = digits.slice();
            arr[i] = v.replace(/\D/g, "");
            const c = set(arr.join(""));
            if (v && i < 5) refs.current[i + 1]?.focus();
            if (c.length === 6) refs.current[5]?.blur();
          }}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !digits[i] && i > 0) refs.current[i - 1]?.focus();
            if (e.key === "ArrowLeft" && i > 0) refs.current[i - 1]?.focus();
            if (e.key === "ArrowRight" && i < 5) refs.current[i + 1]?.focus();
          }}
          onPaste={(e) => {
            e.preventDefault();
            const c = set(e.clipboardData.getData("text"));
            refs.current[Math.min(c.length, 5)]?.focus();
          }}
          className={cn(
            "tabular h-12 w-full min-w-0 rounded-lg border bg-surface text-center font-mono text-xl font-semibold text-fg shadow-xs outline-none transition-[border-color,box-shadow]",
            "focus:border-focus focus:shadow-[var(--ring-accent)] disabled:opacity-50",
            invalid ? "border-danger" : "border-line",
          )}
        />
      ))}
    </div>
  );
}

/** Countdown for "Resend code" buttons. */
export function useCooldown(seconds = 30) {
  const [left, setLeft] = React.useState(seconds);
  React.useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((l) => l - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return { left, restart: () => setLeft(seconds) };
}

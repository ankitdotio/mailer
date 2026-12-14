"use client";

import * as React from "react";
import { AlertCircle, CheckCircle2, Search, X } from "lucide-react";
import { cn, focusRing, transition } from "../lib/cn";
import { Spinner } from "./spinner";
import { Kbd } from "./misc";

/* ---------- Label + Field ---------- */

export function Label({ className, required, children, ...props }: React.LabelHTMLAttributes<HTMLLabelElement> & { required?: boolean }) {
  return (
    <label className={cn("text-sm font-medium text-fg", className)} {...props}>
      {children}
      {required && (
        <span className="ml-0.5 text-danger-fg" aria-hidden>
          *
        </span>
      )}
    </label>
  );
}

export interface FieldProps {
  label?: string;
  hint?: React.ReactNode;
  error?: string;
  success?: string;
  required?: boolean;
  optional?: boolean;
  className?: string;
  /** Rendered control; receives id + aria props via render function. */
  children: (props: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean; required?: boolean }) => React.ReactNode;
}

/** Wires label, hint, error and success messages to a control with correct ARIA. */
export function Field({ label, hint, error, success, required, optional, className, children }: FieldProps) {
  const id = React.useId();
  const hintId = `${id}-hint`;
  const msgId = `${id}-msg`;
  const describedBy = [hint && hintId, (error || success) && msgId].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label && (
        <div className="flex items-baseline justify-between">
          <Label htmlFor={id} required={required}>
            {label}
          </Label>
          {optional && <span className="text-xs text-fg-subtle">Optional</span>}
        </div>
      )}
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined, required })}
      {hint && !error && (
        <p id={hintId} className="text-xs text-fg-subtle">
          {hint}
        </p>
      )}
      {error && (
        <p id={msgId} role="alert" className="flex items-center gap-1 text-xs font-medium text-danger-fg">
          <AlertCircle className="size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      )}
      {success && !error && (
        <p id={msgId} className="flex items-center gap-1 text-xs font-medium text-success-fg">
          <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
          {success}
        </p>
      )}
    </div>
  );
}

/* ---------- Input ---------- */

export const controlBase = cn(
  "w-full rounded-md border border-line bg-surface text-fg shadow-xs placeholder:text-fg-placeholder",
  transition,
  "is-hover:border-line-strong",
  "focus-visible:border-focus focus-visible:shadow-[var(--ring-accent)] data-[force=focus]:border-focus data-[force=focus]:shadow-[var(--ring-accent)] outline-none",
  "is-invalid:border-danger is-invalid:focus-visible:shadow-[var(--ring-danger)]",
  "disabled:cursor-not-allowed disabled:bg-subtle disabled:text-fg-disabled disabled:shadow-none",
  "read-only:bg-subtle",
);

const inputSizes = { sm: "h-8 text-sm", md: "h-9 text-base", lg: "h-11 text-md" } as const;

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "size" | "prefix"> {
  size?: keyof typeof inputSizes;
  leadingIcon?: React.ReactNode;
  trailing?: React.ReactNode;
  prefix?: string;
  loading?: boolean;
  /** Visual success state (e.g. "domain format valid"). */
  valid?: boolean;
  forceState?: "hover" | "focus";
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  { size = "md", leadingIcon, trailing, prefix, loading, valid, forceState, className, ...props },
  ref,
) {
  const invalid = props["aria-invalid"] === true || props["aria-invalid"] === "true";
  return (
    <div className={cn("relative flex w-full items-center", className)}>
      {leadingIcon && (
        <span className="pointer-events-none absolute left-3 flex text-fg-subtle [&_svg]:size-4" aria-hidden>
          {leadingIcon}
        </span>
      )}
      {prefix && (
        <span className="pointer-events-none absolute left-0 flex h-full items-center rounded-l-md border-r border-line bg-subtle px-3 text-sm text-fg-subtle">
          {prefix}
        </span>
      )}
      <input
        ref={ref}
        data-force={forceState}
        className={cn(
          controlBase,
          inputSizes[size],
          "px-3",
          !!leadingIcon && "pl-9",
          prefix && "pl-[calc(var(--prefix-w,5.5rem)+0.75rem)]",
          !!(trailing || loading || valid || invalid) && "pr-9",
          valid && !invalid && "border-success-border",
        )}
        style={prefix ? ({ "--prefix-w": `${prefix.length * 0.5 + 1.5}rem` } as React.CSSProperties) : undefined}
        {...props}
      />
      <span className="absolute right-3 flex items-center gap-1 text-fg-subtle [&_svg]:size-4">
        {loading ? (
          <Spinner size={16} />
        ) : invalid ? (
          <AlertCircle className="text-danger" aria-hidden />
        ) : valid ? (
          <CheckCircle2 className="text-success" aria-hidden />
        ) : (
          trailing
        )}
      </span>
    </div>
  );
});

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...props },
  ref,
) {
  return <textarea ref={ref} className={cn(controlBase, "min-h-24 px-3 py-2 text-base leading-relaxed", className)} {...props} />;
});

/* ---------- Search ---------- */

export interface SearchInputProps extends Omit<InputProps, "leadingIcon" | "trailing" | "type"> {
  onClear?: () => void;
  shortcut?: string;
}

export const SearchInput = React.forwardRef<HTMLInputElement, SearchInputProps>(function SearchInput(
  { onClear, shortcut, value, ...props },
  ref,
) {
  const hasValue = value !== undefined && value !== "";
  return (
    <Input
      ref={ref}
      type="search"
      role="searchbox"
      value={value}
      leadingIcon={<Search />}
      trailing={
        hasValue && onClear ? (
          <button
            type="button"
            onClick={onClear}
            aria-label="Clear search"
            className={cn("pointer-events-auto rounded-xs p-0.5 text-fg-subtle is-hover:bg-hover is-hover:text-fg", focusRing)}
          >
            <X className="!size-3.5" />
          </button>
        ) : shortcut ? (
          <Kbd>{shortcut}</Kbd>
        ) : null
      }
      className="[&_input::-webkit-search-cancel-button]:hidden"
      {...props}
    />
  );
});

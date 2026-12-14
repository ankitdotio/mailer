"use client";

import * as React from "react";
import { Check } from "lucide-react";
import { cn, focusRing, transition } from "../lib/cn";
import { Spinner } from "./spinner";
import { useLinkComponent } from "../lib/link";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost" | "danger" | "danger-soft" | "link";
export type ButtonSize = "xs" | "sm" | "md" | "lg";

const variants: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-fg-on-accent shadow-xs is-hover:bg-accent-hover is-active:bg-accent-active [background-image:linear-gradient(180deg,rgb(255_255_255/0.08),rgb(255_255_255/0))]",
  secondary:
    "bg-surface text-fg border border-line shadow-xs is-hover:bg-subtle is-hover:border-line-strong is-active:bg-muted",
  outline: "bg-transparent text-accent-fg border border-accent-border is-hover:bg-accent-soft is-active:bg-accent-subtle",
  ghost: "bg-transparent text-fg-muted is-hover:bg-hover is-hover:text-fg is-active:bg-active",
  danger: "bg-danger text-white shadow-xs is-hover:bg-danger-hover is-active:brightness-95",
  "danger-soft": "bg-danger-soft text-danger-fg border border-danger-border is-hover:brightness-[0.97] is-active:brightness-95",
  link: "bg-transparent text-accent-fg underline-offset-4 is-hover:underline px-0 h-auto",
};

const sizes: Record<ButtonSize, string> = {
  xs: "h-7 px-2.5 gap-1.5 text-xs rounded-sm [&_svg]:size-3.5",
  sm: "h-8 px-3 gap-1.5 text-sm rounded-md [&_svg]:size-4",
  md: "h-9 px-3.5 gap-2 text-base rounded-md [&_svg]:size-4",
  lg: "h-11 px-5 gap-2 text-md rounded-lg [&_svg]:size-[18px]",
};

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner, keeps width, blocks clicks and sets aria-busy. */
  loading?: boolean;
  /** Brief confirmation state after a successful action (e.g. "Copied"). */
  success?: boolean;
  leadingIcon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
  fullWidth?: boolean;
  /** Documentation only: render a pseudo-state statically. */
  forceState?: "hover" | "active" | "focus";
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "primary",
    size = "md",
    loading,
    success,
    leadingIcon,
    trailingIcon,
    fullWidth,
    forceState,
    disabled,
    className,
    children,
    type = "button",
    ...props
  },
  ref,
) {
  const isDisabled = disabled || loading;
  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      data-force={forceState}
      data-state={success ? "success" : loading ? "loading" : undefined}
      className={cn(
        "relative inline-flex select-none items-center justify-center whitespace-nowrap font-medium",
        transition,
        focusRing,
        variants[variant],
        sizes[size],
        variant === "link" && "!h-auto !px-0",
        fullWidth && "w-full",
        "disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none",
        loading && "disabled:opacity-100",
        success && variant === "primary" && "!bg-success",
        className,
      )}
      {...props}
    >
      {loading && (
        <span className="absolute inset-0 flex items-center justify-center">
          <Spinner size={size === "lg" ? 18 : 16} />
        </span>
      )}
      <span className={cn("inline-flex items-center gap-[inherit]", loading && "invisible")}>
        {success ? <Check aria-hidden /> : leadingIcon}
        {children}
        {!success && trailingIcon}
      </span>
    </button>
  );
});

export interface IconButtonProps extends Omit<ButtonProps, "leadingIcon" | "trailingIcon" | "children" | "fullWidth"> {
  /** Required: announced to screen readers and shown as a tooltip by callers. */
  label: string;
  icon: React.ReactNode;
}

const iconSizes: Record<ButtonSize, string> = {
  xs: "!w-7 !px-0",
  sm: "!w-8 !px-0",
  md: "!w-9 !px-0",
  lg: "!w-11 !px-0",
};

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, size = "md", variant = "ghost", className, ...props },
  ref,
) {
  return (
    <Button ref={ref} aria-label={label} title={label} size={size} variant={variant} className={cn(iconSizes[size], className)} {...props}>
      {icon}
    </Button>
  );
});

export interface LinkButtonProps extends Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> {
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  leadingIcon?: React.ReactNode;
  trailingIcon?: React.ReactNode;
  fullWidth?: boolean;
}

/** A navigation link styled as a Button. Uses the app's router link (see LinkProvider). */
export function LinkButton({ href, variant = "primary", size = "md", leadingIcon, trailingIcon, fullWidth, className, children, ...props }: LinkButtonProps) {
  const L = useLinkComponent();
  return (
    <L
      href={href}
      className={cn(
        "relative inline-flex select-none items-center justify-center whitespace-nowrap font-medium",
        transition,
        focusRing,
        variants[variant],
        sizes[size],
        variant === "link" && "!h-auto !px-0",
        fullWidth && "w-full",
        className,
      )}
      {...props}
    >
      <span className="inline-flex items-center gap-[inherit]">
        {leadingIcon}
        {children}
        {trailingIcon}
      </span>
    </L>
  );
}

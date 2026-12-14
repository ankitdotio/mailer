"use client";

import * as React from "react";
import * as SelectPrimitive from "@radix-ui/react-select";
import * as Menu from "@radix-ui/react-dropdown-menu";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import * as RadioPrimitive from "@radix-ui/react-radio-group";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { Check, ChevronDown, Minus } from "lucide-react";
import { cn, focusRing, transition } from "../lib/cn";
import { controlBase } from "./form";
import { useLinkComponent } from "../lib/link";

/* ---------- Select ---------- */
export interface SelectOption {
  value: string;
  label: string;
  description?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
}

export interface SelectProps {
  value?: string;
  defaultValue?: string;
  onValueChange?: (v: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  size?: "sm" | "md";
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  "aria-label"?: string;
  /** Accepted for Field compatibility; Radix Select validates via the form. */
  required?: boolean;
  forceState?: "hover" | "focus";
  className?: string;
}

export function Select({ options, placeholder = "Select…", size = "md", forceState, className, required, ...props }: SelectProps) {
  return (
    <SelectPrimitive.Root value={props.value} defaultValue={props.defaultValue} onValueChange={props.onValueChange} disabled={props.disabled} required={required}>
      <SelectPrimitive.Trigger
        id={props.id}
        aria-invalid={props["aria-invalid"]}
        aria-describedby={props["aria-describedby"]}
        aria-label={props["aria-label"]}
        data-force={forceState}
        className={cn(
          controlBase,
          "group flex items-center justify-between gap-2 px-3 text-left data-[placeholder]:text-fg-placeholder [&>span]:truncate",
          size === "sm" ? "h-8 text-sm" : "h-9 text-base",
          className,
        )}
      >
        <SelectPrimitive.Value placeholder={placeholder} />
        <SelectPrimitive.Icon>
          <ChevronDown className="size-4 shrink-0 text-fg-subtle transition-transform duration-150 group-data-[state=open]:rotate-180" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          sideOffset={4}
          className="z-[70] max-h-[var(--radix-select-content-available-height)] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg border border-line bg-raised p-1 shadow-lg data-[state=open]:animate-pop-in"
        >
          <SelectPrimitive.Viewport>
            {options.map((o) => (
              <SelectPrimitive.Item
                key={o.value}
                value={o.value}
                disabled={o.disabled}
                className="relative flex cursor-default select-none items-center gap-2 rounded-md py-1.5 pl-2 pr-8 text-base text-fg outline-none data-[disabled]:opacity-40 data-[highlighted]:bg-hover [&_svg]:size-4"
              >
                {o.icon}
                <div className="min-w-0">
                  <SelectPrimitive.ItemText>{o.label}</SelectPrimitive.ItemText>
                  {o.description && <p className="text-xs text-fg-subtle">{o.description}</p>}
                </div>
                <SelectPrimitive.ItemIndicator className="absolute right-2">
                  <Check className="text-accent" />
                </SelectPrimitive.ItemIndicator>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

/* ---------- Dropdown menu ---------- */
export const DropdownMenu = Menu.Root;
export const DropdownTrigger = Menu.Trigger;

export function DropdownContent({ children, align = "end" }: { children: React.ReactNode; align?: "start" | "end" | "center" }) {
  return (
    <Menu.Portal>
      <Menu.Content
        align={align}
        sideOffset={4}
        className="z-[70] min-w-48 rounded-lg border border-line bg-raised p-1 shadow-lg data-[state=open]:animate-pop-in"
      >
        {children}
      </Menu.Content>
    </Menu.Portal>
  );
}

export function DropdownItem({
  icon,
  shortcut,
  danger,
  children,
  ...props
}: Menu.DropdownMenuItemProps & { icon?: React.ReactNode; shortcut?: string; danger?: boolean }) {
  return (
    <Menu.Item
      className={cn(
        "flex cursor-default select-none items-center gap-2 rounded-md px-2 py-1.5 text-base outline-none data-[disabled]:opacity-40 [&_svg]:size-4",
        danger ? "text-danger-fg data-[highlighted]:bg-danger-soft" : "text-fg data-[highlighted]:bg-hover [&_svg]:text-fg-subtle",
      )}
      {...props}
    >
      {icon}
      <span className="flex-1">{children}</span>
      {shortcut && <span className="text-xs text-fg-subtle">{shortcut}</span>}
    </Menu.Item>
  );
}

export function DropdownLabel({ children }: { children: React.ReactNode }) {
  return <Menu.Label className="px-2 pb-1 pt-1.5 text-2xs font-medium uppercase tracking-[0.04em] text-fg-subtle">{children}</Menu.Label>;
}

export function DropdownSeparator() {
  return <Menu.Separator className="-mx-1 my-1 h-px bg-line-subtle" />;
}

/* ---------- Checkbox ---------- */
export interface CheckboxProps extends Omit<CheckboxPrimitive.CheckboxProps, "children"> {
  label?: React.ReactNode;
  description?: React.ReactNode;
  invalid?: boolean;
  forceState?: "hover" | "focus";
}

export function Checkbox({ label, description, invalid, forceState, className, id, ...props }: CheckboxProps) {
  const auto = React.useId();
  const cid = id ?? auto;
  const box = (
    <CheckboxPrimitive.Root
      id={cid}
      aria-invalid={invalid || undefined}
      aria-describedby={label && description ? `${cid}-desc` : undefined}
      data-force={forceState}
      className={cn(
        "peer flex size-4 shrink-0 items-center justify-center rounded-xs border border-line-strong bg-surface shadow-xs",
        transition,
        focusRing,
        "is-hover:border-fg-subtle",
        "data-[state=checked]:border-accent data-[state=checked]:bg-accent data-[state=indeterminate]:border-accent data-[state=indeterminate]:bg-accent",
        "is-invalid:border-danger disabled:cursor-not-allowed disabled:opacity-50",
        !label && className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="text-fg-on-accent">
        {props.checked === "indeterminate" ? <Minus className="size-3" strokeWidth={3} /> : <Check className="size-3" strokeWidth={3} />}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
  if (!label) return box;
  return (
    <div className={cn("flex items-start gap-2.5", className)}>
      <div className="flex h-5 items-center">{box}</div>
      <div className="peer-disabled:opacity-50">
        {/* Name is the label only; the description is announced separately. */}
        <label htmlFor={cid} className="block cursor-pointer select-none text-base text-fg peer-disabled:cursor-not-allowed">{label}</label>
        {description && <span id={`${cid}-desc`} className="block text-sm text-fg-subtle">{description}</span>}
      </div>
    </div>
  );
}

/* ---------- Radio ---------- */
export interface RadioOption {
  value: string;
  label: React.ReactNode;
  description?: React.ReactNode;
  disabled?: boolean;
}

export function RadioGroup({
  options,
  variant = "default",
  className,
  ...props
}: RadioPrimitive.RadioGroupProps & { options: RadioOption[]; variant?: "default" | "card" }) {
  return (
    <RadioPrimitive.Root className={cn(variant === "card" ? "grid gap-2" : "flex flex-col gap-3", className)} {...props}>
      {options.map((o) => {
        const id = `radio-${String(props.name ?? "g")}-${o.value}`;
        if (variant === "card") {
          return (
            <RadioPrimitive.Item
              key={o.value}
              id={id}
              value={o.value}
              disabled={o.disabled}
              className={cn(
                "group flex w-full items-start gap-3 rounded-lg border border-line bg-surface p-3.5 text-left",
                transition,
                focusRing,
                "is-hover:border-line-strong data-[state=checked]:border-accent data-[state=checked]:bg-accent-soft/40 data-[state=checked]:ring-1 data-[state=checked]:ring-accent",
                "disabled:cursor-not-allowed disabled:opacity-50",
              )}
            >
              <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface group-data-[state=checked]:border-accent group-data-[state=checked]:border-[5px]" />
              <span>
                <span className="block text-base font-medium text-fg">{o.label}</span>
                {o.description && <span className="mt-0.5 block text-sm text-fg-muted">{o.description}</span>}
              </span>
            </RadioPrimitive.Item>
          );
        }
        return (
          <div key={o.value} className="flex items-start gap-2.5">
            <RadioPrimitive.Item
              id={id}
              value={o.value}
              disabled={o.disabled}
              className={cn(
                "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border border-line-strong bg-surface shadow-xs",
                transition,
                focusRing,
                "is-hover:border-fg-subtle data-[state=checked]:border-accent data-[state=checked]:border-[5px] disabled:cursor-not-allowed disabled:opacity-50",
              )}
            />
            <label htmlFor={id} className={cn("cursor-pointer select-none", o.disabled && "cursor-not-allowed opacity-50")}>
              <span className="block text-base text-fg">{o.label}</span>
              {o.description && <span className="block text-sm text-fg-subtle">{o.description}</span>}
            </label>
          </div>
        );
      })}
    </RadioPrimitive.Root>
  );
}

/* ---------- Switch ---------- */
export function Switch({ label, description, className, id, ...props }: SwitchPrimitive.SwitchProps & { label?: string; description?: string }) {
  const auto = React.useId();
  const sid = id ?? auto;
  return (
    <div className={cn("flex items-start justify-between gap-4", className)}>
      {label && (
        <div>
          <label htmlFor={sid} className="block cursor-pointer select-none text-base text-fg">{label}</label>
          {description && <span id={`${sid}-desc`} className="block text-sm text-fg-subtle">{description}</span>}
        </div>
      )}
      <SwitchPrimitive.Root
        id={sid}
        aria-describedby={label && description ? `${sid}-desc` : undefined}
        className={cn(
          "relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full bg-line-strong",
          transition,
          focusRing,
          "data-[state=checked]:bg-accent disabled:cursor-not-allowed disabled:opacity-50",
        )}
        {...props}
      >
        <SwitchPrimitive.Thumb className="block size-4 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-[var(--ease-spring)] data-[state=checked]:translate-x-[18px]" />
      </SwitchPrimitive.Root>
    </div>
  );
}

/* ---------- Tabs ---------- */
export const Tabs = TabsPrimitive.Root;
export const TabsContent = TabsPrimitive.Content;

export function TabsList({
  variant = "underline",
  className,
  children,
  ...aria
}: { variant?: "underline" | "segmented"; className?: string; children: React.ReactNode; "aria-label"?: string; "aria-labelledby"?: string }) {
  return (
    <TabsPrimitive.List
      {...aria}
      data-variant={variant}
      className={cn(
        "group/tabs flex items-center",
        variant === "underline" ? "gap-5 border-b border-line" : "inline-flex gap-0.5 rounded-lg bg-muted p-0.5",
        className,
      )}
    >
      {children}
    </TabsPrimitive.List>
  );
}

export function TabsTrigger({ value, count, disabled, children }: { value: string; count?: number; disabled?: boolean; children: React.ReactNode }) {
  // Radix always points aria-controls at a TabsContent. Many screens use tabs as a view switch and render the
  // content themselves; a reference to a missing element is invalid ARIA, so drop it when no panel exists.
  const ref = React.useRef<HTMLButtonElement>(null);
  React.useLayoutEffect(() => {
    const el = ref.current;
    const id = el?.getAttribute("aria-controls");
    if (el && id && !document.getElementById(id)) el.removeAttribute("aria-controls");
  });
  return (
    <TabsPrimitive.Trigger
      ref={ref}
      value={value}
      disabled={disabled}
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap text-base font-medium text-fg-subtle",
        transition,
        focusRing,
        "is-hover:text-fg disabled:pointer-events-none disabled:opacity-40",
        // underline
        "group-data-[variant=underline]/tabs:relative group-data-[variant=underline]/tabs:-mb-px group-data-[variant=underline]/tabs:h-10 group-data-[variant=underline]/tabs:border-b-2 group-data-[variant=underline]/tabs:border-transparent",
        "group-data-[variant=underline]/tabs:data-[state=active]:border-accent group-data-[variant=underline]/tabs:data-[state=active]:text-fg",
        // segmented
        "group-data-[variant=segmented]/tabs:h-7 group-data-[variant=segmented]/tabs:rounded-md group-data-[variant=segmented]/tabs:px-3 group-data-[variant=segmented]/tabs:text-sm",
        "group-data-[variant=segmented]/tabs:data-[state=active]:bg-surface group-data-[variant=segmented]/tabs:data-[state=active]:text-fg group-data-[variant=segmented]/tabs:data-[state=active]:shadow-sm",
      )}
    >
      {children}
      {count !== undefined && (
        <span className="tabular rounded-full bg-subtle px-1.5 text-2xs font-semibold text-fg-subtle ring-1 ring-inset ring-line">{count}</span>
      )}
    </TabsPrimitive.Trigger>
  );
}

/* ---------- Sidebar navigation ---------- */
export function NavItem({
  icon,
  label,
  active,
  badge,
  href = "#",
  collapsed,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  badge?: React.ReactNode;
  href?: string;
  collapsed?: boolean;
}) {
  const A = useLinkComponent();
  return (
    <A
      href={href}
      aria-current={active ? "page" : undefined}
      aria-label={collapsed ? label : undefined}
      title={collapsed ? label : undefined}
      className={cn(
        "group flex h-8 items-center gap-2.5 rounded-md px-2 text-base font-medium",
        transition,
        focusRing,
        active ? "bg-surface text-fg shadow-xs ring-1 ring-line" : "text-fg-muted is-hover:bg-hover is-hover:text-fg",
        "[&_svg]:size-4 [&_svg]:shrink-0",
        collapsed && "justify-center px-0",
      )}
    >
      <span className={cn(active ? "text-accent" : "text-fg-subtle group-hover:text-fg-muted")}>{icon}</span>
      {!collapsed && <span className="flex-1 truncate">{label}</span>}
      {!collapsed && badge}
    </A>
  );
}

export function NavSection({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-0.5">
      {title && <p className="px-2 pb-1 pt-3 text-2xs font-medium uppercase tracking-[0.06em] text-fg-subtle">{title}</p>}
      {children}
    </div>
  );
}

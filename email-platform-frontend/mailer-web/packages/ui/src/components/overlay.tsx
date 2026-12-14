"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AlertTriangle, X } from "lucide-react";
import { cn } from "../lib/cn";
import { Button, IconButton } from "./button";
import { Input } from "./form";

const overlayCls =
  "fixed inset-0 z-[50] bg-overlay backdrop-blur-[2px] data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out";

const modalSizes = { sm: "max-w-[420px]", md: "max-w-[560px]", lg: "max-w-[720px]", xl: "max-w-[960px]" } as const;

export interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  size?: keyof typeof modalSizes;
  footer?: React.ReactNode;
  children?: React.ReactNode;
  /** Blocks outside-click/Esc while a submit is running. */
  busy?: boolean;
}

export function Modal({ open, onOpenChange, title, description, size = "md", footer, children, busy }: ModalProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <Dialog.Portal>
        <Dialog.Overlay className={overlayCls} />
        <Dialog.Content
          className={cn(
            "fixed left-1/2 top-1/2 z-[60] flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col",
            "rounded-xl border border-line bg-raised shadow-xl outline-none data-[state=open]:animate-pop-in",
            modalSizes[size],
          )}
          onEscapeKeyDown={(e) => busy && e.preventDefault()}
          {...(!description && { "aria-describedby": undefined })}
        >
          <div className="flex items-start justify-between gap-4 px-6 pb-2 pt-5">
            <div>
              <Dialog.Title className="text-lg font-semibold tracking-[-0.01em] text-fg">{title}</Dialog.Title>
              {description && <Dialog.Description className="mt-1 text-sm text-fg-muted">{description}</Dialog.Description>}
            </div>
            <Dialog.Close asChild>
              <IconButton label="Close" icon={<X />} size="sm" className="-mr-2 -mt-1" disabled={busy} />
            </Dialog.Close>
          </div>
          {children && <div className="min-h-0 flex-1 overflow-y-auto px-6 py-3">{children}</div>}
          {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line-subtle px-6 py-4">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export interface DrawerProps extends Omit<ModalProps, "size"> {
  width?: number;
}

export function Drawer({ open, onOpenChange, title, description, width = 480, footer, children, busy }: DrawerProps) {
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <Dialog.Portal>
        <Dialog.Overlay className={overlayCls} />
        <Dialog.Content
          className="fixed inset-y-0 right-0 z-[60] flex w-full flex-col border-l border-line bg-raised shadow-xl outline-none data-[state=open]:animate-slide-in-right"
          style={{ maxWidth: width }}
          {...(!description && { "aria-describedby": undefined })}
        >
          <div className="flex items-start justify-between gap-4 border-b border-line-subtle px-6 py-4">
            <div>
              <Dialog.Title className="text-lg font-semibold text-fg">{title}</Dialog.Title>
              {description && <Dialog.Description className="mt-0.5 text-sm text-fg-muted">{description}</Dialog.Description>}
            </div>
            <Dialog.Close asChild>
              <IconButton label="Close" icon={<X />} size="sm" className="-mr-2" />
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
          {footer && <div className="flex items-center justify-end gap-2 border-t border-line-subtle px-6 py-4">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  tone?: "default" | "danger";
  /** For irreversible actions: user must type this text to enable confirm. */
  confirmText?: string;
  onConfirm: () => Promise<void> | void;
}

/** Confirmation for consequential actions. Destructive ones name the object and can require typing it. */
export function ConfirmDialog({ open, onOpenChange, title, description, confirmLabel, tone = "default", confirmText, onConfirm }: ConfirmDialogProps) {
  const [busy, setBusy] = React.useState(false);
  const [typed, setTyped] = React.useState("");
  React.useEffect(() => {
    if (!open) setTyped("");
  }, [open]);
  const blocked = confirmText !== undefined && typed !== confirmText;
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      busy={busy}
      title={
        <span className="flex items-center gap-2.5">
          {tone === "danger" && (
            <span className="flex size-8 items-center justify-center rounded-full bg-danger-soft text-danger">
              <AlertTriangle className="size-4" />
            </span>
          )}
          {title}
        </span>
      }
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant={tone === "danger" ? "danger" : "primary"}
            loading={busy}
            disabled={blocked}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
                onOpenChange(false);
              } catch {
                // The caller reports the error (e.g. a toast); keep the dialog open so the user can retry or cancel.
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm text-fg-muted">
        <div>{description}</div>
        {confirmText !== undefined && (
          <div className="space-y-1.5">
            <label htmlFor="confirm-text" className="text-sm text-fg">
              Type <span className="font-mono font-semibold">{confirmText}</span> to confirm
            </label>
            <Input id="confirm-text" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          </div>
        )}
      </div>
    </Modal>
  );
}

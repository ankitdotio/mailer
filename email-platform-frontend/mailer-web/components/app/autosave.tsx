"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, CloudOff } from "lucide-react";
import { Button, Spinner, Tooltip } from "@mailer/ui";
import { ApiError } from "@/lib/api";

export type SaveStatus = "idle" | "dirty" | "saving" | "saved" | "error" | "conflict";

export interface Autosave {
  status: SaveStatus;
  savedAt: Date | null;
  error: ApiError | null;
  /** Save now (e.g. before changing step). Resolves false if the save failed. */
  flush: () => Promise<boolean>;
  retry: () => void;
  /** Accept the current value as saved (after loading or reloading from the server). */
  reset: (value: unknown) => void;
}

/**
 * Debounced autosave. One save runs at a time; edits made during a save are
 * saved right after it. Unsaved edits are kept after a failure, and the page
 * warns before it is closed with unsaved changes.
 */
export function useAutosave<T>(value: T, save: (v: T) => Promise<void>, { enabled = true, delay = 900 }: { enabled?: boolean; delay?: number } = {}): Autosave {
  const [status, setStatus] = React.useState<SaveStatus>("idle");
  const [savedAt, setSavedAt] = React.useState<Date | null>(null);
  const [error, setError] = React.useState<ApiError | null>(null);
  // savedKey drives rendering; saved mirrors it for async callbacks.
  const [savedKey, setSavedKey] = React.useState(() => JSON.stringify(value));
  const saved = React.useRef(savedKey);
  const latest = React.useRef(value);
  const saveRef = React.useRef(save);
  const inFlight = React.useRef<Promise<boolean> | null>(null);
  const blocked = React.useRef(false);
  React.useLayoutEffect(() => {
    latest.current = value;
    saveRef.current = save;
  });
  const key = JSON.stringify(value);
  const dirty = key !== savedKey;

  const run = React.useCallback(async (): Promise<boolean> => {
    if (inFlight.current) {
      await inFlight.current;
    }
    const v = latest.current;
    const k = JSON.stringify(v);
    if (k === saved.current) return true;
    setStatus("saving");
    const p = (async () => {
      try {
        await saveRef.current(v);
        saved.current = k;
        setSavedKey(k);
        blocked.current = false;
        setError(null);
        setSavedAt(new Date());
        setStatus(JSON.stringify(latest.current) === k ? "saved" : "dirty");
        return true;
      } catch (e) {
        const err = e instanceof ApiError ? e : new ApiError("server", "Couldn't save. Your changes are kept here.");
        setError(err);
        blocked.current = true;
        setStatus(err.code === "conflict" ? "conflict" : "error");
        return false;
      }
    })();
    inFlight.current = p;
    const ok = await p;
    inFlight.current = null;
    return ok;
  }, []);

  React.useEffect(() => {
    if (!enabled || !dirty || blocked.current) return;
    setStatus((s) => (s === "saving" ? s : "dirty"));
    const t = setTimeout(() => void run(), delay);
    return () => clearTimeout(t);
  }, [key, enabled, dirty, delay, run]);

  React.useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  return {
    status: dirty && status === "saved" ? "dirty" : status,
    savedAt,
    error,
    flush: () => (dirty || inFlight.current ? run() : Promise.resolve(true)),
    retry: () => {
      blocked.current = false;
      void run();
    },
    reset: (v) => {
      saved.current = JSON.stringify(v);
      setSavedKey(saved.current);
      blocked.current = false;
      setError(null);
      setStatus("saved");
    },
  };
}

export function SaveIndicator({ a, onReload }: { a: Autosave; onReload?: () => void }) {
  const time = a.savedAt?.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  if (a.status === "saving")
    return (
      <span role="status" className="inline-flex items-center gap-1.5 text-xs text-fg-muted">
        <Spinner size={12} label="Saving" /> Saving…
      </span>
    );
  if (a.status === "dirty") return <span className="text-xs text-fg-subtle">Unsaved changes</span>;
  if (a.status === "error")
    return (
      <span role="alert" className="inline-flex items-center gap-1.5 text-xs text-danger-fg">
        <CloudOff className="size-3.5" aria-hidden />
        <Tooltip content={a.error?.message ?? "Couldn't save"}>
          {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- tooltip trigger: focusable so keyboard users can open the tooltip */}
          <span tabIndex={0}>Not saved</span>
        </Tooltip>
        <Button size="xs" variant="secondary" onClick={a.retry}>
          Retry
        </Button>
      </span>
    );
  if (a.status === "conflict")
    return (
      <span role="alert" className="inline-flex items-center gap-1.5 text-xs text-warning-fg">
        <AlertTriangle className="size-3.5" aria-hidden /> Changed elsewhere
        {onReload && (
          <Button size="xs" variant="secondary" onClick={onReload}>
            Review
          </Button>
        )}
      </span>
    );
  if (a.status === "saved")
    return (
      <span role="status" className="inline-flex items-center gap-1.5 text-xs text-fg-subtle">
        <CheckCircle2 className="size-3.5 text-success" aria-hidden /> Saved{time ? ` ${time}` : ""}
      </span>
    );
  return null;
}

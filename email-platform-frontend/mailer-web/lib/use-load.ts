"use client";

import * as React from "react";
import { ApiError } from "@/lib/api/types";

/** Fired by demo controls so every visible page reloads its data. */
export const DATA_REFRESH_EVENT = "mailer:data-refresh";

export interface Loaded<T> {
  data: T | null;
  error: ApiError | null;
  loading: boolean;
  reload: () => void;
}

const sameDeps = (a: React.DependencyList, b: React.DependencyList) => a.length === b.length && a.every((d, i) => Object.is(d, b[i]));

interface LoadState<T> {
  data: T | null;
  error: ApiError | null;
  /** The inputs of the last request that finished; `loading` is whatever differs from the current inputs. */
  settled: { deps: React.DependencyList; tick: number } | null;
}

/**
 * Loads data for a page and tracks loading and error states. Results from a
 * stale request (e.g. after the date filter or organization changes) are ignored.
 */
export function useLoad<T>(fn: () => Promise<T>, deps: React.DependencyList): Loaded<T> {
  const [state, setState] = React.useState<LoadState<T>>({ data: null, error: null, settled: null });
  const [tick, setTick] = React.useState(0);
  const reload = React.useCallback(() => setTick((t) => t + 1), []);

  React.useEffect(() => {
    // A full refresh (e.g. demo state change) discards cached data so loading states are honest.
    const on = () => {
      setState({ data: null, error: null, settled: null });
      reload();
    };
    window.addEventListener(DATA_REFRESH_EVENT, on);
    return () => window.removeEventListener(DATA_REFRESH_EVENT, on);
  }, [reload]);

  // Data from the previous inputs is kept while reloading and after a failed refresh of the
  // same resource, but never shown for different inputs (e.g. another campaign's id).
  const prevDeps = React.useRef<React.DependencyList | null>(null);
  React.useEffect(() => {
    let live = true;
    const same = !!prevDeps.current && sameDeps(prevDeps.current, deps);
    prevDeps.current = deps;
    const settled = { deps, tick };
    fn().then(
      (data) => live && setState({ data, error: null, settled }),
      (e) => live && setState((s) => ({ data: same ? s.data : null, error: e instanceof ApiError ? e : new ApiError("server", "Something went wrong."), settled })),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const current = !!state.settled && state.settled.tick === tick && sameDeps(state.settled.deps, deps);
  return { data: state.data, error: current ? state.error : null, loading: !current, reload };
}

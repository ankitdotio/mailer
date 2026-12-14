import * as React from "react";

/** The current time, read once on mount and, when `everyMs` is set, refreshed on that interval. Keeps `Date.now()` out of render. */
export function useNow(everyMs?: number): number {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (!everyMs) return;
    const t = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => window.clearInterval(t);
  }, [everyMs]);
  return now;
}

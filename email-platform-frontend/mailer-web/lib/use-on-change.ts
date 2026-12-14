import * as React from "react";

/**
 * Runs `reset` during render on the first render and whenever any of `deps` changes. Use it to reset or
 * re-seed a component's own state when an input changes: filters moving a list back to page 1, a dialog
 * opening with fresh fields, a draft following freshly loaded data.
 *
 * It's the render-time form of `useEffect(() => setState(...), deps)`: React re-renders at once with the new
 * state, so no frame (or request) ever sees the stale values an effect would leave behind.
 * `reset` may only set this component's own state.
 */
export function useOnChange(deps: readonly unknown[], reset: () => void) {
  const [prev, setPrev] = React.useState<readonly unknown[] | null>(null);
  if (!prev || prev.length !== deps.length || prev.some((d, i) => !Object.is(d, deps[i]))) {
    setPrev(deps);
    reset();
  }
}

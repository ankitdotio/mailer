"use client";

import * as React from "react";
import { Moon, Sun } from "lucide-react";
import { cn } from "@mailer/ui";
import { applyTheme, DEFAULT_THEME, readTheme, type Theme } from "@/lib/theme";

/** The theme lives on <html data-theme>; applyTheme announces changes with a "mailer-theme" event. */
const subscribe = (onChange: () => void) => {
  window.addEventListener("mailer-theme", onChange);
  return () => window.removeEventListener("mailer-theme", onChange);
};

export function useTheme(): [Theme, (t: Theme) => void] {
  const theme = React.useSyncExternalStore(subscribe, readTheme, () => DEFAULT_THEME);
  return [theme, applyTheme];
}

export function ThemeToggle({ className }: { className?: string }) {
  const [theme, set] = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      onClick={() => set(next)}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      className={cn(
        "inline-flex size-9 items-center justify-center rounded-md text-fg-muted outline-none transition-colors hover:bg-hover hover:text-fg focus-visible:shadow-[var(--ring-focus)]",
        className,
      )}
    >
      {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  );
}

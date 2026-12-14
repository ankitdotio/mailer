/** Theme preference: dark by default, light if the visitor chose it. */
export type Theme = "dark" | "light";
export const DEFAULT_THEME: Theme = "dark";
export const THEME_KEY = "mailer-theme";

export function readTheme(): Theme {
  if (typeof document === "undefined") return DEFAULT_THEME;
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

export function applyTheme(t: Theme) {
  document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem(THEME_KEY, t);
  } catch {
    /* storage may be unavailable */
  }
  window.dispatchEvent(new CustomEvent("mailer-theme", { detail: t }));
}

/** Runs before first paint so there is no light flash. */
export const themeBootScript = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");document.documentElement.dataset.theme=t==="light"?"light":"dark"}catch(e){document.documentElement.dataset.theme="dark"}})();`;

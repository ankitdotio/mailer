/**
 * Mailer design tokens for use in TypeScript (charts, docs, motion).
 * Colours are CSS variables so they follow light/dark themes automatically.
 */

export const color = {
  canvas: "var(--bg-canvas)",
  surface: "var(--bg-surface)",
  fg: "var(--fg-default)",
  fgMuted: "var(--fg-muted)",
  fgSubtle: "var(--fg-subtle)",
  border: "var(--border-default)",
  accent: "var(--accent)",
  accentSoft: "var(--accent-soft)",
  success: "var(--success)",
  warning: "var(--warning)",
  danger: "var(--danger)",
  info: "var(--info)",
} as const;

export const chartPalette = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
  "var(--chart-6)",
] as const;

/** Raw values of the brand palette, for documentation and exports. */
export const palette = {
  primary: { 50: "#EEF2FF", 100: "#E0E7FF", 200: "#C7D2FE", 400: "#818CF8", 500: "#6366F1", 600: "#4F46E5", 700: "#4338CA", 800: "#3730A3", 900: "#312E81" },
  secondary: { 50: "#F5F3FF", 100: "#EDE9FE", 500: "#8B5CF6", 600: "#7C3AED", 700: "#6D28D9" },
  neutral: { 0: "#FFFFFF", 50: "#F8FAFC", 100: "#F1F4F8", 150: "#EAEEF3", 200: "#E5E7EB", 300: "#D2D6DC", 400: "#9AA1AD", 500: "#6B7280", 600: "#4B5563", 700: "#374151", 800: "#1F2937", 900: "#111827", 950: "#0B0F19" },
  success: { 50: "#F0FDFA", 600: "#0D9488", 700: "#0F766E" },
  warning: { 50: "#FFFBEB", 600: "#D97706", 700: "#B45309" },
  danger: { 50: "#FEF2F2", 600: "#DC2626", 700: "#B91C1C" },
  info: { 50: "#F0F9FF", 600: "#0284C7", 700: "#0369A1" },
} as const;

/** 4px base unit. Tailwind's spacing scale maps 1 → 4px. */
export const space = { 0: 0, 0.5: 2, 1: 4, 1.5: 6, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64, 20: 80, 24: 96 } as const;

export const radius = { xs: 4, sm: 6, md: 8, lg: 12, xl: 16, "2xl": 20, full: 9999 } as const;

export const typeScale = [
  { token: "text-5xl", px: 48, lh: 52, weight: 600, tracking: "-0.03em", use: "Marketing hero" },
  { token: "text-4xl", px: 36, lh: 40, weight: 600, tracking: "-0.025em", use: "Marketing section" },
  { token: "text-3xl", px: 30, lh: 36, weight: 600, tracking: "-0.02em", use: "Display numbers" },
  { token: "text-2xl", px: 24, lh: 32, weight: 600, tracking: "-0.015em", use: "Page title" },
  { token: "text-xl", px: 20, lh: 28, weight: 600, tracking: "-0.01em", use: "Section title" },
  { token: "text-lg", px: 18, lh: 26, weight: 600, tracking: "-0.01em", use: "Card / dialog title" },
  { token: "text-md", px: 16, lh: 24, weight: 400, tracking: "0", use: "Long-form body, marketing" },
  { token: "text-base", px: 14, lh: 22, weight: 400, tracking: "0", use: "Default UI text" },
  { token: "text-sm", px: 13, lh: 20, weight: 400, tracking: "0", use: "Table cells, secondary text" },
  { token: "text-xs", px: 12, lh: 16, weight: 500, tracking: "0", use: "Labels, badges, captions" },
  { token: "text-2xs", px: 11, lh: 16, weight: 500, tracking: "0.04em", use: "Overlines (uppercase)" },
] as const;

export const motion = {
  duration: { instant: 80, fast: 120, base: 160, moderate: 240, slow: 320 },
  easing: {
    standard: "cubic-bezier(0.2, 0, 0, 1)",
    enter: "cubic-bezier(0, 0, 0.2, 1)",
    exit: "cubic-bezier(0.4, 0, 1, 1)",
    spring: "cubic-bezier(0.34, 1.36, 0.64, 1)",
  },
} as const;

export const layout = {
  sidebar: { expanded: 248, collapsed: 64 },
  topbar: 56,
  content: { max: 1280, narrow: 720, form: 560 },
  gutter: { mobile: 16, tablet: 24, desktop: 32 },
  columns: { mobile: 4, tablet: 8, desktop: 12 },
  breakpoints: { sm: 640, md: 768, lg: 1024, xl: 1280, "2xl": 1536 },
} as const;

export const zIndex = { base: 0, sticky: 10, dropdown: 40, overlay: 50, modal: 60, popover: 70, toast: 80, tooltip: 90 } as const;

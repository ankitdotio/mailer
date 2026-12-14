type ClassValue = string | number | null | undefined | false | ClassValue[] | Record<string, boolean | undefined>;

/** Join class names. Later classes are not de-duplicated, so components keep variant maps non-overlapping. */
export function cn(...inputs: ClassValue[]): string {
  const out: string[] = [];
  const walk = (v: ClassValue) => {
    if (!v) return;
    if (typeof v === "string" || typeof v === "number") out.push(String(v));
    else if (Array.isArray(v)) v.forEach(walk);
    else for (const [k, on] of Object.entries(v)) if (on) out.push(k);
  };
  inputs.forEach(walk);
  return out.join(" ");
}

/** Shared focus ring: 2px surface gap + 2px accent ring. */
export const focusRing = "is-focus:shadow-[var(--ring-focus)] outline-none";

/** Standard transition for interactive controls. */
export const transition = "transition-[background-color,border-color,color,box-shadow,opacity,transform] duration-150 ease-[var(--ease-standard)]";

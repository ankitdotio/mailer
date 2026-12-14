/**
 * Email content helpers shared by the editor, the campaign review and the
 * demo transport: merge tags, preview rendering, Mailer's footer, static HTML
 * analysis, formatting and syntax highlighting.
 *
 * None of this makes HTML safe. The API sanitizes HTML, inlines CSS, hosts
 * images and rewrites links when a campaign is sent; the browser preview is
 * sandboxed (no scripts) and is only a preview.
 */
import type { Contact, CustomFieldDef } from "@/lib/api/types";

/* ================================================================== */
/* Merge tags                                                         */
/* ================================================================== */

/** {{ name }} or {{ name | default: "fallback" }} */
export const MERGE_TAG_RE = /\{\{\s*([a-zA-Z_][\w]*)\s*(?:\|\s*default:\s*"((?:[^"\\]|\\.)*)"\s*)?\}\}/g;

export interface MergeTagDef {
  key: string;
  label: string;
  group: "Contact" | "Custom fields" | "Organization" | "System";
  sample: string;
  /** System tags are filled by Mailer and need no fallback. */
  system?: boolean;
}

export function mergeTags(fields: CustomFieldDef[]): MergeTagDef[] {
  return [
    { key: "first_name", label: "First name", group: "Contact", sample: "Asha" },
    { key: "last_name", label: "Last name", group: "Contact", sample: "Verma" },
    { key: "email", label: "Email", group: "Contact", sample: "asha.verma@example.com" },
    { key: "phone", label: "Phone", group: "Contact", sample: "+91 98765 43210" },
    ...fields.map((f) => ({ key: f.key, label: f.label, group: "Custom fields" as const, sample: f.type === "number" ? "1200" : f.type === "date" ? "2026-11-02" : f.type === "boolean" ? "Yes" : f.label })),
    { key: "company_name", label: "Organization name", group: "Organization", sample: "Your company", system: true },
    { key: "company_address", label: "Organization address", group: "Organization", sample: "Your business address", system: true },
    { key: "unsubscribe_url", label: "Unsubscribe link", group: "System", sample: "#", system: true },
    { key: "preferences_url", label: "Preference centre link", group: "System", sample: "#", system: true },
    { key: "current_year", label: "Current year", group: "System", sample: String(new Date().getFullYear()), system: true },
  ];
}

export function tagText(key: string, fallback?: string) {
  return fallback ? `{{${key} | default: "${fallback.replace(/"/g, '\\"')}"}}` : `{{${key}}}`;
}

export interface FoundTag {
  key: string;
  fallback?: string;
  index: number;
  raw: string;
}

export function findTags(html: string): FoundTag[] {
  const out: FoundTag[] = [];
  for (const m of html.matchAll(MERGE_TAG_RE)) out.push({ key: m[1]!, fallback: m[2]?.replace(/\\"/g, '"'), index: m.index!, raw: m[0] });
  return out;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

export interface RenderContext {
  contact: Contact | null;
  fields: CustomFieldDef[];
  /** preferences: the organization has its recipient preference centre turned on. */
  org: { name: string; address?: string; preferences?: boolean };
  /** Replace with sample values when no contact is chosen. */
  useSamples: boolean;
}

export interface RenderResult {
  html: string;
  /** Contact tags that rendered empty for this contact (no value and no fallback). */
  missing: string[];
  unknown: string[];
}

function contactValue(c: Contact, key: string): string | null {
  if (key === "first_name") return c.firstName;
  if (key === "last_name") return c.lastName;
  if (key === "email") return c.email;
  if (key === "phone") return c.phone;
  const v = c.fields[key];
  return v === null || v === undefined || v === "" ? null : typeof v === "boolean" ? (v ? "Yes" : "No") : String(v);
}

/** Fills merge tags the way the API will, for previews. Values are HTML-escaped. */
export function renderMergeTags(html: string, ctx: RenderContext): RenderResult {
  const defs = mergeTags(ctx.fields);
  const missing = new Set<string>();
  const unknown = new Set<string>();
  const out = html.replace(MERGE_TAG_RE, (_, key: string, fb?: string) => {
    const fallback = fb?.replace(/\\"/g, '"');
    const def = defs.find((d) => d.key === key);
    if (!def) {
      unknown.add(key);
      return "";
    }
    if (key === "company_name") return esc(ctx.org.name);
    if (key === "company_address") return esc(ctx.org.address ?? "");
    if (key === "unsubscribe_url") return "#unsubscribe-preview";
    if (key === "preferences_url") return "#preferences-preview";
    if (key === "current_year") return String(new Date().getFullYear());
    const v = ctx.contact ? contactValue(ctx.contact, key) : ctx.useSamples ? def.sample : null;
    if (v !== null) return esc(v);
    if (fallback !== undefined) return esc(fallback);
    missing.add(key);
    return "";
  });
  return { html: out, missing: [...missing], unknown: [...unknown] };
}

/* ================================================================== */
/* Footer                                                             */
/* ================================================================== */

const FOOTER_STYLE = "padding:24px 16px;text-align:center;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:18px;color:#6b7280";
const LINK_STYLE = "color:#6b7280;text-decoration:underline";

/**
 * Mailer's campaign footer: who sent it, their postal address, unsubscribe, and the preference
 * centre when the organization offers one. The API renders the same footer at send time, with a
 * per-recipient signed link in place of each URL tag.
 */
export function footerHtml(opts: { preferences?: boolean } = {}) {
  return (
    `<div data-mailer-footer style="${FOOTER_STYLE}">` +
    "You're receiving this because you signed up for email from {{company_name}}.<br>" +
    "{{company_name}} · {{company_address}}<br>" +
    `<a href="{{unsubscribe_url}}" style="${LINK_STYLE}">Unsubscribe</a>` +
    (opts.preferences ? ` · <a href="{{preferences_url}}" style="${LINK_STYLE}">Manage email preferences</a>` : "") +
    "</div>"
  );
}
/** @deprecated kept for callers that don't know the organization's settings. */
export const FOOTER_HTML = footerHtml();

export const hasUnsubscribe = (html: string) => findTags(html).some((t) => t.key === "unsubscribe_url");
export const hasAddress = (html: string) => findTags(html).some((t) => t.key === "company_address");
/** Mailer adds its footer unless the email has both its own unsubscribe link and the business address. */
export const needsFooter = (html: string) => !(hasUnsubscribe(html) && hasAddress(html));

/** Appends Mailer's footer when the email lacks an unsubscribe link or the address (the API does the same at send). */
export function withFooter(html: string, opts: { preferences?: boolean } = {}) {
  if (!needsFooter(html)) return html;
  const f = footerHtml(opts);
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${f}</body>`) : html + f;
}

/** Full preview document: merge tags filled, footer added, nothing executable. */
export function previewDocument(html: string, ctx: RenderContext) {
  const r = renderMergeTags(withFooter(html, { preferences: ctx.org.preferences }), ctx);
  const doc = /<html[\s>]/i.test(r.html) ? r.html : `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0">${r.html}</body></html>`;
  return { ...r, html: doc };
}

/* ================================================================== */
/* Analysis                                                           */
/* ================================================================== */

export interface HtmlIssue {
  id: string;
  severity: "error" | "warning" | "info";
  message: string;
  /** Short excerpt or count. */
  detail?: string;
}

export interface HtmlAnalysis {
  bytes: number;
  links: { href: string; text: string }[];
  images: { src: string; alt: string | null }[];
  issues: HtmlIssue[];
  tags: FoundTag[];
}

/** Gmail clips messages larger than about 102 KB and hides the rest behind "View entire message". */
export const GMAIL_CLIP_BYTES = 102 * 1024;

const byteLength = (s: string) => new TextEncoder().encode(s).length;

export function analyzeHtml(html: string, fields: CustomFieldDef[]): HtmlAnalysis {
  const issues: HtmlIssue[] = [];
  const tags = findTags(html);
  const known = new Set(mergeTags(fields).map((d) => d.key));
  const unknownTags = [...new Set(tags.filter((t) => !known.has(t.key)).map((t) => t.key))];
  if (unknownTags.length) issues.push({ id: "unknown-tags", severity: "error", message: "Unknown merge tags", detail: unknownTags.map((k) => `{{${k}}}`).join(", ") });
  const stripped = html.replace(MERGE_TAG_RE, "");
  if (/\{\{|\}\}/.test(stripped)) issues.push({ id: "broken-tags", severity: "error", message: "A merge tag isn't written correctly", detail: "Use {{first_name}} or {{first_name | default: \"there\"}}." });

  const links: HtmlAnalysis["links"] = [];
  const images: HtmlAnalysis["images"] = [];
  const hasDom = typeof DOMParser !== "undefined";
  if (hasDom) {
    const doc = new DOMParser().parseFromString(html.replace(MERGE_TAG_RE, (m) => (m.includes("unsubscribe_url") ? "https://unsubscribe.mailer.example/x" : "x")), "text/html");
    const orig = new DOMParser().parseFromString(html, "text/html");
    orig.querySelectorAll("a").forEach((a) => links.push({ href: a.getAttribute("href") ?? "", text: (a.textContent ?? "").trim().slice(0, 60) }));
    orig.querySelectorAll("img").forEach((i) => images.push({ src: i.getAttribute("src") ?? "", alt: i.getAttribute("alt") }));
    const unsafe = ["script", "iframe", "object", "embed", "form", "input", "button", "textarea", "select", "base", "frame", "frameset", "applet"].filter((t) => doc.querySelector(t));
    if (unsafe.length) issues.push({ id: "unsafe-elements", severity: "warning", message: "Elements email clients block, removed when sent", detail: unsafe.map((t) => `<${t}>`).join(", ") });
    const handlers = new Set<string>();
    doc.querySelectorAll("*").forEach((el) => [...el.attributes].forEach((a) => a.name.startsWith("on") && handlers.add(a.name)));
    if (handlers.size) issues.push({ id: "event-handlers", severity: "warning", message: "Script attributes, removed when sent", detail: [...handlers].join(", ") });
    if (doc.querySelector('meta[http-equiv="refresh" i]')) issues.push({ id: "meta-refresh", severity: "warning", message: "Meta refresh, removed when sent" });
    if (doc.querySelector('link[rel~="stylesheet" i]')) issues.push({ id: "external-css", severity: "warning", message: "External stylesheets aren't supported by most email clients", detail: "Put the CSS in a <style> block; Mailer inlines it when sending." });
    if (doc.querySelector("style")) issues.push({ id: "style-block", severity: "info", message: "<style> rules are inlined into the HTML when sent" });
    if (doc.querySelector("video, audio")) issues.push({ id: "media", severity: "warning", message: "Video and audio don't play in most email clients", detail: "Use an image linking to the video instead." });
  }

  const badLinks: string[] = [];
  const insecure: string[] = [];
  for (const l of links) {
    const h = l.href.trim();
    if (!h || h === "#") badLinks.push(l.text ? `“${l.text}” has no destination` : "A link has no destination");
    else if (/^javascript:/i.test(h)) badLinks.push(`“${l.text || h}” uses javascript:`);
    else if (/\{\{/.test(h)) continue;
    else if (/^(mailto|tel):/i.test(h)) continue;
    else {
      try {
        const u = new URL(h);
        if (u.protocol === "http:") insecure.push(h);
        else if (u.protocol !== "https:") badLinks.push(`${h} isn't a web link`);
      } catch {
        badLinks.push(`${h.slice(0, 60)} isn't a complete URL`);
      }
    }
  }
  if (badLinks.length) issues.push({ id: "broken-links", severity: "error", message: `${badLinks.length} broken link${badLinks.length > 1 ? "s" : ""}`, detail: badLinks.slice(0, 4).join(" · ") });
  if (insecure.length) issues.push({ id: "http-links", severity: "warning", message: `${insecure.length} link${insecure.length > 1 ? "s use" : " uses"} http:// instead of https://`, detail: insecure.slice(0, 3).join(" · ") });

  const noAlt = images.filter((i) => i.alt === null).length;
  if (noAlt) issues.push({ id: "alt-text", severity: "warning", message: `${noAlt} image${noAlt > 1 ? "s have" : " has"} no alt text`, detail: "Alt text shows when images are blocked and is read by screen readers. Use alt=\"\" for decorative images." });
  const relImg = images.filter((i) => i.src && !/^(https?:|data:|\{\{)/i.test(i.src)).map((i) => i.src);
  if (relImg.length) issues.push({ id: "relative-images", severity: "error", message: "Images with relative paths won't load", detail: relImg.slice(0, 3).join(" · ") + ". Upload them in Assets, or import a ZIP." });
  const dataImg = images.filter((i) => i.src.startsWith("data:")).length;
  if (dataImg) issues.push({ id: "data-images", severity: "warning", message: `${dataImg} embedded image${dataImg > 1 ? "s" : ""} (data: URLs)`, detail: "Gmail and Outlook often block these. Mailer hosts them when sent." });
  const httpImg = images.filter((i) => i.src.startsWith("http:")).length;
  if (httpImg) issues.push({ id: "http-images", severity: "warning", message: `${httpImg} image${httpImg > 1 ? "s use" : " uses"} http://`, detail: "Use https so images aren't blocked." });

  const bytes = byteLength(withFooter(html));
  if (bytes > GMAIL_CLIP_BYTES) issues.push({ id: "size", severity: "warning", message: "Gmail will clip this email", detail: `${(bytes / 1024).toFixed(0)} KB. Gmail clips messages over about 102 KB.` });
  if (!html.trim()) issues.push({ id: "empty", severity: "error", message: "The email has no content" });
  return { bytes, links, images, issues, tags };
}

/* ================================================================== */
/* Formatting                                                         */
/* ================================================================== */

const BLOCK = new Set("html head body title meta link style table thead tbody tfoot tr td th div p h1 h2 h3 h4 h5 h6 ul ol li center section header footer article hr br blockquote pre script noscript".split(" "));
const VOID = new Set("area base br col embed hr img input link meta param source track wbr".split(" "));
const RAW = new Set(["style", "script", "pre", "textarea"]);

/** Re-indents block-level structure. Inline text and inline tags stay on one line, so rendering doesn't change. */
export function formatHtml(src: string): string {
  const out: string[] = [];
  let depth = 0;
  let line = "";
  const pad = () => "  ".repeat(Math.max(0, depth));
  const flush = () => {
    const t = line.replace(/\s+/g, " ").trim();
    if (t) out.push(pad() + t);
    line = "";
  };
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/?([a-zA-Z][\w-]*)(?:[^>"']|"[^"]*"|'[^']*')*>|[^<]+|</gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const tok = m[0];
    const name = m[1]?.toLowerCase();
    if (tok.startsWith("<!")) {
      flush();
      out.push(pad() + tok.trim());
      continue;
    }
    if (!name) {
      line += tok;
      continue;
    }
    const closing = tok.startsWith("</");
    if (!BLOCK.has(name)) {
      line += tok;
      continue;
    }
    flush();
    if (closing) {
      depth--;
      out.push(pad() + tok);
      continue;
    }
    out.push(pad() + tok.replace(/\s+/g, " "));
    if (RAW.has(name)) {
      const end = src.toLowerCase().indexOf(`</${name}`, re.lastIndex);
      const raw = src.slice(re.lastIndex, end === -1 ? undefined : end);
      depth++;
      raw
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
        .forEach((l) => out.push(pad() + l));
      depth--;
      if (end !== -1) {
        const close = src.indexOf(">", end);
        out.push(pad() + src.slice(end, close + 1));
        re.lastIndex = close + 1;
      } else re.lastIndex = src.length;
      continue;
    }
    if (!VOID.has(name) && !tok.endsWith("/>")) depth++;
  }
  flush();
  return out.join("\n") + "\n";
}

/* ================================================================== */
/* Highlighting                                                       */
/* ================================================================== */

function highlightTag(tag: string) {
  const m = /^(<\/?)([a-zA-Z][\w-]*)([\s\S]*?)(\/?>)$/.exec(tag);
  if (!m) return `<span class="hl-tag">${esc(tag)}</span>`;
  const attrs = m[3]!.replace(/([^\s=]+)(\s*=\s*)?("[^"]*"|'[^']*'|[^\s"'>]+)?/g, (_a, n: string, eq?: string, v?: string) => {
    let s = `<span class="hl-attr">${esc(n)}</span>`;
    if (eq) s += esc(eq);
    if (v) s += `<span class="hl-val">${highlightText(v, true)}</span>`;
    return s;
  });
  return `<span class="hl-punct">${esc(m[1]!)}</span><span class="hl-tag">${esc(m[2]!)}</span>${attrs}<span class="hl-punct">${esc(m[4]!)}</span>`;
}

function highlightText(s: string, inValue = false) {
  let out = "";
  let last = 0;
  for (const m of s.matchAll(MERGE_TAG_RE)) {
    out += esc(s.slice(last, m.index));
    out += `<span class="hl-merge">${esc(m[0])}</span>`;
    last = m.index! + m[0].length;
  }
  out += esc(s.slice(last));
  return inValue ? out : out;
}

/** HTML for a <pre> that mirrors the textarea, with classes for tags, attributes, values, comments and merge tags. */
export function highlightHtml(src: string) {
  let out = "";
  const re = /<!--[\s\S]*?(?:-->|$)|<!doctype[^>]*>|<\/?[a-zA-Z][\w-]*(?:[^>"']|"[^"]*"|'[^']*')*>?/gi;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    out += highlightText(src.slice(last, m.index));
    const t = m[0];
    out += t.startsWith("<!--") ? `<span class="hl-comment">${esc(t)}</span>` : t.toLowerCase().startsWith("<!doctype") ? `<span class="hl-comment">${esc(t)}</span>` : highlightTag(t);
    last = m.index + t.length;
    if (t.length === 0) re.lastIndex++;
  }
  out += highlightText(src.slice(last));
  return out + (src.endsWith("\n") || !src ? " " : "");
}

export function formatBytesShort(n: number) {
  return n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`;
}

"use client";

import * as React from "react";
import {
  AlertTriangle,
  Braces,
  Code2,
  Copy,
  Eye,
  FileCode2,
  FileUp,
  ImagePlus,
  Info,
  LayoutTemplate,
  Monitor,
  Smartphone,
  Trash2,
  Wand2,
  Wrench,
} from "lucide-react";
import { Alert, Avatar, Badge, Button, EmptyState, Field, IconButton, Input, Modal, Select, Skeleton, Tabs, TabsContent, TabsList, TabsTrigger, Textarea, cn, useToast } from "@mailer/ui";
import { api, type Asset, type Contact, type CustomFieldDef, type EmailTemplate, type ProviderKey } from "@/lib/api";
import { contactName } from "@/lib/audience";
import { analyzeHtml, formatBytesShort, formatHtml, highlightHtml, mergeTags, previewDocument, renderMergeTags, tagText, type HtmlIssue } from "@/lib/email";
import { categoryInfo, snippets } from "@/lib/starter-templates";
import { useOrg } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { asApiError } from "./kit";

/* ================================================================== */
/* Code editor                                                        */
/* ================================================================== */

export interface CodeEditorHandle {
  insert: (text: string) => void;
  focus: () => void;
}

const LINE = 20;

export const CodeEditor = React.forwardRef<CodeEditorHandle, { value: string; onChange: (v: string) => void; label: string; className?: string; readOnly?: boolean }>(function CodeEditor(
  { value, onChange, label, className, readOnly },
  ref,
) {
  const ta = React.useRef<HTMLTextAreaElement>(null);
  const pre = React.useRef<HTMLPreElement>(null);
  const gutter = React.useRef<HTMLDivElement>(null);
  const escaped = React.useRef(false);
  const [pos, setPos] = React.useState({ line: 1, col: 1 });
  const lines = value.split("\n").length;
  const html = React.useMemo(() => highlightHtml(value), [value]);

  const insert = (text: string) => {
    const el = ta.current;
    if (!el || readOnly) return;
    el.focus();
    // execCommand keeps the browser's undo history; fall back to a manual edit.
    if (!document.execCommand?.("insertText", false, text)) {
      const { selectionStart: s, selectionEnd: e } = el;
      onChange(value.slice(0, s) + text + value.slice(e));
      requestAnimationFrame(() => el.setSelectionRange(s + text.length, s + text.length));
    }
  };
  React.useImperativeHandle(ref, () => ({ insert, focus: () => ta.current?.focus() }));

  const sync = () => {
    const el = ta.current;
    if (!el) return;
    if (pre.current) pre.current.style.transform = `translate(${-el.scrollLeft}px, ${-el.scrollTop}px)`;
    if (gutter.current) gutter.current.style.transform = `translateY(${-el.scrollTop}px)`;
  };
  const caret = () => {
    const el = ta.current;
    if (!el) return;
    const before = value.slice(0, el.selectionStart);
    const ls = before.split("\n");
    setPos({ line: ls.length, col: ls[ls.length - 1]!.length + 1 });
  };
  React.useEffect(sync, [value]);

  return (
    <div className={cn("flex min-h-0 flex-col overflow-hidden rounded-lg border border-line bg-surface", className)}>
      <div className="relative flex min-h-0 flex-1 font-mono text-[12.5px] leading-5">
        <div className="relative w-11 shrink-0 overflow-hidden border-r border-line-subtle bg-subtle text-right text-fg-subtle select-none" aria-hidden>
          <div ref={gutter} className="px-2 py-3">
            {Array.from({ length: lines }, (_, i) => (
              <div key={i} style={{ height: LINE }} className={cn(i + 1 === pos.line && "text-fg")}>
                {i + 1}
              </div>
            ))}
          </div>
        </div>
        <div className="relative min-w-0 flex-1 overflow-hidden">
          <pre
            ref={pre}
            aria-hidden
            className="pointer-events-none absolute left-0 top-0 m-0 min-w-full whitespace-pre p-3 text-fg [tab-size:2] [&_.hl-attr]:text-warning-fg [&_.hl-comment]:italic [&_.hl-comment]:text-fg-subtle [&_.hl-merge]:rounded-xs [&_.hl-merge]:bg-accent-soft [&_.hl-merge]:text-accent-fg [&_.hl-punct]:text-fg-subtle [&_.hl-tag]:text-accent-fg [&_.hl-val]:text-success-fg"
            dangerouslySetInnerHTML={{ __html: html }}
          />
          <textarea
            ref={ta}
            aria-label={label}
            aria-describedby="code-editor-help"
            value={value}
            readOnly={readOnly}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            wrap="off"
            onChange={(e) => onChange(e.target.value)}
            onScroll={sync}
            onKeyUp={caret}
            onClick={caret}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                escaped.current = true;
                return;
              }
              if (e.key === "Tab" && !escaped.current && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
                e.preventDefault();
                insert("  ");
              }
              if (e.key !== "Tab") escaped.current = false;
            }}
            className="absolute inset-0 h-full w-full resize-none overflow-auto whitespace-pre bg-transparent p-3 text-transparent caret-[var(--fg-default)] outline-none [tab-size:2] selection:bg-accent/30 focus-visible:shadow-[inset_0_0_0_2px_var(--accent)]"
          />
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line-subtle bg-subtle px-3 py-1 text-[11px] text-fg-subtle">
        <span id="code-editor-help">Tab indents · Esc then Tab leaves the editor</span>
        <span className="tabular">
          Ln {pos.line}, Col {pos.col} · {formatBytesShort(new TextEncoder().encode(value).length)}
        </span>
      </div>
    </div>
  );
});

/* ================================================================== */
/* Preview                                                            */
/* ================================================================== */

export function useEditorData() {
  const { summary } = useOrg();
  return useLoad(
    () =>
      Promise.all([
        api.contacts.summary(summary.id),
        api.contacts.list(summary.id, { status: "active", sort: "createdAt", dir: "desc", page: 1, pageSize: 25 }).then((p) => p.items),
      ]).then(([s, contacts]) => ({ fields: s.fields, contacts })),
    [summary.id],
  );
}

export function EmailPreviewPane({
  html,
  subject,
  previewText,
  fromName,
  fromEmail,
  provider,
  fields,
  contacts,
  className,
  frameHeight = 560,
}: {
  html: string;
  subject: string;
  previewText: string;
  fromName: string;
  fromEmail: string;
  provider: ProviderKey | null;
  fields: CustomFieldDef[];
  contacts: Contact[];
  className?: string;
  frameHeight?: number;
}) {
  const { summary, detail } = useOrg();
  const [device, setDevice] = React.useState<"desktop" | "mobile">("desktop");
  const [who, setWho] = React.useState("sample");
  const contact = contacts.find((c) => c.id === who) ?? null;
  const ctx = { contact, fields, org: { name: detail?.profile.name ?? summary.name, address: detail?.profile.address, preferences: detail?.settings.preferenceCentre.enabled }, useSamples: who === "sample" };
  const doc = previewDocument(html, ctx);
  const subj = renderMergeTags(subject, ctx).html.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const pv = renderMergeTags(previewText, ctx).html.replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
  const missing = [...new Set([...doc.missing, ...renderMergeTags(subject, ctx).missing])];
  const seg = (on: boolean) => cn("inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors", on ? "bg-surface text-fg shadow-sm" : "text-fg-subtle hover:text-fg");
  const providerLabel = provider ? { ses: "Amazon SES", gmail: "Gmail", microsoft: "Outlook", zoho: "Zoho Mail" }[provider] : null;

  return (
    <div className={cn("flex min-h-0 flex-col overflow-hidden rounded-lg border border-line bg-subtle", className)}>
      <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2">
        <div className="flex gap-0.5 rounded-lg bg-muted p-0.5" role="group" aria-label="Preview device">
          <button type="button" className={seg(device === "desktop")} onClick={() => setDevice("desktop")} aria-pressed={device === "desktop"}>
            <Monitor className="size-3.5" aria-hidden /> Desktop
          </button>
          <button type="button" className={seg(device === "mobile")} onClick={() => setDevice("mobile")} aria-pressed={device === "mobile"}>
            <Smartphone className="size-3.5" aria-hidden /> Mobile
          </button>
        </div>
        <div className="ml-auto w-52 min-w-0">
          <Select
            aria-label="Preview as"
            size="sm"
            value={who}
            onValueChange={setWho}
            options={[{ value: "sample", label: "Sample values", description: "Shows each tag's sample" }, ...contacts.map((c) => ({ value: c.id, label: c.email, description: contactName(c) || "No name" }))]}
          />
        </div>
      </div>
      {missing.length > 0 && (
        <p className="flex items-start gap-1.5 border-b border-line bg-warning-soft/50 px-3 py-1.5 text-xs text-fg">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden />
          Empty for this contact, with no fallback: {missing.map((m) => `{{${m}}}`).join(", ")}
        </p>
      )}
      <div className="flex min-h-0 flex-1 justify-center overflow-auto p-3 sm:p-4">
        <div className={cn("w-full overflow-hidden border border-line bg-surface shadow-md transition-[max-width] duration-300", device === "mobile" ? "max-w-[375px] rounded-[24px]" : "max-w-[720px] rounded-lg")}>
          <div className="flex items-start gap-3 border-b border-line-subtle px-4 py-3">
            <Avatar name={fromName || "?"} size={32} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-fg">{fromName || "Sender name"}</p>
              <p className="truncate text-xs text-fg-subtle">
                {fromEmail || "sender@yourdomain.com"}
                {providerLabel && ` · via ${providerLabel}`}
              </p>
              <p className="mt-1 truncate text-sm font-medium text-fg">{subj || <span className="text-fg-subtle">No subject</span>}</p>
              {pv && <p className="truncate text-xs text-fg-subtle">{pv}</p>}
            </div>
          </div>
          <iframe title={`Email preview (${device})`} sandbox="" srcDoc={doc.html} className="block w-full bg-white" style={{ height: frameHeight }} />
        </div>
      </div>
      <p className="border-t border-line bg-surface px-3 py-1.5 text-[11px] text-fg-subtle">
        Preview only: scripts are blocked here. When sending, Mailer sanitizes the HTML, inlines CSS, hosts images, tracks links and adds the unsubscribe footer if needed.
      </p>
    </div>
  );
}

/* ================================================================== */
/* Side panel                                                         */
/* ================================================================== */

function TemplatesPanel({ onPick }: { onPick: (t: EmailTemplate) => void }) {
  const { summary } = useOrg();
  const r = useLoad(() => api.templates.list(summary.id), [summary.id]);
  if (r.error) return <p className="text-sm text-danger-fg">{r.error.message}</p>;
  if (!r.data) return <Skeleton className="h-40" />;
  return (
    <ul className="space-y-1.5">
      {r.data.map((t) => (
        <li key={t.id}>
          <button type="button" onClick={() => onPick(t)} className="w-full rounded-md border border-line px-3 py-2 text-left transition-colors hover:border-accent hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
            <span className="block truncate text-sm font-medium text-fg">{t.name}</span>
            <span className="text-xs text-fg-subtle">
              {categoryInfo[t.category].label}
              {t.starter && " · Starter"}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function MergeTagsPanel({ fields, onInsert }: { fields: CustomFieldDef[]; onInsert: (t: string) => void }) {
  const tags = mergeTags(fields);
  const [open, setOpen] = React.useState<string | null>(null);
  const [fallback, setFallback] = React.useState("");
  const groups = [...new Set(tags.map((t) => t.group))];
  return (
    <div className="space-y-4">
      <p className="text-xs text-fg-muted">
        Click a tag to insert it. Add a fallback for contacts without a value: <code className="font-mono">{`{{first_name | default: "there"}}`}</code>
      </p>
      {groups.map((g) => (
        <div key={g}>
          <p className="mb-1.5 text-2xs font-medium uppercase tracking-[0.06em] text-fg-subtle">{g}</p>
          <ul className="space-y-1">
            {tags
              .filter((t) => t.group === g)
              .map((t) => (
                <li key={t.key} className="rounded-md border border-line">
                  <button
                    type="button"
                    aria-expanded={!t.system ? open === t.key : undefined}
                    onClick={() => {
                      if (t.system) onInsert(tagText(t.key));
                      else {
                        setOpen(open === t.key ? null : t.key);
                        setFallback(t.key === "first_name" ? "there" : "");
                      }
                    }}
                    className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left hover:bg-hover"
                  >
                    <span className="text-sm text-fg">{t.label}</span>
                    <code className="truncate font-mono text-[11px] text-accent-fg">{`{{${t.key}}}`}</code>
                  </button>
                  {open === t.key && (
                    <div className="flex items-end gap-2 border-t border-line-subtle px-2.5 py-2">
                      <Field label="Fallback" optional className="min-w-0 flex-1">
                        {(p) => <Input {...p} size="sm" value={fallback} onChange={(e) => setFallback(e.target.value)} placeholder="Used when empty" />}
                      </Field>
                      <Button
                        size="sm"
                        onClick={() => {
                          onInsert(tagText(t.key, fallback.trim() || undefined));
                          setOpen(null);
                        }}
                      >
                        Insert
                      </Button>
                    </div>
                  )}
                </li>
              ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function AssetsPanel({ onInsert }: { onInsert: (a: Asset) => void }) {
  const { summary, can } = useOrg();
  const { toast } = useToast();
  const r = useLoad(() => api.assets.list(summary.id), [summary.id]);
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const input = React.useRef<HTMLInputElement>(null);
  const upload = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    setErr(null);
    try {
      const a = await api.assets.upload(summary.id, f);
      toast({ tone: "success", title: "Image uploaded", description: a.name });
      r.reload();
    } catch (e) {
      setErr(asApiError(e).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <div className="space-y-3">
      <input ref={input} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="sr-only" aria-label="Upload an image" onChange={(e) => upload(e.target.files?.[0])} />
      <Button size="sm" variant="secondary" leadingIcon={<ImagePlus />} loading={busy} disabled={!can("edit")} onClick={() => input.current?.click()} fullWidth>
        Upload image
      </Button>
      <p className="text-xs text-fg-muted">Images are hosted by Mailer so they load in every inbox. Click one to insert it with alt text.</p>
      {err && <p className="text-sm text-danger-fg">{err}</p>}
      {!r.data ? (
        <Skeleton className="h-24" />
      ) : r.data.length === 0 ? (
        <p className="rounded-md border border-dashed border-line px-3 py-6 text-center text-xs text-fg-subtle">No saved images yet</p>
      ) : (
        <ul className="grid grid-cols-2 gap-2">
          {r.data.map((a) => (
            <li key={a.id} className="group relative overflow-hidden rounded-md border border-line">
              <button type="button" onClick={() => onInsert(a)} className="block w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent" aria-label={`Insert ${a.name}`}>
                {/* eslint-disable-next-line @next/next/no-img-element -- customer-uploaded asset on Mailer's image host; next/image would proxy arbitrary URLs */}
<img src={a.url} alt="" className="h-20 w-full bg-subtle object-contain" />
                <span className="block truncate px-1.5 py-1 text-[11px] text-fg-muted">{a.name}</span>
              </button>
              <div className="absolute right-1 top-1 flex gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
                <IconButton
                  size="xs"
                  variant="secondary"
                  label={`Copy URL of ${a.name}`}
                  icon={<Copy />}
                  onClick={() => navigator.clipboard?.writeText(a.url).then(() => toast({ tone: "success", title: "Image URL copied" }), () => undefined)}
                />
                <IconButton
                  size="xs"
                  variant="danger-soft"
                  label={`Delete ${a.name}`}
                  icon={<Trash2 />}
                  disabled={!can("edit")}
                  onClick={async () => {
                    await api.assets.remove(summary.id, a.id).catch(() => undefined);
                    r.reload();
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ToolsPanel({ onInsert, onFormat, onPaste, onImport, importing }: { onInsert: (t: string) => void; onFormat: () => void; onPaste: () => void; onImport: (f: File) => void; importing: boolean }) {
  const input = React.useRef<HTMLInputElement>(null);
  return (
    <div className="space-y-4">
      <div className="grid gap-2">
        <Button size="sm" variant="secondary" leadingIcon={<Wand2 />} onClick={onFormat}>
          Format HTML
        </Button>
        <Button size="sm" variant="secondary" leadingIcon={<FileCode2 />} onClick={onPaste}>
          Paste HTML…
        </Button>
        <input ref={input} type="file" accept=".html,.htm,.zip,text/html,application/zip" className="sr-only" aria-label="Upload an HTML or ZIP file" onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])} />
        <Button size="sm" variant="secondary" leadingIcon={<FileUp />} loading={importing} onClick={() => input.current?.click()}>
          Upload .html or .zip
        </Button>
        <p className="text-xs text-fg-subtle">A ZIP can include images; Mailer hosts them and updates the image links.</p>
      </div>
      <div>
        <p className="mb-1.5 text-2xs font-medium uppercase tracking-[0.06em] text-fg-subtle">Insert at cursor</p>
        <div className="grid grid-cols-2 gap-1.5">
          {snippets.map((s) => (
            <Button key={s.id} size="xs" variant="ghost" className="justify-start border border-line" onClick={() => onInsert(s.html)}>
              {s.label}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ================================================================== */
/* Editor                                                             */
/* ================================================================== */

export function EmailEditor({
  html,
  onChange,
  subject,
  previewText,
  fromName,
  fromEmail,
  provider,
  onTemplate,
  readOnly,
}: {
  html: string;
  onChange: (html: string) => void;
  subject: string;
  previewText: string;
  fromName: string;
  fromEmail: string;
  provider: ProviderKey | null;
  /** Called after a template replaces the HTML (e.g. to copy its subject). */
  onTemplate?: (t: EmailTemplate) => void;
  readOnly?: boolean;
}) {
  const { summary } = useOrg();
  const data = useEditorData();
  const code = React.useRef<CodeEditorHandle>(null);
  const [view, setView] = React.useState<"tools" | "code" | "preview">("code");
  const [side, setSide] = React.useState("templates");
  const [pending, setPending] = React.useState<{ title: string; html: string; template?: EmailTemplate; warnings?: string[] } | null>(null);
  const [paste, setPaste] = React.useState<string | null>(null);
  const [importing, setImporting] = React.useState(false);
  const [importErr, setImportErr] = React.useState<string | null>(null);
  const [showIssues, setShowIssues] = React.useState(false);
  const fields = React.useMemo(() => data.data?.fields ?? [], [data.data]);
  const analysis = React.useMemo(() => analyzeHtml(html, fields), [html, fields]);
  const issues = analysis.issues.filter((i) => i.severity !== "info");

  const insert = (t: string) => {
    if (readOnly) return;
    setView("code");
    requestAnimationFrame(() => code.current?.insert(t));
  };
  const doImport = async (f: File) => {
    setImporting(true);
    setImportErr(null);
    try {
      const r = await api.templates.importFile(summary.id, f);
      if (!html.trim()) {
        onChange(r.html);
        if (r.warnings.length) setPending({ title: `Imported ${f.name}`, html: r.html, warnings: r.warnings });
      } else setPending({ title: `Replace the current HTML with ${f.name}?`, html: r.html, warnings: r.warnings });
    } catch (e) {
      setImportErr(asApiError(e).message);
    } finally {
      setImporting(false);
    }
  };

  const panel = (
    <div className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-line bg-surface">
      <Tabs value={side} onValueChange={setSide} className="flex min-h-0 flex-1 flex-col">
        <TabsList aria-label="Editor panels" className="shrink-0 px-2">
          <TabsTrigger value="templates">
            <span className="sr-only sm:not-sr-only">Templates</span>
            <LayoutTemplate className="size-4 sm:hidden" aria-hidden />
          </TabsTrigger>
          <TabsTrigger value="tags">
            <span className="sr-only sm:not-sr-only">Tags</span>
            <Braces className="size-4 sm:hidden" aria-hidden />
          </TabsTrigger>
          <TabsTrigger value="tools">
            <span className="sr-only sm:not-sr-only">Tools</span>
            <Wrench className="size-4 sm:hidden" aria-hidden />
          </TabsTrigger>
          <TabsTrigger value="assets">
            <span className="sr-only sm:not-sr-only">Assets</span>
            <ImagePlus className="size-4 sm:hidden" aria-hidden />
          </TabsTrigger>
        </TabsList>
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {importErr && <Alert tone="danger" title={importErr} onDismiss={() => setImportErr(null)} className="mb-3" />}
          <TabsContent value="templates">
            <TemplatesPanel onPick={(t) => setPending({ title: `Replace the current HTML with “${t.name}”?`, html: t.html, template: t })} />
          </TabsContent>
          <TabsContent value="tags">{data.data ? <MergeTagsPanel fields={fields} onInsert={insert} /> : <Skeleton className="h-40" />}</TabsContent>
          <TabsContent value="tools">
            <ToolsPanel onInsert={insert} onFormat={() => onChange(formatHtml(html))} onPaste={() => setPaste("")} onImport={doImport} importing={importing} />
          </TabsContent>
          <TabsContent value="assets">
            <AssetsPanel onInsert={(a) => insert(`<img src="${a.url}" alt="${a.name.replace(/\.[^.]+$/, "").replace(/[-_]/g, " ")}" width="${Math.min(a.width ?? 560, 560)}" style="display:block;max-width:100%;height:auto;border:0">`)} />
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );

  const issueBar = (
    <div className="rounded-lg border border-line bg-surface">
      <button type="button" aria-expanded={showIssues} onClick={() => setShowIssues((s) => !s)} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm">
        <span className="flex items-center gap-2">
          {issues.length ? <AlertTriangle className="size-4 text-warning" aria-hidden /> : <Info className="size-4 text-fg-subtle" aria-hidden />}
          <span className="font-medium text-fg">{issues.length ? `${issues.length} thing${issues.length > 1 ? "s" : ""} to check` : "No problems found in the HTML"}</span>
          <span className="hidden text-xs text-fg-subtle sm:inline">· {formatBytesShort(analysis.bytes)} with footer</span>
        </span>
        <span className="text-xs text-fg-subtle">{showIssues ? "Hide" : "Details"}</span>
      </button>
      {showIssues && (
        <ul className="space-y-2 border-t border-line-subtle px-3 py-3 text-sm">
          {analysis.issues.map((i: HtmlIssue) => (
            <li key={i.id} className="flex gap-2">
              <Badge size="sm" tone={i.severity === "error" ? "danger" : i.severity === "warning" ? "warning" : "neutral"}>
                {i.severity === "error" ? "Fix" : i.severity === "warning" ? "Check" : "Note"}
              </Badge>
              <span className="min-w-0">
                <span className="text-fg">{i.message}</span>
                {i.detail && <span className="block break-words text-xs text-fg-muted">{i.detail}</span>}
              </span>
            </li>
          ))}
          <li className="text-xs text-fg-subtle">These checks are a guide. A clean result here doesn&apos;t mean the HTML is safe; the Mailer API sanitizes it when sending.</li>
        </ul>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-0.5 self-start rounded-lg bg-muted p-0.5 xl:hidden" role="group" aria-label="Editor panels">
        {(
          [
            ["tools", "Tools", Wrench],
            ["code", "HTML", Code2],
            ["preview", "Preview", Eye],
          ] as const
        ).map(([k, label, Icon]) => (
          <button key={k} type="button" aria-pressed={view === k} onClick={() => setView(k)} className={cn("inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium", view === k ? "bg-surface text-fg shadow-sm" : "text-fg-subtle hover:text-fg")}>
            <Icon className="size-4" aria-hidden /> {label}
          </button>
        ))}
      </div>
      <div className="grid h-[640px] min-h-0 grid-cols-1 gap-3 xl:h-[720px] xl:grid-cols-[250px_minmax(0,1fr)_minmax(0,1fr)]">
        <div className={cn("min-h-0", view === "tools" ? "flex flex-col" : "hidden", "xl:flex xl:flex-col")}>{panel}</div>
        <div className={cn("min-h-0", view === "code" ? "flex flex-col" : "hidden", "xl:flex xl:flex-col")}>
          {!html.trim() && !readOnly ? (
            <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-line-strong bg-surface p-6">
              <EmptyState
                compact
                icon={<FileCode2 />}
                title="Start your email"
                description="Pick a template, paste HTML, or upload an .html or .zip file."
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button size="sm" onClick={() => { setSide("templates"); setView("tools"); }}>
                      Choose a template
                    </Button>
                    <Button size="sm" variant="secondary" onClick={() => setPaste("")}>
                      Paste HTML
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => onChange("<!doctype html>\n<html>\n<body>\n\n</body>\n</html>\n")}>
                      Blank
                    </Button>
                  </div>
                }
              />
            </div>
          ) : (
            <CodeEditor ref={code} value={html} onChange={onChange} label="Email HTML" className="h-full" readOnly={readOnly} />
          )}
        </div>
        <div className={cn("min-h-0", view === "preview" ? "flex flex-col" : "hidden", "xl:flex xl:flex-col")}>
          {data.data ? (
            <EmailPreviewPane html={html} subject={subject} previewText={previewText} fromName={fromName} fromEmail={fromEmail} provider={provider} fields={fields} contacts={data.data.contacts} className="h-full" frameHeight={520} />
          ) : (
            <Skeleton className="h-full" />
          )}
        </div>
      </div>
      {issueBar}

      <Modal
        open={!!pending}
        onOpenChange={(o) => !o && setPending(null)}
        title={pending?.title ?? ""}
        description={pending?.template ? "Your current HTML is replaced. You can undo with Ctrl+Z in the editor until you leave the page." : undefined}
        footer={
          <>
            <Button variant="ghost" onClick={() => setPending(null)}>
              {pending && pending.html === html ? "Close" : "Cancel"}
            </Button>
            {pending && pending.html !== html && (
              <Button
                onClick={() => {
                  onChange(pending.html);
                  if (pending.template) onTemplate?.(pending.template);
                  setPending(null);
                  setView("code");
                }}
              >
                Replace
              </Button>
            )}
          </>
        }
      >
        {pending?.warnings?.length ? (
          <ul className="list-disc space-y-1 pl-5 text-sm text-fg-muted">
            {pending.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-fg-muted">Subject and preview text are kept unless they&apos;re empty.</p>
        )}
      </Modal>
      <Modal
        open={paste !== null}
        onOpenChange={(o) => !o && setPaste(null)}
        size="lg"
        title="Paste HTML"
        description="Paste a full HTML email, e.g. exported from another tool. It replaces the current HTML."
        footer={
          <>
            <Button variant="ghost" onClick={() => setPaste(null)}>
              Cancel
            </Button>
            <Button
              disabled={!paste?.trim()}
              onClick={() => {
                onChange(paste!);
                setPaste(null);
                setView("code");
              }}
            >
              Use this HTML
            </Button>
          </>
        }
      >
        <Textarea aria-label="HTML to paste" rows={14} value={paste ?? ""} onChange={(e) => setPaste(e.target.value)} className="font-mono text-[12.5px]" placeholder="<!doctype html>…" />
      </Modal>
    </div>
  );
}


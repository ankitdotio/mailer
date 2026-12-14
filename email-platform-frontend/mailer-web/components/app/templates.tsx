"use client";

import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, Eye, LayoutTemplate, MoreHorizontal, Pencil, Plus, Send, Trash2 } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DropdownContent,
  DropdownItem,
  DropdownMenu,
  DropdownSeparator,
  DropdownTrigger,
  EmptyState,
  Field,
  IconButton,
  Input,
  Modal,
  RadioGroup,
  SearchInput,
  Select,
  Skeleton,
  cn,
  useToast,
} from "@mailer/ui";
import { api, ApiError, type EmailTemplate, type TemplateCategory, type TemplateInput } from "@/lib/api";
import { formatDay } from "@/lib/audience";
import { previewDocument } from "@/lib/email";
import { blankTemplateHtml, categoryInfo, starterTemplates } from "@/lib/starter-templates";
import { useOrg } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { SaveIndicator, useAutosave } from "./autosave";
import { DemoDataBadge } from "./common";
import { EmailEditor, EmailPreviewPane, useEditorData } from "./email-editor";
import { PageTitle } from "./shell";
import { BackLink, ErrorNotice, Loader, asApiError, fieldErrors, useBase, usePathSegment } from "./kit";

const categories = Object.keys(categoryInfo) as TemplateCategory[];

/** Scaled, non-interactive render of an email for cards. */
export function Thumb({ html, className }: { html: string; className?: string }) {
  const { summary, detail } = useOrg();
  const box = React.useRef<HTMLDivElement>(null);
  const [scale, setScale] = React.useState(0.4);
  React.useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / 640));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const doc = React.useMemo(() => previewDocument(html || "<p style='font-family:sans-serif;color:#9ca3af;padding:40px'>Empty</p>", { contact: null, fields: [], org: { name: detail?.profile.name ?? summary.name, address: detail?.profile.address, preferences: detail?.settings.preferenceCentre.enabled }, useSamples: true }).html, [html, summary.name, detail]);
  return (
    <div ref={box} className={cn("relative overflow-hidden bg-[#f3f4f6]", className)} aria-hidden>
      <iframe title="Template thumbnail" tabIndex={-1} sandbox="" srcDoc={doc} className="pointer-events-none absolute left-0 top-0 origin-top-left border-0 bg-white" style={{ width: 640, height: 900, transform: `scale(${scale})` }} />
    </div>
  );
}

/* ================================================================== */
/* Gallery                                                            */
/* ================================================================== */

export function TemplatesPage() {
  const { summary, can } = useOrg();
  const base = useBase();
  const router = useRouter();
  const { toast } = useToast();
  const edit = can("edit");
  const [q, setQ] = React.useState("");
  const [cat, setCat] = React.useState<TemplateCategory | "all">("all");
  const r = useLoad(() => api.templates.list(summary.id), [summary.id]);
  const [creating, setCreating] = React.useState(false);
  const [previewing, setPreviewing] = React.useState<EmailTemplate | null>(null);
  const [removing, setRemoving] = React.useState<EmailTemplate | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);

  const duplicate = async (t: EmailTemplate) => {
    setBusy(t.id);
    try {
      const copy = await api.templates.duplicate(summary.id, t.id);
      toast({ tone: "success", title: t.starter ? "Template added" : "Template duplicated", description: copy.name });
      router.push(`${base}/templates/${copy.id}`);
    } catch (e) {
      toast({ tone: "danger", title: "Couldn't copy the template", description: asApiError(e).message });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageTitle
        title="Templates"
        badge={<DemoDataBadge />}
        description="Reusable emails. Campaigns copy a template's HTML, so editing a template never changes a campaign that used it."
        actions={
          <Button leadingIcon={<Plus />} onClick={() => setCreating(true)} disabled={!edit}>
            New template
          </Button>
        }
      />
      <Loader r={r} what="templates" skeleton={<Skeleton className="h-96 w-full" />}>
        {(all) => {
          const t = q.trim().toLowerCase();
          const match = (x: EmailTemplate) => (cat === "all" || x.category === cat) && (!t || x.name.toLowerCase().includes(t) || x.subject.toLowerCase().includes(t));
          const mine = all.filter((x) => !x.starter && match(x));
          const starters = all.filter((x) => x.starter && match(x));
          const count = (c: TemplateCategory | "all") => all.filter((x) => c === "all" || x.category === c).length;
          const card = (x: EmailTemplate) => (
            <li key={x.id} className="group flex flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-xs transition-shadow hover:shadow-sm">
              <button type="button" onClick={() => setPreviewing(x)} className="relative block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent" aria-label={`Preview ${x.name}`}>
                <Thumb html={x.html} className="h-44 w-full" />
                <span className="absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition group-hover:bg-black/30 group-hover:opacity-100">
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-surface px-3 py-1.5 text-sm font-medium text-fg shadow">
                    <Eye className="size-4" aria-hidden /> Preview
                  </span>
                </span>
              </button>
              <div className="flex flex-1 items-start justify-between gap-2 border-t border-line-subtle p-3">
                <div className="min-w-0">
                  {x.starter ? (
                    <p className="truncate text-sm font-medium text-fg">{x.name}</p>
                  ) : (
                    <Link href={`${base}/templates/${x.id}`} className="block truncate text-sm font-medium text-fg hover:text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
                      {x.name}
                    </Link>
                  )}
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-fg-subtle">
                    <Badge size="sm" tone={x.starter ? "accent" : "neutral"}>
                      {categoryInfo[x.category].label}
                    </Badge>
                    {x.starter ? "Starter" : `Edited ${formatDay(x.updatedAt)}`}
                  </p>
                </div>
                <DropdownMenu>
                  <DropdownTrigger asChild>
                    <IconButton label={`Actions for ${x.name}`} icon={<MoreHorizontal />} variant="ghost" size="sm" />
                  </DropdownTrigger>
                  <DropdownContent align="end">
                    <DropdownItem icon={<Eye />} onSelect={() => setPreviewing(x)}>
                      Preview
                    </DropdownItem>
                    {!x.starter && (
                      <DropdownItem icon={<Pencil />} disabled={!edit} onSelect={() => router.push(`${base}/templates/${x.id}`)}>
                        Edit
                      </DropdownItem>
                    )}
                    <DropdownItem icon={<Copy />} disabled={!edit || busy === x.id} onSelect={() => duplicate(x)}>
                      {x.starter ? "Use as a new template" : "Duplicate"}
                    </DropdownItem>
                    {!x.starter && (
                      <>
                        <DropdownSeparator />
                        <DropdownItem icon={<Trash2 />} danger disabled={!edit} onSelect={() => setRemoving(x)}>
                          Delete
                        </DropdownItem>
                      </>
                    )}
                  </DropdownContent>
                </DropdownMenu>
              </div>
            </li>
          );
          return (
            <>
              <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by category">
                  {(["all", ...categories] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={cat === c}
                      onClick={() => setCat(c)}
                      className={cn("inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors", cat === c ? "border-accent bg-accent-soft text-accent-fg" : "border-line text-fg-muted hover:border-line-strong hover:text-fg")}
                    >
                      {c === "all" ? "All" : categoryInfo[c].label}
                      <span className="tabular text-xs text-fg-subtle">{count(c)}</span>
                    </button>
                  ))}
                </div>
                <SearchInput value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} placeholder="Search templates" aria-label="Search templates" className="lg:w-64" />
              </div>
              <section aria-labelledby="mine">
                <h2 id="mine" className="mb-3 text-sm font-semibold text-fg">
                  Your templates
                </h2>
                {mine.length ? (
                  <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{mine.map(card)}</ul>
                ) : (
                  <Card padding="none">
                    <EmptyState
                      compact
                      icon={<LayoutTemplate />}
                      title={all.some((x) => !x.starter) ? "No templates match" : "No templates yet"}
                      description={all.some((x) => !x.starter) ? "Try another category or search." : "Start from a starter below, or create one from scratch."}
                      action={edit && !all.some((x) => !x.starter) && <Button size="sm" leadingIcon={<Plus />} onClick={() => setCreating(true)}>New template</Button>}
                    />
                  </Card>
                )}
              </section>
              <section aria-labelledby="starters" className="mt-8">
                <h2 id="starters" className="mb-3 text-sm font-semibold text-fg">
                  Starter templates
                </h2>
                {starters.length ? <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{starters.map(card)}</ul> : <p className="text-sm text-fg-muted">No starter templates match.</p>}
              </section>
            </>
          );
        }}
      </Loader>

      <NewTemplateModal open={creating} onOpenChange={setCreating} onCreated={(t) => router.push(`${base}/templates/${t.id}`)} />
      <TemplatePreviewModal t={previewing} onOpenChange={(o) => !o && setPreviewing(null)} onUse={(t) => duplicate(t)} />
      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        tone="danger"
        title={`Delete “${removing?.name ?? ""}”?`}
        confirmLabel="Delete template"
        description="Campaigns that used it keep their own copy of the HTML and aren't affected. This can't be undone."
        onConfirm={async () => {
          if (!removing) return;
          try {
            await api.templates.remove(summary.id, removing.id);
            toast({ tone: "success", title: "Template deleted" });
            r.reload();
          } catch (e) {
            toast({ tone: "danger", title: "Couldn't delete the template", description: asApiError(e).message });
            throw e;
          }
        }}
      />
    </>
  );
}

function TemplatePreviewModal({ t, onOpenChange, onUse }: { t: EmailTemplate | null; onOpenChange: (o: boolean) => void; onUse: (t: EmailTemplate) => void }) {
  const { summary, detail, can } = useOrg();
  const base = useBase();
  const data = useEditorData();
  return (
    <Modal
      open={!!t}
      onOpenChange={onOpenChange}
      size="xl"
      title={t?.name ?? ""}
      description={t ? `${categoryInfo[t.category].label}${t.starter ? " · Starter template" : ""}` : undefined}
      footer={
        t && (
          <>
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            {t.starter ? (
              <Button leadingIcon={<Copy />} disabled={!can("edit")} onClick={() => onUse(t)}>
                Use as a new template
              </Button>
            ) : (
              <Link href={`${base}/templates/${t.id}`} className="inline-flex h-9 items-center rounded-md bg-accent px-3.5 text-base font-medium text-fg-on-accent hover:bg-accent-hover">
                Edit template
              </Link>
            )}
          </>
        )
      }
    >
      {t &&
        (data.data ? (
          <EmailPreviewPane
            html={t.html}
            subject={t.subject}
            previewText={t.previewText}
            fromName={detail?.settings.defaultFromName || summary.name}
            fromEmail="news@yourdomain.com"
            provider={null}
            fields={data.data.fields}
            contacts={data.data.contacts}
            frameHeight={480}
          />
        ) : (
          <Skeleton className="h-96" />
        ))}
    </Modal>
  );
}

function NewTemplateModal({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: (t: EmailTemplate) => void }) {
  const { summary } = useOrg();
  const [name, setName] = React.useState("");
  const [category, setCategory] = React.useState<TemplateCategory>("newsletter");
  const [start, setStart] = React.useState("blank");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [err, setErr] = React.useState<ApiError | null>(null);
  const [busy, setBusy] = React.useState(false);
  useOnChange([open], () => {
    if (open) {
      setName("");
      setCategory("newsletter");
      setStart("blank");
      setErrors({});
      setErr(null);
    }
  });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setErrors({ name: "Name the template." });
    setBusy(true);
    setErr(null);
    try {
      const s = starterTemplates.find((x) => x.id === start);
      const t = await api.templates.create(summary.id, { name: name.trim(), category, html: s?.html ?? blankTemplateHtml, subject: s?.subject ?? "", previewText: s?.previewText ?? "" });
      onOpenChange(false);
      onCreated(t);
    } catch (x) {
      const f = fieldErrors(x);
      if (Object.keys(f).length) setErrors(f);
      else setErr(asApiError(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      busy={busy}
      title="New template"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="new-template" loading={busy}>
            Create and edit
          </Button>
        </>
      }
    >
      <form id="new-template" onSubmit={submit} noValidate className="space-y-4">
        <ErrorNotice error={err} onClose={() => setErr(null)} forbiddenTitle="Viewers can't create templates" />
        <Field label="Name" required error={errors.name}>
          {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoFocus placeholder="Monthly newsletter" />}
        </Field>
        <Field label="Category">{(p) => <Select {...p} value={category} onValueChange={(v) => setCategory(v as TemplateCategory)} options={categories.map((c) => ({ value: c, label: categoryInfo[c].label, description: categoryInfo[c].description }))} />}</Field>
        <fieldset>
          <legend className="mb-2 text-sm font-medium text-fg">Start from</legend>
          <RadioGroup
            value={start}
            onValueChange={(v) => {
              setStart(v);
              const s = starterTemplates.find((x) => x.id === v);
              if (s) setCategory(s.category);
            }}
            options={[{ value: "blank", label: "A simple layout", description: "Header, one text block and footer" }, ...starterTemplates.map((s) => ({ value: s.id, label: s.name, description: categoryInfo[s.category].label }))]}
          />
        </fieldset>
      </form>
    </Modal>
  );
}

/* ================================================================== */
/* Template editor                                                    */
/* ================================================================== */

export function TemplateEditorPage() {
  const { summary } = useOrg();
  const base = useBase();
  const id = usePathSegment(3);
  const [tick, setTick] = React.useState(0);
  const r = useLoad(() => api.templates.get(summary.id, id), [summary.id, id, tick]);
  return (
    <>
      <BackLink href={`${base}/templates`} label="Templates" />
      <Loader r={r} what="template" skeleton={<Skeleton className="h-[720px] w-full" />}>
        {(t) => <TemplateEditor key={`${t.id}:${tick}`} t={t} onReload={() => setTick((x) => x + 1)} />}
      </Loader>
    </>
  );
}

function TemplateEditor({ t, onReload }: { t: EmailTemplate; onReload: () => void }) {
  const { summary, can, detail } = useOrg();
  const base = useBase();
  const router = useRouter();
  const { toast } = useToast();
  const edit = can("edit") && !t.starter;
  const [v, setV] = React.useState<TemplateInput>({ name: t.name, category: t.category, html: t.html, subject: t.subject, previewText: t.previewText });
  const rev = React.useRef(t.revision);
  const [nameErr, setNameErr] = React.useState<string>();
  const [removing, setRemoving] = React.useState(false);
  const [conflict, setConflict] = React.useState(false);
  const [using, setUsing] = React.useState(false);
  const save = useAutosave(
    v,
    async (val) => {
      if (!val.name.trim()) {
        setNameErr("Name the template.");
        throw new ApiError("validation", "Name the template to save it.");
      }
      setNameErr(undefined);
      const saved = await api.templates.update(summary.id, t.id, val, rev.current);
      rev.current = saved.revision;
    },
    { enabled: edit },
  );
  useOnChange([save.status], () => {
    if (save.status === "conflict") setConflict(true);
  });
  const set = <K extends keyof TemplateInput>(k: K, val: TemplateInput[K]) => setV((x) => ({ ...x, [k]: val }));

  const useInCampaign = async () => {
    setUsing(true);
    try {
      if (!(await save.flush())) return;
      const c = await api.campaigns.create(summary.id, { name: v.name, type: "broadcast" });
      await api.campaigns.update(summary.id, c.id, { content: { subject: v.subject, previewText: v.previewText, html: v.html, templateId: t.id } }, c.revision);
      router.push(`${base}/campaigns/${c.id}/edit`);
    } catch (e) {
      toast({ tone: "danger", title: "Couldn't start a campaign", description: asApiError(e).message });
    } finally {
      setUsing(false);
    }
  };

  return (
    <>
      <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-end gap-3">
            <h1 className="sr-only">{v.name || "Untitled template"}</h1>
            <Field label="Template name" error={nameErr} className="w-full min-w-0 sm:max-w-md sm:flex-1">
              {(p) => <Input {...p} value={v.name} onChange={(e) => set("name", e.target.value)} readOnly={!edit} className="text-lg font-semibold" maxLength={100} />}
            </Field>
            <Field label="Category" className="w-full sm:w-48">
              {(p) => <Select {...p} disabled={!edit} value={v.category} onValueChange={(c) => set("category", c as TemplateCategory)} options={categories.map((c) => ({ value: c, label: categoryInfo[c].label }))} />}
            </Field>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <DemoDataBadge />
            {t.starter ? <Badge tone="accent">Starter template · read-only</Badge> : <SaveIndicator a={save} onReload={() => setConflict(true)} />}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" leadingIcon={<Send />} onClick={useInCampaign} loading={using} disabled={!can("edit")}>
            Use in a campaign
          </Button>
          {!t.starter && <IconButton label="Delete template" icon={<Trash2 />} variant="danger-soft" disabled={!edit} onClick={() => setRemoving(true)} />}
        </div>
      </div>

      <div className="mb-4 grid gap-4 md:grid-cols-2">
        <Field label="Default subject" optional hint="Copied into campaigns that start from this template. Merge tags work here.">
          {(p) => <Input {...p} value={v.subject} onChange={(e) => set("subject", e.target.value)} readOnly={!edit} maxLength={200} />}
        </Field>
        <Field label="Default preview text" optional hint="Shown after the subject in most inboxes.">
          {(p) => <Input {...p} value={v.previewText} onChange={(e) => set("previewText", e.target.value)} readOnly={!edit} maxLength={200} />}
        </Field>
      </div>

      {t.starter && (
        <Alert tone="info" title="Starter templates are read-only" className="mb-4" actions={<Button size="sm" onClick={() => api.templates.duplicate(summary.id, t.id).then((c) => router.push(`${base}/templates/${c.id}`), (e) => toast({ tone: "danger", title: asApiError(e).message }))}>Use as a new template</Button>}>
          Make your own copy to edit it.
        </Alert>
      )}

      <EmailEditor
        html={v.html}
        onChange={(h) => set("html", h)}
        subject={v.subject}
        previewText={v.previewText}
        fromName={detail?.settings.defaultFromName || summary.name}
        fromEmail="news@yourdomain.com"
        provider={null}
        readOnly={!edit}
        onTemplate={(x) => setV((cur) => ({ ...cur, subject: cur.subject || x.subject, previewText: cur.previewText || x.previewText }))}
      />

      <Modal
        open={conflict}
        onOpenChange={setConflict}
        title="This template changed elsewhere"
        description={save.error?.message ?? "Someone else saved a newer version."}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setConflict(false);
                onReload();
              }}
            >
              Discard mine and reload
            </Button>
            <Button
              onClick={async () => {
                const latest = await api.templates.get(summary.id, t.id);
                rev.current = latest.revision;
                setConflict(false);
                save.retry();
              }}
            >
              Keep mine and overwrite
            </Button>
          </>
        }
      >
        <p className="text-sm text-fg-muted">Your edits are still here. Choose which version to keep.</p>
      </Modal>
      <ConfirmDialog
        open={removing}
        onOpenChange={setRemoving}
        tone="danger"
        title={`Delete “${v.name}”?`}
        confirmLabel="Delete template"
        description="Campaigns that used it keep their own copy. This can't be undone."
        onConfirm={async () => {
          try {
            await api.templates.remove(summary.id, t.id);
            save.reset(v);
            toast({ tone: "success", title: "Template deleted" });
            router.push(`${base}/templates`);
          } catch (e) {
            toast({ tone: "danger", title: "Couldn't delete the template", description: asApiError(e).message });
            throw e;
          }
        }}
      />
    </>
  );
}

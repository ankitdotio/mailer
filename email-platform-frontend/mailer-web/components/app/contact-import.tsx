"use client";

import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2, Download, FileSpreadsheet, FileUp, Info, RefreshCw, ShieldCheck, UploadCloud } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  DataTable,
  EmptyState,
  Field,
  Input,
  LinkButton,
  ProgressBar,
  RadioGroup,
  Select,
  Skeleton,
  Spinner,
  Stepper,
  Switch,
  Textarea,
  cn,
  type Column, ScrollRegion} from "@mailer/ui";
import { API_MODE, ApiError, api, type ContactList, type CustomFieldDef, type CustomFieldType, type ImportConfig, type ImportDraft, type ImportJob, type ImportTarget, type ImportValidation } from "@/lib/api";
import { formatBytes, formatDateTime } from "@/lib/audience";
import { useOrg } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { DemoDataBadge, fmt } from "./common";
import { ContactsNav } from "./contacts";
import { PageTitle } from "./shell";
import { ErrorNotice, asApiError, useBase } from "./kit";
import { SaveCancelled, saveFile } from "@/lib/save-file";

const steps = [
  { id: "upload", label: "Upload" },
  { id: "preview", label: "Preview" },
  { id: "map", label: "Map columns" },
  { id: "list", label: "List" },
  { id: "consent", label: "Consent" },
  { id: "validate", label: "Validate" },
  { id: "import", label: "Import" },
];

type ListChoice = { mode: "existing"; id: string } | { mode: "new"; name: string; description: string } | { mode: "none" };
type ConsentChoice = { status: "granted" | "not_recorded" | ""; source: string; collectedOn: string; attested: boolean };

const builtin: { kind: "email" | "first_name" | "last_name" | "phone"; label: string; match: RegExp }[] = [
  { kind: "email", label: "Email", match: /^(e-?mail|email ?address|e-?mail id|mail)$/i },
  { kind: "first_name", label: "First name", match: /^(first ?name|firstname|fname|given ?name|name)$/i },
  { kind: "last_name", label: "Last name", match: /^(last ?name|lastname|lname|surname|family ?name)$/i },
  { kind: "phone", label: "Phone", match: /^(phone|mobile|phone ?number|mobile ?number|contact ?number|whatsapp)$/i },
];

function suggest(headers: string[], fields: CustomFieldDef[], sample: string[][]): Record<number, ImportTarget> {
  const out: Record<number, ImportTarget> = {};
  const used = new Set<string>();
  headers.forEach((h, i) => {
    const t = h.trim();
    const b = builtin.find((x) => x.match.test(t) && !used.has(x.kind));
    if (b) {
      out[i] = { kind: b.kind };
      used.add(b.kind);
      return;
    }
    const f = fields.find((x) => x.label.toLowerCase() === t.toLowerCase() || x.key === t.toLowerCase().replace(/\W+/g, "_"));
    if (f && !used.has(`field:${f.key}`)) {
      out[i] = { kind: "field", key: f.key };
      used.add(`field:${f.key}`);
      return;
    }
    out[i] = { kind: "skip" };
  });
  if (!used.has("email")) {
    // No email header: pick the column whose values look like addresses.
    const col = headers.findIndex((_, i) => sample.filter((r) => /@.+\./.test(r[i] ?? "")).length >= Math.max(1, sample.length / 2));
    if (col >= 0) out[col] = { kind: "email" };
  }
  return out;
}

const targetKey = (t: ImportTarget) => (t.kind === "field" ? `field:${t.key}` : t.kind === "new_field" ? "new" : t.kind);

export function ImportPage() {
  const { summary, can } = useOrg();
  const base = useBase();
  const params = useSearchParams();
  const router = useRouter();
  const jobParam = params.get("job");
  const edit = can("edit");
  const meta = useLoad(() => Promise.all([api.contacts.summary(summary.id), api.lists.list(summary.id)]), [summary.id]);
  const [step, setStep] = React.useState(jobParam ? 6 : 0);
  const [draft, setDraft] = React.useState<ImportDraft | null>(null);
  const [hasHeader, setHasHeader] = React.useState(true);
  const [mapping, setMapping] = React.useState<Record<number, ImportTarget>>({});
  const [list, setList] = React.useState<ListChoice>({ mode: "none" });
  const [consent, setConsent] = React.useState<ConsentChoice>({ status: "", source: "", collectedOn: "", attested: false });
  const [updateExisting, setUpdateExisting] = React.useState(false);
  const [validation, setValidation] = React.useState<ImportValidation | null>(null);
  const [jobId, setJobId] = React.useState<string | null>(jobParam);
  const [errors, setErrors] = React.useState<Record<string, string>>({});

  useOnChange([jobParam], () => {
    if (jobParam) {
      setJobId(jobParam);
      setStep(6);
    }
  });

  // Errors describe the inputs as they were; clear them once the user changes those inputs.
  useOnChange([mapping, list, consent], () => setErrors({}));

  const fields = meta.data?.[0].fields ?? [];
  const lists = meta.data?.[1] ?? [];
  const width = draft ? Math.max(0, ...draft.rows.map((r) => r.length)) : 0;
  const headers = draft ? (hasHeader ? draft.rows[0] ?? [] : Array.from({ length: width }, (_, i) => `Column ${i + 1}`)) : [];
  const dataRows = draft ? (hasHeader ? draft.rows.slice(1) : draft.rows) : [];

  const config = (): ImportConfig => ({
    hasHeader,
    mapping,
    list: list.mode === "existing" ? { id: list.id } : list.mode === "new" ? { create: { name: list.name.trim(), description: list.description.trim() || null } } : null,
    consent: consent.status === "granted" ? { status: "granted", source: consent.source.trim(), collectedOn: consent.collectedOn || null } : { status: "not_recorded" },
    updateExisting,
  });

  const reset = () => {
    setDraft(null);
    setMapping({});
    setList({ mode: "none" });
    setConsent({ status: "", source: "", collectedOn: "", attested: false });
    setUpdateExisting(false);
    setValidation(null);
    setJobId(null);
    setErrors({});
    setStep(0);
    router.replace(`${base}/contacts/import`);
  };

  const next = () => {
    const fe: Record<string, string> = {};
    if (step === 2) {
      const ts = Object.values(mapping);
      const emails = ts.filter((t) => t.kind === "email").length;
      if (emails === 0) fe.mapping = "Choose the column that holds email addresses.";
      if (emails > 1) fe.mapping = "Only one column can be the email address.";
      const keys = ts.filter((t) => t.kind !== "skip" && t.kind !== "new_field").map(targetKey);
      if (new Set(keys).size !== keys.length) fe.mapping = "Two columns are mapped to the same field. Set one to “Don't import”.";
      Object.entries(mapping).forEach(([i, t]) => {
        if (t.kind !== "new_field") return;
        if (!t.label.trim()) fe[`new:${i}`] = "Name the new field.";
        else if (fields.some((f) => f.label.toLowerCase() === t.label.trim().toLowerCase())) fe[`new:${i}`] = "A field with this name exists. Map to it instead.";
      });
      const newLabels = Object.values(mapping).filter((t): t is Extract<ImportTarget, { kind: "new_field" }> => t.kind === "new_field").map((t) => t.label.trim().toLowerCase());
      if (new Set(newLabels).size !== newLabels.length) fe.mapping = "Two new fields have the same name.";
    }
    if (step === 3) {
      if (list.mode === "existing" && !list.id) fe.list = "Choose a list.";
      if (list.mode === "new") {
        if (!list.name.trim()) fe.listName = "Name the new list.";
        else if (lists.some((l) => l.name.toLowerCase() === list.name.trim().toLowerCase())) fe.listName = "A list with this name exists. Choose it under “Add to an existing list”.";
      }
    }
    if (step === 4) {
      if (!consent.status) fe.consent = "Choose whether these contacts gave marketing consent.";
      if (consent.status === "granted") {
        if (!consent.source.trim()) fe.consentSource = "Say how and where these contacts agreed.";
        if (!consent.attested) fe.attest = "Confirm the statement to continue.";
      }
    }
    setErrors(fe);
    if (Object.keys(fe).length) return;
    if (step >= 2 && step <= 4) setValidation(null);
    setStep((s) => s + 1);
  };

  const back = () => {
    setErrors({});
    setStep((s) => Math.max(0, s - 1));
  };

  return (
    <>
      <PageTitle title="Import contacts" badge={<DemoDataBadge />} description="Upload a CSV or Excel file, match its columns, and confirm how these people agreed to hear from you." />
      <ContactsNav active="import" />
      {!edit ? (
        <Alert tone="warning" title="Viewers can't import contacts">
          Ask an Owner, Admin or Editor to import this file.
        </Alert>
      ) : (
        <>
          <Card className="mb-6 hidden md:block">
            <Stepper steps={steps} current={step} />
          </Card>
          <p className="mb-4 text-sm font-medium text-fg md:hidden" aria-live="polite">
            Step {step + 1} of {steps.length}: {steps[step]!.label}
          </p>
          {step === 0 && (
            <UploadStep
              onUploaded={(d) => {
                setDraft(d);
                setHasHeader(d.headerDetected);
                const hdr = d.headerDetected ? d.rows[0] ?? [] : Array.from({ length: Math.max(0, ...d.rows.map((r) => r.length)) }, (_, i) => `Column ${i + 1}`);
                setMapping(suggest(hdr, fields, d.headerDetected ? d.rows.slice(1, 11) : d.rows.slice(0, 10)));
                setStep(1);
              }}
            />
          )}
          {step === 1 && draft && (
            <PreviewStep
              draft={draft}
              hasHeader={hasHeader}
              headers={headers}
              rows={dataRows}
              onHeader={(h) => {
                setHasHeader(h);
                const hdr = h ? draft.rows[0] ?? [] : Array.from({ length: width }, (_, i) => `Column ${i + 1}`);
                setMapping(suggest(hdr, fields, h ? draft.rows.slice(1, 11) : draft.rows.slice(0, 10)));
              }}
            />
          )}
          {step === 2 && draft && <MapStep headers={headers} rows={dataRows} fields={fields} mapping={mapping} setMapping={setMapping} errors={errors} />}
          {step === 3 && <ListStep lists={lists} value={list} onChange={setList} errors={errors} />}
          {step === 4 && <ConsentStep value={consent} onChange={setConsent} updateExisting={updateExisting} setUpdateExisting={setUpdateExisting} errors={errors} />}
          {step === 5 && draft && (
            <ValidateStep
              draft={draft}
              config={config()}
              validation={validation}
              setValidation={setValidation}
              onStarted={(job) => {
                setJobId(job.id);
                setStep(6);
                router.replace(`${base}/contacts/import?job=${job.id}`);
              }}
              onBack={back}
            />
          )}
          {step === 6 && jobId && <JobStep jobId={jobId} onAnother={reset} />}
          {step >= 1 && step <= 4 && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
              <Button variant="ghost" leadingIcon={<ArrowLeft />} onClick={step === 1 ? reset : back}>
                {step === 1 ? "Choose another file" : "Back"}
              </Button>
              <Button trailingIcon={<ArrowRight />} onClick={next}>
                {step === 4 ? "Validate records" : "Continue"}
              </Button>
            </div>
          )}
          {step === 0 && <RecentImports />}
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */

function UploadStep({ onUploaded }: { onUploaded: (d: ImportDraft) => void }) {
  const { summary } = useOrg();
  const [drag, setDrag] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<ApiError | null>(null);
  const input = React.useRef<HTMLInputElement>(null);
  const take = async (file?: File | null) => {
    if (!file) return;
    setErr(null);
    setBusy(file.name);
    try {
      onUploaded(await api.imports.upload(summary.id, file));
    } catch (e) {
      setErr(asApiError(e));
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  };
  const template = "email,first_name,last_name,phone,city\nasha.verma@example.com,Asha,Verma,+91 98765 43210,Noida\n";
  const saveTemplate = () =>
    saveFile("mailer-contacts-template.csv", template).catch((e) => {
      if (!(e instanceof SaveCancelled)) setErr(new ApiError("server", e instanceof Error ? e.message : "Couldn't save the template."));
    });
  return (
    <Card>
      <ErrorNotice error={err} onClose={() => setErr(null)} />
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          take(e.dataTransfer.files[0]);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-12 text-center transition-colors",
          drag ? "border-accent bg-accent-soft" : "border-line-strong hover:border-accent hover:bg-hover",
          busy && "pointer-events-none opacity-70",
        )}
      >
        <input ref={input} type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" aria-label="Choose a CSV or Excel file" onChange={(e) => take(e.target.files?.[0])} disabled={!!busy} />
        {busy ? (
          <>
            <Spinner size={28} label="Reading file" />
            <p className="mt-3 text-sm font-medium text-fg">Reading {busy}…</p>
          </>
        ) : (
          <>
            <span className="flex size-12 items-center justify-center rounded-full bg-accent-soft text-accent">
              <UploadCloud className="size-6" aria-hidden />
            </span>
            <p className="mt-3 text-base font-medium text-fg">Drop a file here, or choose one</p>
            <p className="mt-1 text-sm text-fg-muted">CSV or Excel (.xlsx). The first sheet of an Excel file is used. One row per contact, with an email column.</p>
            {API_MODE === "demo" && <p className="mt-2 text-xs text-fg-subtle">Demo mode reads the file in your browser (up to 5 MB). In production the Mailer API reads it.</p>}
          </>
        )}
      </label>
      <p className="mt-4 flex flex-wrap items-center gap-x-1 text-sm text-fg-muted">
        <FileSpreadsheet className="size-4 text-fg-subtle" aria-hidden /> Need a starting point?
        <button type="button" onClick={saveTemplate} className="font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
          Download a CSV template
        </button>
      </p>
    </Card>
  );
}

function PreviewStep({ draft, hasHeader, headers, rows, onHeader }: { draft: ImportDraft; hasHeader: boolean; headers: string[]; rows: string[][]; onHeader: (h: boolean) => void }) {
  const count = draft.totalRows - (hasHeader ? 1 : 0);
  return (
    <Card padding="none">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line-subtle px-5 py-4">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-base font-semibold text-fg">
            <FileSpreadsheet className="size-5 text-accent" aria-hidden />
            <span className="truncate">{draft.fileName}</span>
          </p>
          <p className="mt-0.5 text-sm text-fg-muted">
            {draft.format === "xlsx" ? `Excel${draft.sheetName ? ` · sheet “${draft.sheetName}”` : ""}` : "CSV"} · {formatBytes(draft.sizeBytes)} · {fmt(count)} row{count === 1 ? "" : "s"} · {headers.length} column{headers.length === 1 ? "" : "s"}
          </p>
        </div>
        <Switch checked={hasHeader} onCheckedChange={onHeader} label="First row has column names" />
      </div>
      <ScrollRegion label="File preview" className="relative">
        <table className="w-full min-w-[560px] text-sm">
          <caption className="sr-only">First rows of {draft.fileName}</caption>
          <thead className="bg-subtle">
            <tr className="text-left text-xs font-medium text-fg-subtle">
              <th scope="col" className="w-12 px-3 py-2 text-right">#</th>
              {headers.map((h, i) => (
                <th key={i} scope="col" className="whitespace-nowrap px-3 py-2">
                  {h || <span className="italic">Column {i + 1}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, 10).map((r, ri) => (
              <tr key={ri} className="border-t border-line-subtle">
                <td className="tabular px-3 py-2 text-right text-xs text-fg-subtle">{ri + 1 + (hasHeader ? 1 : 0)}</td>
                {headers.map((_, ci) => (
                  <td key={ci} className="max-w-[220px] truncate whitespace-nowrap px-3 py-2 text-fg" title={r[ci]}>
                    {r[ci] || <span className="text-fg-subtle">—</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      <p className="border-t border-line-subtle px-5 py-3 text-xs text-fg-subtle">Showing the first {Math.min(10, rows.length)} of {fmt(count)} rows. Every row is checked in the Validate step.</p>
    </Card>
  );
}

function MapStep({ headers, rows, fields, mapping, setMapping, errors }: { headers: string[]; rows: string[][]; fields: CustomFieldDef[]; mapping: Record<number, ImportTarget>; setMapping: React.Dispatch<React.SetStateAction<Record<number, ImportTarget>>>; errors: Record<string, string> }) {
  const options = [
    { value: "skip", label: "Don't import" },
    ...builtin.map((b) => ({ value: b.kind, label: b.label, description: b.kind === "email" ? "Required" : "Contact field" })),
    ...fields.map((f) => ({ value: `field:${f.key}`, label: f.label, description: `Custom field · ${f.type}` })),
    { value: "new", label: "New custom field…", description: "Create a field from this column" },
  ];
  const set = (i: number, v: string) =>
    setMapping((m) => ({
      ...m,
      [i]: v === "skip" ? { kind: "skip" } : v === "new" ? { kind: "new_field", label: headers[i] ?? "", type: "text" } : v.startsWith("field:") ? { kind: "field", key: v.slice(6) } : { kind: v as "email" },
    }));
  const taken = new Map<string, number>();
  Object.values(mapping).forEach((t) => t.kind !== "skip" && t.kind !== "new_field" && taken.set(targetKey(t), (taken.get(targetKey(t)) ?? 0) + 1));
  return (
    <Card padding="none">
      <CardHeader className="border-b border-line-subtle px-5 py-4" title="Match columns to contact fields" description="Mailer suggested matches from your column names. Columns set to “Don't import” are ignored." />
      {errors.mapping && (
        <Alert tone="danger" title={errors.mapping} className="mx-5 mt-4" />
      )}
      <ul className="divide-y divide-line-subtle">
        {headers.map((h, i) => {
          const t = mapping[i] ?? { kind: "skip" };
          const dup = t.kind !== "skip" && t.kind !== "new_field" && (taken.get(targetKey(t)) ?? 0) > 1;
          return (
            <li key={i} className="grid gap-3 px-5 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] md:items-start">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-fg">{h || `Column ${i + 1}`}</p>
                <p className="truncate text-xs text-fg-subtle">
                  {rows
                    .slice(0, 3)
                    .map((r) => r[i])
                    .filter(Boolean)
                    .join(" · ") || "Empty in the first rows"}
                </p>
              </div>
              <div className="space-y-2">
                <Select aria-label={`Field for column ${h || i + 1}`} aria-invalid={dup || undefined} size="sm" value={t.kind === "field" ? `field:${t.key}` : t.kind === "new_field" ? "new" : t.kind} onValueChange={(v) => set(i, v)} options={options} />
                {dup && <p className="text-xs text-danger-fg">Another column is mapped to this field.</p>}
                {t.kind === "new_field" && (
                  <div className="grid grid-cols-[minmax(0,1fr)_120px] gap-2">
                    <Input
                      size="sm"
                      aria-label={`New field name for column ${h || i + 1}`}
                      aria-invalid={!!errors[`new:${i}`] || undefined}
                      value={t.label}
                      onChange={(e) => setMapping((m) => ({ ...m, [i]: { ...t, label: e.target.value } }))}
                      placeholder="Field name"
                    />
                    <Select
                      aria-label="New field type"
                      size="sm"
                      value={t.type}
                      onValueChange={(v) => setMapping((m) => ({ ...m, [i]: { ...t, type: v as CustomFieldType } }))}
                      options={[
                        { value: "text", label: "Text" },
                        { value: "number", label: "Number" },
                        { value: "date", label: "Date" },
                        { value: "boolean", label: "Yes / no" },
                      ]}
                    />
                    {errors[`new:${i}`] && <p className="col-span-2 text-xs text-danger-fg">{errors[`new:${i}`]}</p>}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function ListStep({ lists, value, onChange, errors }: { lists: ContactList[]; value: ListChoice; onChange: (v: ListChoice) => void; errors: Record<string, string> }) {
  return (
    <Card>
      <CardHeader title="Add these contacts to a list" description="Optional. Lists help you send to the right people later. Contacts already in Mailer are added to the list too." />
      <div className="mt-4 max-w-xl space-y-4">
        <RadioGroup
          variant="card"
          value={value.mode}
          onValueChange={(m) => onChange(m === "existing" ? { mode: "existing", id: lists[0]?.id ?? "" } : m === "new" ? { mode: "new", name: "", description: "" } : { mode: "none" })}
          options={[
            { value: "existing", label: "Add to an existing list", disabled: !lists.length, description: lists.length ? undefined : "No lists yet" },
            { value: "new", label: "Create a new list" },
            { value: "none", label: "Don't add to a list" },
          ]}
        />
        {value.mode === "existing" && (
          <Field label="List" required error={errors.list}>
            {(p) => <Select {...p} value={value.id || undefined} onValueChange={(id) => onChange({ mode: "existing", id })} placeholder="Choose a list" options={lists.map((l) => ({ value: l.id, label: l.name, description: `${fmt(l.contactCount)} contacts` }))} />}
          </Field>
        )}
        {value.mode === "new" && (
          <>
            <Field label="New list name" required error={errors.listName}>
              {(p) => <Input {...p} value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} maxLength={80} placeholder="Diwali stall signups" />}
            </Field>
            <Field label="Description" optional>
              {(p) => <Input {...p} value={value.description} onChange={(e) => onChange({ ...value, description: e.target.value })} />}
            </Field>
          </>
        )}
      </div>
    </Card>
  );
}

function ConsentStep({ value, onChange, updateExisting, setUpdateExisting, errors }: { value: ConsentChoice; onChange: (v: ConsentChoice) => void; updateExisting: boolean; setUpdateExisting: (v: boolean) => void; errors: Record<string, string> }) {
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Marketing consent" description="Tell Mailer whether the people in this file agreed to receive marketing email from you. This is recorded on each contact." />
        <Alert tone="info" title="A connected mailbox or verified domain isn't permission" className="mt-4">
          They decide how mail is sent. Only the contacts themselves can give consent. Don&apos;t import purchased, rented or scraped lists.
        </Alert>
        <fieldset className="mt-5 max-w-2xl">
          <legend className="sr-only">Did these contacts give marketing consent?</legend>
          {errors.consent && <p className="mb-2 text-sm text-danger-fg">{errors.consent}</p>}
          <RadioGroup
            variant="card"
            value={value.status}
            onValueChange={(s) => onChange({ ...value, status: s as ConsentChoice["status"] })}
            options={[
              { value: "granted", label: "Yes, they agreed to receive marketing email", description: "Each new contact gets a consent record with the source you give below." },
              { value: "not_recorded", label: "No, or I'm not sure", description: "Contacts are imported without consent and won't receive marketing until it's recorded." },
            ]}
          />
        </fieldset>
        {value.status === "granted" && (
          <div className="mt-5 max-w-2xl space-y-4">
            <Field label="How and where they agreed" required error={errors.consentSource} hint="For example: “Newsletter checkbox at checkout on acme.example” or “Signup sheet at our Diwali stall”.">
              {(p) => <Textarea {...p} rows={2} value={value.source} onChange={(e) => onChange({ ...value, source: e.target.value })} />}
            </Field>
            <Field label="When it was collected" optional>
              {(p) => <Input {...p} type="date" value={value.collectedOn} max={new Date().toISOString().slice(0, 10)} onChange={(e) => onChange({ ...value, collectedOn: e.target.value })} className="max-w-[200px]" />}
            </Field>
            <Checkbox
              checked={value.attested}
              onCheckedChange={(c) => onChange({ ...value, attested: c === true })}
              invalid={!!errors.attest}
              label="I confirm everyone in this file agreed to receive marketing email from us, and we can show evidence if asked."
              description="Your name and the time are recorded with each consent."
            />
            {errors.attest && <p className="text-sm text-danger-fg">{errors.attest}</p>}
          </div>
        )}
      </Card>
      <Card>
        <CardHeader title="Contacts already in Mailer" />
        <div className="mt-4 space-y-3">
          <Switch checked={updateExisting} onCheckedChange={setUpdateExisting} label="Update their details with values from this file" description="Off: only empty fields are filled in. Either way, they're added to the list you chose." />
          <p className="flex items-start gap-2 text-sm text-fg-muted">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden />
            Suppressed contacts and anyone who withdrew consent are never changed by an import, and stay suppressed.
          </p>
        </div>
      </Card>
    </div>
  );
}

function ValidateStep({
  draft,
  config,
  validation,
  setValidation,
  onStarted,
  onBack,
}: {
  draft: ImportDraft;
  config: ImportConfig;
  validation: ImportValidation | null;
  setValidation: (v: ImportValidation | null) => void;
  onStarted: (j: ImportJob) => void;
  onBack: () => void;
}) {
  const { summary } = useOrg();
  const [err, setErr] = React.useState<ApiError | null>(null);
  const [tick, setTick] = React.useState(0);
  const [starting, setStarting] = React.useState(false);
  const cfg = JSON.stringify(config);
  React.useEffect(() => {
    if (validation) return;
    let live = true;
    api.imports.validate(summary.id, draft.id, JSON.parse(cfg)).then(
      (v) => live && setValidation(v),
      (e) => live && setErr(asApiError(e)),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, draft.id, summary.id]);

  const start = async () => {
    setStarting(true);
    setErr(null);
    try {
      onStarted(await api.imports.start(summary.id, draft.id, config));
    } catch (e) {
      setErr(asApiError(e));
    } finally {
      setStarting(false);
    }
  };

  if (err && !validation)
    return (
      <Card>
        <Alert tone="danger" title="Validation failed" actions={<Button size="sm" variant="secondary" leadingIcon={<RefreshCw />} onClick={() => (setErr(null), setTick((t) => t + 1))}>Retry</Button>}>
          {err.message}
        </Alert>
        <Button className="mt-4" variant="ghost" leadingIcon={<ArrowLeft />} onClick={onBack}>
          Back
        </Button>
      </Card>
    );
  if (!validation)
    return (
      <Card>
        <div role="status" className="flex flex-col items-center py-10 text-center">
          <Spinner size={28} label="Validating" />
          <p className="mt-3 text-sm font-medium text-fg">Checking {fmt(draft.totalRows - (config.hasHeader ? 1 : 0))} rows…</p>
          <p className="mt-1 text-sm text-fg-muted">Email format, duplicates in the file, existing contacts and suppressions.</p>
        </div>
      </Card>
    );
  const v = validation;
  return (
    <Card>
      <ErrorNotice error={err} onClose={() => setErr(null)} />
      <CardHeader title="Ready to import" description={`${fmt(v.total)} rows checked. Nothing has been imported yet.`} />
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <ResultTile label="New contacts" value={v.toCreate} tone="success" />
        <ResultTile label="Existing, will update" value={v.toUpdate} />
        <ResultTile label="Invalid" value={v.invalid} tone={v.invalid ? "danger" : undefined} hint="Skipped" />
        <ResultTile label="Duplicates in file" value={v.duplicates} tone={v.duplicates ? "warning" : undefined} hint="First kept" />
        <ResultTile label="Already suppressed" value={v.suppressed} hint="Left unchanged" />
      </div>
      {v.invalidSamples.length > 0 && (
        <div className="mt-5">
          <p className="mb-2 text-sm font-medium text-fg">Examples of invalid rows</p>
          <ul className="divide-y divide-line-subtle rounded-lg border border-line text-sm">
            {v.invalidSamples.map((s) => (
              <li key={s.row} className="flex flex-wrap gap-x-3 px-3 py-2">
                <span className="tabular w-16 text-fg-subtle">Row {s.row}</span>
                <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-fg">{s.value || "(empty)"}</span>
                <span className="text-danger-fg">{s.reason}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-fg-subtle">You can download every skipped row after the import.</p>
        </div>
      )}
      <div className="mt-5 rounded-lg border border-line bg-subtle px-4 py-3 text-sm text-fg-muted">
        <p>
          <span className="font-medium text-fg">List:</span> {config.list ? ("create" in config.list ? `new list “${config.list.create.name}”` : "existing list") : "none"} · <span className="font-medium text-fg">Consent:</span>{" "}
          {config.consent.status === "granted" ? "recorded for new contacts and those without consent" : "not recorded"} · <span className="font-medium text-fg">Existing contacts:</span> {config.updateExisting ? "details updated" : "only empty fields filled"}
        </p>
      </div>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" leadingIcon={<ArrowLeft />} onClick={onBack} disabled={starting}>
          Back
        </Button>
        <Button leadingIcon={<FileUp />} onClick={start} loading={starting} disabled={v.valid === 0}>
          {v.valid === 0 ? "No valid rows to import" : `Import ${fmt(v.valid)} contact${v.valid === 1 ? "" : "s"}`}
        </Button>
      </div>
    </Card>
  );
}

function ResultTile({ label, value, tone, hint }: { label: string; value: number; tone?: "success" | "danger" | "warning"; hint?: string }) {
  return (
    <div className="rounded-lg border border-line p-3">
      <p className="text-xs font-medium text-fg-subtle">{label}</p>
      <p className={cn("tabular mt-1 text-2xl font-semibold", tone === "success" ? "text-success-fg" : tone === "danger" ? "text-danger-fg" : tone === "warning" ? "text-warning-fg" : "text-fg")}>{fmt(value)}</p>
      {hint && <p className="text-xs text-fg-subtle">{hint}</p>}
    </div>
  );
}

function JobStep({ jobId, onAnother }: { jobId: string; onAnother: () => void }) {
  const { summary } = useOrg();
  const base = useBase();
  const [job, setJob] = React.useState<ImportJob | null>(null);
  const [err, setErr] = React.useState<ApiError | null>(null);
  const [downloading, setDownloading] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    let t: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const j = await api.imports.get(summary.id, jobId);
        if (!live) return;
        setJob(j);
        setErr(null);
        if (j.status === "queued" || j.status === "processing") t = setTimeout(poll, 700);
      } catch (e) {
        if (!live) return;
        setErr(asApiError(e));
        t = setTimeout(poll, 3000);
      }
    };
    poll();
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [jobId, summary.id]);

  const download = async () => {
    setDownloading(true);
    try {
      const blob = await api.imports.errorReport(summary.id, jobId);
      await saveFile(`skipped-rows-${job?.fileName.replace(/\.[^.]+$/, "") ?? jobId}.csv`, blob);
    } catch (e) {
      if (e instanceof SaveCancelled) return;
      setErr(e instanceof ApiError ? e : new ApiError("server", e instanceof Error ? e.message : "Couldn't save the file."));
    } finally {
      setDownloading(false);
    }
  };

  if (!job)
    return err ? (
      <Card>
        <Alert tone="danger" title={err.code === "not_found" ? "Import not found" : "Couldn't load the import"}>
          {err.message}
        </Alert>
        <Button className="mt-4" variant="secondary" onClick={onAnother}>
          Start a new import
        </Button>
      </Card>
    ) : (
      <Skeleton className="h-48 w-full" />
    );

  const running = job.status === "queued" || job.status === "processing";
  if (running)
    return (
      <Card>
        <div role="status" className="py-6">
          <p className="flex items-center gap-2 text-base font-semibold text-fg">
            <Spinner size={18} label="Importing" /> {job.status === "queued" ? "Waiting to start…" : "Importing contacts…"}
          </p>
          <p className="mt-1 text-sm text-fg-muted">{job.fileName}</p>
          <ProgressBar className="mt-5" value={job.total ? (job.processed / job.total) * 100 : undefined} label={`${fmt(job.processed)} of ${fmt(job.total)} rows`} showValue />
          <p className="mt-4 flex items-start gap-2 text-sm text-fg-muted">
            <Info className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden /> The import runs in the background. You can leave this page and come back from Import → Recent imports.
          </p>
          {err && <p className="mt-2 text-sm text-warning-fg">Lost contact with the server; retrying…</p>}
        </div>
      </Card>
    );

  if (job.status === "failed" || job.status === "cancelled")
    return (
      <Card>
        <Alert tone="danger" title={job.status === "failed" ? "The import failed" : "The import was cancelled"}>
          {job.error ?? "No contacts were changed."}
        </Alert>
        <Button className="mt-4" onClick={onAnother}>
          Try again
        </Button>
      </Card>
    );

  const res = job.result!;
  return (
    <Card>
      <div className="flex items-start gap-3">
        <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-success" aria-hidden />
        <div>
          <h2 className="text-lg font-semibold text-fg">Import complete</h2>
          <p className="text-sm text-fg-muted">
            {job.fileName} · finished {formatDateTime(job.finishedAt)}
            {job.listName && ` · added to ${job.listName}`}
          </p>
        </div>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <ResultTile label="Imported" value={res.created} tone="success" hint="New contacts" />
        <ResultTile label="Updated" value={res.updated} hint="Already in Mailer" />
        <ResultTile label="Invalid" value={res.invalid} tone={res.invalid ? "danger" : undefined} />
        <ResultTile label="Duplicate" value={res.duplicates} tone={res.duplicates ? "warning" : undefined} />
        <ResultTile label="Already suppressed" value={res.suppressed} />
      </div>
      <p className="mt-4 text-sm text-fg-muted">
        Consent: {job.consent === "granted" ? "recorded for new contacts and those without consent on file." : "not recorded. These contacts won't receive marketing until consent is recorded."}
      </p>
      {err && <Alert tone="danger" title={err.message} className="mt-4" />}
      <div className="mt-6 flex flex-wrap gap-2">
        {job.listId ? <LinkButton href={`${base}/contacts/lists/${job.listId}`}>View list</LinkButton> : <LinkButton href={`${base}/contacts`}>View contacts</LinkButton>}
        {job.hasErrorReport && (
          <Button variant="secondary" leadingIcon={<Download />} onClick={download} loading={downloading}>
            Download skipped rows
          </Button>
        )}
        <Button variant="ghost" leadingIcon={<FileUp />} onClick={onAnother}>
          Import another file
        </Button>
      </div>
    </Card>
  );
}

function RecentImports() {
  const { summary } = useOrg();
  const base = useBase();
  const r = useLoad(() => api.imports.list(summary.id), [summary.id]);
  const columns: Column<ImportJob>[] = [
    {
      id: "file",
      header: "File",
      cell: (j) => (
        <Link href={`${base}/contacts/import?job=${j.id}`} className="block max-w-[150px] truncate text-sm font-medium text-fg hover:text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg sm:max-w-[260px]">
          {j.fileName}
        </Link>
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: (j) => (
        <Badge tone={j.status === "completed" ? "success" : j.status === "failed" ? "danger" : "info"} dot pulse={j.status === "processing"} size="sm">
          {j.status === "completed" ? "Completed" : j.status === "failed" ? "Failed" : j.status === "cancelled" ? "Cancelled" : j.status === "queued" ? "Queued" : `Importing ${Math.round((j.processed / Math.max(1, j.total)) * 100)}%`}
        </Badge>
      ),
    },
    { id: "result", header: "Result", hideBelow: "md", cell: (j) => <span className="text-sm text-fg-muted">{j.result ? `${fmt(j.result.created)} new · ${fmt(j.result.updated)} updated · ${fmt(j.result.invalid + j.result.duplicates + j.result.suppressed)} skipped` : "—"}</span> },
    { id: "list", header: "List", hideBelow: "lg", cell: (j) => <span className="text-sm text-fg-muted">{j.listName ?? "—"}</span> },
    { id: "when", header: "Started", hideBelow: "sm", cell: (j) => <span className="text-sm text-fg-muted">{formatDateTime(j.createdAt)}</span> },
  ];
  return (
    <Card padding="none" className="mt-6">
      <CardHeader className="border-b border-line-subtle px-5 py-4" title="Recent imports" />
      {r.error ? (
        <EmptyState compact title="Couldn't load recent imports" description={r.error.message} action={<Button size="sm" variant="secondary" onClick={r.reload}>Retry</Button>} />
      ) : (
        <DataTable caption="Recent imports" columns={columns} rows={r.data ?? []} rowId={(j) => j.id} loading={r.loading && !r.data} empty={<EmptyState compact icon={<FileUp />} title="No imports yet" />} />
      )}
    </Card>
  );
}


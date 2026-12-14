"use client";

import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Filter, ListChecks, MoreHorizontal, Pencil, Plus, Trash2, Users, X } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  DataTable,
  DropdownContent,
  DropdownItem,
  DropdownMenu,
  DropdownTrigger,
  EmptyState,
  Field,
  IconButton,
  Input,
  LinkButton,
  Modal,
  Select,
  Skeleton,
  Spinner,
  Textarea,
  cn,
  useToast,
  type Column,
} from "@mailer/ui";
import { api, type ApiError, type ContactList, type CustomFieldDef, type Segment, type SegmentCondition, type SegmentDefinition, type SegmentGroup, type SegmentPreview } from "@/lib/api";
import { consentInfo, contactName, definitionErrors, formatDay, opsFor, segmentFields, type SegmentField } from "@/lib/audience";
import { useOrg } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { DemoDataBadge, fmt } from "./common";
import { ContactTable, ContactsNav, ConsentBadge, ContactStatusBadge } from "./contacts";
import { PageTitle } from "./shell";
import { BackLink, ErrorNotice, Loader, StatTile, asApiError, fieldErrors, useBase, usePathSegment } from "./kit";

/* ================================================================== */
/* Lists                                                              */
/* ================================================================== */

export function ListsPage() {
  const { summary, can } = useOrg();
  const base = useBase();
  const router = useRouter();
  const { toast } = useToast();
  const edit = can("edit");
  const r = useLoad(() => api.lists.list(summary.id), [summary.id]);
  const [modal, setModal] = React.useState<{ list?: ContactList } | null>(null);
  const [removing, setRemoving] = React.useState<ContactList | null>(null);

  const columns: Column<ContactList>[] = [
    {
      id: "name",
      header: "List",
      sortValue: (l) => l.name.toLowerCase(),
      cell: (l) => (
        <div className="min-w-0 max-w-[160px] sm:max-w-[360px]">
          <Link href={`${base}/contacts/lists/${l.id}`} className="block truncate text-sm font-medium text-fg hover:text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
            {l.name}
          </Link>
          {l.description && <p className="truncate text-xs text-fg-subtle">{l.description}</p>}
        </div>
      ),
    },
    { id: "count", header: "Contacts", align: "right", sortValue: (l) => l.contactCount, cell: (l) => <span className="tabular text-sm text-fg">{fmt(l.contactCount)}</span> },
    { id: "active", header: "Active", align: "right", hideBelow: "sm", sortValue: (l) => l.activeCount, cell: (l) => <span className="tabular text-sm text-fg-muted">{fmt(l.activeCount)}</span> },
    { id: "updated", header: "Updated", hideBelow: "md", sortValue: (l) => l.updatedAt, cell: (l) => <span className="text-sm text-fg-muted">{formatDay(l.updatedAt)}</span> },
    {
      id: "actions",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      cell: (l) => (
        <DropdownMenu>
          <DropdownTrigger asChild>
            <IconButton label={`Actions for ${l.name}`} icon={<MoreHorizontal />} variant="ghost" size="sm" />
          </DropdownTrigger>
          <DropdownContent align="end">
            <DropdownItem icon={<Pencil />} disabled={!edit} onSelect={() => setModal({ list: l })}>
              Rename or describe
            </DropdownItem>
            <DropdownItem icon={<Trash2 />} danger disabled={!edit} onSelect={() => setRemoving(l)}>
              Delete list
            </DropdownItem>
          </DropdownContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <>
      <PageTitle
        title="Lists"
        badge={<DemoDataBadge />}
        description="Groups of contacts you add on purpose, like newsletter subscribers or event attendees. A contact can be in many lists."
        actions={
          <Button leadingIcon={<Plus />} onClick={() => setModal({})} disabled={!edit}>
            New list
          </Button>
        }
      />
      <ContactsNav active="lists" counts={r.data ? { lists: r.data.length } : undefined} />
      <Loader r={r} what="lists" skeleton={<Skeleton className="h-64 w-full" />}>
        {(lists) => (
          <Card padding="none">
            <DataTable
              caption="Lists"
              columns={columns}
              rows={lists}
              rowId={(l) => l.id}
              onRowClick={(l) => router.push(`${base}/contacts/lists/${l.id}`)}
              empty={<EmptyState icon={<ListChecks />} title="No lists yet" description="Create a list, or make one while importing contacts." action={<Button leadingIcon={<Plus />} onClick={() => setModal({})} disabled={!edit}>New list</Button>} />}
            />
          </Card>
        )}
      </Loader>
      <ListModal
        open={!!modal}
        list={modal?.list}
        onOpenChange={(o) => !o && setModal(null)}
        onSaved={(l, created) => {
          setModal(null);
          r.reload();
          if (created) router.push(`${base}/contacts/lists/${l.id}`);
        }}
      />
      <DeleteListDialog
        list={removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        onDeleted={() => {
          toast({ tone: "success", title: "List deleted", description: "Its contacts are still in Contacts." });
          r.reload();
        }}
      />
    </>
  );
}

function ListModal({ open, list, onOpenChange, onSaved }: { open: boolean; list?: ContactList; onOpenChange: (o: boolean) => void; onSaved: (l: ContactList, created: boolean) => void }) {
  const { summary } = useOrg();
  const { toast } = useToast();
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [err, setErr] = React.useState<ApiError | null>(null);
  const [busy, setBusy] = React.useState(false);
  useOnChange([open, list], () => {
    if (!open) return;
    setName(list?.name ?? "");
    setDescription(list?.description ?? "");
    setErrors({});
    setErr(null);
  });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setErrors({ name: "Name the list." });
    setBusy(true);
    setErr(null);
    try {
      const input = { name: name.trim(), description: description.trim() || null };
      const saved = list ? await api.lists.update(summary.id, list.id, input) : await api.lists.create(summary.id, input);
      toast({ tone: "success", title: list ? "List updated" : "List created", description: saved.name });
      onSaved(saved, !list);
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
      title={list ? "Edit list" : "New list"}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="list-form" loading={busy}>
            {list ? "Save" : "Create list"}
          </Button>
        </>
      }
    >
      <form id="list-form" onSubmit={submit} noValidate className="space-y-4">
        <ErrorNotice error={err} onClose={() => setErr(null)} />
        <Field label="Name" required error={errors.name}>
          {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus />}
        </Field>
        <Field label="Description" optional hint="Only your team sees this.">
          {(p) => <Textarea {...p} rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />}
        </Field>
      </form>
    </Modal>
  );
}

function DeleteListDialog({ list, onOpenChange, onDeleted }: { list: ContactList | null; onOpenChange: (o: boolean) => void; onDeleted: () => void }) {
  const { summary } = useOrg();
  const { toast } = useToast();
  return (
    <ConfirmDialog
      open={!!list}
      onOpenChange={onOpenChange}
      tone="danger"
      title={`Delete “${list?.name ?? ""}”?`}
      confirmLabel="Delete list"
      description={`The list is deleted. Its ${fmt(list?.contactCount ?? 0)} contacts stay in Contacts with their consent and history. Segments that use this list must be changed first.`}
      onConfirm={async () => {
        if (!list) return;
        try {
          await api.lists.remove(summary.id, list.id);
          onDeleted();
        } catch (e) {
          toast({ tone: "danger", title: "Couldn't delete the list", description: asApiError(e).message });
          throw e;
        }
      }}
    />
  );
}

export function ListDetailPage() {
  const { summary, can } = useOrg();
  const base = useBase();
  const router = useRouter();
  const id = usePathSegment(4);
  const [tick, setTick] = React.useState(0);
  const r = useLoad(() => Promise.all([api.lists.get(summary.id, id), api.lists.list(summary.id), api.contacts.summary(summary.id)]), [summary.id, id, tick]);
  const [editing, setEditing] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);
  const edit = can("edit");
  return (
    <>
      <BackLink href={`${base}/contacts/lists`} label="Lists" />
      <Loader r={r} what="list">
        {([list, lists, s]) => (
          <>
            <PageTitle
              title={list.name}
              badge={<DemoDataBadge />}
              description={list.description ?? `Created ${formatDay(list.createdAt)}`}
              actions={
                <>
                  <LinkButton href={`${base}/contacts/import`} variant="secondary">
                    Import into a list
                  </LinkButton>
                  <Button variant="secondary" leadingIcon={<Pencil />} disabled={!edit} onClick={() => setEditing(true)}>
                    Edit
                  </Button>
                  <IconButton label="Delete list" icon={<Trash2 />} variant="danger-soft" disabled={!edit} onClick={() => setRemoving(true)} />
                </>
              }
            />
            <div className="mb-6 grid grid-cols-2 gap-3 sm:max-w-md">
              <StatTile label="Contacts" value={fmt(list.contactCount)} />
              <StatTile label="Active" value={fmt(list.activeCount)} hint="Not suppressed" tone="success" />
            </div>
            <ContactTable summary={s} lists={lists} fixed={{ listId: list.id }} onChanged={() => setTick((t) => t + 1)} />
            <ListModal open={editing} list={list} onOpenChange={setEditing} onSaved={() => { setEditing(false); setTick((t) => t + 1); }} />
            <DeleteListDialog list={removing ? list : null} onOpenChange={(o) => !o && setRemoving(false)} onDeleted={() => router.push(`${base}/contacts/lists`)} />
          </>
        )}
      </Loader>
    </>
  );
}

/* ================================================================== */
/* Segments                                                           */
/* ================================================================== */

function describeCondition(c: SegmentCondition, fields: SegmentField[], lists: ContactList[]) {
  const f = fields.find((x) => x.id === c.field);
  if (!f) return "?";
  const op = opsFor[f.kind].find((o) => o.id === c.op);
  let v = c.value === undefined || c.value === null ? "" : String(c.value);
  if (op?.input === "list") v = lists.find((l) => l.id === v)?.name ?? "deleted list";
  if (op?.input === "consent") v = consentInfo[v as keyof typeof consentInfo]?.label ?? v;
  if (op?.input === "days") v = `${v} days`;
  return `${f.label} ${op?.label ?? c.op}${op?.input === "none" ? "" : ` ${v}`}`;
}

export function describeDefinition(def: SegmentDefinition, fields: SegmentField[], lists: ContactList[]) {
  const groups = def.groups.filter((g) => g.conditions.length);
  return groups
    .map((g) => {
      const s = g.conditions.map((c) => describeCondition(c, fields, lists)).join(g.match === "all" ? " and " : " or ");
      return groups.length > 1 && g.conditions.length > 1 ? `(${s})` : s;
    })
    .join(def.match === "all" ? " and " : " or ");
}

export function SegmentsPage() {
  const { summary, can } = useOrg();
  const base = useBase();
  const router = useRouter();
  const r = useLoad(() => Promise.all([api.segments.list(summary.id), api.lists.list(summary.id), api.contacts.summary(summary.id)]), [summary.id]);
  const edit = can("edit");
  return (
    <>
      <PageTitle
        title="Segments"
        badge={<DemoDataBadge />}
        description="Saved conditions that pick contacts automatically. Membership updates as contacts change."
        actions={
          edit ? (
            <LinkButton href={`${base}/contacts/segments/new`} leadingIcon={<Plus />}>
              New segment
            </LinkButton>
          ) : (
            <Button leadingIcon={<Plus />} disabled>
              New segment
            </Button>
          )
        }
      />
      <ContactsNav active="segments" counts={r.data ? { segments: r.data[0].length } : undefined} />
      <Loader r={r} what="segments" skeleton={<Skeleton className="h-64 w-full" />}>
        {([segments, lists, s]) => {
          const fields = segmentFields(s.fields);
          const columns: Column<Segment>[] = [
            {
              id: "name",
              header: "Segment",
              sortValue: (g) => g.name.toLowerCase(),
              cell: (g) => (
                <div className="min-w-0 max-w-[170px] sm:max-w-[360px] xl:max-w-[520px]">
                  <Link href={`${base}/contacts/segments/${g.id}`} className="block truncate text-sm font-medium text-fg hover:text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
                    {g.name}
                  </Link>
                  <p className="truncate text-xs text-fg-subtle" title={describeDefinition(g.definition, fields, lists)}>
                    {describeDefinition(g.definition, fields, lists)}
                  </p>
                </div>
              ),
            },
            { id: "count", header: "Contacts now", align: "right", sortValue: (g) => g.contactCount, cell: (g) => <span className="tabular text-sm text-fg">{fmt(g.contactCount)}</span> },
            { id: "updated", header: "Updated", hideBelow: "md", sortValue: (g) => g.updatedAt, cell: (g) => <span className="text-sm text-fg-muted">{formatDay(g.updatedAt)}</span> },
          ];
          return (
            <Card padding="none">
              <DataTable
                caption="Segments"
                columns={columns}
                rows={segments}
                rowId={(g) => g.id}
                onRowClick={(g) => router.push(`${base}/contacts/segments/${g.id}`)}
                empty={<EmptyState icon={<Filter />} title="No segments yet" description="Combine conditions like “City is Delhi” and “Opened a campaign in the last 30 days”." action={edit && <LinkButton href={`${base}/contacts/segments/new`} leadingIcon={<Plus />}>New segment</LinkButton>} />}
              />
            </Card>
          );
        }}
      </Loader>
    </>
  );
}

const newId = () => Math.random().toString(36).slice(2, 9);
const blankCondition = (): SegmentCondition => ({ id: newId(), field: "", op: "" });
const blankDefinition = (): SegmentDefinition => ({ match: "all", groups: [{ id: newId(), match: "all", conditions: [blankCondition()] }] });

export function SegmentBuilderPage() {
  const { summary } = useOrg();
  const base = useBase();
  const id = usePathSegment(4);
  const isNew = id === "new";
  const r = useLoad(() => Promise.all([isNew ? Promise.resolve(null) : api.segments.get(summary.id, id), api.lists.list(summary.id), api.contacts.summary(summary.id)]), [summary.id, id]);
  return (
    <>
      <BackLink href={`${base}/contacts/segments`} label="Segments" />
      <Loader r={r} what="segment">
        {([segment, lists, s]) => <SegmentBuilder key={segment?.id ?? "new"} segment={segment} lists={lists} customFields={s.fields} />}
      </Loader>
    </>
  );
}

function SegmentBuilder({ segment, lists, customFields }: { segment: Segment | null; lists: ContactList[]; customFields: CustomFieldDef[] }) {
  const { summary, can } = useOrg();
  const base = useBase();
  const router = useRouter();
  const { toast } = useToast();
  const edit = can("edit");
  const fields = React.useMemo(() => segmentFields(customFields), [customFields]);
  const [name, setName] = React.useState(segment?.name ?? "");
  const [description, setDescription] = React.useState(segment?.description ?? "");
  const [def, setDef] = React.useState<SegmentDefinition>(segment ? structuredClone(segment.definition) : blankDefinition());
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [showErrors, setShowErrors] = React.useState(false);
  const [err, setErr] = React.useState<ApiError | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);
  const [preview, setPreview] = React.useState<SegmentPreview | null>(null);
  const [previewErr, setPreviewErr] = React.useState<string | null>(null);
  // The definition the last preview answered; "previewing" is whatever differs from the current definition.
  const [previewedFor, setPreviewedFor] = React.useState<string | null>(null);
  const [dirty, setDirty] = React.useState(false);

  const condErrors = definitionErrors(def, fields);
  const conditionCount = def.groups.reduce((n, g) => n + g.conditions.length, 0);
  const validCount = def.groups.reduce((n, g) => n + g.conditions.filter((c) => !condErrors[c.id]).length, 0);
  const defKey = JSON.stringify(def);
  const sig = `${summary.id}|${defKey}`;
  const previewing = previewedFor !== sig;

  React.useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      api.segments.preview(summary.id, def).then(
        (p) => {
          if (!live) return;
          setPreview(p);
          setPreviewErr(null);
          setPreviewedFor(sig);
        },
        (e) => {
          if (!live) return;
          setPreviewErr(asApiError(e).message);
          setPreviewedFor(sig);
        },
      );
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  const update = (fn: (d: SegmentDefinition) => void) => {
    setDef((d) => {
      const n = structuredClone(d);
      fn(n);
      return n;
    });
    setDirty(true);
  };
  const setCond = (gi: number, ci: number, patch: Partial<SegmentCondition>) =>
    update((d) => {
      const c = d.groups[gi]!.conditions[ci]!;
      Object.assign(c, patch);
    });

  const save = async () => {
    setShowErrors(true);
    const fe: Record<string, string> = { ...condErrors };
    if (!name.trim()) fe.name = "Name the segment.";
    if (!conditionCount) fe.definition = "Add at least one condition.";
    setErrors(fe);
    if (Object.keys(fe).length) return;
    setBusy(true);
    setErr(null);
    try {
      const input = { name: name.trim(), description: description.trim() || null, definition: def };
      const saved = segment ? await api.segments.update(summary.id, segment.id, input) : await api.segments.create(summary.id, input);
      toast({ tone: "success", title: segment ? "Segment saved" : "Segment created", description: `${fmt(saved.contactCount)} contacts match now.` });
      setDirty(false);
      if (!segment) router.replace(`${base}/contacts/segments/${saved.id}`);
    } catch (x) {
      const f = fieldErrors(x);
      if (Object.keys(f).length) setErrors(f);
      else setErr(asApiError(x));
    } finally {
      setBusy(false);
    }
  };

  const err4 = (cid: string) => (showErrors ? errors[cid] ?? condErrors[cid] : undefined);

  return (
    <>
      <PageTitle
        title={segment ? segment.name : "New segment"}
        badge={<DemoDataBadge />}
        description="Contacts who match these conditions. Suppressed contacts can match but are never emailed."
        actions={
          <>
            {segment && (
              <IconButton label="Delete segment" icon={<Trash2 />} variant="danger-soft" disabled={!edit} onClick={() => setRemoving(true)} />
            )}
            <Button onClick={save} loading={busy} disabled={!edit}>
              {segment ? "Save segment" : "Create segment"}
            </Button>
          </>
        }
      />
      <ErrorNotice error={err} onClose={() => setErr(null)} forbiddenTitle="Viewers can't change segments" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name" required error={errors.name}>
                {(p) => <Input {...p} value={name} onChange={(e) => { setName(e.target.value); setDirty(true); }} maxLength={80} placeholder="Customers in Delhi NCR" disabled={!edit} />}
              </Field>
              <Field label="Description" optional>
                {(p) => <Input {...p} value={description} onChange={(e) => { setDescription(e.target.value); setDirty(true); }} disabled={!edit} />}
              </Field>
            </div>
          </Card>

          <Card>
            <CardHeader title="Conditions" description="Conditions inside a group combine with that group's All / Any. Groups combine with the setting below." />
            {errors.definition && <p className="mt-3 text-sm text-danger-fg">{errors.definition}</p>}
            <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-fg">
              Include contacts who match
              <div className="w-52">
              <Select
                aria-label="How groups combine"
                size="sm"
                                value={def.match}
                disabled={!edit || def.groups.length < 2}
                onValueChange={(v) => update((d) => void (d.match = v as "all" | "any"))}
                options={[
                  { value: "all", label: "all groups (AND)" },
                  { value: "any", label: "any group (OR)" },
                ]}
              />
              </div>
            </div>
            <div className="mt-4 space-y-3">
              {def.groups.map((g, gi) => (
                <React.Fragment key={g.id}>
                  {gi > 0 && (
                    <div className="flex items-center gap-3" aria-hidden>
                      <span className="h-px flex-1 bg-line" />
                      <Badge tone="accent" size="sm">
                        {def.match === "all" ? "AND" : "OR"}
                      </Badge>
                      <span className="h-px flex-1 bg-line" />
                    </div>
                  )}
                  <GroupEditor
                    group={g}
                    index={gi}
                    fields={fields}
                    lists={lists}
                    disabled={!edit}
                    canRemove={def.groups.length > 1}
                    errorFor={err4}
                    onMatch={(m) => update((d) => void (d.groups[gi]!.match = m))}
                    onCondition={(ci, patch) => setCond(gi, ci, patch)}
                    onAddCondition={() => update((d) => void d.groups[gi]!.conditions.push(blankCondition()))}
                    onRemoveCondition={(ci) =>
                      update((d) => {
                        d.groups[gi]!.conditions.splice(ci, 1);
                        if (!d.groups[gi]!.conditions.length && d.groups.length > 1) d.groups.splice(gi, 1);
                      })
                    }
                    onRemove={() => update((d) => void d.groups.splice(gi, 1))}
                  />
                </React.Fragment>
              ))}
            </div>
            <Button className="mt-4" size="sm" variant="secondary" leadingIcon={<Plus />} disabled={!edit} onClick={() => update((d) => void d.groups.push({ id: newId(), match: "all", conditions: [blankCondition()] }))}>
              Add condition group
            </Button>
          </Card>
        </div>

        <div className="lg:sticky lg:top-20 lg:self-start">
          <Card padding="none">
            <div className="border-b border-line-subtle px-5 py-4">
              <p className="text-sm font-medium text-fg-muted">Matching contacts now</p>
              <p className="tabular mt-1 flex items-center gap-2 text-3xl font-semibold tracking-[-0.02em] text-fg" aria-live="polite">
                {preview ? fmt(preview.count) : "—"}
                {previewing && <Spinner size={16} label="Updating count" />}
              </p>
              <p className="mt-1 text-xs text-fg-subtle">
                {conditionCount === 0 ? "No conditions: every contact matches." : validCount < conditionCount ? `${conditionCount - validCount} incomplete condition${conditionCount - validCount > 1 ? "s" : ""} ignored in the preview.` : "Updates as you edit."}
              </p>
            </div>
            {previewErr ? (
              <Alert tone="danger" title="Couldn't preview" className="m-4">
                {previewErr}
              </Alert>
            ) : preview && preview.sample.length ? (
              <ul className="divide-y divide-line-subtle">
                {preview.sample.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-2.5">
                    <div className="min-w-0">
                      <Link href={`${base}/contacts/${c.id}`} className="block truncate text-sm font-medium text-fg hover:text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
                        {c.email}
                      </Link>
                      <p className="truncate text-xs text-fg-subtle">{contactName(c) || "No name"}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <ContactStatusBadge c={c} size="sm" />
                      <ConsentBadge status={c.consent.status} size="sm" />
                    </div>
                  </li>
                ))}
              </ul>
            ) : preview ? (
              <EmptyState compact icon={<Users />} title="No contacts match" description="Loosen a condition, or switch a group to Any." />
            ) : (
              <Skeleton className="m-5 h-32" />
            )}
            {segment && !dirty && preview && preview.count > 0 && (
              <div className="border-t border-line-subtle px-5 py-3">
                <Link href={`${base}/contacts?segment=${segment.id}`} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
                  View all {fmt(preview.count)} in Contacts
                </Link>
              </div>
            )}
          </Card>
          {dirty && segment && <p className="mt-3 text-xs text-fg-subtle">Unsaved changes. The count shows your edits.</p>}
        </div>
      </div>
      {segment && (
        <ConfirmDialog
          open={removing}
          onOpenChange={setRemoving}
          tone="danger"
          title={`Delete “${segment.name}”?`}
          confirmLabel="Delete segment"
          description="Only the segment is deleted. Contacts aren't changed."
          onConfirm={async () => {
            try {
              await api.segments.remove(summary.id, segment.id);
              toast({ tone: "success", title: "Segment deleted" });
              router.push(`${base}/contacts/segments`);
            } catch (e) {
              toast({ tone: "danger", title: "Couldn't delete the segment", description: asApiError(e).message });
              throw e;
            }
          }}
        />
      )}
    </>
  );
}

function GroupEditor({
  group,
  index,
  fields,
  lists,
  disabled,
  canRemove,
  errorFor,
  onMatch,
  onCondition,
  onAddCondition,
  onRemoveCondition,
  onRemove,
}: {
  group: SegmentGroup;
  index: number;
  fields: SegmentField[];
  lists: ContactList[];
  disabled: boolean;
  canRemove: boolean;
  errorFor: (id: string) => string | undefined;
  onMatch: (m: "all" | "any") => void;
  onCondition: (ci: number, patch: Partial<SegmentCondition>) => void;
  onAddCondition: () => void;
  onRemoveCondition: (ci: number) => void;
  onRemove: () => void;
}) {
  return (
    <fieldset className="rounded-lg border border-line bg-subtle/40 p-3 sm:p-4">
      <legend className="sr-only">Condition group {index + 1}</legend>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm text-fg">
        <span className="font-medium">Group {index + 1}:</span> match
        <div className="w-56">
        <Select
          aria-label={`Group ${index + 1} match`}
          size="sm"
                    value={group.match}
          disabled={disabled || group.conditions.length < 2}
          onValueChange={(v) => onMatch(v as "all" | "any")}
          options={[
            { value: "all", label: "all conditions (AND)" },
            { value: "any", label: "any condition (OR)" },
          ]}
        />
        </div>
        {canRemove && (
          <Button size="xs" variant="ghost" leadingIcon={<X />} className="ml-auto" onClick={onRemove} disabled={disabled}>
            Remove group
          </Button>
        )}
      </div>
      <ul className="space-y-2">
        {group.conditions.map((c, ci) => (
          <li key={c.id}>
            {ci > 0 && <p className="mb-2 pl-1 text-2xs font-semibold uppercase tracking-[0.06em] text-accent-fg">{group.match === "all" ? "and" : "or"}</p>}
            <ConditionRow c={c} fields={fields} lists={lists} disabled={disabled} error={errorFor(c.id)} onChange={(p) => onCondition(ci, p)} onRemove={() => onRemoveCondition(ci)} n={ci + 1} />
          </li>
        ))}
      </ul>
      <Button className="mt-3" size="xs" variant="ghost" leadingIcon={<Plus />} onClick={onAddCondition} disabled={disabled}>
        Add condition
      </Button>
    </fieldset>
  );
}

function ConditionRow({ c, fields, lists, disabled, error, onChange, onRemove, n }: { c: SegmentCondition; fields: SegmentField[]; lists: ContactList[]; disabled: boolean; error?: string; onChange: (p: Partial<SegmentCondition>) => void; onRemove: () => void; n: number }) {
  const f = fields.find((x) => x.id === c.field);
  const ops = f ? opsFor[f.kind] : [];
  const op = ops.find((o) => o.id === c.op);
  const valueInput = () => {
    if (!op || op.input === "none") return null;
    const common = { "aria-label": `Condition ${n} value`, disabled, "aria-invalid": !!error || undefined };
    if (op.input === "status")
      return <Select {...common} size="sm" value={(c.value as string) || undefined} placeholder="Choose" onValueChange={(v) => onChange({ value: v })} options={[{ value: "active", label: "Active" }, { value: "suppressed", label: "Suppressed" }]} />;
    if (op.input === "consent")
      return <Select {...common} size="sm" value={(c.value as string) || undefined} placeholder="Choose" onValueChange={(v) => onChange({ value: v })} options={Object.entries(consentInfo).map(([k, v]) => ({ value: k, label: v.label }))} />;
    if (op.input === "list")
      return <Select {...common} size="sm" value={(c.value as string) || undefined} placeholder={lists.length ? "Choose a list" : "No lists yet"} onValueChange={(v) => onChange({ value: v })} options={lists.map((l) => ({ value: l.id, label: l.name }))} />;
    return (
      <Input
        {...common}
        size="sm"
        type={op.input === "number" || op.input === "days" ? "number" : op.input === "date" ? "date" : "text"}
        min={op.input === "days" ? 1 : undefined}
        value={c.value === undefined || c.value === null ? "" : String(c.value)}
        onChange={(e) => onChange({ value: e.target.value === "" ? null : op.input === "number" || op.input === "days" ? Number(e.target.value) : e.target.value })}
        trailing={op.input === "days" ? <span className="pr-3 text-xs text-fg-subtle">days</span> : undefined}
      />
    );
  };
  const groups = [...new Set(fields.map((x) => x.group))];
  return (
    <div>
      <div className={cn("grid gap-2 rounded-md border bg-surface p-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,1fr)_32px]", error ? "border-danger-border" : "border-line")}>
        <Select
          aria-label={`Condition ${n} field`}
          size="sm"
          disabled={disabled}
          value={c.field || undefined}
          placeholder="Choose a field"
          onValueChange={(v) => {
            const nf = fields.find((x) => x.id === v)!;
            onChange({ field: v, op: opsFor[nf.kind][0]!.id, value: null });
          }}
          options={groups.flatMap((g) => fields.filter((x) => x.group === g).map((x) => ({ value: x.id, label: x.label, description: g })))}
        />
        <Select aria-label={`Condition ${n} operator`} size="sm" disabled={disabled || !f} value={c.op || undefined} placeholder="Condition" onValueChange={(v) => onChange({ op: v, value: opsFor[f!.kind].find((o) => o.id === v)?.input === op?.input ? c.value : null })} options={ops.map((o) => ({ value: o.id, label: o.label }))} />
        <div className="min-w-0">{valueInput()}</div>
        <IconButton label={`Remove condition ${n}`} icon={<X />} size="sm" variant="ghost" onClick={onRemove} disabled={disabled} />
      </div>
      {error && <p className="mt-1 text-xs text-danger-fg">{error}</p>}
    </div>
  );
}


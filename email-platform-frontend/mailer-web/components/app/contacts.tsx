"use client";

import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Ban,
  CheckCircle2,
  Eye,
  FileUp,
  Info,
  ListPlus,
  ListX,
  Mail,
  MoreHorizontal,
  MousePointerClick,
  Pencil,
  Plus,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Undo2,
  Users,
  X,
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  ConfirmDialog,
  DataTable,
  DropdownContent,
  DropdownItem,
  DropdownMenu,
  DropdownSeparator,
  DropdownTrigger,
  EmptyState,
  Field,
  IconButton,
  Input,
  LinkButton,
  Modal,
  Pagination,
  ProviderLogo,
  RadioGroup,
  SearchInput,
  Select,
  Skeleton,
  Switch,
  Textarea,
  Tooltip,
  cn,
  useToast,
  type Column,
} from "@mailer/ui";
import {
  api,
  type ApiError,
  type ConsentStatus,
  type Contact,
  type ContactFilter,
  type ContactInput,
  type ContactList,
  type ContactProfile,
  type ContactQuery,
  type ContactsSummary,
  type CustomFieldDef,
  type CustomFieldValue,
} from "@/lib/api";
import { consentInfo, contactName, formatDateTime, formatDay, formatFieldValue, isEmail, suppressionInfo } from "@/lib/audience";
import { useOrg } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { DemoDataBadge, fmt } from "./common";
import { PageTitle } from "./shell";
import { BackLink, ErrorNotice, Facts, Loader, StatTile, SubNav, asApiError, fieldErrors, useBase, usePathSegment } from "./kit";

/* ================================================================== */
/* Shared                                                             */
/* ================================================================== */

export function ContactsNav({ active, counts }: { active: "contacts" | "lists" | "segments" | "import"; counts?: Partial<Record<"contacts" | "lists" | "segments", number>> }) {
  const base = useBase();
  return (
    <SubNav
      items={[
        { href: `${base}/contacts`, label: "Contacts", active: active === "contacts", count: counts?.contacts },
        { href: `${base}/contacts/lists`, label: "Lists", active: active === "lists", count: counts?.lists },
        { href: `${base}/contacts/segments`, label: "Segments", active: active === "segments", count: counts?.segments },
        { href: `${base}/contacts/import`, label: "Import", active: active === "import" },
      ]}
    />
  );
}

export function ConsentBadge({ status, size = "md" }: { status: ConsentStatus; size?: "sm" | "md" }) {
  const i = consentInfo[status];
  return (
    <Badge tone={i.tone === "neutral" ? "neutral" : i.tone} size={size} dot>
      {i.label}
    </Badge>
  );
}

export function ContactStatusBadge({ c, size = "md" }: { c: Pick<Contact, "status" | "suppression">; size?: "sm" | "md" }) {
  if (c.status === "active")
    return (
      <Badge tone="success" size={size} dot>
        Active
      </Badge>
    );
  return (
    <Badge tone="danger" size={size} dot>
      Suppressed{c.suppression ? ` · ${suppressionInfo[c.suppression.reason].label.toLowerCase()}` : ""}
    </Badge>
  );
}

export const canMarket = (c: Pick<Contact, "status" | "consent">) => c.status === "active" && c.consent.status === "granted";

export function ConsentNote() {
  return (
    <p className="flex items-start gap-2 text-sm text-fg-muted">
      <ShieldCheck className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden />
      Consent and suppression belong to each contact. Verifying a domain or connecting a mailbox decides how mail is sent, not who you may email: marketing goes only to active contacts with recorded consent.
    </p>
  );
}

/* ================================================================== */
/* Contacts overview                                                  */
/* ================================================================== */

export function ContactsPage() {
  const { summary, can } = useOrg();
  const base = useBase();
  const params = useSearchParams();
  const [tick, setTick] = React.useState(0);
  const r = useLoad(() => api.contacts.summary(summary.id), [summary.id, tick]);
  const lists = useLoad(() => api.lists.list(summary.id), [summary.id, tick]);
  const [adding, setAdding] = React.useState(false);
  const edit = can("edit");

  return (
    <>
      <PageTitle
        title="Contacts"
        badge={<DemoDataBadge />}
        description="Everyone you can email, their consent and their suppression status."
        actions={
          <>
            <LinkButton href={`${base}/contacts/import`} variant="secondary" leadingIcon={<FileUp />} aria-disabled={!edit}>
              Import
            </LinkButton>
            <Tooltip content={edit ? "Add one contact" : "Viewers can't add contacts"}>
              <span>
                <Button leadingIcon={<Plus />} onClick={() => setAdding(true)} disabled={!edit}>
                  Add contact
                </Button>
              </span>
            </Tooltip>
          </>
        }
      />
      <ContactsNav active="contacts" counts={r.data ? { contacts: r.data.total, lists: r.data.lists, segments: r.data.segments } : undefined} />
      <Loader r={r} what="contacts" skeleton={<Skeleton className="h-24 w-full" />}>
        {(s) => (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <StatTile label="Total contacts" value={fmt(s.total)} />
              <StatTile label="Active" value={fmt(s.active)} hint={`${fmt(s.marketable)} with marketing consent`} tone="success" />
              <StatTile label="Suppressed" value={fmt(s.suppressed)} hint="Never emailed" tone={s.suppressed ? "danger" : undefined} />
              <StatTile label="Lists" value={s.lists} href={`${base}/contacts/lists`} />
              <StatTile label="Segments" value={s.segments} href={`${base}/contacts/segments`} />
            </div>
            <div className="mt-6">
              <ContactTable
                summary={s}
                lists={lists.data ?? []}
                initialFilter={{ listId: params.get("list") ?? undefined, segmentId: params.get("segment") ?? undefined, status: (params.get("status") as Contact["status"]) ?? undefined }}
                onChanged={() => setTick((t) => t + 1)}
                onAdd={() => setAdding(true)}
              />
            </div>
            <div className="mt-4">
              <ConsentNote />
            </div>
            <ContactModal open={adding} onOpenChange={setAdding} fields={s.fields} lists={lists.data ?? []} onSaved={() => setTick((t) => t + 1)} />
          </>
        )}
      </Loader>
    </>
  );
}

/* ================================================================== */
/* Contact table                                                      */
/* ================================================================== */

const sorts = [
  { value: "createdAt:desc", label: "Newest first" },
  { value: "createdAt:asc", label: "Oldest first" },
  { value: "email:asc", label: "Email A–Z" },
  { value: "email:desc", label: "Email Z–A" },
  { value: "name:asc", label: "Name A–Z" },
  { value: "name:desc", label: "Name Z–A" },
];

function useDebounced<T>(v: T, ms = 300) {
  const [d, setD] = React.useState(v);
  React.useEffect(() => {
    const t = setTimeout(() => setD(v), ms);
    return () => clearTimeout(t);
  }, [v, ms]);
  return d;
}

export function ContactTable({
  summary: s,
  lists,
  fixed,
  initialFilter,
  onChanged,
  onAdd,
}: {
  summary: Pick<ContactsSummary, "fields" | "total">;
  lists: ContactList[];
  /** Filters that can't be changed here (list or segment detail pages). */
  fixed?: Pick<ContactFilter, "listId" | "segmentId">;
  initialFilter?: ContactFilter;
  onChanged?: () => void;
  onAdd?: () => void;
}) {
  const { summary, can } = useOrg();
  const base = useBase();
  const router = useRouter();
  const { toast } = useToast();
  const edit = can("edit");
  const [q, setQ] = React.useState("");
  const dq = useDebounced(q);
  const [status, setStatus] = React.useState<Contact["status"] | "">(initialFilter?.status ?? "");
  const [consent, setConsent] = React.useState<ConsentStatus | "">("");
  const [listId, setListId] = React.useState(initialFilter?.listId ?? "");
  const [segmentId, setSegmentId] = React.useState(initialFilter?.segmentId ?? "");
  const [sort, setSort] = React.useState("createdAt:desc");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(25);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [allMatching, setAllMatching] = React.useState(false);
  const [tick, setTick] = React.useState(0);
  const [bulk, setBulk] = React.useState<null | "add_to_list" | "remove_from_list" | "suppress" | "delete">(null);
  const [single, setSingle] = React.useState<{ c: Contact; action: "suppress" | "delete" } | null>(null);
  const [editing, setEditing] = React.useState<Contact | null>(null);

  const filter: ContactFilter = {
    q: dq.trim() || undefined,
    status: status || undefined,
    consent: consent || undefined,
    listId: fixed?.listId ?? (listId || undefined),
    segmentId: fixed?.segmentId ?? (segmentId || undefined),
  };
  const [sk, sd] = sort.split(":") as [ContactQuery["sort"], ContactQuery["dir"]];
  const key = JSON.stringify([filter, sort, pageSize]);
  useOnChange([key], () => {
    setPage(1);
    setSelected(new Set());
    setAllMatching(false);
  });
  const r = useLoad(() => api.contacts.list(summary.id, { ...filter, sort: sk, dir: sd, page, pageSize }), [summary.id, key, page, tick]);
  const data = r.data;
  const filtered = !!(filter.q || filter.status || filter.consent || (!fixed?.listId && filter.listId) || (!fixed?.segmentId && filter.segmentId));
  const listName = (id: string) => lists.find((l) => l.id === id)?.name ?? "—";
  const shownFields = s.fields.slice(0, 2);
  const refresh = () => {
    setSelected(new Set());
    setAllMatching(false);
    setTick((t) => t + 1);
    onChanged?.();
  };
  const count = allMatching ? data?.total ?? 0 : selected.size;

  const columns: Column<Contact>[] = [
    {
      id: "email",
      header: "Email",
      cell: (c) => (
        <div className="min-w-0 max-w-[180px]">
          <Link href={`${base}/contacts/${c.id}`} className="block truncate text-sm font-medium text-fg hover:text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
            {c.email}
          </Link>
          <span className="block truncate text-xs text-fg-subtle sm:hidden">{contactName(c) || "No name"}</span>
        </div>
      ),
    },
    { id: "name", header: "Name", hideBelow: "sm", cell: (c) => <span className="block max-w-[120px] truncate whitespace-nowrap text-sm text-fg">{contactName(c) || <span className="text-fg-subtle">—</span>}</span> },
    { id: "phone", header: "Phone", hideBelow: "wide", cell: (c) => <span className="tabular whitespace-nowrap text-sm text-fg-muted">{c.phone ?? "—"}</span> },
    {
      id: "fields",
      header: "Custom fields",
      hideBelow: "wide",
      cell: (c) => {
        const parts = shownFields.filter((f) => c.fields[f.key] != null && c.fields[f.key] !== "").map((f) => `${f.label}: ${formatFieldValue(c.fields[f.key], f.type)}`);
        return <span className="block max-w-[120px] truncate text-sm text-fg-muted" title={parts.join(" · ")}>{parts.join(" · ") || "—"}</span>;
      },
    },
    {
      id: "lists",
      header: "List",
      hideBelow: "xl",
      cell: (c) =>
        c.listIds.length ? (
          <span className="block max-w-[110px] truncate whitespace-nowrap text-sm text-fg-muted" title={c.listIds.map(listName).join(", ")}>
            {listName(c.listIds[0]!)}
            {c.listIds.length > 1 && <span className="text-fg-subtle"> +{c.listIds.length - 1}</span>}
          </span>
        ) : (
          <span className="text-sm text-fg-subtle">None</span>
        ),
    },
    { id: "status", header: "Status", cell: (c) => <ContactStatusBadge c={c} size="sm" /> },
    { id: "consent", header: "Consent", hideBelow: "md", cell: (c) => <ConsentBadge status={c.consent.status} size="sm" /> },
    { id: "created", header: "Created", hideBelow: "wide", cell: (c) => <span className="whitespace-nowrap text-sm text-fg-muted">{formatDay(c.createdAt)}</span> },
    {
      id: "actions",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      cell: (c) => (
        <DropdownMenu>
          <DropdownTrigger asChild>
            <IconButton label={`Actions for ${c.email}`} icon={<MoreHorizontal />} variant="ghost" size="sm" />
          </DropdownTrigger>
          <DropdownContent align="end">
            <DropdownItem icon={<Eye />} onSelect={() => router.push(`${base}/contacts/${c.id}`)}>
              View profile
            </DropdownItem>
            <DropdownItem icon={<Pencil />} disabled={!edit} onSelect={() => setEditing(c)}>
              Edit
            </DropdownItem>
            <DropdownItem icon={<Ban />} disabled={!edit || !!c.suppression} onSelect={() => setSingle({ c, action: "suppress" })}>
              Suppress
            </DropdownItem>
            <DropdownSeparator />
            <DropdownItem icon={<Trash2 />} danger disabled={!edit} onSelect={() => setSingle({ c, action: "delete" })}>
              Delete
            </DropdownItem>
          </DropdownContent>
        </DropdownMenu>
      ),
    },
  ];

  const clear = () => {
    setQ("");
    setStatus("");
    setConsent("");
    if (!fixed?.listId) setListId("");
    if (!fixed?.segmentId) setSegmentId("");
  };

  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const pageAllSelected = !!data?.items.length && data.items.every((c) => selected.has(c.id));

  return (
    <Card padding="none">
      <div className="flex flex-col gap-3 border-b border-line-subtle p-4 lg:flex-row lg:items-center">
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} placeholder="Search email, name or phone" aria-label="Search contacts" className="lg:max-w-xs" />
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:[&>button]:w-40">
          <Select
            aria-label="Filter by status"
            size="sm"
            value={status || "all"}
            onValueChange={(v) => setStatus(v === "all" ? "" : (v as Contact["status"]))}
            options={[
              { value: "all", label: "All statuses" },
              { value: "active", label: "Active" },
              { value: "suppressed", label: "Suppressed" },
            ]}
          />
          <Select
            aria-label="Filter by consent"
            size="sm"
            value={consent || "all"}
            onValueChange={(v) => setConsent(v === "all" ? "" : (v as ConsentStatus))}
            options={[{ value: "all", label: "Any consent" }, ...(Object.keys(consentInfo) as ConsentStatus[]).map((k) => ({ value: k, label: consentInfo[k].label }))]}
          />
          {!fixed?.listId && (
            <Select
              aria-label="Filter by list"
              size="sm"
              value={listId || "all"}
              onValueChange={(v) => setListId(v === "all" ? "" : v)}
              options={[{ value: "all", label: "All lists" }, ...lists.map((l) => ({ value: l.id, label: l.name }))]}
            />
          )}
          <Select aria-label="Sort contacts" size="sm" value={sort} onValueChange={setSort} options={sorts} />
        </div>
        {filtered && (
          <Button size="sm" variant="ghost" leadingIcon={<X />} onClick={clear} className="lg:ml-auto">
            Clear filters
          </Button>
        )}
      </div>
      {segmentId && !fixed?.segmentId && (
        <div className="flex items-center justify-between gap-3 border-b border-line-subtle bg-accent-soft/40 px-4 py-2 text-sm">
          <span>Showing contacts in a segment.</span>
          <Button size="xs" variant="ghost" onClick={() => setSegmentId("")}>
            Remove
          </Button>
        </div>
      )}
      {r.error && data && <Alert tone="danger" title="Couldn't refresh contacts" className="m-4" actions={<Button size="sm" variant="secondary" onClick={r.reload}>Retry</Button>}>{r.error.message}</Alert>}
      {pageAllSelected && data && data.total > data.items.length && (
        <div className="border-b border-line-subtle bg-subtle px-4 py-2 text-center text-sm">
          {allMatching ? (
            <>
              All <strong className="tabular">{fmt(data.total)}</strong> matching contacts are selected.{" "}
              <button type="button" className="font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg" onClick={() => { setAllMatching(false); setSelected(new Set()); }}>
                Clear selection
              </button>
            </>
          ) : (
            <>
              {data.items.length} on this page selected.{" "}
              <button type="button" className="font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg" onClick={() => setAllMatching(true)}>
                Select all {fmt(data.total)} matching
              </button>
            </>
          )}
        </div>
      )}
      {r.error && !data ? (
        <EmptyState compact title="Couldn't load contacts" description={r.error.message} action={<Button size="sm" variant="secondary" onClick={r.reload}>Try again</Button>} />
      ) : (
        <div className={cn(r.loading && data && "opacity-60 transition-opacity")} aria-busy={r.loading}>
          <DataTable
            caption="Contacts"
            density="compact"
            columns={columns}
            rows={data?.items ?? []}
            rowId={(c) => c.id}
            loading={r.loading && !data}
            selectable={edit}
            selected={selected}
            onSelectedChange={(sel) => {
              setSelected(sel);
              if (sel.size < (data?.items.length ?? 0)) setAllMatching(false);
            }}
            onRowClick={(c) => router.push(`${base}/contacts/${c.id}`)}
            bulkActions={() => (
              <div className="flex flex-wrap items-center gap-2">
                <span className="tabular text-sm font-medium text-fg">{fmt(count)} selected</span>
                <Button size="xs" variant="secondary" leadingIcon={<ListPlus />} onClick={() => setBulk("add_to_list")} disabled={!lists.length}>
                  Add to list
                </Button>
                <Button size="xs" variant="secondary" leadingIcon={<ListX />} onClick={() => setBulk("remove_from_list")} disabled={!lists.length}>
                  Remove from list
                </Button>
                <Button size="xs" variant="secondary" leadingIcon={<Ban />} onClick={() => setBulk("suppress")}>
                  Suppress
                </Button>
                <Button size="xs" variant="danger-soft" leadingIcon={<Trash2 />} onClick={() => setBulk("delete")}>
                  Delete
                </Button>
              </div>
            )}
            empty={
              s.total === 0 && !fixed ? (
                <EmptyState
                  icon={<Users />}
                  title="No contacts yet"
                  description="Import a CSV or Excel file, or add contacts one at a time. You'll confirm how they gave consent."
                  action={<LinkButton href={`${base}/contacts/import`} leadingIcon={<FileUp />}>Import contacts</LinkButton>}
                  secondaryAction={onAdd && edit && <Button variant="secondary" onClick={onAdd}>Add contact</Button>}
                />
              ) : filtered ? (
                <EmptyState compact icon={<Users />} title="No contacts match" description="Try a different search or clear the filters." action={<Button size="sm" variant="secondary" onClick={clear}>Clear filters</Button>} />
              ) : (
                <EmptyState compact icon={<Users />} title={fixed?.listId ? "This list is empty" : fixed?.segmentId ? "No contacts match this segment yet" : "No contacts"} description={fixed?.listId ? "Add contacts from the Contacts page, or import a file into this list." : undefined} />
              )
            }
          />
        </div>
      )}
      {data && data.total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle px-4 py-3">
          <Pagination page={data.page} pageCount={pageCount} onPageChange={setPage} totalItems={data.total} pageSize={data.pageSize} />
          <Select
            aria-label="Rows per page"
            size="sm"
            className="w-36"
            value={String(pageSize)}
            onValueChange={(v) => setPageSize(Number(v))}
            options={[25, 50, 100].map((n) => ({ value: String(n), label: `${n} per page` }))}
          />
        </div>
      )}

      <BulkDialog
        action={bulk}
        count={count}
        lists={lists}
        fixedListId={fixed?.listId}
        onOpenChange={(o) => !o && setBulk(null)}
        run={async (action) => {
          const selection = allMatching ? { filter } : { ids: [...selected] };
          const res = await api.contacts.bulk(summary.id, selection, action);
          toast({
            tone: "success",
            title: action.action === "delete" ? `${fmt(res.affected)} contacts deleted` : action.action === "suppress" ? `${fmt(res.affected)} contacts suppressed` : action.action === "add_to_list" ? `${fmt(res.affected)} added to ${lists.find((l) => l.id === action.listId)?.name}` : `${fmt(res.affected)} removed from ${lists.find((l) => l.id === action.listId)?.name}`,
            description: res.optedOut
              ? `${fmt(res.skipped)} skipped, including ${fmt(res.optedOut)} who left this list themselves and can only rejoin from their own preference link.`
              : res.skipped ? `${fmt(res.skipped)} skipped (already ${action.action === "suppress" ? "suppressed" : action.action === "add_to_list" ? "in the list" : "not in the list"}).` : undefined,
          });
          refresh();
        }}
      />
      <ConfirmDialog
        open={!!single}
        onOpenChange={(o) => !o && setSingle(null)}
        tone={single?.action === "delete" ? "danger" : "default"}
        title={single?.action === "delete" ? `Delete ${single.c.email}?` : `Suppress ${single?.c.email ?? ""}?`}
        confirmLabel={single?.action === "delete" ? "Delete contact" : "Suppress"}
        description={
          single?.action === "delete"
            ? "The contact, their consent records and history are deleted. If they're suppressed, the address stays on your suppression list so it isn't emailed if re-added."
            : "Mailer won't send them any email until a teammate lifts the suppression. Their consent record is unchanged."
        }
        onConfirm={async () => {
          if (!single) return;
          try {
            if (single.action === "delete") await api.contacts.remove(summary.id, single.c.id);
            else await api.contacts.suppress(summary.id, single.c.id);
            toast({ tone: "success", title: single.action === "delete" ? "Contact deleted" : "Contact suppressed" });
            refresh();
          } catch (e) {
            toast({ tone: "danger", title: "Couldn't update the contact", description: asApiError(e).message });
            throw e;
          }
        }}
      />
      {editing && (
        <ContactModal
          open
          onOpenChange={(o) => !o && setEditing(null)}
          contact={editing}
          fields={s.fields}
          lists={lists}
          onSaved={() => {
            setEditing(null);
            refresh();
          }}
        />
      )}
    </Card>
  );
}

function BulkDialog({
  action,
  count,
  lists,
  fixedListId,
  onOpenChange,
  run,
}: {
  action: null | "add_to_list" | "remove_from_list" | "suppress" | "delete";
  count: number;
  lists: ContactList[];
  fixedListId?: string;
  onOpenChange: (o: boolean) => void;
  run: (a: Parameters<typeof api.contacts.bulk>[2]) => Promise<void>;
}) {
  const [listId, setListId] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  useOnChange([action, fixedListId], () => {
    if (action) {
      setListId(action === "remove_from_list" && fixedListId ? fixedListId : "");
      setErr(null);
    }
  });
  const listAction = action === "add_to_list" || action === "remove_from_list";
  const go = async () => {
    if (listAction && !listId) return setErr("Choose a list.");
    setBusy(true);
    try {
      await run(listAction ? { action, listId } : { action: action as "suppress" | "delete" });
      onOpenChange(false);
    } catch (e) {
      setErr(asApiError(e).message);
    } finally {
      setBusy(false);
    }
  };
  const n = `${fmt(count)} contact${count === 1 ? "" : "s"}`;
  const title = action === "add_to_list" ? `Add ${n} to a list` : action === "remove_from_list" ? `Remove ${n} from a list` : action === "suppress" ? `Suppress ${n}?` : `Delete ${n}?`;
  return (
    <Modal
      open={!!action}
      onOpenChange={onOpenChange}
      busy={busy}
      size="sm"
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button variant={action === "delete" ? "danger" : "primary"} loading={busy} onClick={go}>
            {action === "add_to_list" ? "Add to list" : action === "remove_from_list" ? "Remove from list" : action === "suppress" ? "Suppress" : "Delete"}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm text-fg-muted">
        {listAction ? (
          <Field label="List" required error={err ?? undefined}>
            {(p) => <Select {...p} value={listId || undefined} onValueChange={(v) => { setListId(v); setErr(null); }} placeholder="Choose a list" options={lists.map((l) => ({ value: l.id, label: l.name, description: `${fmt(l.contactCount)} contacts` }))} />}
          </Field>
        ) : action === "suppress" ? (
          <p>Mailer won&apos;t send them any email until a teammate lifts the suppression. Contacts already suppressed are skipped.</p>
        ) : (
          <p>Their consent records and history are deleted too. This can&apos;t be undone. Suppressed addresses stay on your suppression list.</p>
        )}
        {err && !listAction && <p className="text-danger-fg">{err}</p>}
        {action === "add_to_list" && <p>Adding to a list doesn&apos;t record consent. Suppressed contacts are added but still never emailed.</p>}
      </div>
    </Modal>
  );
}

/* ================================================================== */
/* Add / edit contact                                                 */
/* ================================================================== */

function FieldInput({ def, value, onChange, error }: { def: CustomFieldDef; value: CustomFieldValue; onChange: (v: CustomFieldValue) => void; error?: string }) {
  if (def.type === "boolean") return <Switch checked={value === true} onCheckedChange={(v) => onChange(v)} label={def.label} />;
  return (
    <Field label={def.label} optional error={error}>
      {(p) => <Input {...p} type={def.type === "number" ? "number" : def.type === "date" ? "date" : "text"} value={value === null || value === undefined ? "" : String(value)} onChange={(e) => onChange(e.target.value === "" ? null : def.type === "number" ? Number(e.target.value) : e.target.value)} />}
    </Field>
  );
}

export function ContactModal({
  open,
  onOpenChange,
  contact,
  fields,
  lists,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  contact?: Contact;
  fields: CustomFieldDef[];
  lists: ContactList[];
  onSaved: (c: Contact) => void;
}) {
  const { summary } = useOrg();
  const { toast } = useToast();
  const editing = !!contact;
  const [v, setV] = React.useState<ContactInput>({ email: "", firstName: null, lastName: null, phone: null, fields: {}, listIds: [] });
  const [consent, setConsent] = React.useState<"not_recorded" | "granted">("not_recorded");
  const [source, setSource] = React.useState("");
  const [confirm, setConfirm] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [err, setErr] = React.useState<ApiError | null>(null);
  const [busy, setBusy] = React.useState(false);

  useOnChange([open, contact], () => {
    if (!open) return;
    setV(contact ? { email: contact.email, firstName: contact.firstName, lastName: contact.lastName, phone: contact.phone, fields: { ...contact.fields }, listIds: [...contact.listIds] } : { email: "", firstName: null, lastName: null, phone: null, fields: {}, listIds: [] });
    setConsent("not_recorded");
    setSource("");
    setConfirm(false);
    setErrors({});
    setErr(null);
  });

  const set = <K extends keyof ContactInput>(k: K, val: ContactInput[K]) => setV((x) => ({ ...x, [k]: val }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fe: Record<string, string> = {};
    if (!isEmail(v.email)) fe.email = "Enter a valid email address.";
    if (v.phone && !/^\+?[0-9 ()-]{7,20}$/.test(v.phone.trim())) fe.phone = "Enter a phone number with digits, spaces or + only.";
    if (!editing && consent === "granted") {
      if (!source.trim()) fe.consentSource = "Say how and where this contact agreed.";
      if (!confirm) fe.consentConfirm = "Confirm the contact agreed to receive marketing email.";
    }
    setErrors(fe);
    if (Object.keys(fe).length) return;
    setBusy(true);
    setErr(null);
    try {
      const saved = editing
        ? await api.contacts.update(summary.id, contact!.id, v)
        : await api.contacts.create(summary.id, v, consent === "granted" ? { status: "granted", method: "manual", source: source.trim() } : null);
      toast({ tone: "success", title: editing ? "Contact updated" : "Contact added", description: saved.email });
      onOpenChange(false);
      onSaved(saved);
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
      size="lg"
      title={editing ? `Edit ${contact!.email}` : "Add a contact"}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="contact-form" loading={busy}>
            {editing ? "Save changes" : "Add contact"}
          </Button>
        </>
      }
    >
      <form id="contact-form" onSubmit={submit} noValidate className="space-y-5">
        <ErrorNotice error={err} onClose={() => setErr(null)} forbiddenTitle="Viewers can't change contacts" />
        <Field label="Email" required error={errors.email}>
          {(p) => <Input {...p} type="email" value={v.email} onChange={(e) => set("email", e.target.value)} autoComplete="off" autoFocus={!editing} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First name" optional>
            {(p) => <Input {...p} value={v.firstName ?? ""} onChange={(e) => set("firstName", e.target.value || null)} />}
          </Field>
          <Field label="Last name" optional>
            {(p) => <Input {...p} value={v.lastName ?? ""} onChange={(e) => set("lastName", e.target.value || null)} />}
          </Field>
        </div>
        <Field label="Phone" optional error={errors.phone} hint="Stored for your records. Mailer doesn't send SMS.">
          {(p) => <Input {...p} type="tel" value={v.phone ?? ""} onChange={(e) => set("phone", e.target.value || null)} placeholder="+91 98765 43210" />}
        </Field>
        {fields.length > 0 && (
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-fg">Custom fields</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              {fields.map((f) => (
                <FieldInput key={f.key} def={f} value={v.fields[f.key] ?? null} error={errors[`field:${f.key}`]} onChange={(val) => set("fields", { ...v.fields, [f.key]: val })} />
              ))}
            </div>
          </fieldset>
        )}
        {lists.length > 0 && (
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-fg">Lists</legend>
            {errors.listIds && <p className="mb-2 text-sm text-danger-fg">{errors.listIds}</p>}
            <div className="grid gap-2 sm:grid-cols-2">
              {lists.map((l) => (
                <Checkbox
                  key={l.id}
                  label={l.name}
                  checked={v.listIds.includes(l.id)}
                  onCheckedChange={(on) => set("listIds", on ? [...v.listIds, l.id] : v.listIds.filter((x) => x !== l.id))}
                />
              ))}
            </div>
          </fieldset>
        )}
        {!editing ? (
          <fieldset className="rounded-lg border border-line p-4">
            <legend className="px-1 text-sm font-medium text-fg">Marketing consent</legend>
            <RadioGroup
              value={consent}
              onValueChange={(x) => setConsent(x as "not_recorded" | "granted")}
              options={[
                { value: "not_recorded", label: "Not recorded", description: "They won't receive marketing until consent is recorded." },
                { value: "granted", label: "This person agreed to receive marketing email", description: "Record how and where they agreed." },
              ]}
            />
            {consent === "granted" && (
              <div className="mt-4 space-y-3">
                <Field label="How and where they agreed" required error={errors.consentSource}>
                  {(p) => <Textarea {...p} rows={2} value={source} onChange={(e) => setSource(e.target.value)} placeholder="Signed up at our Diwali stall, 2 Nov 2026" />}
                </Field>
                <Checkbox checked={confirm} onCheckedChange={(c) => setConfirm(c === true)} invalid={!!errors.consentConfirm} label="I confirm this person gave consent, and I can show evidence if asked." />
                {errors.consentConfirm && <p className="text-sm text-danger-fg">{errors.consentConfirm}</p>}
              </div>
            )}
          </fieldset>
        ) : (
          <p className="text-sm text-fg-muted">Consent and suppression are changed on the contact&apos;s profile, where each change is recorded.</p>
        )}
      </form>
    </Modal>
  );
}

/* ================================================================== */
/* Contact profile                                                    */
/* ================================================================== */

const interactionIcon = { sent: Mail, delivered: CheckCircle2, opened: Eye, clicked: MousePointerClick, bounced: Ban, complained: ShieldOff, unsubscribed: Undo2 } as const;

export function ContactProfilePage() {
  const { summary, can } = useOrg();
  const base = useBase();
  const id = usePathSegment(3);
  const [tick, setTick] = React.useState(0);
  const r = useLoad(() => api.contacts.get(summary.id, id), [summary.id, id, tick]);
  const meta = useLoad(() => Promise.all([api.contacts.summary(summary.id), api.lists.list(summary.id)]), [summary.id]);
  const [c, setC] = React.useState<ContactProfile | null>(null);
  useOnChange([r.data], () => setC(r.data));

  return (
    <>
      <BackLink href={`${base}/contacts`} label="Contacts" />
      <Loader r={r} what="contact" skeleton={<Skeleton className="h-96 w-full" />}>
        {() => c && <Profile c={c} edit={can("edit")} fields={meta.data?.[0].fields ?? []} lists={meta.data?.[1] ?? []} onChange={setC} reload={() => setTick((t) => t + 1)} />}
      </Loader>
    </>
  );
}

function Profile({ c, edit, fields, lists, onChange, reload }: { c: ContactProfile; edit: boolean; fields: CustomFieldDef[]; lists: ContactList[]; onChange: (c: ContactProfile) => void; reload: () => void }) {
  const { summary } = useOrg();
  const base = useBase();
  const router = useRouter();
  const { toast } = useToast();
  const [editing, setEditing] = React.useState(false);
  const [confirm, setConfirm] = React.useState<null | "delete" | "suppress" | "unsuppress">(null);
  const [consentModal, setConsentModal] = React.useState<null | "granted" | "withdrawn">(null);
  const [addList, setAddList] = React.useState("");
  const [busyList, setBusyList] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<ApiError | null>(null);
  const name = contactName(c);
  const marketing = canMarket(c);
  const listName = (id: string) => lists.find((l) => l.id === id)?.name ?? "List";

  const setLists = async (listIds: string[], key: string) => {
    setBusyList(key);
    setErr(null);
    try {
      onChange(await api.contacts.update(summary.id, c.id, { email: c.email, firstName: c.firstName, lastName: c.lastName, phone: c.phone, fields: c.fields, listIds }));
      setAddList("");
    } catch (e) {
      setErr(asApiError(e));
    } finally {
      setBusyList(null);
    }
  };

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="break-all text-2xl font-semibold tracking-[-0.02em] text-fg">{name || c.email}</h1>
            <ContactStatusBadge c={c} />
            <ConsentBadge status={c.consent.status} />
            <DemoDataBadge />
          </div>
          {name && <p className="mt-1 break-all font-mono text-[13px] text-fg-muted">{c.email}</p>}
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" leadingIcon={<Pencil />} onClick={() => setEditing(true)} disabled={!edit}>
            Edit
          </Button>
          <DropdownMenu>
            <DropdownTrigger asChild>
              <IconButton label="More contact actions" icon={<MoreHorizontal />} variant="secondary" />
            </DropdownTrigger>
            <DropdownContent align="end">
              {c.suppression ? (
                <DropdownItem icon={<Undo2 />} disabled={!edit || !c.suppression.liftable} onSelect={() => setConfirm("unsuppress")}>
                  Lift suppression
                </DropdownItem>
              ) : (
                <DropdownItem icon={<Ban />} disabled={!edit} onSelect={() => setConfirm("suppress")}>
                  Suppress
                </DropdownItem>
              )}
              <DropdownSeparator />
              <DropdownItem icon={<Trash2 />} danger disabled={!edit} onSelect={() => setConfirm("delete")}>
                Delete contact
              </DropdownItem>
            </DropdownContent>
          </DropdownMenu>
        </div>
      </div>

      <ErrorNotice error={err} onClose={() => setErr(null)} forbiddenTitle="Viewers can't change contacts" />

      <div className={cn("mb-6 flex items-start gap-3 rounded-lg border px-4 py-3 text-sm", marketing ? "border-success-border bg-success-soft text-fg" : "border-line bg-subtle text-fg")}>
        {marketing ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden /> : <Info className="mt-0.5 size-4 shrink-0 text-fg-subtle" aria-hidden />}
        <p>
          <span className="font-medium">{marketing ? "Can receive marketing email." : "Won't receive marketing email."}</span>{" "}
          {marketing
            ? "Active, with consent on record."
            : c.suppression
              ? `Suppressed: ${suppressionInfo[c.suppression.reason].label.toLowerCase()}.`
              : `Consent is ${consentInfo[c.consent.status].label.toLowerCase()}. Record consent before including them in campaigns.`}{" "}
          This depends only on this contact&apos;s consent and suppression, not on which domain or mailbox sends.
        </p>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Details" />
            <Facts
              className="mt-4"
              items={[
                ["Email", <span key="e" className="break-all font-mono text-[12.5px]">{c.email}</span>],
                ["Name", name || "—"],
                ["Phone", c.phone ?? "—"],
                ["Added", `${formatDay(c.createdAt)} · ${c.source === "import" ? "import" : c.source === "form" ? "signup form" : c.source === "api" ? "API" : "added manually"}`],
                ["Last updated", formatDateTime(c.updatedAt)],
              ]}
            />
          </Card>
          <Card>
            <CardHeader title="Custom fields" />
            {fields.length ? <Facts className="mt-4" items={fields.map((f) => [f.label, formatFieldValue(c.fields[f.key], f.type)])} /> : <p className="mt-3 text-sm text-fg-muted">No custom fields yet. Add them during an import.</p>}
          </Card>
          <Card>
            <CardHeader
              title="Marketing consent"
              description="Every change is kept. Records are never edited."
              actions={
                edit &&
                (c.consent.status === "granted" ? (
                  <Button size="sm" variant="secondary" onClick={() => setConsentModal("withdrawn")}>
                    Record withdrawal
                  </Button>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => setConsentModal("granted")} disabled={c.suppression?.reason === "unsubscribed" || c.suppression?.reason === "complaint"}>
                    Record consent
                  </Button>
                ))
              }
            />
            <div className="mt-3 flex items-center gap-2">
              <ConsentBadge status={c.consent.status} />
              <span className="text-sm text-fg-muted">{consentInfo[c.consent.status].description}</span>
            </div>
            {c.consentHistory.length ? (
              <ol className="mt-4 space-y-3 border-l border-line pl-4">
                {c.consentHistory.map((h) => (
                  <li key={h.id} className="relative">
                    <span className={cn("absolute -left-[21px] top-1.5 size-2.5 rounded-full ring-2 ring-surface", h.status === "granted" ? "bg-success" : h.status === "withdrawn" ? "bg-danger" : "bg-warning")} aria-hidden />
                    <p className="text-sm font-medium text-fg">
                      {consentInfo[h.status].label}
                      <span className="ml-2 text-xs font-normal text-fg-subtle">{formatDateTime(h.at)}</span>
                    </p>
                    <p className="text-sm text-fg-muted">{h.source}</p>
                    <p className="text-xs text-fg-subtle">
                      {{ import_attestation: "Confirmed during import", manual: "Recorded by a teammate", form: "Signup form", double_opt_in: "Double opt-in", unsubscribe: "Unsubscribe link", complaint: "Spam complaint" }[h.method]}
                      {h.recordedBy && ` · ${h.recordedBy}`}
                    </p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-3 text-sm text-fg-muted">No consent recorded.</p>
            )}
          </Card>
          <Card>
            <CardHeader title="Suppression" />
            {c.suppression ? (
              <div className="mt-3 space-y-2">
                <Badge tone="danger" dot>
                  {suppressionInfo[c.suppression.reason].label}
                </Badge>
                <p className="text-sm text-fg">{suppressionInfo[c.suppression.reason].description}</p>
                <p className="text-sm text-fg-muted">
                  {formatDateTime(c.suppression.at)} · {c.suppression.source}
                </p>
                {c.suppression.liftable ? (
                  <Button size="sm" variant="secondary" leadingIcon={<Undo2 />} onClick={() => setConfirm("unsuppress")} disabled={!edit}>
                    Lift suppression
                  </Button>
                ) : (
                  <p className="text-xs text-fg-subtle">This suppression can&apos;t be lifted by your team.</p>
                )}
              </div>
            ) : (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-fg-muted">Not suppressed. Bounces, complaints and unsubscribes suppress contacts automatically.</p>
                <Button size="sm" variant="secondary" leadingIcon={<Ban />} onClick={() => setConfirm("suppress")} disabled={!edit}>
                  Suppress
                </Button>
              </div>
            )}
          </Card>
          <Card>
            <CardHeader title="Lists" description={`${c.listIds.length} membership${c.listIds.length === 1 ? "" : "s"}`} />
            {c.listIds.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-2">
                {c.listIds.map((l) => (
                  <li key={l} className="inline-flex items-center gap-1 rounded-full border border-line bg-subtle py-0.5 pl-3 pr-1 text-sm">
                    <Link href={`${base}/contacts/lists/${l}`} className="text-fg hover:text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
                      {listName(l)}
                    </Link>
                    {edit && (
                      <button
                        type="button"
                        aria-label={`Remove from ${listName(l)}`}
                        disabled={busyList !== null}
                        onClick={() => setLists(c.listIds.filter((x) => x !== l), l)}
                        className="rounded-full p-1 text-fg-subtle hover:bg-hover hover:text-fg disabled:opacity-50"
                      >
                        <X className="size-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {edit && lists.some((l) => !c.listIds.includes(l.id)) && (
              <div className="mt-3 flex gap-2">
                <Select aria-label="Add to list" size="sm" value={addList || undefined} onValueChange={setAddList} placeholder="Add to a list…" options={lists.filter((l) => !c.listIds.includes(l.id)).map((l) => ({ value: l.id, label: l.name }))} />
                <Button size="sm" variant="secondary" disabled={!addList} loading={busyList === "add"} onClick={() => setLists([...c.listIds, addList], "add")}>
                  Add
                </Button>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card padding="none">
            <CardHeader className="border-b border-line-subtle px-5 py-4" title="Campaign history" description="What happened with each campaign sent to this contact." />
            {c.campaigns.length ? (
              <ul className="divide-y divide-line-subtle">
                {c.campaigns.map((h) => (
                  <li key={h.campaignId} className="px-5 py-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link href={`${base}/campaigns/${h.campaignId}`} className="flex min-w-0 items-center gap-2 text-sm font-medium text-fg hover:text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
                        <ProviderLogo provider={h.provider} size={18} />
                        <span className="truncate">{h.campaignName}</span>
                      </Link>
                      <span className="text-xs text-fg-subtle">{formatDateTime(h.sentAt)}</span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {h.events.map((e) => {
                        const Icon = interactionIcon[e.kind];
                        const bad = e.kind === "bounced" || e.kind === "complained" || e.kind === "unsubscribed";
                        return (
                          <Tooltip key={e.kind + e.at} content={formatDateTime(e.at)}>
                            {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- tooltip trigger: focusable so keyboard users can open the tooltip */}
                            <span tabIndex={0} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs outline-none focus-visible:shadow-[var(--ring-focus)]", bad ? "bg-danger-soft text-danger-fg" : e.kind === "opened" || e.kind === "clicked" ? "bg-accent-soft text-accent-fg" : "bg-subtle text-fg-muted")}>
                              <Icon className="size-3" aria-hidden /> {e.kind[0]!.toUpperCase() + e.kind.slice(1)}
                            </span>
                          </Tooltip>
                        );
                      })}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState compact icon={<Mail />} title="No campaigns yet" description="Campaigns sent to this contact appear here." />
            )}
          </Card>
          <Card padding="none">
            <CardHeader className="border-b border-line-subtle px-5 py-4" title="Activity" />
            <ol className="divide-y divide-line-subtle">
              {c.activity.map((a) => (
                <li key={a.id} className="flex items-start justify-between gap-3 px-5 py-3 text-sm">
                  <span className="text-fg">{a.text}</span>
                  <time dateTime={a.at} className="shrink-0 text-xs text-fg-subtle">
                    {formatDateTime(a.at)}
                  </time>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>

      <ContactModal open={editing} onOpenChange={setEditing} contact={c} fields={fields} lists={lists} onSaved={() => reload()} />
      <ConsentModal contact={c} status={consentModal} onOpenChange={(o) => !o && setConsentModal(null)} onSaved={onChange} />
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        tone={confirm === "delete" ? "danger" : "default"}
        title={confirm === "delete" ? `Delete ${c.email}?` : confirm === "suppress" ? `Suppress ${c.email}?` : `Lift suppression for ${c.email}?`}
        confirmLabel={confirm === "delete" ? "Delete contact" : confirm === "suppress" ? "Suppress" : "Lift suppression"}
        description={
          confirm === "delete"
            ? "Their details, consent records and history are deleted. This can't be undone."
            : confirm === "suppress"
              ? "Mailer won't send them any email until a teammate lifts the suppression."
              : `They can be emailed again${c.consent.status === "granted" ? "" : " once consent is recorded"}.`
        }
        onConfirm={async () => {
          try {
            if (confirm === "delete") {
              await api.contacts.remove(summary.id, c.id);
              toast({ tone: "success", title: "Contact deleted" });
              router.push(`${base}/contacts`);
              return;
            }
            onChange(confirm === "suppress" ? await api.contacts.suppress(summary.id, c.id) : await api.contacts.unsuppress(summary.id, c.id));
            toast({ tone: "success", title: confirm === "suppress" ? "Contact suppressed" : "Suppression lifted" });
          } catch (e) {
            toast({ tone: "danger", title: "Couldn't update the contact", description: asApiError(e).message });
            throw e;
          }
        }}
      />
    </>
  );
}

function ConsentModal({ contact, status, onOpenChange, onSaved }: { contact: ContactProfile; status: null | "granted" | "withdrawn"; onOpenChange: (o: boolean) => void; onSaved: (c: ContactProfile) => void }) {
  const { summary } = useOrg();
  const { toast } = useToast();
  const [source, setSource] = React.useState("");
  const [method, setMethod] = React.useState<"manual" | "form">("manual");
  const [confirm, setConfirm] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  useOnChange([status], () => {
    setSource("");
    setMethod("manual");
    setConfirm(false);
    setErrors({});
  });
  const submit = async () => {
    const fe: Record<string, string> = {};
    if (!source.trim()) fe.source = status === "granted" ? "Say how and where they agreed." : "Say how they withdrew, e.g. “Asked by phone to stop emails”.";
    if (status === "granted" && !confirm) fe.confirm = "Confirm the contact agreed.";
    setErrors(fe);
    if (Object.keys(fe).length) return;
    setBusy(true);
    try {
      onSaved(await api.contacts.recordConsent(summary.id, contact.id, { status: status!, method, source: source.trim() }));
      toast({ tone: "success", title: status === "granted" ? "Consent recorded" : "Withdrawal recorded" });
      onOpenChange(false);
    } catch (e) {
      const f = fieldErrors(e);
      setErrors(Object.keys(f).length ? f : { form: asApiError(e).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={!!status}
      onOpenChange={onOpenChange}
      busy={busy}
      title={status === "granted" ? "Record marketing consent" : "Record consent withdrawal"}
      description={status === "granted" ? "Only record consent the contact actually gave. It's added to their history with your name." : "They won't receive marketing. Transactional email isn't affected."}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} loading={busy} variant={status === "withdrawn" ? "danger" : "primary"}>
            {status === "granted" ? "Record consent" : "Record withdrawal"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {errors.form && <Alert tone="danger" title={errors.form} />}
        {status === "granted" && (
          <RadioGroup
            value={method}
            onValueChange={(v) => setMethod(v as "manual" | "form")}
            options={[
              { value: "manual", label: "They told us directly", description: "In person, by phone or in writing." },
              { value: "form", label: "They signed up on a form", description: "A website, checkout or event signup form." },
            ]}
          />
        )}
        <Field label={status === "granted" ? "How and where they agreed" : "How they withdrew"} required error={errors.source}>
          {(p) => <Textarea {...p} rows={2} value={source} onChange={(e) => setSource(e.target.value)} />}
        </Field>
        {status === "granted" && (
          <>
            <Checkbox checked={confirm} onCheckedChange={(c) => setConfirm(c === true)} invalid={!!errors.confirm} label="I confirm this person agreed to receive marketing email, and I can show evidence if asked." />
            {errors.confirm && <p className="text-sm text-danger-fg">{errors.confirm}</p>}
          </>
        )}
      </div>
    </Modal>
  );
}

"use client";

/**
 * Team management. Roles are enforced by the API on every request; this UI hides or disables
 * actions to match, but never relies on that for security.
 */
import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Mail, Minus, RotateCw, ShieldCheck, UserPlus, Users } from "lucide-react";
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  ConfirmDialog,
  DataTable,
  EmptyState,
  Field,
  Input,
  Modal,
  Skeleton,
  useToast,
  type Column, ScrollRegion} from "@mailer/ui";
import { api, type ApiError, type Invitation, type MemberDetail, type PermissionRow, type Role } from "@/lib/api";
import { useOrg, useSession } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { PageTitle } from "./shell";
import { BackLink, ErrorNotice, Facts, Loader, SubNav, asApiError, fieldErrors, useBase, usePathSegment } from "./kit";

export const roleInfo: Record<Role, { label: string; description: string; tone: "accent" | "info" | "neutral" | "success" }> = {
  owner: { label: "Owner", description: "Everything, including billing, Owners and deleting the organization.", tone: "accent" },
  admin: { label: "Admin", description: "Manages sending setup, team (except Owners), settings and data exports.", tone: "info" },
  editor: { label: "Editor", description: "Creates and sends campaigns, manages contacts, templates and senders.", tone: "success" },
  viewer: { label: "Viewer", description: "Read-only access to campaigns, contacts and reports.", tone: "neutral" },
};
const roles: Role[] = ["owner", "admin", "editor", "viewer"];
const fmtDate = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "—");
const fmtWhen = (d: string | null) => {
  if (!d) return "Never signed in";
  const m = (Date.now() - Date.parse(d)) / 60_000;
  if (m < 5) return "Active now";
  if (m < 60) return `${Math.round(m)} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return fmtDate(d);
};

function TeamNav({ active, counts }: { active: "members" | "invitations" | "roles"; counts?: { members?: number; invitations?: number } }) {
  const base = useBase();
  return (
    <SubNav
      items={[
        { href: `${base}/team`, label: "Members", active: active === "members", count: counts?.members },
        { href: `${base}/team/invitations`, label: "Invitations", active: active === "invitations", count: counts?.invitations },
        { href: `${base}/team/roles`, label: "Roles and permissions", active: active === "roles" },
      ]}
    />
  );
}

const EnforcementNote = () => (
  <p className="mt-6 flex items-start gap-2 text-xs text-fg-subtle">
    <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden />
    Mailer&apos;s API checks the member&apos;s role on every request. Hidden or disabled buttons here are only a convenience; they aren&apos;t what keeps your data safe.
  </p>
);

/** Which roles the current member may assign. Mirrors the API's rules for display only. */
function assignable(myRole: Role): Role[] {
  return myRole === "owner" ? roles : myRole === "admin" ? ["admin", "editor", "viewer"] : [];
}

export function TeamPage() {
  const { summary, can } = useOrg();
  const { state } = useSession();
  const session = state.session;
  const router = useRouter();
  const base = useBase();
  const [tick, setTick] = React.useState(0);
  const r = useLoad(() => api.orgs.members(summary.id), [summary.id, tick]);
  const inv = useLoad(() => api.orgs.invitations(summary.id), [summary.id, tick]);
  const [inviting, setInviting] = React.useState(false);
  const manage = can("manage");
  const meId = session?.user.id;
  const cols: Column<MemberDetail>[] = [
    {
      id: "n",
      header: "Member",
      cell: (m) => (
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={m.name} size={32} />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-fg">{m.name}{m.id === meId && <span className="ml-1.5 text-xs font-normal text-fg-muted">(you)</span>}</p>
            <p className="truncate text-xs text-fg-muted">{m.email}</p>
          </div>
        </div>
      ),
    },
    { id: "r", header: "Role", cell: (m) => <Badge size="sm" tone={roleInfo[m.role].tone}>{roleInfo[m.role].label}</Badge> },
    { id: "t", header: "Two-factor", cell: (m) => <span className="text-xs text-fg-muted">{m.twoFactor ? "On" : "Off"}</span>, hideBelow: "lg" },
    { id: "a", header: "Last active", cell: (m) => <span className="whitespace-nowrap text-xs text-fg-muted">{fmtWhen(m.lastActiveAt)}</span>, hideBelow: "md" },
    { id: "j", header: "Joined", cell: (m) => <span className="whitespace-nowrap text-xs text-fg-muted">{fmtDate(m.joinedAt)}</span>, hideBelow: "xl" },
  ];
  const pending = inv.data?.filter((i) => i.status === "pending").length;
  return (
    <>
      <PageTitle title="Team" description={`People with access to ${summary.name}. Each person signs in with their own account.`} actions={manage ? <Button leadingIcon={<UserPlus />} onClick={() => setInviting(true)}>Invite member</Button> : undefined} />
      <TeamNav active="members" counts={{ members: r.data?.length, invitations: pending }} />
      {!manage && <Alert tone="info" title="Only Owners and Admins can invite people or change roles." className="mb-5" />}
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {roles.map((ro) => (
          <Card key={ro} padding="sm">
            <p className="text-xs text-fg-muted">{roleInfo[ro].label}s</p>
            <p className="tabular mt-1 text-xl font-semibold text-fg">{r.data ? r.data.filter((m) => m.role === ro).length : "—"}</p>
          </Card>
        ))}
      </div>
      <Loader r={r} what="team" skeleton={<Skeleton className="h-64" />}>
        {(list) => (
          <Card padding="none">
            <DataTable columns={cols} rows={list} rowId={(m) => m.id} density="compact" onRowClick={(m) => router.push(`${base}/team/${m.id}`)} caption="Team members" empty={<EmptyState compact icon={<Users />} title="No members" />} />
          </Card>
        )}
      </Loader>
      {pending ? (
        <p className="mt-4 text-sm text-fg-muted">
          {pending} pending invitation{pending > 1 ? "s" : ""}. <Link href={`${base}/team/invitations`} className="font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Manage invitations</Link>
        </p>
      ) : null}
      <EnforcementNote />
      <InviteDialog open={inviting} onOpenChange={setInviting} onDone={() => setTick((t) => t + 1)} />
    </>
  );
}

function InviteDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void }) {
  const { summary } = useOrg();
  const { toast } = useToast();
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState<Role>("editor");
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<ApiError | null>(null);
  const [busy, setBusy] = React.useState(false);
  useOnChange([open], () => {
    if (open) {
      setEmail("");
      setRole("editor");
      setErrs({});
      setError(null);
    }
  });
  const go = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setErrs({ email: "Enter a valid email address." });
    setBusy(true);
    setError(null);
    try {
      await api.orgs.invite(summary.id, email.trim(), role);
      toast({ tone: "success", title: "Invitation sent", description: `${email.trim()} joins as ${roleInfo[role].label} after accepting. The link expires in 7 days.` });
      onOpenChange(false);
      onDone();
    } catch (e) {
      setErrs(fieldErrors(e));
      setError(asApiError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onOpenChange={onOpenChange} busy={busy} title="Invite a team member" description="They get an email with a link to join. They need their own Mailer account."
      footer={<><Button variant="secondary" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button><Button onClick={go} loading={busy} leadingIcon={<Mail />}>Send invitation</Button></>}>
      <div className="space-y-4">
        <ErrorNotice error={error} onClose={() => setError(null)} />
        <Field label="Email address" error={errs.email} required>
          {(p) => <Input {...p} type="email" autoComplete="off" value={email} onChange={(e) => { setEmail(e.target.value); setErrs({}); }} />}
        </Field>
        <RolePicker value={role} onChange={setRole} />
      </div>
    </Modal>
  );
}

function RolePicker({ value, onChange }: { value: Role; onChange: (r: Role) => void }) {
  const { summary } = useOrg();
  const allowed = assignable(summary.role);
  return (
    <fieldset>
      <legend className="text-sm font-medium text-fg">Role</legend>
      <div className="mt-2 space-y-2" role="radiogroup" aria-label="Role">
        {roles.map((ro) => {
          const ok = allowed.includes(ro);
          return (
            <button key={ro} type="button" role="radio" aria-checked={value === ro} disabled={!ok} onClick={() => onChange(ro)} className={`flex w-full items-start gap-3 rounded-lg border px-3 py-2.5 text-left disabled:opacity-50 ${value === ro ? "border-accent bg-accent/10" : "border-line hover:bg-hover"}`}>
              <span className={`mt-1 flex size-3.5 shrink-0 items-center justify-center rounded-full border ${value === ro ? "border-accent bg-accent" : "border-line-strong"}`} aria-hidden />
              <span>
                <span className="block text-sm font-medium text-fg">{roleInfo[ro].label}</span>
                <span className="block text-xs text-fg-muted">{ok ? roleInfo[ro].description : "Only Owners can give this role."}</span>
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/* ================================================================== */
/* Invitations                                                         */
/* ================================================================== */

export function InvitationsPage() {
  const { summary, can } = useOrg();
  const { toast } = useToast();
  const [tick, setTick] = React.useState(0);
  const r = useLoad(() => api.orgs.invitations(summary.id), [summary.id, tick]);
  const members = useLoad(() => api.orgs.members(summary.id), [summary.id]);
  const [revoking, setRevoking] = React.useState<Invitation | null>(null);
  const [inviting, setInviting] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const manage = can("manage");
  const cols: Column<Invitation>[] = [
    { id: "e", header: "Email", cell: (i) => <div className="min-w-0"><p className="truncate text-sm text-fg">{i.email}</p><p className="text-xs text-fg-muted md:hidden">{roleInfo[i.role].label}</p></div> },
    { id: "r", header: "Role", cell: (i) => <Badge size="sm" tone={roleInfo[i.role].tone}>{roleInfo[i.role].label}</Badge>, hideBelow: "md" },
    { id: "s", header: "Status", cell: (i) => <Badge size="sm" tone={i.status === "pending" ? "info" : "warning"}>{i.status === "pending" ? `Expires ${fmtDate(i.expiresAt)}` : "Expired"}</Badge> },
    { id: "b", header: "Invited by", cell: (i) => <span className="text-xs text-fg-muted">{i.invitedBy} · {fmtDate(i.sentAt)}</span>, hideBelow: "lg" },
    {
      id: "x",
      header: <span className="sr-only">Actions</span>,
      cell: (i) =>
        manage ? (
          <div className="flex justify-end gap-1">
            <Button size="xs" variant="ghost" leadingIcon={<RotateCw />} loading={busy === i.id} onClick={async () => {
              setBusy(i.id);
              try {
                await api.orgs.resendInvitation(summary.id, i.id);
                toast({ tone: "success", title: "Invitation resent", description: `${i.email} has a new link, valid for 7 days.` });
                setTick((t) => t + 1);
              } catch (e) {
                toast({ tone: "danger", title: "Couldn't resend", description: asApiError(e).message });
              } finally {
                setBusy(null);
              }
            }}>Resend</Button>
            <Button size="xs" variant="ghost" onClick={() => setRevoking(i)}>Revoke</Button>
          </div>
        ) : null,
    },
  ];
  return (
    <>
      <PageTitle title="Team" description="Invitations waiting to be accepted. Pending invitations count toward your plan's team limit." actions={manage ? <Button leadingIcon={<UserPlus />} onClick={() => setInviting(true)}>Invite member</Button> : undefined} />
      <TeamNav active="invitations" counts={{ members: members.data?.length, invitations: r.data?.filter((i) => i.status === "pending").length }} />
      <Loader r={r} what="invitations" skeleton={<Skeleton className="h-48" />}>
        {(list) => (
          <Card padding="none">
            <DataTable columns={cols} rows={list} rowId={(i) => i.id} density="compact" caption="Invitations" empty={<EmptyState compact icon={<Mail />} title="No pending invitations" description="Invite someone to give them access." />} />
          </Card>
        )}
      </Loader>
      <EnforcementNote />
      <InviteDialog open={inviting} onOpenChange={setInviting} onDone={() => setTick((t) => t + 1)} />
      <ConfirmDialog open={!!revoking} onOpenChange={(o) => !o && setRevoking(null)} title={`Revoke the invitation for ${revoking?.email}?`} description="Their link stops working. You can invite them again later." tone="danger" confirmLabel="Revoke"
        onConfirm={async () => {
          await api.orgs.revokeInvitation(summary.id, revoking!.id);
          toast({ tone: "success", title: "Invitation revoked" });
          setTick((t) => t + 1);
        }} />
    </>
  );
}

/* ================================================================== */
/* Roles and permissions                                               */
/* ================================================================== */

export function RolesPage() {
  const { summary } = useOrg();
  const r = useLoad(() => api.orgs.permissions(summary.id), [summary.id]);
  return (
    <>
      <PageTitle title="Team" description="What each role can do in this organization." />
      <TeamNav active="roles" />
      <div className="mb-6 grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {roles.map((ro) => (
          <Card key={ro} padding="sm">
            <Badge tone={roleInfo[ro].tone}>{roleInfo[ro].label}</Badge>
            <p className="mt-2 text-sm text-fg-muted">{roleInfo[ro].description}</p>
          </Card>
        ))}
      </div>
      <Loader r={r} what="permissions" skeleton={<Skeleton className="h-96" />}>
        {(rows) => <PermissionsTable rows={rows} />}
      </Loader>
      <Alert tone="info" title="Enforced by Mailer's API" className="mt-6">
        Every request is checked against the member&apos;s role on the server, for every organization separately. Someone who edits the page or calls the API directly still can&apos;t do more than their role allows.
      </Alert>
    </>
  );
}

function PermissionsTable({ rows }: { rows: PermissionRow[] }) {
  return (
    <Card padding="none">
      <ScrollRegion label="Team table">
        <table className="w-full min-w-[36rem] text-sm" aria-label="Permissions by role">
          <thead>
            <tr className="border-b border-line-subtle text-left text-xs text-fg-muted">
              <th className="px-5 py-2.5 font-medium">Area</th>
              <th className="px-5 py-2.5 font-medium">Can</th>
              {roles.map((ro) => <th key={ro} className="px-3 py-2.5 text-center font-medium">{roleInfo[ro].label}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.capability} className="border-b border-line-subtle last:border-0">
                <td className="whitespace-nowrap px-5 py-2.5 text-xs text-fg-muted">{r.area}</td>
                <td className="px-5 py-2.5 text-fg">{r.capability}</td>
                {roles.map((ro) => (
                  <td key={ro} className="px-3 py-2.5 text-center">
                    {r.roles[ro] ? <Check className="mx-auto size-4 text-success" aria-label="Allowed" /> : <Minus className="mx-auto size-4 text-fg-subtle" aria-label="Not allowed" />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    </Card>
  );
}

/* ================================================================== */
/* Member profile                                                      */
/* ================================================================== */

export function MemberPage() {
  const { summary } = useOrg();
  const { state } = useSession();
  const session = state.session;
  const base = useBase();
  const router = useRouter();
  const { toast } = useToast();
  const id = usePathSegment(3);
  const [tick, setTick] = React.useState(0);
  const r = useLoad(() => api.orgs.member(summary.id, id), [summary.id, id, tick]);
  const perms = useLoad(() => api.orgs.permissions(summary.id), [summary.id]);
  const [role, setRole] = React.useState<Role | null>(null);
  const [confirmRole, setConfirmRole] = React.useState(false);
  const [removing, setRemoving] = React.useState(false);
  const allowed = assignable(summary.role);
  return (
    <>
      <BackLink href={`${base}/team`} label="Team" />
      <Loader r={r} what="member" skeleton={<Skeleton className="h-72" />}>
        {(m) => {
          const self = m.id === session?.user.id;
          const canEdit = allowed.length > 0 && !self && (m.role !== "owner" || summary.role === "owner");
          const next = role ?? m.role;
          return (
            <>
              <PageTitle title={m.name} description={m.email} badge={<Badge tone={roleInfo[m.role].tone}>{roleInfo[m.role].label}</Badge>} />
              <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
                <Card>
                  <CardHeader title="Profile" />
                  <Facts className="mt-4" items={[
                    ["Email", m.email],
                    ["Joined", fmtDate(m.joinedAt)],
                    ["Invited by", m.invitedBy ?? "—"],
                    ["Last active", fmtWhen(m.lastActiveAt)],
                    ["Two-factor sign-in", m.twoFactor ? "On" : "Off"],
                  ]} />
                  {!m.twoFactor && <p className="mt-3 text-xs text-fg-muted">Two-factor sign-in is set by each person in their own Personal settings.</p>}
                </Card>
                <Card>
                  <CardHeader title="Role and access" description={self ? "You can't change your own role. Ask another Owner." : canEdit ? undefined : m.role === "owner" ? "Only Owners can change an Owner's role." : "Only Owners and Admins can change roles."} />
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {roles.map((ro) => (
                      <button key={ro} type="button" role="radio" aria-checked={next === ro} disabled={!canEdit || !allowed.includes(ro)} onClick={() => setRole(ro)} className={`rounded-lg border px-3 py-2 text-left disabled:opacity-50 ${next === ro ? "border-accent bg-accent/10" : "border-line hover:bg-hover"}`}>
                        <span className="block text-sm font-medium text-fg">{roleInfo[ro].label}</span>
                        <span className="block text-xs text-fg-muted">{roleInfo[ro].description}</span>
                      </button>
                    ))}
                  </div>
                  {canEdit && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button disabled={next === m.role} onClick={() => setConfirmRole(true)}>Save role</Button>
                      <Button variant="danger-soft" onClick={() => setRemoving(true)}>Remove from organization</Button>
                    </div>
                  )}
                  {perms.data && (
                    <div className="mt-5 border-t border-line-subtle pt-4">
                      <p className="text-sm font-medium text-fg">As {roleInfo[next].label}, {m.name.split(" ")[0]} can:</p>
                      <ul className="mt-2 space-y-1 text-sm text-fg-muted">
                        {perms.data.filter((p) => p.roles[next]).map((p) => <li key={p.capability} className="flex gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-success" aria-hidden />{p.capability}</li>)}
                      </ul>
                    </div>
                  )}
                </Card>
              </div>
              <EnforcementNote />
              <ConfirmDialog open={confirmRole} onOpenChange={setConfirmRole} title={`Make ${m.name} ${roleInfo[next].label === "Admin" ? "an" : "a"} ${roleInfo[next].label}?`} description={`${roleInfo[next].description} The change applies to their next request.`} confirmLabel="Change role"
                onConfirm={async () => {
                  await api.orgs.changeRole(summary.id, m.id, next);
                  toast({ tone: "success", title: "Role changed", description: `${m.name} is now ${roleInfo[next].label}.` });
                  setRole(null);
                  setTick((t) => t + 1);
                }} />
              <ConfirmDialog open={removing} onOpenChange={setRemoving} title={`Remove ${m.name}?`} description="They lose access to this organization immediately and are signed out of it. Campaigns and records they created stay." tone="danger" confirmLabel="Remove"
                onConfirm={async () => {
                  await api.orgs.removeMember(summary.id, m.id);
                  toast({ tone: "success", title: `${m.name} was removed` });
                  router.push(`${base}/team`);
                }} />
            </>
          );
        }}
      </Loader>
    </>
  );
}

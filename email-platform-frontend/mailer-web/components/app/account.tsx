"use client";

/**
 * Personal settings: the signed-in person's own profile, sign-in security and notifications.
 * These apply across every organization they belong to. Passwords are sent once to the API and
 * never kept in the browser; session cookies are HttpOnly.
 */
import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import { Laptop, LogOut, Smartphone, Trash2 } from "lucide-react";
import { Alert, Badge, Button, Card, CardHeader, ConfirmDialog, Field, Input, Modal, Select, Skeleton, Switch, useToast, ScrollRegion } from "@mailer/ui";
import { api, type AccountProfile, type ApiError, type DeletionCheck, type NotificationPrefs, type UserSession } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useLoad } from "@/lib/use-load";
import { PasswordInput, PasswordStrength, passwordRules } from "@/components/auth/shell";
import { PageTitle } from "./shell";
import { ErrorNotice, Loader, SubNav, asApiError, fieldErrors, useBase } from "./kit";

const fmtDate = (d: string | null | undefined, time = false) =>
  d ? new Date(d).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", ...(time ? { hour: "numeric", minute: "2-digit" } : {}), timeZone: "Asia/Kolkata" }) : "—";

function AccountNav({ active }: { active: "profile" | "security" | "notifications" }) {
  const base = useBase();
  return (
    <SubNav
      items={[
        { href: `${base}/account`, label: "Profile", active: active === "profile" },
        { href: `${base}/account/security`, label: "Sign-in and security", active: active === "security" },
        { href: `${base}/account/notifications`, label: "Notifications", active: active === "notifications" },
      ]}
    />
  );
}

const Title = () => <PageTitle title="Personal settings" description="Your own account. These settings follow you into every organization you belong to." />;

/* ================================================================== */
/* Profile                                                             */
/* ================================================================== */

export function AccountProfilePage() {
  const [tick, setTick] = React.useState(0);
  const r = useLoad(() => api.account.profile(), [tick]);
  return (
    <>
      <Title />
      <AccountNav active="profile" />
      <Loader r={r} what="your profile" skeleton={<Skeleton className="h-72" />}>
        {(p) => (
          <div className="space-y-6">
            <ProfileCard p={p} onSaved={() => setTick((t) => t + 1)} />
            <EmailCard p={p} onChanged={() => setTick((t) => t + 1)} />
            <DeleteAccountCard />
          </div>
        )}
      </Loader>
    </>
  );
}

function ProfileCard({ p, onSaved }: { p: AccountProfile; onSaved: () => void }) {
  const { toast } = useToast();
  const { refresh } = useSession();
  const [name, setName] = React.useState(p.name);
  const [language, setLanguage] = React.useState(p.language);
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const dirty = name.trim() !== p.name || language !== p.language;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return setErrs({ name: "Enter your full name." });
    setBusy(true);
    try {
      await api.account.updateProfile({ name: name.trim(), language });
      await refresh();
      toast({ tone: "success", title: "Profile saved" });
      onSaved();
    } catch (e2) {
      setErrs(fieldErrors(e2));
      if (!Object.keys(fieldErrors(e2)).length) toast({ tone: "danger", title: "Couldn't save", description: asApiError(e2).message });
    } finally {
      setBusy(false);
    }
  };
  const unavailable = p.languages.filter((l) => !l.available);
  return (
    <Card>
      <CardHeader title="Profile" description="Your name appears to teammates and in activity logs. It isn't used as a sender name." />
      <form onSubmit={save} className="mt-4 grid gap-4 sm:grid-cols-2" noValidate>
        <Field label="Full name" error={errs.name} required>
          {(f) => <Input {...f} autoComplete="name" value={name} onChange={(e) => { setName(e.target.value); setErrs({}); }} />}
        </Field>
        <Field label="Language" hint={unavailable.length ? `${unavailable.map((l) => l.label).join(", ")}: coming later` : undefined}>
          {(f) => <Select {...f} value={language} onValueChange={setLanguage} options={p.languages.map((l) => ({ value: l.code, label: l.available ? l.label : `${l.label} (not available yet)`, disabled: !l.available }))} />}
        </Field>
        <div className="sm:col-span-2">
          <Button type="submit" loading={busy} disabled={!dirty}>Save profile</Button>
        </div>
      </form>
    </Card>
  );
}

function EmailCard({ p, onChanged }: { p: AccountProfile; onChanged: () => void }) {
  const { toast } = useToast();
  const { refresh } = useSession();
  const [open, setOpen] = React.useState(false);
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [code, setCode] = React.useState("");
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<ApiError | null>(null);
  const [busy, setBusy] = React.useState(false);
  useOnChange([open], () => {
    if (open) {
      setEmail("");
      setPassword("");
      setErrs({});
      setError(null);
    }
  });
  const start = async () => {
    const x: Record<string, string> = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) x.email = "Enter a valid email address.";
    else if (email.trim().toLowerCase() === p.email.toLowerCase()) x.email = "That's already your email address.";
    if (p.hasPassword && !password) x.password = "Enter your current password.";
    setErrs(x);
    if (Object.keys(x).length) return;
    setBusy(true);
    setError(null);
    try {
      await api.account.changeEmail({ email: email.trim(), password });
      toast({ tone: "success", title: "Check your new inbox", description: `We sent a code to ${email.trim()}.` });
      setOpen(false);
      onChanged();
    } catch (e) {
      setErrs(fieldErrors(e));
      setError(asApiError(e));
    } finally {
      setBusy(false);
    }
  };
  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) return setErrs({ code: "Enter the 6-digit code." });
    setBusy(true);
    try {
      await api.account.verifyEmailChange(code.trim());
      await refresh();
      setCode("");
      toast({ tone: "success", title: "Email address changed" });
      onChanged();
    } catch (e2) {
      setErrs({ code: asApiError(e2).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardHeader title="Email address" description="Used to sign in and for account notices. Changing it needs a code sent to the new address." />
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <span className="text-fg">{p.email}</span>
        {!p.pendingEmail && <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Change email</Button>}
      </div>
      {p.pendingEmail && (
        <Alert tone="info" title={`Waiting for you to confirm ${p.pendingEmail}`} className="mt-4"
          actions={<Button size="xs" variant="ghost" onClick={async () => { await api.account.cancelEmailChange(); toast({ tone: "success", title: "Email change cancelled" }); onChanged(); }}>Cancel change</Button>}>
          You still sign in with {p.email} until the new address is confirmed.
          <form onSubmit={verify} className="mt-3 flex flex-wrap items-start gap-2" noValidate>
            <div className="w-40">
              <Field label="Verification code" error={errs.code}>
                {(f) => <Input {...f} inputMode="numeric" autoComplete="one-time-code" placeholder="6-digit code" value={code} onChange={(e) => { setCode(e.target.value); setErrs({}); }} />}
              </Field>
            </div>
            <Button type="submit" size="sm" loading={busy}>Confirm</Button>
          </form>
        </Alert>
      )}
      <Modal open={open} onOpenChange={setOpen} busy={busy} title="Change your email address"
        footer={<><Button variant="secondary" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button><Button onClick={start} loading={busy}>Send code</Button></>}>
        <div className="space-y-4">
          <ErrorNotice error={error} onClose={() => setError(null)} />
          <Field label="New email address" error={errs.email} required>
            {(f) => <Input {...f} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
          </Field>
          {p.hasPassword && (
            <Field label="Current password" error={errs.password} required>
              {(f) => <PasswordInput {...f} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
            </Field>
          )}
        </div>
      </Modal>
    </Card>
  );
}

function DeleteAccountCard() {
  const [open, setOpen] = React.useState(false);
  return (
    <Card className="border-danger/40">
      <CardHeader title="Delete your account" description="Removes your sign-in and your membership of every organization. Organizations you belong to keep their data." />
      <Button className="mt-4" variant="danger-soft" size="sm" leadingIcon={<Trash2 />} onClick={() => setOpen(true)}>Delete account</Button>
      {open && <DeleteAccountDialog onClose={() => setOpen(false)} />}
    </Card>
  );
}

function DeleteAccountDialog({ onClose }: { onClose: () => void }) {
  const chk = useLoad<DeletionCheck>(() => api.account.deletionCheck(), []);
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<ApiError | null>(null);
  const [busy, setBusy] = React.useState(false);
  const blocked = !!chk.data?.blockers.length;
  const go = async () => {
    const x: Record<string, string> = {};
    if (!password) x.password = "Enter your password.";
    if (confirm !== "DELETE") x.confirm = "Type DELETE in capitals.";
    setErrs(x);
    if (Object.keys(x).length) return;
    setBusy(true);
    setError(null);
    try {
      await api.account.deleteAccount({ password, confirm });
    } catch (e) {
      setErrs(fieldErrors(e));
      setError(asApiError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onOpenChange={(o) => !o && !busy && onClose()} busy={busy} title="Delete your account?"
      footer={<><Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button><Button variant="danger" onClick={go} loading={busy} disabled={!chk.data || blocked}>Delete account</Button></>}>
      {chk.loading && !chk.data ? <Skeleton className="h-32" /> : chk.error ? <ErrorNotice error={chk.error} onClose={chk.reload} /> : chk.data && (
        <div className="space-y-4 text-sm">
          <ErrorNotice error={error} onClose={() => setError(null)} />
          {blocked && (
            <Alert tone="warning" title="Sort these out first">
              <ul className="list-disc space-y-1 pl-4">{chk.data.blockers.map((b) => <li key={b.text}>{b.text}</li>)}</ul>
            </Alert>
          )}
          <ul className="list-disc space-y-1 pl-4 text-fg-muted">{chk.data.effects.map((e) => <li key={e}>{e}</li>)}</ul>
          <p className="text-fg-muted">You can sign in to cancel within {chk.data.graceDays} days. After that the account can&apos;t be recovered.</p>
          <Field label="Password" error={errs.password} required>
            {(f) => <PasswordInput {...f} autoComplete="current-password" value={password} disabled={blocked} onChange={(e) => setPassword(e.target.value)} />}
          </Field>
          <Field label="Type DELETE to confirm" error={errs.confirm} required>
            {(f) => <Input {...f} autoComplete="off" value={confirm} disabled={blocked} onChange={(e) => setConfirm(e.target.value)} />}
          </Field>
        </div>
      )}
    </Modal>
  );
}

/* ================================================================== */
/* Security                                                            */
/* ================================================================== */

export function AccountSecurityPage() {
  const [tick, setTick] = React.useState(0);
  const r = useLoad(() => api.account.profile(), [tick]);
  const sessions = useLoad(() => api.account.sessions(), [tick]);
  return (
    <>
      <Title />
      <AccountNav active="security" />
      <Loader r={r} what="security settings" skeleton={<Skeleton className="h-72" />}>
        {(p) => (
          <div className="space-y-6">
            <PasswordCard p={p} onChanged={() => setTick((t) => t + 1)} />
            <TwoFactorCard p={p} onChanged={() => setTick((t) => t + 1)} />
            <SessionsCard r={sessions} onChanged={() => setTick((t) => t + 1)} />
          </div>
        )}
      </Loader>
    </>
  );
}

function PasswordCard({ p, onChanged }: { p: AccountProfile; onChanged: () => void }) {
  const { toast } = useToast();
  const [current, setCurrent] = React.useState("");
  const [next, setNext] = React.useState("");
  const [again, setAgain] = React.useState("");
  const [errs, setErrs] = React.useState<Record<string, string>>({});
  const [busy, setBusy] = React.useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const x: Record<string, string> = {};
    if (p.hasPassword && !current) x.current = "Enter your current password.";
    if (passwordRules(next, p.email).some((r) => !r.ok)) x.next = "Choose a password that meets every rule below.";
    else if (next === current) x.next = "Choose a password you haven't just used.";
    if (again !== next) x.again = "The passwords don't match.";
    setErrs(x);
    if (Object.keys(x).length) return;
    setBusy(true);
    try {
      await api.account.changePassword({ current, next });
      setCurrent("");
      setNext("");
      setAgain("");
      toast({ tone: "success", title: p.hasPassword ? "Password changed" : "Password set", description: "Your other sessions were signed out." });
      onChanged();
    } catch (e2) {
      const f = fieldErrors(e2);
      setErrs(Object.keys(f).length ? f : { current: asApiError(e2).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardHeader title="Password" description={p.hasPassword ? `Last changed ${fmtDate(p.passwordSetAt)}. Changing it signs out your other sessions.` : "You sign in with Google. Set a password to sign in with email too."} />
      <form onSubmit={submit} className="mt-4 grid max-w-md gap-4" noValidate>
        {p.hasPassword && (
          <Field label="Current password" error={errs.current} required>
            {(f) => <PasswordInput {...f} autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />}
          </Field>
        )}
        <Field label="New password" error={errs.next} required>
          {(f) => <PasswordInput {...f} newPassword autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />}
        </Field>
        {next && <PasswordStrength password={next} email={p.email} />}
        <Field label="Confirm new password" error={errs.again} required>
          {(f) => <PasswordInput {...f} autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />}
        </Field>
        <div><Button type="submit" loading={busy}>{p.hasPassword ? "Change password" : "Set password"}</Button></div>
      </form>
    </Card>
  );
}

function TwoFactorCard({ p, onChanged }: { p: AccountProfile; onChanged: () => void }) {
  const { toast } = useToast();
  const [target, setTarget] = React.useState<boolean | null>(null);
  const [password, setPassword] = React.useState("");
  const [err, setErr] = React.useState<string | undefined>();
  const [busy, setBusy] = React.useState(false);
  const [appBusy, setAppBusy] = React.useState(false);
  const confirm = async () => {
    if (!password) return setErr("Enter your password.");
    setBusy(true);
    try {
      await api.account.setEmailCode(target!, password);
      toast({ tone: "success", title: target ? "Email codes turned on" : "Email codes turned off" });
      setTarget(null);
      onChanged();
    } catch (e) {
      setErr(asApiError(e).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardHeader title="Two-factor sign-in" description="Asks for a second step after your password, on new devices." />
      <div className="mt-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-sm font-medium text-fg">Email code</p><p className="text-xs text-fg-muted">A 6-digit code sent to {p.email}.</p></div>
          <div className="flex items-center gap-2">
            <Badge size="sm" tone={p.twoFactor.emailCode ? "success" : "neutral"}>{p.twoFactor.emailCode ? "On" : "Off"}</Badge>
            <Button size="sm" variant="secondary" disabled={!p.hasPassword} onClick={() => { setTarget(!p.twoFactor.emailCode); setPassword(""); setErr(undefined); }}>{p.twoFactor.emailCode ? "Turn off" : "Turn on"}</Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle pt-4">
          <div><p className="text-sm font-medium text-fg">Authenticator app</p><p className="text-xs text-fg-muted">Codes from an app such as Google Authenticator or 1Password. The secret and recovery codes are generated by Mailer&apos;s API.</p></div>
          <div className="flex items-center gap-2">
            <Badge size="sm" tone={p.twoFactor.authenticatorApp ? "success" : "neutral"}>{p.twoFactor.authenticatorApp ? "On" : "Off"}</Badge>
            {!p.twoFactor.authenticatorApp && (
              <Button size="sm" variant="secondary" loading={appBusy} onClick={async () => {
                setAppBusy(true);
                try {
                  await api.account.startAuthenticator();
                } catch (e) {
                  toast({ tone: asApiError(e).code === "demo_unavailable" ? "info" : "danger", title: "Couldn't start setup", description: asApiError(e).message });
                } finally {
                  setAppBusy(false);
                }
              }}>Set up</Button>
            )}
          </div>
        </div>
        {!p.hasPassword && <p className="text-xs text-fg-muted">Set a password first: two-factor applies to password sign-in. Google sign-in uses your Google account&apos;s own two-step verification.</p>}
      </div>
      <Modal open={target !== null} onOpenChange={(o) => !o && setTarget(null)} busy={busy} size="sm" title={target ? "Turn on email codes?" : "Turn off email codes?"} description={target ? undefined : "Your account will be protected by your password alone."}
        footer={<><Button variant="secondary" onClick={() => setTarget(null)} disabled={busy}>Cancel</Button><Button variant={target ? "primary" : "danger"} onClick={confirm} loading={busy}>{target ? "Turn on" : "Turn off"}</Button></>}>
        <Field label="Confirm with your password" error={err} required>
          {(f) => <PasswordInput {...f} autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); setErr(undefined); }} />}
        </Field>
      </Modal>
    </Card>
  );
}

function SessionsCard({ r, onChanged }: { r: ReturnType<typeof useLoad<UserSession[]>>; onChanged: () => void }) {
  const { toast } = useToast();
  const [revoking, setRevoking] = React.useState<UserSession | "others" | null>(null);
  const others = r.data?.filter((s) => !s.current).length ?? 0;
  return (
    <Card padding="none">
      <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-3">
        <div><h2 className="text-base font-semibold text-fg">Active sessions</h2><p className="mt-0.5 text-sm text-fg-muted">Places you&apos;re signed in. Locations are approximate, from the IP address.</p></div>
        {others > 0 && <Button size="sm" variant="secondary" leadingIcon={<LogOut />} onClick={() => setRevoking("others")}>Sign out other sessions</Button>}
      </div>
      {r.error && !r.data ? <div className="p-5"><ErrorNotice error={r.error} onClose={r.reload} /></div> : !r.data ? <Skeleton className="m-5 h-24" /> : (
        <ul className="divide-y divide-line-subtle border-t border-line-subtle">
          {r.data.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-sm">
              {/iphone|android|mobile/i.test(s.device) ? <Smartphone className="size-4 text-fg-subtle" aria-hidden /> : <Laptop className="size-4 text-fg-subtle" aria-hidden />}
              <div className="min-w-0 flex-1">
                <p className="text-fg">{s.browser} on {s.device}{s.current && <Badge size="sm" tone="success" className="ml-2">This device</Badge>}</p>
                <p className="text-xs text-fg-muted">{s.location} · {s.ip} · last active {fmtDate(s.lastActiveAt, true)}</p>
              </div>
              {!s.current && <Button size="xs" variant="ghost" onClick={() => setRevoking(s)}>Sign out</Button>}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog open={revoking !== null} onOpenChange={(o) => !o && setRevoking(null)}
        title={revoking === "others" ? `Sign out ${others} other session${others === 1 ? "" : "s"}?` : `Sign out ${revoking && typeof revoking === "object" ? `${revoking.browser} on ${revoking.device}` : "this session"}?`}
        description="That device will need your password, and two-factor code if it's on, to sign in again." confirmLabel="Sign out"
        onConfirm={async () => {
          if (revoking === "others") await api.account.revokeOtherSessions();
          else if (revoking) await api.account.revokeSession(revoking.id);
          toast({ tone: "success", title: "Signed out" });
          onChanged();
        }} />
    </Card>
  );
}

/* ================================================================== */
/* Notifications                                                       */
/* ================================================================== */

export function AccountNotificationsPage() {
  const { toast } = useToast();
  const r = useLoad(() => api.account.notificationPrefs(), []);
  const [draft, setDraft] = React.useState<NotificationPrefs | null>(null);
  const [busy, setBusy] = React.useState(false);
  useOnChange([r.data], () => setDraft(r.data));
  const dirty = !!draft && !!r.data && JSON.stringify(draft) !== JSON.stringify(r.data);
  const set = (key: string, ch: "email" | "inApp", v: boolean) => draft && setDraft({ categories: draft.categories.map((c) => (c.key === key ? { ...c, [ch]: v } : c)) });
  const save = async () => {
    setBusy(true);
    try {
      await api.account.updateNotificationPrefs(draft!);
      toast({ tone: "success", title: "Notification settings saved" });
      r.reload();
    } catch (e) {
      toast({ tone: "danger", title: "Couldn't save", description: asApiError(e).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Title />
      <AccountNav active="notifications" />
      <Loader r={r} what="notification settings" skeleton={<Skeleton className="h-96" />}>
        {() =>
          draft && (
            <Card padding="none">
              <div className="p-5 pb-3"><h2 className="text-base font-semibold text-fg">What to tell you about</h2><p className="mt-0.5 text-sm text-fg-muted">Applies to every organization you belong to. You only get alerts your role can act on.</p></div>
              <ScrollRegion label="Sessions table">
                <table className="w-full min-w-[32rem] text-sm" aria-label="Notification settings">
                  <thead><tr className="border-y border-line-subtle text-left text-xs text-fg-muted"><th className="px-5 py-2 font-medium">Alert</th><th className="w-24 px-3 py-2 text-center font-medium">In Mailer</th><th className="w-24 px-3 py-2 text-center font-medium">Email</th></tr></thead>
                  <tbody>
                    {draft.categories.map((c) => (
                      <tr key={c.key} className="border-b border-line-subtle last:border-0">
                        <td className="px-5 py-3"><p className="text-fg">{c.label}</p><p className="text-xs text-fg-muted">{c.description}{c.locked && " Always on."}</p></td>
                        <td className="px-3 py-3 text-center"><Switch aria-label={`${c.label} in Mailer`} className="justify-center" checked={c.inApp} disabled={c.locked} onCheckedChange={(v) => set(c.key, "inApp", v)} /></td>
                        <td className="px-3 py-3 text-center"><Switch aria-label={`${c.label} by email`} className="justify-center" checked={c.email} disabled={c.locked} onCheckedChange={(v) => set(c.key, "email", v)} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollRegion>
              <div className="flex gap-2 border-t border-line-subtle p-5">
                <Button onClick={save} loading={busy} disabled={!dirty}>Save</Button>
                {dirty && <Button variant="ghost" onClick={() => setDraft(r.data)}>Discard</Button>}
              </div>
            </Card>
          )
        }
      </Loader>
    </>
  );
}


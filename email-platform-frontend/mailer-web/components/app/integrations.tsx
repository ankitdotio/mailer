"use client";

import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  FlaskConical,
  Globe,
  Inbox,
  KeyRound,
  Lock,
  MoreHorizontal,
  Plug,
  Plus,
  RefreshCw,
  ShieldCheck,
  Unplug,
  XCircle,
} from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  LinkButton,
  Card,
  CardHeader,
  ConfirmDialog,
  ConnectionStatus,
  CopyField,
  DataTable,
  Drawer,
  DropdownContent,
  DropdownItem,
  DropdownMenu,
  DropdownSeparator,
  DropdownTrigger,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Input,
  Modal,
  ProviderLogo,
  QuotaMeter,
  RadioGroup,
  SearchInput,
  Select,
  Skeleton,
  Spinner,
  Tooltip,
  cn,
  useToast,
  type Column,
  type ConnectionState,
} from "@mailer/ui";
import {
  API_MODE,
  api,
  ApiError,
  type AuthorizationAttempt,
  type IntegrationStatus,
  type IntegrationsOverview,
  type MailboxConnection,
  type MailboxProvider,
  type MicrosoftAccountType,
  type ProviderKey,
  type SesStatus,
  type ZohoDataCenterId,
} from "@/lib/api";
import { demoControls } from "@/lib/api/demo";
import type { DemoConsentOutcome, DemoOutcomeKind } from "@/lib/api/demo-integrations";
import {
  allProviders,
  authorizationError,
  authorizationSteps,
  formatDate,
  isMailboxProvider,
  microsoftAccountTypes,
  missingPermissions,
  needsAction,
  permissionFor,
  permissions,
  providerInfo,
  statusInfo,
  summarizeProvider,
  timeAgo,
  zohoDataCenters,
} from "@/lib/integrations";
import { useOrg } from "@/lib/session";
import { useLoad, type Loaded } from "@/lib/use-load";
import { PageTitle, useDetailId } from "./shell";
import { DemoDataBadge, fmt } from "./common";

/* ================================================================== */
/* Shared bits                                                        */
/* ================================================================== */

const toConnState: Record<IntegrationStatus, ConnectionState> = {
  not_connected: "disconnected",
  connecting: "connecting",
  connected: "connected",
  expired: "expired",
  revoked: "revoked",
  needs_reauth: "needs_reauth",
  error: "error",
};

export function IntegrationStatusBadge({ status, label }: { status: IntegrationStatus; label?: string }) {
  return <ConnectionStatus state={toConnState[status]} label={label ?? statusInfo[status].label} />;
}

const asApiError = (e: unknown) => (e instanceof ApiError ? e : new ApiError("server", "Something went wrong. Please try again."));

function Notice({ error, onClose }: { error: ApiError | null; onClose: () => void }) {
  if (!error) return null;
  if (error.code === "demo_unavailable")
    return (
      <Alert tone="warning" title="Needs the Mailer API" onDismiss={onClose} className="mb-4">
        {error.message}
      </Alert>
    );
  if (error.code === "forbidden")
    return <Alert tone="danger" title="Only Owners and Admins can manage integrations" onDismiss={onClose} className="mb-4">{error.message}</Alert>;
  return <Alert tone="danger" title={error.message} onDismiss={onClose} className="mb-4" />;
}

function Loader<T>({ r, skeleton, children }: { r: Loaded<T>; skeleton?: React.ReactNode; children: (d: T) => React.ReactNode }) {
  if (r.error && !r.data)
    return (
      <Card padding="none">
        <ErrorState title={r.error.code === "forbidden" ? "No access" : "Couldn't load integrations"} description={r.error.message} onRetry={r.error.code === "forbidden" ? undefined : r.reload} />
      </Card>
    );
  if (!r.data) return <>{skeleton ?? <Skeleton className="h-64 w-full" />}</>;
  return <>{children(r.data)}</>;
}

function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="mb-4 inline-flex items-center gap-1 text-sm text-fg-muted hover:text-fg">
      <ArrowLeft className="size-3.5" aria-hidden /> {label}
    </Link>
  );
}

function Facts({ items, className }: { items: [React.ReactNode, React.ReactNode][]; className?: string }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-3 sm:grid-cols-2", className)}>
      {items.map(([k, v], i) => (
        <div key={i} className="min-w-0">
          <dt className="text-xs font-medium text-fg-subtle">{k}</dt>
          <dd className="mt-0.5 break-words text-sm text-fg">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function CheckResult({ c }: { c: MailboxConnection }) {
  if (!c.lastCheck) return <span className="text-fg-subtle">Not checked yet</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      {c.lastCheck.ok ? <CheckCircle2 className="size-3.5 shrink-0 text-success" aria-hidden /> : <XCircle className="size-3.5 shrink-0 text-danger" aria-hidden />}
      <span>
        <span className="sr-only">{c.lastCheck.ok ? "Passed" : "Failed"}, </span>
        <time dateTime={c.lastCheck.at} title={formatDate(c.lastCheck.at, true)}>
          {timeAgo(c.lastCheck.at)}
        </time>
      </span>
    </span>
  );
}

const regionOf = (c: MailboxConnection) =>
  c.provider === "zoho" && c.dataCenter ? zohoDataCenters[c.dataCenter].label : c.provider === "microsoft" && c.accountType ? microsoftAccountTypes[c.accountType].sub : null;

/** Hosts an authorization URL may point at. The API builds the URL; the browser still refuses anything unexpected. */
function trustedAuthorizationUrl(provider: MailboxProvider, url: string) {
  if (url.startsWith("/") && !url.startsWith("//")) return API_MODE === "demo";
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return false;
    if (provider === "gmail") return u.hostname === "accounts.google.com";
    if (provider === "microsoft") return u.hostname === "login.microsoftonline.com";
    return Object.values(zohoDataCenters).some((d) => d.accounts === u.hostname);
  } catch {
    return false;
  }
}

/* ================================================================== */
/* Connect / reconnect                                                */
/* ================================================================== */

interface ConnectTarget {
  provider: MailboxProvider;
  reconnect?: MailboxConnection;
}

function useConnect() {
  const [target, setTarget] = React.useState<ConnectTarget | null>(null);
  return { target, open: (t: ConnectTarget) => setTarget(t), close: () => setTarget(null) };
}

export function ConnectModal({
  target,
  onClose,
  zohoDataCenters: enabledDcs,
}: {
  target: ConnectTarget | null;
  onClose: () => void;
  zohoDataCenters: ZohoDataCenterId[];
}) {
  const { summary } = useOrg();
  const router = useRouter();
  const provider = target?.provider ?? "gmail";
  const reconnect = target?.reconnect;
  const who = providerInfo[provider].signInWith;
  const [accountType, setAccountType] = React.useState<MicrosoftAccountType>("work_school");
  const [dc, setDc] = React.useState<ZohoDataCenterId | "">("");
  const [dcError, setDcError] = React.useState<string>();
  const [phase, setPhase] = React.useState<"idle" | "starting" | "redirecting">("idle");
  const [url, setUrl] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<ApiError | null>(null);

  useOnChange([target], () => {
    if (!target) return;
    setPhase("idle");
    setErr(null);
    setUrl(null);
    setDcError(undefined);
    setAccountType(target.reconnect?.accountType ?? "work_school");
    setDc(target.reconnect?.dataCenter ?? "");
  });

  const start = async () => {
    setErr(null);
    setPhase("starting");
    try {
      const res = await api.integrations.startAuthorization(summary.id, provider, {
        connectionId: reconnect?.id,
        ...(provider === "microsoft" && { accountType }),
        ...(provider === "zoho" && dc && { dataCenter: dc }),
      });
      if (!trustedAuthorizationUrl(provider, res.authorizationUrl)) throw new ApiError("server", `The sign-in address returned by Mailer's server isn't a ${who} address, so Mailer didn't open it. Contact support.`);
      setUrl(res.authorizationUrl);
      setPhase("redirecting");
      if (res.authorizationUrl.startsWith("/")) router.push(res.authorizationUrl);
      else window.location.assign(res.authorizationUrl);
    } catch (e) {
      setPhase("idle");
      setErr(asApiError(e));
    }
  };

  const dcOptions = (Object.keys(zohoDataCenters) as ZohoDataCenterId[])
    .filter((k) => enabledDcs.includes(k))
    .map((k) => ({ value: k, label: `${zohoDataCenters[k].label} · ${zohoDataCenters[k].mail}` }));

  return (
    <Modal
      open={!!target}
      onOpenChange={(o) => !o && onClose()}
      busy={phase !== "idle"}
      size="lg"
      title={
        <span className="flex items-center gap-3">
          <ProviderLogo provider={provider} size={32} />
          {reconnect ? `Reconnect ${reconnect.email}` : `Connect ${providerInfo[provider].name}`}
        </span>
      }
      description={phase === "redirecting" ? undefined : `You'll sign in on ${who}'s own site and approve the permissions below. Mailer never sees your ${who} password.`}
      footer={
        phase === "redirecting" ? null : (
          <>
            <Button variant="ghost" onClick={onClose} disabled={phase !== "idle"}>
              Cancel
            </Button>
            <Button onClick={start} loading={phase === "starting"} trailingIcon={<ExternalLink />}>
              {phase === "starting" ? "Preparing secure sign-in…" : `Continue to ${who}`}
            </Button>
          </>
        )
      }
    >
      {phase === "redirecting" ? (
        <div className="flex flex-col items-center py-8 text-center" role="status">
          <Spinner size={28} label={`Redirecting to ${who}`} />
          <p className="mt-4 text-base font-semibold text-fg">Redirecting to {who}…</p>
          <p className="mt-1 max-w-sm text-sm text-fg-muted">Approve access there. {who} then sends you back to Mailer to finish connecting.</p>
          {url && !url.startsWith("/") && (
            <a href={url} className="mt-4 text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
              Nothing happening? Continue to {who}
            </a>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {err && (
            <Alert tone={err.code === "demo_unavailable" ? "warning" : "danger"} title={err.code === "limit_reached" ? "Mailbox limit reached" : err.code === "forbidden" ? "You can't connect accounts" : "Couldn't start the connection"}>
              {err.message}
            </Alert>
          )}
          {reconnect && (
            <Alert tone="info" title={`Sign in as ${reconnect.email}`}>
              Signing in with a different account won&apos;t repair this connection. To add another account, use Connect account instead.
            </Alert>
          )}

          {provider === "microsoft" && (
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-fg">Which kind of Microsoft account?</legend>
              <RadioGroup
                variant="card"
                value={accountType}
                onValueChange={(v) => setAccountType(v as MicrosoftAccountType)}
                options={(Object.keys(microsoftAccountTypes) as MicrosoftAccountType[]).map((k) => ({
                  value: k,
                  label: `${microsoftAccountTypes[k].label} (${microsoftAccountTypes[k].sub})`,
                  description: microsoftAccountTypes[k].description,
                }))}
              />
              <p className="mt-2 text-xs text-fg-subtle">This only points Microsoft&apos;s sign-in at the right kind of account. Microsoft confirms the type after you sign in.</p>
            </fieldset>
          )}

          {provider === "zoho" && (
            <Field
              label="Zoho data centre"
              error={dcError}
              hint="Zoho tells Mailer which data centre your account is in after you sign in. Choose one only if you sign in at a regional address, such as accounts.zoho.com.cn."
            >
              {(p) => (
                <Select
                  {...p}
                  value={dc || "auto"}
                  onValueChange={(v) => {
                    setDc(v === "auto" ? "" : (v as ZohoDataCenterId));
                    setDcError(undefined);
                  }}
                  options={[{ value: "auto", label: "Detect automatically (recommended)" }, ...dcOptions]}
                />
              )}
            </Field>
          )}

          <section aria-labelledby="perm-title">
            <h3 id="perm-title" className="mb-2 flex items-center gap-1.5 text-sm font-medium text-fg">
              <ShieldCheck className="size-4 text-accent" aria-hidden /> Mailer will ask {who} for
            </h3>
            <ul className="divide-y divide-line-subtle rounded-lg border border-line">
              {permissions[provider].map((p) => (
                <li key={p.scope} className="flex gap-3 p-3">
                  <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-fg">
                      {p.label} <code className="ml-1 break-all rounded-xs bg-subtle px-1 py-0.5 font-mono text-[11.5px] font-normal text-fg-muted">{p.scope}</code>
                    </p>
                    <p className="mt-0.5 text-sm text-fg-muted">{p.why}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <ul className="space-y-1.5 text-sm text-fg-muted">
            <li className="flex gap-2">
              <Lock className="mt-0.5 size-3.5 shrink-0 text-fg-subtle" aria-hidden /> Mailer can&apos;t read, search or delete your email.
            </li>
            <li className="flex gap-2">
              <KeyRound className="mt-0.5 size-3.5 shrink-0 text-fg-subtle" aria-hidden /> Access tokens are kept encrypted on Mailer&apos;s servers and never sent to your browser.
            </li>
            <li className="flex gap-2">
              <Unplug className="mt-0.5 size-3.5 shrink-0 text-fg-subtle" aria-hidden /> You can disconnect at any time.
            </li>
            {provider === "gmail" && (
              <li className="flex gap-2">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden /> On Google&apos;s screen, keep every permission ticked. If you use Google Workspace, your administrator may need to allow Mailer first.
              </li>
            )}
          </ul>
        </div>
      )}
    </Modal>
  );
}

/* ================================================================== */
/* Disconnect / check / details                                       */
/* ================================================================== */

function disconnectCopy(c: MailboxConnection) {
  const after = " Sender identities and scheduled sends that use this mailbox pause until you connect it again.";
  if (c.provider === "gmail") return `Mailer revokes its access with Google and deletes the stored tokens.${after}`;
  if (c.provider === "zoho") return `Mailer revokes its access with Zoho and deletes the stored tokens.${after}`;
  return `Mailer deletes the stored tokens. Microsoft doesn't let an app withdraw delegated access itself, so to remove Mailer from the account completely, also remove it at ${
    c.accountType === "personal" ? "account.live.com/consent/Manage" : "myapps.microsoft.com"
  }.${after}`;
}

function useConnectionActions(onChanged: () => void, onReconnect: (c: MailboxConnection) => void, onRemoved?: (id: string) => void) {
  const { summary, can } = useOrg();
  const { toast } = useToast();
  const [err, setErr] = React.useState<ApiError | null>(null);
  const [disconnecting, setDisconnecting] = React.useState<MailboxConnection | null>(null);
  const [checking, setChecking] = React.useState<string | null>(null);
  const manage = can("manage");

  const check = async (c: MailboxConnection) => {
    setErr(null);
    setChecking(c.id);
    try {
      const updated = await api.integrations.checkConnection(summary.id, c.id);
      toast({ tone: updated.status === "connected" ? "success" : "warning", title: updated.status === "connected" ? "Connection verified" : `Check finished: ${statusInfo[updated.status].label}` });
      onChanged();
    } catch (e) {
      setErr(asApiError(e));
    } finally {
      setChecking(null);
    }
  };

  const dialog = (
    <ConfirmDialog
      open={!!disconnecting}
      onOpenChange={(o) => !o && setDisconnecting(null)}
      tone="danger"
      title={`Disconnect ${disconnecting?.email ?? ""}?`}
      description={disconnecting ? disconnectCopy(disconnecting) : ""}
      confirmLabel="Disconnect"
      onConfirm={async () => {
        if (!disconnecting) return;
        try {
          await api.integrations.disconnect(summary.id, disconnecting.id);
          toast({ tone: "success", title: `${disconnecting.email} disconnected` });
          onRemoved?.(disconnecting.id);
          onChanged();
        } catch (e) {
          setErr(asApiError(e));
        }
      }}
    />
  );

  return { manage, err, setErr, checking, check, disconnect: setDisconnecting, reconnect: onReconnect, dialog };
}

type Actions = ReturnType<typeof useConnectionActions>;

function ConnectionMenu({ c, a, onDetails }: { c: MailboxConnection; a: Actions; onDetails: () => void }) {
  return (
    <DropdownMenu>
      <DropdownTrigger asChild>
        <IconButton label={`Actions for ${c.email}`} icon={<MoreHorizontal />} variant="ghost" size="sm" />
      </DropdownTrigger>
      <DropdownContent>
        <DropdownItem icon={<Inbox />} onSelect={onDetails}>
          View details
        </DropdownItem>
        <DropdownItem icon={<RefreshCw />} disabled={!a.manage || a.checking === c.id} onSelect={() => a.check(c)}>
          Check connection
        </DropdownItem>
        <DropdownItem icon={<KeyRound />} disabled={!a.manage} onSelect={() => a.reconnect(c)}>
          Reconnect
        </DropdownItem>
        <DropdownSeparator />
        <DropdownItem icon={<Unplug />} danger disabled={!a.manage} onSelect={() => a.disconnect(c)}>
          Disconnect
        </DropdownItem>
      </DropdownContent>
    </DropdownMenu>
  );
}

function PermissionList({ c }: { c: MailboxConnection }) {
  const requested = permissions[c.provider];
  const extra = c.grantedScopes.filter((s) => !requested.some((p) => p.scope === s));
  return (
    <ul className="space-y-2">
      {[...requested.map((p) => p.scope), ...extra].map((scope) => {
        const p = permissionFor(c.provider, scope);
        const granted = p.parameter || c.grantedScopes.includes(scope);
        return (
          <li key={scope} className="flex gap-2.5">
            {granted ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden /> : <XCircle className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />}
            <div className="min-w-0">
              <p className="text-sm text-fg">
                <span className="sr-only">{granted ? "Granted: " : "Not granted: "}</span>
                {p.label} <code className="ml-1 rounded-xs bg-subtle px-1 py-0.5 font-mono text-[11.5px] text-fg-muted">{p.short}</code>
              </p>
              <p className="text-xs text-fg-subtle">{p.why}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function StatusExplainer({ c, a }: { c: MailboxConnection; a: Actions }) {
  if (!needsAction(c.status) && missingPermissions(c).length === 0) return null;
  const info = statusInfo[c.status];
  const missing = missingPermissions(c);
  return (
    <Alert
      tone={info.tone === "danger" ? "danger" : "warning"}
      title={missing.length && c.status === "connected" ? "A required permission is missing" : `${info.label}: sends from this mailbox are paused`}
      actions={
        a.manage ? (
          <Button size="sm" variant="secondary" leadingIcon={<KeyRound />} onClick={() => a.reconnect(c)}>
            Reconnect
          </Button>
        ) : undefined
      }
    >
      <p>{c.statusReason ?? info.explain}</p>
      {missing.length > 0 && <p className="mt-1">Not granted: {missing.map((m) => m.short).join(", ")}.</p>}
      {info.recovery && <p className="mt-1 font-medium">{info.recovery}</p>}
    </Alert>
  );
}

function ConnectionFacts({ c }: { c: MailboxConnection }) {
  const items: [React.ReactNode, React.ReactNode][] = [
    ["Account", c.displayName ? `${c.displayName} · ${c.email}` : c.email],
    ["Sends from", <span key="s" className="font-mono text-[13px]">{c.sendingIdentity}</span>],
  ];
  if (c.provider === "gmail") items.push(["Account type", c.workspace ? "Google Workspace" : "Personal Google account"]);
  if (c.provider === "microsoft" && c.accountType) items.push(["Account type", `${microsoftAccountTypes[c.accountType].label} (${microsoftAccountTypes[c.accountType].sub})`]);
  if (c.provider === "zoho") {
    items.push(["Data centre", c.dataCenter ? `${zohoDataCenters[c.dataCenter].label} · ${zohoDataCenters[c.dataCenter].accounts}` : "—"]);
    items.push(["Zoho Mail account ID", c.zohoAccountId ? <span key="z" className="font-mono text-[13px]">{c.zohoAccountId}</span> : "Not retrieved"]);
  }
  items.push(
    ["Connected", `${formatDate(c.connectedAt)} by ${c.connectedBy.name}`],
    [
      "Last connection check",
      <span key="lc" className="flex flex-col">
        <CheckResult c={c} />
        {c.lastCheck?.message && <span className="text-xs text-fg-subtle">{c.lastCheck.message}</span>}
      </span>,
    ],
    ["Last successful check", c.lastSuccessfulCheckAt ? <time dateTime={c.lastSuccessfulCheckAt}>{formatDate(c.lastSuccessfulCheckAt, true)}</time> : "Never"],
    ["Last send", c.lastSentAt ? timeAgo(c.lastSentAt) : "No sends yet"],
    ["Sent today", fmt(c.sentToday)],
  );
  return <Facts items={items} />;
}

function ConnectionDrawer({ c, onClose, a }: { c: MailboxConnection | null; onClose: () => void; a: Actions }) {
  return (
    <Drawer
      open={!!c}
      onOpenChange={(o) => !o && onClose()}
      width={520}
      title={c?.email ?? ""}
      description={c ? providerInfo[c.provider].name : undefined}
      footer={
        c && (
          <div className="flex w-full flex-wrap justify-between gap-2">
            <Button variant="ghost" leadingIcon={<Unplug />} disabled={!a.manage} onClick={() => (onClose(), a.disconnect(c))}>
              Disconnect
            </Button>
            <div className="flex gap-2">
              <Button variant="secondary" leadingIcon={<RefreshCw />} disabled={!a.manage} loading={a.checking === c.id} onClick={() => a.check(c)}>
                Check connection
              </Button>
              <Button leadingIcon={<KeyRound />} disabled={!a.manage} onClick={() => (onClose(), a.reconnect(c))}>
                Reconnect
              </Button>
            </div>
          </div>
        )
      }
    >
      {c && (
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <ProviderLogo provider={c.provider} size={40} />
            <IntegrationStatusBadge status={c.status} />
          </div>
          <Notice error={a.err} onClose={() => a.setErr(null)} />
          <StatusExplainer c={c} a={a} />
          <ConnectionFacts c={c} />
          <section>
            <h3 className="mb-2 text-sm font-semibold text-fg">Permissions granted</h3>
            <PermissionList c={c} />
          </section>
          <p className="flex items-start gap-2 rounded-md bg-subtle p-3 text-xs text-fg-muted">
            <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            Tokens for this connection are stored encrypted by Mailer&apos;s server. They are never shown here or sent to your browser.
          </p>
          {!a.manage && <p className="text-sm text-fg-subtle">Only Owners and Admins can check, reconnect or disconnect accounts.</p>}
        </div>
      )}
    </Drawer>
  );
}

/* ================================================================== */
/* Unified connected-account table                                    */
/* ================================================================== */

type Row = { kind: "connection"; c: MailboxConnection } | { kind: "pending"; a: AuthorizationAttempt };

function ConnectionsTable({
  ov,
  provider,
  a,
  onDetails,
  onCancelPending,
  onConnect,
}: {
  ov: IntegrationsOverview;
  provider?: MailboxProvider;
  a: Actions;
  onDetails: (c: MailboxConnection) => void;
  onCancelPending: (x: AuthorizationAttempt) => void;
  onConnect: () => void;
}) {
  const [q, setQ] = React.useState("");
  const [prov, setProv] = React.useState<string>("all");
  const [status, setStatus] = React.useState<string>("all");
  const rows: Row[] = [
    ...ov.pending.filter((x) => !provider || x.provider === provider).map((x) => ({ kind: "pending" as const, a: x })),
    ...ov.connections.filter((c) => !provider || c.provider === provider).map((c) => ({ kind: "connection" as const, c })),
  ];
  const shown = rows.filter((r) => {
    const p = r.kind === "pending" ? r.a.provider : r.c.provider;
    const st: IntegrationStatus = r.kind === "pending" ? "connecting" : r.c.status;
    const text = r.kind === "pending" ? r.a.expectedEmail ?? "" : `${r.c.email} ${r.c.sendingIdentity} ${r.c.displayName ?? ""}`;
    return (prov === "all" || p === prov) && (status === "all" || (status === "attention" ? needsAction(st) : st === status)) && text.toLowerCase().includes(q.trim().toLowerCase());
  });
  const filtered = q || prov !== "all" || status !== "all";

  const columns: Column<Row>[] = [
    {
      id: "provider",
      hideBelow: "sm",
      header: "Provider",
      sortValue: (r) => (r.kind === "pending" ? r.a.provider : r.c.provider),
      cell: (r) => {
        const p = r.kind === "pending" ? r.a.provider : r.c.provider;
        return (
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <ProviderLogo provider={p} size={24} />
            <span className="text-sm text-fg">{providerInfo[p].short}</span>
          </span>
        );
      },
    },
    {
      id: "account",
      header: "Account",
      sortValue: (r) => (r.kind === "pending" ? "" : r.c.email),
      cell: (r) =>
        r.kind === "pending" ? (
          <span className="text-sm text-fg-muted">{r.a.expectedEmail ?? `Waiting for ${providerInfo[r.a.provider].signInWith} sign-in`}</span>
        ) : (
          <span className="flex min-w-0 flex-col">
            <button type="button" onClick={() => onDetails(r.c)} className="truncate text-left text-sm font-medium text-fg hover:text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
              {r.c.email}
            </button>
            {r.c.sendingIdentity !== r.c.email && <span className="truncate text-xs text-fg-subtle">Sends as {r.c.sendingIdentity}</span>}
            <span className="truncate text-xs text-fg-subtle sm:hidden">{providerInfo[r.c.provider].short}</span>
          </span>
        ),
    },
    {
      id: "status",
      header: "Status",
      sortValue: (r) => (r.kind === "pending" ? "connecting" : r.c.status),
      cell: (r) => <IntegrationStatusBadge status={r.kind === "pending" ? "connecting" : r.c.status} label={r.kind === "pending" && r.a.status === "needs_selection" ? "Choose address" : undefined} />,
    },
    {
      id: "perms",
      header: "Permissions",
      hideBelow: "md",
      cell: (r) => {
        if (r.kind === "pending") return <span className="text-fg-subtle">—</span>;
        const missing = missingPermissions(r.c);
        return (
          <Tooltip content={r.c.grantedScopes.map((s) => permissionFor(r.c.provider, s).short).join(", ") || "None"}>
            {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- tooltip trigger: focusable so keyboard users can open the tooltip */}
            <span tabIndex={0} className="inline-flex outline-none focus-visible:shadow-[var(--ring-focus)]">
              {missing.length ? (
                <Badge tone="danger" size="sm">{missing.length} missing</Badge>
              ) : (
                <Badge tone="neutral" size="sm" icon={<ShieldCheck />}>
                  {r.c.provider === "gmail" ? "Send only" : r.c.provider === "microsoft" ? "Mail.Send" : "Send + account ID"}
                </Badge>
              )}
            </span>
          </Tooltip>
        );
      },
    },
    {
      id: "region",
      header: "Region / data centre",
      hideBelow: "lg",
      cell: (r) => <span className="text-sm text-fg-muted">{r.kind === "pending" ? (r.a.dataCenter ? zohoDataCenters[r.a.dataCenter].label : "—") : r.c.provider === "zoho" && r.c.dataCenter ? zohoDataCenters[r.c.dataCenter].label : "—"}</span>,
    },
    {
      id: "connected",
      header: "Connected",
      hideBelow: "lg",
      sortValue: (r) => (r.kind === "pending" ? r.a.createdAt : r.c.connectedAt),
      cell: (r) => <span className="whitespace-nowrap text-sm text-fg-muted">{r.kind === "pending" ? `Started ${timeAgo(r.a.createdAt)}` : formatDate(r.c.connectedAt)}</span>,
    },
    {
      id: "check",
      header: "Last check",
      hideBelow: "sm",
      sortValue: (r) => (r.kind === "pending" ? "" : r.c.lastCheck?.at ?? ""),
      cell: (r) => <span className="whitespace-nowrap text-sm text-fg-muted">{r.kind === "pending" ? "—" : <CheckResult c={r.c} />}</span>,
    },
    {
      id: "actions",
      header: <span className="sr-only">Actions</span>,
      align: "right",
      cell: (r) =>
        r.kind === "pending" ? (
          <Button size="sm" variant="ghost" disabled={!a.manage} onClick={() => onCancelPending(r.a)}>
            Cancel
          </Button>
        ) : (
          <span className="inline-flex items-center gap-1">
            {needsAction(r.c.status) && a.manage && (
              <Button size="sm" variant="secondary" onClick={() => a.reconnect(r.c)} className="hidden sm:inline-flex">
                Reconnect
              </Button>
            )}
            <ConnectionMenu c={r.c} a={a} onDetails={() => onDetails(r.c)} />
          </span>
        ),
    },
  ];

  return (
    <Card padding="none">
      <div className="flex flex-wrap items-center gap-2 border-b border-line-subtle p-3">
        <SearchInput value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} placeholder="Search accounts" aria-label="Search connected accounts" className="w-full sm:w-64" />
        {!provider && (
          <Select
            aria-label="Filter by provider"
            value={prov}
            onValueChange={setProv}
            className="w-[calc(50%-0.25rem)] sm:w-44"
            options={[{ value: "all", label: "All providers" }, ...(["gmail", "microsoft", "zoho"] as const).map((p) => ({ value: p, label: providerInfo[p].short }))]}
          />
        )}
        <Select
          aria-label="Filter by status"
          value={status}
          onValueChange={setStatus}
          className={cn(provider ? "w-full sm:w-52" : "w-[calc(50%-0.25rem)] sm:w-52")}
          options={[
            { value: "all", label: "All statuses" },
            { value: "attention", label: "Needs attention" },
            ...(["connecting", "connected", "needs_reauth", "expired", "revoked", "error"] as const).map((s) => ({ value: s, label: statusInfo[s].label })),
          ]}
        />
        <span className="ml-auto text-xs text-fg-subtle" aria-live="polite">
          {shown.length} of {rows.length}
        </span>
      </div>
      <DataTable
        columns={columns}
        rows={shown}
        rowId={(r) => (r.kind === "pending" ? r.a.id : r.c.id)}
        onRowClick={(r) => r.kind === "connection" && onDetails(r.c)}
        caption="Connected accounts"
        empty={
          filtered ? (
            <EmptyState compact title="No accounts match" description="Change the search or filters." action={<Button size="sm" variant="secondary" onClick={() => (setQ(""), setProv("all"), setStatus("all"))}>Clear filters</Button>} />
          ) : (
            <EmptyState
              compact
              icon={<Inbox />}
              title={provider ? `No ${providerInfo[provider].short} account connected` : "No mailboxes connected"}
              description="Connect a mailbox to send one-to-one and small outreach from it."
              action={
                <Button size="sm" leadingIcon={<Plug />} disabled={!a.manage} onClick={onConnect}>
                  Connect account
                </Button>
              }
            />
          )
        }
      />
    </Card>
  );
}

/* ================================================================== */
/* Integrations overview                                              */
/* ================================================================== */

function ProviderCardView({
  provider,
  ov,
  base,
  manage,
  onConnect,
}: {
  provider: ProviderKey;
  ov: IntegrationsOverview;
  base: string;
  manage: boolean;
  onConnect: (p: MailboxProvider) => void;
}) {
  const info = providerInfo[provider];
  const href = `${base}/integrations/${provider}`;
  let status: IntegrationStatus;
  let countLabel: string;
  let attention = 0;
  let lastOk: string | undefined;
  if (provider === "ses") {
    status = ov.ses.status;
    countLabel = `${ov.ses.verifiedDomains} verified domain${ov.ses.verifiedDomains === 1 ? "" : "s"}${ov.ses.pendingDomains ? ` · ${ov.ses.pendingDomains} pending` : ""}`;
    lastOk = ov.ses.lastSuccessfulCheckAt;
  } else {
    const s = summarizeProvider(provider, ov.connections, ov.pending);
    status = s.status;
    attention = s.attention;
    lastOk = s.lastSuccessfulCheckAt;
    countLabel = `${s.count} connected account${s.count === 1 ? "" : "s"}`;
  }
  return (
    <Card padding="none" className={cn("flex flex-col", (status === "error" || status === "revoked") && "border-danger-border")}>
      <div className="flex flex-1 flex-col gap-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <ProviderLogo provider={provider} size={44} />
          <IntegrationStatusBadge status={status} label={provider === "ses" && status === "not_connected" ? "No verified domain" : undefined} />
        </div>
        <div>
          <h3 className="text-base font-semibold text-fg">
            <Link href={href} className="hover:text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
              {info.name}
            </Link>
          </h3>
          <p className="mt-1 text-sm text-fg-muted">{info.description}</p>
        </div>
        <dl className="mt-auto grid grid-cols-2 gap-3 border-t border-line-subtle pt-4 text-sm">
          <div>
            <dt className="text-xs text-fg-subtle">{provider === "ses" ? "Domains" : "Accounts"}</dt>
            <dd className="mt-0.5 font-medium text-fg">{countLabel}</dd>
          </div>
          <div>
            <dt className="text-xs text-fg-subtle">Last successful check</dt>
            <dd className="mt-0.5 font-medium text-fg">{lastOk ? <time dateTime={lastOk} title={formatDate(lastOk, true)}>{timeAgo(lastOk)}</time> : "—"}</dd>
          </div>
        </dl>
        {attention > 0 && (
          <p className="flex items-center gap-1.5 text-sm text-warning-fg">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            {attention} account{attention > 1 ? "s need" : " needs"} attention
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-line-subtle px-5 py-3">
        {provider === "ses" ? (
          <>
            <LinkButton href={status === "connected" ? href : `${base}/domains`} size="sm" variant={status === "connected" ? "secondary" : "primary"}>{status === "connected" ? "View setup" : "Add a domain"}</LinkButton>
            <LinkButton href={status === "connected" ? `${base}/domains` : href} size="sm" variant="ghost">{status === "connected" ? "Domains" : "How it works"}</LinkButton>
          </>
        ) : (
          <>
            {status === "not_connected" ? (
              <Button size="sm" leadingIcon={<Plug />} disabled={!manage} onClick={() => onConnect(provider)}>
                Connect
              </Button>
            ) : (
              <LinkButton href={href} size="sm" variant={attention ? "primary" : "secondary"}>{attention ? "Review accounts" : status === "connecting" ? "View progress" : "Manage"}</LinkButton>
            )}
            {status !== "not_connected" ? (
              <Button size="sm" variant="ghost" leadingIcon={<Plus />} disabled={!manage} onClick={() => onConnect(provider)}>
                Add account
              </Button>
            ) : (
              <LinkButton href={href} size="sm" variant="ghost">Details</LinkButton>
            )}
          </>
        )}
      </div>
    </Card>
  );
}

function usePendingCancel(onDone: () => void, setErr: (e: ApiError | null) => void) {
  const { summary } = useOrg();
  return async (x: AuthorizationAttempt) => {
    try {
      await api.integrations.cancelAuthorization(summary.id, x.id);
      onDone();
    } catch (e) {
      setErr(asApiError(e));
    }
  };
}

export function IntegrationsPage() {
  const { summary } = useOrg();
  const base = `/app/${summary.slug}`;
  const r = useLoad(() => api.integrations.overview(summary.id), [summary.id]);
  const connect = useConnect();
  const [details, setDetails] = React.useState<MailboxConnection | null>(null);
  const actions = useConnectionActions(r.reload, (c) => connect.open({ provider: c.provider, reconnect: c }), (id) => setDetails((d) => (d?.id === id ? null : d)));
  const cancel = usePendingCancel(r.reload, actions.setErr);

  return (
    <>
      <PageTitle
        title="Integrations"
        description="Send through Amazon SES from verified domains, or from connected Gmail, Microsoft and Zoho mailboxes."
        badge={<DemoDataBadge />}
      />
      <Notice error={actions.err} onClose={() => actions.setErr(null)} />
      <Loader
        r={r}
        skeleton={
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-64" />
            ))}
          </div>
        }
      >
        {(ov) => {
          const attention = ov.connections.filter((c) => needsAction(c.status));
          return (
            <div className="space-y-10">
              {attention.length > 0 && (
                <Alert tone="warning" title={`${attention.length} connected account${attention.length > 1 ? "s need" : " needs"} attention`}>
                  Sends from {attention.length > 1 ? "these mailboxes" : "this mailbox"} are paused: {attention.map((c) => `${c.email} (${statusInfo[c.status].label.toLowerCase()})`).join(", ")}.
                </Alert>
              )}
              <section aria-labelledby="providers-h">
                <h2 id="providers-h" className="sr-only">
                  Providers
                </h2>
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  {allProviders.map((p) => (
                    <ProviderCardView key={p} provider={p} ov={ov} base={base} manage={actions.manage} onConnect={(x) => connect.open({ provider: x })} />
                  ))}
                </div>
                <div className="mt-4 grid gap-3 text-sm text-fg-muted md:grid-cols-2">
                  <p className="flex gap-2">
                    <Globe className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                    <span>
                      <span className="font-medium text-fg">Verified domain (Amazon SES):</span> campaigns and transactional email. You prove ownership with DNS records in{" "}
                      <Link href={`${base}/domains`} className="text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
                        Sending domains
                      </Link>
                      .
                    </span>
                  </p>
                  <p className="flex gap-2">
                    <Inbox className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                    <span>
                      <span className="font-medium text-fg">Connected mailbox:</span> one-to-one and small outreach. The provider&apos;s own sending limits and policies apply.
                    </span>
                  </p>
                </div>
              </section>

              <section aria-labelledby="accounts-h">
                <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h2 id="accounts-h" className="text-base font-semibold text-fg">
                      Connected accounts
                    </h2>
                    <p className="text-sm text-fg-muted">
                      Every Gmail, Microsoft and Zoho mailbox connected to {summary.name}
                      {ov.limits.maxMailboxConnections !== null && ` · ${ov.connections.length} of ${ov.limits.maxMailboxConnections} allowed on your plan`}.
                    </p>
                  </div>
                  {!actions.manage && <p className="text-sm text-fg-subtle">Only Owners and Admins can connect, reconnect or disconnect accounts.</p>}
                </div>
                <ConnectionsTable ov={ov} a={actions} onDetails={setDetails} onCancelPending={cancel} onConnect={() => connect.open({ provider: "gmail" })} />
              </section>
              <ConnectModal target={connect.target} onClose={connect.close} zohoDataCenters={ov.config.zohoDataCenters} />
            </div>
          );
        }}
      </Loader>
      <ConnectionDrawer c={details} onClose={() => setDetails(null)} a={actions} />
      {actions.dialog}
    </>
  );
}

/* ================================================================== */
/* Provider pages                                                     */
/* ================================================================== */

export function IntegrationDetailPage() {
  const provider = useDetailId();
  if (provider === "ses") return <SesPage />;
  if (isMailboxProvider(provider)) return <MailboxProviderPage provider={provider} />;
  return <UnknownIntegration />;
}

function UnknownIntegration() {
  const { summary } = useOrg();
  return (
    <>
      <BackLink href={`/app/${summary.slug}/integrations`} label="Integrations" />
      <Card padding="none">
        <ErrorState title="Unknown integration" description="Choose Amazon SES, Gmail, Microsoft Outlook or Zoho Mail from the Integrations page." />
      </Card>
    </>
  );
}

function ProviderHeader({ provider, status, actions, statusLabel }: { provider: ProviderKey; status?: IntegrationStatus; actions?: React.ReactNode; statusLabel?: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-start gap-4">
      <ProviderLogo provider={provider} size={48} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-fg">{providerInfo[provider].manageTitle}</h1>
          {status && <IntegrationStatusBadge status={status} label={statusLabel} />}
          <DemoDataBadge />
        </div>
        <p className="mt-1 max-w-2xl text-base text-fg-muted">{providerInfo[provider].description}</p>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

function ConnectionCard({ c, a, highlight, onDetails }: { c: MailboxConnection; a: Actions; highlight?: boolean; onDetails: () => void }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (highlight) ref.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [highlight]);
  const region = regionOf(c);
  return (
    <div
      ref={ref}
      id={`connection-${c.id}`}
      className={cn(
        "overflow-hidden rounded-lg border bg-surface shadow-xs",
        needsAction(c.status) ? (statusInfo[c.status].tone === "danger" ? "border-danger-border" : "border-warning-border") : "border-line",
        highlight && "ring-2 ring-accent",
      )}
    >
      <div className="flex flex-wrap items-start gap-4 p-5">
        <ProviderLogo provider={c.provider} size={40} />
        <div className="min-w-0 flex-1 basis-56">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-base font-semibold text-fg">{c.email}</h3>
            <IntegrationStatusBadge status={c.status} />
          </div>
          <p className="mt-0.5 text-sm text-fg-muted">
            {c.sendingIdentity !== c.email ? `Sends as ${c.sendingIdentity} · ` : ""}
            {region ? `${region} · ` : ""}Connected {formatDate(c.connectedAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {needsAction(c.status) ? (
            <Button size="sm" leadingIcon={<KeyRound />} disabled={!a.manage} onClick={() => a.reconnect(c)}>
              Reconnect
            </Button>
          ) : (
            <Button size="sm" variant="secondary" leadingIcon={<RefreshCw />} disabled={!a.manage} loading={a.checking === c.id} onClick={() => a.check(c)}>
              Check connection
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={onDetails}>
            Details
          </Button>
          <ConnectionMenu c={c} a={a} onDetails={onDetails} />
        </div>
      </div>
      {(needsAction(c.status) || missingPermissions(c).length > 0) && (
        <div className="px-5 pb-4">
          <StatusExplainer c={c} a={a} />
        </div>
      )}
      <div className="grid gap-px border-t border-line-subtle bg-line-subtle sm:grid-cols-3">
        <div className="bg-surface p-4">
          <p className="text-xs font-medium text-fg-subtle">Last connection check</p>
          <p className="mt-1 text-sm text-fg">
            <CheckResult c={c} />
          </p>
          {c.lastCheck?.message && <p className="mt-0.5 truncate text-xs text-fg-subtle" title={c.lastCheck.message}>{c.lastCheck.message}</p>}
        </div>
        <div className="bg-surface p-4">
          <p className="text-xs font-medium text-fg-subtle">Permissions</p>
          <p className="mt-1 flex flex-wrap gap-1">
            {c.grantedScopes.map((s) => (
              <code key={s} className="rounded-xs bg-subtle px-1 py-0.5 font-mono text-[11.5px] text-fg-muted">
                {permissionFor(c.provider, s).short}
              </code>
            ))}
          </p>
        </div>
        <div className="bg-surface p-4">
          <p className="text-xs font-medium text-fg-subtle">{c.provider === "zoho" ? "Zoho Mail account ID" : "Sent today"}</p>
          <p className="mt-1 font-mono text-sm text-fg">{c.provider === "zoho" ? c.zohoAccountId ?? "Not retrieved" : fmt(c.sentToday)}</p>
        </div>
      </div>
    </div>
  );
}

function AboutProvider({ provider, ov }: { provider: MailboxProvider; ov: IntegrationsOverview }) {
  const who = providerInfo[provider].signInWith;
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Permissions Mailer requests" description="Only what sending needs." />
        <ul className="mt-4 space-y-3">
          {permissions[provider].map((p) => (
            <li key={p.scope}>
              <p className="text-sm font-medium text-fg">{p.label}</p>
              <code className="break-all font-mono text-[11.5px] text-fg-muted">{p.scope}</code>
              <p className="mt-0.5 text-xs text-fg-subtle">{p.why}</p>
            </li>
          ))}
        </ul>
        {provider === "gmail" && <p className="mt-4 text-xs text-fg-subtle">Mailer asks for no other Gmail permissions, because sending is the only Gmail feature it supports.</p>}
      </Card>
      {provider === "microsoft" && (
        <Card>
          <CardHeader title="Supported account types" />
          <ul className="mt-3 space-y-3">
            {(Object.keys(microsoftAccountTypes) as MicrosoftAccountType[]).map((k) => (
              <li key={k}>
                <p className="text-sm font-medium text-fg">
                  {microsoftAccountTypes[k].label} <span className="font-normal text-fg-subtle">· {microsoftAccountTypes[k].sub}</span>
                </p>
                <p className="text-xs text-fg-subtle">{microsoftAccountTypes[k].description}</p>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {provider === "zoho" && (
        <Card>
          <CardHeader title="Data centres" description="Zoho keeps each account in one data centre. Mailer signs in and sends through the one your account is in." />
          <ul className="mt-3 divide-y divide-line-subtle text-sm">
            {(Object.keys(zohoDataCenters) as ZohoDataCenterId[]).map((k) => {
              const on = ov.config.zohoDataCenters.includes(k);
              return (
                <li key={k} className="flex items-center justify-between gap-2 py-1.5">
                  <span className={on ? "text-fg" : "text-fg-subtle"}>{zohoDataCenters[k].label}</span>
                  <span className="font-mono text-[11.5px] text-fg-subtle">{on ? zohoDataCenters[k].mail : "Not available"}</span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <Card>
        <CardHeader title="Sending through this mailbox" />
        <ul className="mt-3 space-y-2 text-sm text-fg-muted">
          <li>{who}&apos;s own sending limits and policies apply. Mailer doesn&apos;t raise them.</li>
          <li>Messages go out from the mailbox and appear in its Sent folder.</li>
          <li>
            You can connect more than one account
            {ov.limits.maxMailboxConnections !== null ? ` (up to ${ov.limits.maxMailboxConnections} on your plan)` : ""}.
          </li>
          <li>For bulk campaigns, use a verified domain with Amazon SES.</li>
        </ul>
      </Card>
    </div>
  );
}

function MailboxProviderPage({ provider }: { provider: MailboxProvider }) {
  const { summary } = useOrg();
  const base = `/app/${summary.slug}`;
  const params = useSearchParams();
  const highlight = params.get("connection");
  const r = useLoad(() => api.integrations.overview(summary.id), [summary.id]);
  const connect = useConnect();
  const [details, setDetails] = React.useState<MailboxConnection | null>(null);
  const actions = useConnectionActions(r.reload, (c) => connect.open({ provider: c.provider, reconnect: c }), (id) => setDetails((d) => (d?.id === id ? null : d)));
  const cancel = usePendingCancel(r.reload, actions.setErr);
  const sum = r.data ? summarizeProvider(provider, r.data.connections, r.data.pending) : null;
  const who = providerInfo[provider].signInWith;

  return (
    <>
      <BackLink href={`${base}/integrations`} label="Integrations" />
      <ProviderHeader
        provider={provider}
        status={sum?.status}
        actions={
          <Button leadingIcon={<Plug />} disabled={!actions.manage || !r.data} onClick={() => connect.open({ provider })}>
            {sum && sum.count > 0 ? "Connect another account" : "Connect account"}
          </Button>
        }
      />
      <Notice error={actions.err} onClose={() => actions.setErr(null)} />
      <Loader r={r} skeleton={<Skeleton className="h-72 w-full" />}>
        {(ov) => {
          const mine = ov.connections.filter((c) => c.provider === provider);
          const pending = ov.pending.filter((x) => x.provider === provider);
          return (
            <div className="grid gap-6 lg:grid-cols-3">
              <div className="min-w-0 space-y-4 lg:col-span-2">
                {pending.map((x) => (
                  <Alert
                    key={x.id}
                    tone="info"
                    title={x.status === "needs_selection" ? "Choose a sending address to finish connecting" : `Connecting${x.expectedEmail ? ` ${x.expectedEmail}` : ""}…`}
                    actions={
                      <>
                        <LinkButton href={`${base}/integrations/${provider}/callback?authorization=${x.id}`} size="sm" variant="secondary">{x.status === "awaiting_user" ? "Status" : "Continue"}</LinkButton>
                        <Button size="sm" variant="ghost" disabled={!actions.manage} onClick={() => cancel(x)}>
                          Cancel
                        </Button>
                      </>
                    }
                  >
                    {x.status === "awaiting_user"
                      ? `Started ${timeAgo(x.createdAt)}. Waiting for sign-in at ${who}; the attempt expires at ${formatDate(x.expiresAt, true).split(", ").at(-1)}.`
                      : "Mailer is confirming the connection."}
                  </Alert>
                ))}
                <h2 className="text-base font-semibold text-fg">Connected accounts</h2>
                {mine.length === 0 ? (
                  <Card padding="none">
                    <EmptyState
                      icon={<Plug />}
                      title={`No ${providerInfo[provider].short} account connected`}
                      description={`Connect a mailbox to send from it. You'll approve send-only access on ${who}'s site; Mailer never asks to read your inbox.`}
                      action={
                        <Button leadingIcon={<Plug />} disabled={!actions.manage} onClick={() => connect.open({ provider })}>
                          Connect {providerInfo[provider].short}
                        </Button>
                      }
                    />
                  </Card>
                ) : (
                  mine.map((c) => <ConnectionCard key={c.id} c={c} a={actions} highlight={highlight === c.id} onDetails={() => setDetails(c)} />)
                )}
                {!actions.manage && <p className="text-sm text-fg-subtle">Only Owners and Admins can connect, reconnect or disconnect accounts.</p>}
              </div>
              <AboutProvider provider={provider} ov={ov} />
              <ConnectModal target={connect.target} onClose={connect.close} zohoDataCenters={ov.config.zohoDataCenters} />
            </div>
          );
        }}
      </Loader>
      <ConnectionDrawer c={details} onClose={() => setDetails(null)} a={actions} />
      {actions.dialog}
    </>
  );
}

/* ================================================================== */
/* Amazon SES                                                         */
/* ================================================================== */

const enforcement = {
  HEALTHY: { label: "Healthy", tone: "success" as const, text: "Amazon SES has no sending restrictions on the account." },
  PROBATION: { label: "Under review", tone: "warning" as const, text: "Amazon SES is reviewing the account's bounce or complaint rates. Sending continues." },
  SHUTDOWN: { label: "Sending paused by AWS", tone: "danger" as const, text: "Amazon SES has paused sending for the account. Mailer support is working with AWS." },
};

function YesNo({ ok, yes, no }: { ok: boolean; yes: string; no: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {ok ? <CheckCircle2 className="size-4 text-success" aria-hidden /> : <XCircle className="size-4 text-danger" aria-hidden />}
      {ok ? yes : no}
    </span>
  );
}

const identityBadge = {
  verified: <Badge tone="success" dot>Verified</Badge>,
  pending: <Badge tone="warning" dot>Pending DNS</Badge>,
  failed: <Badge tone="danger" dot>Failed</Badge>,
  temporary_failure: <Badge tone="warning" dot>Temporary failure</Badge>,
};
const recordState = (s: "success" | "pending" | "failed" | "not_configured") =>
  s === "success" ? <span className="text-success-fg">Passing</span> : s === "pending" ? <span className="text-warning-fg">Pending</span> : s === "failed" ? <span className="text-danger-fg">Failing</span> : <span className="text-fg-subtle">Not set up</span>;

function SesPage() {
  const { summary, can } = useOrg();
  const base = `/app/${summary.slug}`;
  const r = useLoad(() => api.integrations.ses(summary.id), [summary.id]);
  const [checking, setChecking] = React.useState(false);
  const [err, setErr] = React.useState<ApiError | null>(null);
  const { toast } = useToast();
  const [fresh, setFresh] = React.useState<SesStatus | null>(null);
  const s = fresh ?? r.data;

  const runCheck = async () => {
    setErr(null);
    setChecking(true);
    try {
      setFresh(await api.integrations.checkSes(summary.id));
      toast({ tone: "success", title: "Amazon SES status refreshed" });
    } catch (e) {
      setErr(asApiError(e));
    } finally {
      setChecking(false);
    }
  };

  return (
    <>
      <BackLink href={`${base}/integrations`} label="Integrations" />
      <ProviderHeader
        provider="ses"
        status={s?.status}
        statusLabel={s?.status === "not_connected" ? "No verified domain" : undefined}
        actions={
          <>
            <Button variant="secondary" leadingIcon={<RefreshCw />} loading={checking} disabled={!can("manage") || !s} onClick={runCheck}>
              Run check
            </Button>
            <LinkButton href={`${base}/domains`} leadingIcon={<Globe />}>
              Manage domains
            </LinkButton>
          </>
        }
      />
      <Notice error={err} onClose={() => setErr(null)} />
      <Loader r={{ ...r, data: s ?? null }} skeleton={<Skeleton className="h-96 w-full" />}>
        {(s) => {
          const enf = enforcement[s.account.enforcementStatus];
          const verified = s.identities.filter((i) => i.status === "verified").length;
          return (
            <div className="space-y-6">
              {s.status !== "connected" && (
                <Alert
                  tone={s.status === "error" ? "danger" : "info"}
                  title={s.status === "error" ? "Amazon SES needs attention" : "Verify a domain to start sending through Amazon SES"}
                  actions={
                    <LinkButton href={`${base}/domains`} size="sm" variant="secondary">Add a domain</LinkButton>
                  }
                >
                  {s.statusReason ?? "Domain verification happens in Sending domains."}
                </Alert>
              )}

              <div className="grid gap-4 lg:grid-cols-3">
                <Card>
                  <CardHeader title="Infrastructure" description="Mailer operates the AWS account. You never share AWS credentials." />
                  <Facts
                    className="mt-4 sm:grid-cols-1"
                    items={[
                      ["AWS account", <span key="a" className="inline-flex flex-wrap items-center gap-2">Managed by Mailer <Badge tone={s.infrastructure.status === "operational" ? "success" : s.infrastructure.status === "degraded" ? "warning" : "danger"} dot>{s.infrastructure.status === "operational" ? "Operational" : s.infrastructure.status === "degraded" ? "Degraded" : "Unavailable"}</Badge></span>],
                      ["SES region", <span key="r">{s.infrastructure.regionName} <code className="ml-1 font-mono text-[12px] text-fg-muted">{s.infrastructure.region}</code></span>],
                      [
                        "Last connection check",
                        s.infrastructure.lastCheck ? (
                          <span key="c">
                            <YesNo ok={s.infrastructure.lastCheck.ok} yes={timeAgo(s.infrastructure.lastCheck.at)} no={`Failed ${timeAgo(s.infrastructure.lastCheck.at)}`} />
                            {s.infrastructure.lastCheck.message && <span className="block text-xs text-fg-subtle">{s.infrastructure.lastCheck.message}</span>}
                          </span>
                        ) : (
                          "Not checked yet"
                        ),
                      ],
                    ]}
                  />
                  <p className="mt-4 text-xs text-fg-subtle">The region is set by Mailer for all organizations. It isn&apos;t configurable per organization.</p>
                </Card>

                <Card>
                  <CardHeader title="Sending account" />
                  <Facts
                    className="mt-4 sm:grid-cols-1"
                    items={[
                      ["Sending", <YesNo key="s" ok={s.account.sendingEnabled} yes="Enabled" no="Disabled" />],
                      ["Production access", <YesNo key="p" ok={s.account.productionAccess} yes="Granted: can send to any recipient" no="Sandbox: verified recipients only" />],
                      [
                        "Account health",
                        <span key="h" className="flex flex-col gap-1">
                          <Badge tone={enf.tone} dot>
                            {enf.label}
                          </Badge>
                          <span className="text-xs text-fg-subtle">{enf.text}</span>
                        </span>,
                      ],
                    ]}
                  />
                </Card>

                <Card>
                  <CardHeader title="Quota and daily limit" />
                  <div className="mt-4 space-y-5">
                    {s.quota.orgDailyLimit !== null ? (
                      <QuotaMeter label={`${summary.name} today`} used={s.quota.orgSentToday} limit={s.quota.orgDailyLimit} period="Daily limit from your account review" compact />
                    ) : (
                      <div>
                        <p className="text-sm font-medium text-fg-muted">{summary.name} today</p>
                        <p className="mt-1 text-sm text-fg">
                          <span className="tabular font-semibold">{fmt(s.quota.orgSentToday)}</span> sent · daily limit set after account review
                        </p>
                      </div>
                    )}
                    <div className="border-t border-line-subtle pt-3">
                      <p className="text-sm font-medium text-fg-muted">Amazon SES account limits</p>
                      <p className="mt-1 text-sm text-fg">
                        <span className="tabular">{fmt(s.quota.max24HourSend)}</span> emails per 24 hours · up to <span className="tabular">{fmt(s.quota.maxSendRate)}</span> a second
                      </p>
                      <p className="mt-1 text-xs text-fg-subtle">Capacity of the SES account Mailer operates, shared by all organizations. Your daily limit above is what applies to you.</p>
                    </div>
                  </div>
                </Card>
              </div>

              <Card padding="none">
                <div className="p-5 pb-3">
                  <CardHeader
                    title="Verified domain identities"
                    description={`${verified} of ${s.identities.length} verified in Amazon SES. Add and verify domains in Sending domains.`}
                    actions={
                      <LinkButton href={`${base}/domains`} size="sm" variant="secondary" leadingIcon={<Plus />}>Add domain</LinkButton>
                    }
                  />
                </div>
                {s.identities.length === 0 ? (
                  <EmptyState compact icon={<Globe />} title="No domain identities yet" description="Add a domain in Sending domains. Mailer creates its Amazon SES identity and gives you the DNS records to publish." />
                ) : (
                  <DataTable
                    caption="Amazon SES domain identities"
                    rows={s.identities}
                    rowId={(i) => i.domainId}
                    columns={[
                      {
                        id: "d",
                        header: "Domain",
                        cell: (i) => (
                          <Link href={`${base}/domains/${i.domainId}`} className="font-mono text-[13px] text-fg hover:text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
                            {i.domain}
                          </Link>
                        ),
                      },
                      { id: "s", header: "Identity", cell: (i) => identityBadge[i.status] },
                      { id: "k", header: "DKIM", hideBelow: "sm", cell: (i) => recordState(i.dkim) },
                      { id: "m", header: "Custom MAIL FROM", hideBelow: "md", cell: (i) => recordState(i.mailFrom) },
                    ]}
                  />
                )}
              </Card>

              <div className="grid gap-4 lg:grid-cols-3">
                <Card>
                  <CardHeader title="Configuration set" description="Applies Mailer's sending rules and event tracking to your messages." />
                  {s.configurationSet ? (
                    <Facts
                      className="mt-4 sm:grid-cols-1"
                      items={[
                        ["Name", <span key="n" className="font-mono text-[13px]">{s.configurationSet.name}</span>],
                        ["Status", <Badge key="st" tone={s.configurationSet.status === "active" ? "success" : "danger"} dot>{s.configurationSet.status === "active" ? "Active" : s.configurationSet.status === "error" ? "Error" : "Not created"}</Badge>],
                        ["Sending through this set", <YesNo key="se" ok={s.configurationSet.sendingEnabled} yes="Enabled" no="Paused by Mailer" />],
                        ["TLS", s.configurationSet.tlsPolicy === "REQUIRE" ? "Required for delivery" : "Opportunistic"],
                        ["Reputation metrics", s.configurationSet.reputationMetrics ? "On" : "Off"],
                      ]}
                    />
                  ) : (
                    <p className="mt-4 text-sm text-fg-muted">Mailer creates it when your first domain is verified.</p>
                  )}
                </Card>

                <Card>
                  <CardHeader title="Event delivery" description="Delivery, bounce and complaint events Mailer receives from Amazon SES." />
                  <Facts
                    className="mt-4 sm:grid-cols-1"
                    items={[
                      [
                        "Status",
                        <Badge key="e" tone={s.eventDelivery.status === "receiving" ? "success" : s.eventDelivery.status === "delayed" ? "warning" : s.eventDelivery.status === "error" ? "danger" : "neutral"} dot>
                          {s.eventDelivery.status === "receiving" ? "Receiving" : s.eventDelivery.status === "delayed" ? "Delayed" : s.eventDelivery.status === "error" ? "Error" : "Not configured"}
                        </Badge>,
                      ],
                      ["Pipeline", s.eventDelivery.pipeline],
                      ["Last event received", s.eventDelivery.lastEventAt ? timeAgo(s.eventDelivery.lastEventAt) : "None yet"],
                      ...(s.eventDelivery.backlog !== undefined ? ([["Waiting to process", `${fmt(s.eventDelivery.backlog)} events`]] as [string, string][]) : []),
                    ]}
                  />
                  {s.eventDelivery.eventTypes.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-1">
                      {s.eventDelivery.eventTypes.map((t) => (
                        <Badge key={t} tone="neutral" size="sm">
                          {t}
                        </Badge>
                      ))}
                    </div>
                  )}
                </Card>

                <Card>
                  <CardHeader title="Suppression" description="Addresses Mailer won't send to." />
                  <Facts
                    className="mt-4 sm:grid-cols-1"
                    items={[
                      [
                        "SES account-level list",
                        s.suppression.accountLevel.enabled ? `On for ${s.suppression.accountLevel.reasons.map((x) => (x === "BOUNCE" ? "bounces" : "complaints")).join(" and ")}` : "Off",
                      ],
                      [
                        "Configuration set",
                        s.suppression.configurationSet === "account_default" ? "Uses the account-level list" : s.suppression.configurationSet === "override_disabled" ? "Override: suppression off" : "Override: custom reasons",
                      ],
                      [`${summary.name} suppression list`, `${fmt(s.suppression.orgList.count)} addresses`],
                    ]}
                  />
                </Card>
              </div>
            </div>
          );
        }}
      </Loader>
    </>
  );
}

/* ================================================================== */
/* OAuth callback                                                     */
/* ================================================================== */

const terminal = (a: AuthorizationAttempt) => a.status === "succeeded" || a.status === "failed" || a.status === "cancelled" || a.status === "expired";

export function AuthorizationCallbackPage() {
  const { summary } = useOrg();
  const base = `/app/${summary.slug}`;
  const providerParam = useDetailId();
  const params = useSearchParams();
  const id = params.get("authorization");
  const [attempt, setAttempt] = React.useState<AuthorizationAttempt | null>(null);
  const [loadErr, setLoadErr] = React.useState<ApiError | null>(null);
  const [waitedLong, setWaitedLong] = React.useState(false);
  const [retry, setRetry] = React.useState<ConnectTarget | null>(null);
  const [ov, setOv] = React.useState<IntegrationsOverview | null>(null);
  const [tick, setTick] = React.useState(0);
  const provider: MailboxProvider = isMailboxProvider(providerParam) ? providerParam : "gmail";

  React.useEffect(() => {
    if (!id) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const started = Date.now();
    const poll = async () => {
      try {
        const a = await api.integrations.authorization(summary.id, id);
        if (!live) return;
        setAttempt(a);
        setLoadErr(null);
        if (a.status === "awaiting_user" && Date.now() - started > 15_000) setWaitedLong(true);
        if (!terminal(a) && a.status !== "needs_selection") timer = setTimeout(poll, 800);
      } catch (e) {
        if (!live) return;
        setLoadErr(asApiError(e));
      }
    };
    poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [id, summary.id, tick]);

  React.useEffect(() => {
    api.integrations.overview(summary.id).then(setOv, () => undefined);
  }, [summary.id]);

  if (!isMailboxProvider(providerParam))
    return (
      <Card padding="none">
        <ErrorState title="Unknown integration" description="This address doesn't match a mailbox provider." />
      </Card>
    );

  const tryAgain = () => setRetry({ provider, reconnect: attempt?.reconnectConnectionId ? ov?.connections.find((c) => c.id === attempt.reconnectConnectionId) : undefined });

  let body: React.ReactNode;
  if (!id)
    body = (
      <ErrorState
        title="This connection attempt has ended"
        description={`There's nothing to finish here. Start the connection again from the ${providerInfo[provider].short} page.`}
      />
    );
  else if (loadErr && !attempt)
    body = <ErrorState title={loadErr.code === "not_found" ? "Connection attempt not found" : "Couldn't check the connection"} description={loadErr.code === "not_found" ? "It may have expired or belong to another organization. Start again." : loadErr.message} onRetry={loadErr.code === "not_found" ? undefined : () => setTick((t) => t + 1)} />;
  else if (!attempt)
    body = (
      <div className="flex flex-col items-center py-12" role="status">
        <Spinner size={28} label="Checking the connection" />
        <p className="mt-4 text-sm text-fg-muted">Checking the connection…</p>
      </div>
    );
  else body = <AttemptView attempt={attempt} base={base} waitedLong={waitedLong} onUpdate={(a) => {
          setAttempt(a);
          // Resume polling after a choice (e.g. Zoho sending address) moves the attempt back to processing.
          if (!terminal(a) && a.status !== "needs_selection") setTick((t) => t + 1);
        }} onTryAgain={tryAgain} />;

  return (
    <div className="mx-auto max-w-xl">
      <BackLink href={`${base}/integrations/${provider}`} label={providerInfo[provider].name} />
      <Card padding="none">
        <div className="flex items-center justify-center gap-3 border-b border-line-subtle px-6 py-5">
          <span className="flex size-10 items-center justify-center rounded-md bg-accent text-sm font-semibold text-white" aria-hidden>
            M
          </span>
          <ArrowRight className="size-4 text-fg-subtle" aria-hidden />
          <ProviderLogo provider={provider} size={40} />
          <span className="sr-only">Mailer and {providerInfo[provider].name}</span>
          <span className="ml-2">
            <DemoDataBadge />
          </span>
        </div>
        <div className="p-6">{body}</div>
      </Card>
      <ConnectModal target={retry} onClose={() => setRetry(null)} zohoDataCenters={ov?.config.zohoDataCenters ?? []} />
    </div>
  );
}

function StepList({ attempt }: { attempt: AuthorizationAttempt }) {
  const steps = authorizationSteps(attempt.provider);
  const idx = attempt.status === "awaiting_user" ? -1 : attempt.status === "succeeded" ? steps.length : Math.max(0, steps.findIndex((s) => s.key === attempt.step));
  const failed = attempt.status === "failed";
  return (
    <ol className="space-y-3" aria-label="Connection progress">
      {steps.map((s, i) => {
        const state = i < idx ? "done" : i === idx ? (failed ? "failed" : attempt.status === "needs_selection" ? "waiting" : "current") : "pending";
        return (
          <li key={s.key} className="flex gap-3" aria-current={state === "current" ? "step" : undefined}>
            <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center">
              {state === "done" ? (
                <CheckCircle2 className="size-5 text-success" aria-hidden />
              ) : state === "current" ? (
                <Spinner size={18} label="In progress" />
              ) : state === "failed" ? (
                <XCircle className="size-5 text-danger" aria-hidden />
              ) : state === "waiting" ? (
                <Clock className="size-5 text-warning" aria-hidden />
              ) : (
                <Circle className="size-5 text-fg-placeholder" aria-hidden />
              )}
            </span>
            <span className="min-w-0">
              <span className={cn("block text-sm", state === "pending" ? "text-fg-subtle" : "font-medium text-fg")}>
                {s.label}
                <span className="sr-only"> ({state})</span>
              </span>
              {(state === "current" || state === "failed" || state === "waiting") && <span className="block text-xs text-fg-subtle">{s.detail}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function AttemptView({
  attempt,
  base,
  waitedLong,
  onUpdate,
  onTryAgain,
}: {
  attempt: AuthorizationAttempt;
  base: string;
  waitedLong: boolean;
  onUpdate: (a: AuthorizationAttempt) => void;
  onTryAgain: () => void;
}) {
  const { summary, can } = useOrg();
  const provider = attempt.provider;
  const who = providerInfo[provider].signInWith;

  if (attempt.status === "succeeded" && attempt.connection) {
    const c = attempt.connection;
    return (
      <div>
        <div className="flex flex-col items-center text-center" role="status">
          <div className="mb-4 flex size-12 items-center justify-center rounded-xl bg-success-soft text-success">
            <CheckCircle2 className="size-6" aria-hidden />
          </div>
          <h1 className="text-xl font-semibold text-fg">{attempt.reconnected ? "Access restored" : `${providerInfo[provider].short} connected`}</h1>
          <p className="mt-1 text-sm text-fg-muted">
            {attempt.reconnected ? `${c.email} is working again. Paused sends from it can resume.` : `Mailer can now send from ${c.sendingIdentity}.`}
          </p>
        </div>
        <div className="mt-6 rounded-lg border border-line p-4">
          <ConnectionFacts c={c} />
          <div className="mt-4 border-t border-line-subtle pt-4">
            <p className="mb-2 text-xs font-medium text-fg-subtle">Permissions granted</p>
            <PermissionList c={c} />
          </div>
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <LinkButton href={`${base}/integrations/${provider}?connection=${c.id}`}>View connection</LinkButton>
          <LinkButton href={`${base}/senders`} variant="secondary">Add a sender identity</LinkButton>
          <LinkButton href={`${base}/integrations`} variant="ghost">All integrations</LinkButton>
        </div>
      </div>
    );
  }

  if (attempt.status === "failed" || attempt.status === "expired" || attempt.status === "cancelled") {
    const code = attempt.status === "cancelled" ? null : attempt.error?.code ?? "server";
    const e = code ? authorizationError(code, provider, attempt) : { title: "Connection cancelled", body: "This attempt was cancelled. Nothing was connected.", steps: ["Start again whenever you're ready."] };
    return (
      <div>
        <div className="flex flex-col items-center text-center" role="alert">
          <div className="mb-4 flex size-12 items-center justify-center rounded-xl bg-danger-soft text-danger">
            <XCircle className="size-6" aria-hidden />
          </div>
          <h1 className="text-xl font-semibold text-fg">{e.title}</h1>
          <p className="mt-1 text-sm text-fg-muted">{attempt.error?.message ?? e.body}</p>
        </div>
        {attempt.status === "failed" && (
          <div className="mt-6">
            <StepList attempt={attempt} />
          </div>
        )}
        <div className="mt-6 rounded-lg bg-subtle p-4">
          <p className="mb-2 text-sm font-medium text-fg">How to fix it</p>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-fg-muted">
            {e.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </div>
        <p className="mt-3 text-center font-mono text-2xs text-fg-subtle">
          Ref: {attempt.id}
          {attempt.error?.providerError && ` · ${attempt.error.providerError}`}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button leadingIcon={<RefreshCw />} disabled={!can("manage")} onClick={onTryAgain}>
            Try again
          </Button>
          <LinkButton href={`${base}/integrations`} variant="secondary">Back to integrations</LinkButton>
          <LinkButton href={`${base}/help`} variant="ghost">Contact support</LinkButton>
        </div>
      </div>
    );
  }

  if (attempt.status === "needs_selection") return <ZohoIdentityPicker attempt={attempt} onUpdate={onUpdate} orgId={summary.id} />;

  // awaiting_user / processing
  return (
    <div>
      <h1 className="text-center text-xl font-semibold text-fg">{attempt.status === "awaiting_user" ? `Waiting for ${who}` : `Finishing your ${providerInfo[provider].short} connection`}</h1>
      <p className="mt-1 text-center text-sm text-fg-muted">
        {attempt.status === "awaiting_user" ? `Mailer hasn't heard back from ${who} yet.` : "This usually takes a few seconds. You can stay on this page."}
      </p>
      {provider === "zoho" && attempt.dataCenter && (
        <p className="mt-3 text-center text-xs text-fg-subtle">
          Data centre: {zohoDataCenters[attempt.detectedDataCenter ?? attempt.dataCenter].label}
          {attempt.detectedDataCenter && attempt.detectedDataCenter !== attempt.dataCenter && ` (Zoho reported ${zohoDataCenters[attempt.detectedDataCenter].label}, not ${zohoDataCenters[attempt.dataCenter].label}; Mailer uses the one Zoho reported)`}
        </p>
      )}
      <div className="mt-6">
        <StepList attempt={attempt} />
      </div>
      {waitedLong && attempt.status === "awaiting_user" && (
        <Alert tone="warning" title={`Still waiting for ${who}`} className="mt-6" actions={<Button size="sm" variant="secondary" onClick={onTryAgain}>Start again</Button>}>
          If you closed {who}&apos;s window or it showed an error, start again. This attempt expires at {formatDate(attempt.expiresAt, true).split(", ").at(-1)}.
        </Alert>
      )}
    </div>
  );
}

function ZohoIdentityPicker({ attempt, onUpdate, orgId }: { attempt: AuthorizationAttempt; onUpdate: (a: AuthorizationAttempt) => void; orgId: string }) {
  const options = (attempt.zohoAccounts ?? []).flatMap((acc) => acc.addresses.map((ad) => ({ key: `${acc.accountId}|${ad.address}`, acc, ad })));
  const [value, setValue] = React.useState(options.find((o) => o.ad.primary)?.key ?? options[0]?.key ?? "");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const submit = async () => {
    const [accountId, address] = value.split("|");
    if (!accountId || !address) return setErr("Choose an address.");
    setBusy(true);
    setErr(null);
    try {
      onUpdate(await api.integrations.selectZohoIdentity(orgId, attempt.id, { accountId, address }));
    } catch (e) {
      setErr(asApiError(e).message);
      setBusy(false);
    }
  };
  return (
    <div>
      <h1 className="text-center text-xl font-semibold text-fg">Choose the sending address</h1>
      <p className="mt-1 text-center text-sm text-fg-muted">Your Zoho Mail account can send as more than one address. Messages from Mailer will come from the one you choose.</p>
      <div className="mt-6">
        <StepList attempt={attempt} />
      </div>
      <fieldset className="mt-6">
        <legend className="mb-2 text-sm font-medium text-fg">Send as</legend>
        <RadioGroup
          variant="card"
          value={value}
          onValueChange={setValue}
          options={options.map((o) => ({
            value: o.key,
            label: o.ad.address,
            description: `Zoho Mail account ${o.acc.displayName} · ID ${o.acc.accountId}${o.ad.primary ? " · primary address" : ""}`,
          }))}
        />
      </fieldset>
      {err && <p className="mt-2 text-sm text-danger-fg" role="alert">{err}</p>}
      <Button className="mt-5" fullWidth loading={busy} onClick={submit}>
        Use this address
      </Button>
    </div>
  );
}

/* ================================================================== */
/* Demo-only stand-in for the provider's consent screen               */
/* ================================================================== */

const demoOutcomes: Record<MailboxProvider, { value: DemoOutcomeKind; label: string; description: string }[]> = {
  gmail: [
    { value: "approve", label: "Allow", description: "Approve all requested permissions." },
    { value: "scope_not_granted", label: "Allow, but untick “Send email on your behalf”", description: "Google lets people approve permissions one by one." },
    { value: "access_denied", label: "Cancel", description: "Leave Google's screen without approving." },
    { value: "admin_policy", label: "Blocked by Workspace administrator", description: "The Workspace hasn't allowed this app." },
    { value: "provider_error", label: "Google error", description: "The token endpoint fails." },
  ],
  microsoft: [
    { value: "approve", label: "Accept", description: "Approve Mail.Send, User.Read and offline_access." },
    { value: "access_denied", label: "Cancel", description: "Leave Microsoft's screen without approving." },
    { value: "admin_consent_required", label: "Admin approval required", description: "The tenant doesn't let users consent to apps." },
    { value: "unsupported_account", label: "No Exchange Online mailbox", description: "The account signs in but has no mailbox Graph can send from." },
    { value: "provider_error", label: "Microsoft error", description: "The token endpoint fails." },
  ],
  zoho: [
    { value: "approve", label: "Accept", description: "Approve sending and account read access." },
    { value: "access_denied", label: "Reject", description: "Leave Zoho's screen without approving." },
    { value: "zoho_account_lookup_failed", label: "Account lookup fails", description: "Zoho accepts sign-in, but its accounts API errors." },
    { value: "zoho_no_sending_identity", label: "No sending address", description: "The Zoho account has no address it may send as." },
    { value: "provider_error", label: "Zoho error", description: "The token endpoint fails." },
  ],
};

export function DemoConsentPage() {
  const { summary } = useOrg();
  const router = useRouter();
  const pathname = usePathname() ?? "";
  const providerParam = useDetailId();
  const id = useSearchParams().get("authorization") ?? "";
  const found = API_MODE === "demo" ? demoControls.authorizationFor(id) : null;
  const provider: MailboxProvider = isMailboxProvider(providerParam) ? providerParam : "gmail";
  const a = found && found.slug === summary.slug && found.a.provider === provider ? found.a : null;
  const [kind, setKind] = React.useState<DemoOutcomeKind>("approve");
  const [email, setEmail] = React.useState(a?.expectedEmail ?? (provider === "microsoft" ? "you@acme.example" : provider === "zoho" ? "you@acme.in" : "you@acme.example"));
  const [emailErr, setEmailErr] = React.useState<string>();
  const [dc, setDc] = React.useState<ZohoDataCenterId>(a?.dataCenter ?? "in");
  const [addresses, setAddresses] = React.useState<"1" | "2">("1");
  const back = pathname.replace(/\/demo-consent\/?$/, "/callback");

  if (API_MODE !== "demo" || !a)
    return (
      <Card padding="none">
        <ErrorState title="Page not available" description={API_MODE !== "demo" ? "This page exists only in demo mode." : "This demo connection attempt wasn't found. Start again from Integrations."} />
      </Card>
    );
  const who = providerInfo[provider].signInWith;

  const submit = () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setEmailErr("Enter an email address.");
    const outcome: DemoConsentOutcome = { kind, email: email.trim(), ...(provider === "zoho" && { detectedDataCenter: dc, zohoAddresses: addresses === "2" ? 2 : 1 }) };
    demoControls.resolveAuthorization(a.id, outcome);
    router.push(`${back}?authorization=${a.id}`);
  };

  return (
    <div className="mx-auto max-w-xl">
      <Alert tone="warning" title="Demo stand-in. This is not Google, Microsoft or Zoho." className="mb-4">
        In production, Mailer sends you to {who}&apos;s own sign-in page ({provider === "gmail" ? "accounts.google.com" : provider === "microsoft" ? "login.microsoftonline.com" : (a.dataCenter ? zohoDataCenters[a.dataCenter].accounts : "accounts.zoho.com")}) and never shows a sign-in form of its own. Here you choose how {who} answers, so every screen that follows can be reviewed.
      </Alert>
      <Card>
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-md bg-warning-soft text-warning" aria-hidden>
            <FlaskConical className="size-5" />
          </span>
          <div>
            <h1 className="text-lg font-semibold text-fg">Simulate {who}&apos;s answer</h1>
            <p className="text-sm text-fg-muted">{a.mode === "reconnect" ? `Reconnecting ${a.expectedEmail}` : `New ${providerInfo[provider].short} connection`}</p>
          </div>
        </div>
        <div className="mt-5 space-y-5">
          <Field label={`Account that signs in at ${who}`} error={emailErr} hint={a.mode === "reconnect" ? "Use a different address to see the wrong-account error." : undefined}>
            {(p) => (
              <Input
                {...p}
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setEmailErr(undefined);
                }}
              />
            )}
          </Field>
          {provider === "zoho" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Data centre Zoho reports" hint={`You chose ${a.dataCenter ? zohoDataCenters[a.dataCenter].label : "—"}.`}>
                {(p) => <Select {...p} value={dc} onValueChange={(v) => setDc(v as ZohoDataCenterId)} options={(Object.keys(zohoDataCenters) as ZohoDataCenterId[]).map((k) => ({ value: k, label: zohoDataCenters[k].label }))} />}
              </Field>
              <Field label="Send-as addresses">
                {(p) => <Select {...p} value={addresses} onValueChange={(v) => setAddresses(v as "1" | "2")} options={[{ value: "1", label: "One address" }, { value: "2", label: "Two addresses (choose one)" }]} />}
              </Field>
            </div>
          )}
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-fg">{who}&apos;s answer</legend>
            <RadioGroup value={kind} onValueChange={(v) => setKind(v as DemoOutcomeKind)} options={demoOutcomes[provider]} />
          </fieldset>
          <div className="flex flex-wrap justify-end gap-2 border-t border-line-subtle pt-4">
            <Button onClick={submit} trailingIcon={<ArrowRight />}>
              Return to Mailer
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

/* re-exported for other screens */
export { CopyField };

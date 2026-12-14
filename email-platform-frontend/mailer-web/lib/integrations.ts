/**
 * Integrations Centre catalogue: what each provider asks for and why, what each
 * status and error means, and how to recover. Text only — the API decides state.
 */
import type {
  AuthorizationAttempt,
  AuthorizationErrorCode,
  AuthorizationStep,
  IntegrationStatus,
  MailboxConnection,
  MailboxProvider,
  ProviderKey,
  ZohoDataCenterId,
} from "@/lib/api/types";

export const mailboxProviders: MailboxProvider[] = ["gmail", "microsoft", "zoho"];
export const allProviders: ProviderKey[] = ["ses", "gmail", "microsoft", "zoho"];

export const providerInfo: Record<
  ProviderKey,
  { name: string; short: string; signInWith: string; description: string; model: "domain" | "mailbox"; manageTitle: string }
> = {
  ses: {
    name: "Amazon SES",
    short: "SES",
    signInWith: "Amazon SES",
    description: "High-volume campaigns and transactional email from your verified domains, on infrastructure Mailer operates.",
    model: "domain",
    manageTitle: "Amazon SES",
  },
  gmail: {
    name: "Gmail / Google Workspace",
    short: "Gmail",
    signInWith: "Google",
    description: "Send one-to-one and small outreach from a personal Gmail or Google Workspace mailbox.",
    model: "mailbox",
    manageTitle: "Gmail / Google Workspace",
  },
  microsoft: {
    name: "Microsoft Outlook / Microsoft 365",
    short: "Outlook",
    signInWith: "Microsoft",
    description: "Send from a Microsoft 365 work or school mailbox, or a personal Outlook.com account.",
    model: "mailbox",
    manageTitle: "Microsoft Outlook / Microsoft 365",
  },
  zoho: {
    name: "Zoho Mail",
    short: "Zoho",
    signInWith: "Zoho",
    description: "Send from your Zoho Mail account in whichever Zoho data centre it lives.",
    model: "mailbox",
    manageTitle: "Zoho Mail",
  },
};

export const isMailboxProvider = (p: string): p is MailboxProvider => (mailboxProviders as string[]).includes(p);

/* ------------------------------------------------------------------ */
/* Permissions                                                         */
/* ------------------------------------------------------------------ */

export interface PermissionInfo {
  /** Value as sent to the provider and as returned in `grantedScopes`. */
  scope: string;
  /** Short form shown in tables. */
  short: string;
  label: string;
  why: string;
  /** Without it the connection can't send or can't be identified. */
  required: boolean;
  /** An authorization-request parameter rather than a scope (Zoho offline access). */
  parameter?: boolean;
}

export const permissions: Record<MailboxProvider, PermissionInfo[]> = {
  gmail: [
    {
      scope: "https://www.googleapis.com/auth/gmail.send",
      short: "gmail.send",
      label: "Send email on your behalf",
      why: "Lets Mailer send the messages you schedule from this mailbox. It can't read, search, change or delete your email.",
      required: true,
    },
    {
      scope: "openid",
      short: "openid",
      label: "Confirm your Google identity",
      why: "Lets Mailer tell which Google account approved access.",
      required: true,
    },
    {
      scope: "email",
      short: "email",
      label: "See your email address",
      why: "The send permission can't read your address, so Mailer asks for it separately to label the connection and to check a reconnection uses the same account.",
      required: true,
    },
  ],
  microsoft: [
    {
      scope: "Mail.Send",
      short: "Mail.Send",
      label: "Send mail as you",
      why: "Delegated permission: Mailer sends only as you, from this mailbox, and can't read your mail.",
      required: true,
    },
    {
      scope: "User.Read",
      short: "User.Read",
      label: "Sign you in and read your profile",
      why: "Mailer reads only your mailbox address and account ID, to identify the connection. Microsoft's sign-in token doesn't reliably include the mailbox address.",
      required: true,
    },
    {
      scope: "offline_access",
      short: "offline_access",
      label: "Maintain access to data you have given it access to",
      why: "Keeps the connection working after you leave Mailer, so scheduled sends still go out. Without it, access ends when the short-lived sign-in token expires.",
      required: true,
    },
  ],
  zoho: [
    {
      scope: "ZohoMail.messages.CREATE",
      short: "messages.CREATE",
      label: "Send email",
      why: "Lets Mailer send messages from your Zoho mailbox. It can't read your mail.",
      required: true,
    },
    {
      scope: "ZohoMail.accounts.READ",
      short: "accounts.READ",
      label: "Read your mail account details",
      why: "Zoho's send API needs your Zoho Mail account ID. Mailer also reads the addresses your account may send as, so you can choose one.",
      required: true,
    },
    {
      scope: "access_type=offline",
      short: "offline access",
      label: "Stay connected",
      why: "Zoho issues a refresh token so scheduled sends keep working after you leave Mailer.",
      required: true,
      parameter: true,
    },
  ],
};

export function permissionFor(provider: MailboxProvider, scope: string): PermissionInfo {
  return (
    permissions[provider].find((p) => p.scope === scope || p.short === scope) ?? {
      scope,
      short: scope,
      label: scope,
      why: "Granted at the provider. Mailer doesn't use this permission.",
      required: false,
    }
  );
}

/** Required permissions the provider didn't grant (e.g. the send box was unticked on Google's screen). */
export const missingPermissions = (c: MailboxConnection) =>
  permissions[c.provider].filter((p) => p.required && !p.parameter && !c.grantedScopes.includes(p.scope));

/* ------------------------------------------------------------------ */
/* Microsoft account types, Zoho data centres                          */
/* ------------------------------------------------------------------ */

export const microsoftAccountTypes = {
  work_school: {
    label: "Work or school account",
    sub: "Microsoft 365",
    description: "A mailbox your organization runs in Exchange Online. Some organizations require an administrator to approve Mailer before anyone can connect.",
  },
  personal: {
    label: "Personal account",
    sub: "Outlook.com, Hotmail, Live",
    description: "A free Microsoft account. You approve access yourself.",
  },
} as const;

export const zohoDataCenters: Record<ZohoDataCenterId, { label: string; accounts: string; mail: string }> = {
  us: { label: "United States", accounts: "accounts.zoho.com", mail: "mail.zoho.com" },
  eu: { label: "Europe", accounts: "accounts.zoho.eu", mail: "mail.zoho.eu" },
  in: { label: "India", accounts: "accounts.zoho.in", mail: "mail.zoho.in" },
  au: { label: "Australia", accounts: "accounts.zoho.com.au", mail: "mail.zoho.com.au" },
  jp: { label: "Japan", accounts: "accounts.zoho.jp", mail: "mail.zoho.jp" },
  ca: { label: "Canada", accounts: "accounts.zohocloud.ca", mail: "mail.zohocloud.ca" },
  sa: { label: "Saudi Arabia", accounts: "accounts.zoho.sa", mail: "mail.zoho.sa" },
  cn: { label: "China", accounts: "accounts.zoho.com.cn", mail: "mail.zoho.com.cn" },
};

/* ------------------------------------------------------------------ */
/* Statuses                                                            */
/* ------------------------------------------------------------------ */

export const statusInfo: Record<IntegrationStatus, { label: string; tone: "success" | "info" | "warning" | "danger" | "neutral"; explain: string; recovery?: string }> = {
  not_connected: { label: "Not connected", tone: "neutral", explain: "No account is connected." },
  connecting: { label: "Connecting", tone: "info", explain: "Waiting for sign-in at the provider, or Mailer is confirming the connection." },
  connected: { label: "Connected", tone: "success", explain: "The API confirmed access at the last check." },
  expired: {
    label: "Expired",
    tone: "warning",
    explain: "The provider no longer accepts the stored access, for example after a long period without use or an organization's session policy.",
    recovery: "Reconnect and sign in with the same account. Sends from this mailbox are paused until then.",
  },
  revoked: {
    label: "Revoked",
    tone: "danger",
    explain: "Access was removed at the provider, usually from the account's security or app-permission settings.",
    recovery: "Reconnect to approve access again, or disconnect to remove it from Mailer.",
  },
  needs_reauth: {
    label: "Needs reauthorization",
    tone: "warning",
    explain: "The provider requires you to sign in again, for example after a password change, a new security policy or a permission change.",
    recovery: "Reconnect and sign in with the same account.",
  },
  error: {
    label: "Error",
    tone: "danger",
    explain: "The last connection check failed for a reason other than access, such as a provider outage.",
    recovery: "Run the check again. If it keeps failing, reconnect or contact support with the time of the failure.",
  },
};

export const needsAction = (s: IntegrationStatus) => s === "expired" || s === "revoked" || s === "needs_reauth" || s === "error";

/* ------------------------------------------------------------------ */
/* Authorization steps and errors                                      */
/* ------------------------------------------------------------------ */

export function authorizationSteps(provider: MailboxProvider): { key: AuthorizationStep; label: string; detail: string }[] {
  const who = providerInfo[provider].signInWith;
  const base = [
    { key: "redirected" as const, label: `Signed in with ${who}`, detail: `${who} sent you back to Mailer.` },
    { key: "exchanging" as const, label: "Exchanging the authorization code", detail: "Mailer's server swaps the one-time code for access. Tokens stay on the server." },
  ];
  if (provider === "zoho")
    return [
      ...base,
      { key: "retrieving_account", label: "Retrieving your Zoho Mail account ID", detail: "Needed by Zoho's send API." },
      { key: "selecting_identity", label: "Choosing the sending address", detail: "The address messages will come from." },
      { key: "verifying", label: "Verifying the connection", detail: "Confirms the permissions granted and that access works. No email is sent." },
    ];
  return [
    ...base,
    { key: "identifying", label: "Identifying the account", detail: "Reads the address of the account that approved access." },
    { key: "verifying", label: "Verifying the connection", detail: "Confirms the permissions granted and that access works. No email is sent." },
  ];
}

export function authorizationError(code: AuthorizationErrorCode, provider: MailboxProvider, a?: Pick<AuthorizationAttempt, "expectedEmail">) {
  const who = providerInfo[provider].signInWith;
  const map: Record<AuthorizationErrorCode, { title: string; body: string; steps: string[] }> = {
    access_denied: {
      title: "Permission denied",
      body: `You declined, or closed ${who}'s sign-in before approving. Nothing was connected.`,
      steps: [`Start again and choose Allow on ${who}'s screen.`, "If you didn't mean to connect, you can leave this page."],
    },
    scope_not_granted: {
      title: "The send permission wasn't granted",
      body: `${who} returned without permission to send email. Mailer can't use this account without it, so nothing was connected.`,
      steps: [`Start again and leave every requested permission ticked on ${who}'s screen.`],
    },
    admin_consent_required: {
      title: "Your organization needs an administrator to approve Mailer",
      body: "Your Microsoft 365 organization doesn't let users approve new apps themselves.",
      steps: [
        "Ask a Microsoft Entra administrator to grant consent for Mailer (Mail.Send, User.Read, offline_access).",
        "Once approved, start the connection again.",
      ],
    },
    admin_policy: {
      title: "Blocked by your Google Workspace administrator",
      body: "Your Workspace settings don't allow this app to access Gmail.",
      steps: ["Ask your Workspace administrator to allow Mailer in the Admin console (Security › Access and data control › API controls).", "Then start the connection again."],
    },
    account_mismatch: {
      title: "A different account signed in",
      body: `This reconnection is for ${a?.expectedEmail ?? "another account"}, but ${who} returned a different one. Nothing was changed.`,
      steps: [`Reconnect and sign in as ${a?.expectedEmail ?? "the original account"}.`, "To add the other account instead, use Connect account."],
    },
    unsupported_account: {
      title: "This account can't send through Mailer",
      body:
        provider === "microsoft"
          ? "The account has no Exchange Online mailbox that Microsoft Graph can send from."
          : provider === "gmail"
            ? "The Google account has no Gmail mailbox."
            : "Zoho didn't return a mail account for this sign-in.",
      steps: ["Sign in with an account that has a mailbox, or use a verified domain with Amazon SES."],
    },
    state_invalid: {
      title: "This connection link has expired",
      body: "The attempt was started more than 10 minutes ago, was already used, or was started in a different browser. For your security it can't be completed.",
      steps: ["Start the connection again from this browser."],
    },
    zoho_account_lookup_failed: {
      title: "Couldn't retrieve your Zoho Mail account",
      body: "Zoho accepted the sign-in but didn't return the account details Mailer needs to send.",
      steps: ["Check the data centre: it must match where your Zoho account lives.", "Try again in a few minutes. If it persists, contact support."],
    },
    zoho_no_sending_identity: {
      title: "No sending address found",
      body: "Your Zoho Mail account has no address it is allowed to send as.",
      steps: ["Add or verify a send-as address in Zoho Mail settings, then connect again."],
    },
    limit_reached: {
      title: "Your plan's mailbox limit is reached",
      body: "This organization already has the maximum number of connected mailboxes for its plan.",
      steps: ["Disconnect a mailbox you no longer use, or change plan in Billing."],
    },
    provider_error: {
      title: `${who} returned an error`,
      body: `${who} couldn't complete the request. This is usually temporary.`,
      steps: ["Wait a minute and try again.", "If it keeps happening, contact support and include the reference below."],
    },
    server: {
      title: "Mailer couldn't finish connecting",
      body: "Something went wrong on our side. Nothing was connected.",
      steps: ["Try again. If it keeps happening, contact support and include the reference below."],
    },
  };
  return map[code];
}

/* ------------------------------------------------------------------ */
/* Provider summary for cards                                          */
/* ------------------------------------------------------------------ */

const problemOrder: IntegrationStatus[] = ["error", "revoked", "expired", "needs_reauth"];

export interface ProviderSummary {
  status: IntegrationStatus;
  count: number;
  attention: number;
  lastSuccessfulCheckAt?: string;
}

/** Card status: Connected if any account works; else Connecting if an attempt is live; else the worst problem. */
export function summarizeProvider(provider: MailboxProvider, connections: MailboxConnection[], pending: AuthorizationAttempt[]): ProviderSummary {
  const mine = connections.filter((c) => c.provider === provider);
  const live = pending.some((a) => a.provider === provider && (a.status === "awaiting_user" || a.status === "processing" || a.status === "needs_selection"));
  const attention = mine.filter((c) => needsAction(c.status)).length;
  const lastSuccessfulCheckAt = mine
    .map((c) => c.lastSuccessfulCheckAt)
    .filter((x): x is string => !!x)
    .sort()
    .at(-1);
  let status: IntegrationStatus = "not_connected";
  if (mine.some((c) => c.status === "connected")) status = "connected";
  else if (live) status = "connecting";
  else status = problemOrder.find((s) => mine.some((c) => c.status === s)) ?? "not_connected";
  return { status, count: mine.length, attention, lastSuccessfulCheckAt };
}

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

export function formatDate(iso?: string, withTime = false) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime && { hour: "numeric", minute: "2-digit" }),
  });
}

export function timeAgo(iso?: string, now = Date.now()) {
  if (!iso) return "Never";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return iso;
  const s = Math.round((now - t) / 1000);
  if (s < 0) return "just now";
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} day${d === 1 ? "" : "s"} ago`;
  return formatDate(iso);
}

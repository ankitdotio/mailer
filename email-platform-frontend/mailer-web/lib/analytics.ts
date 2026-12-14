/**
 * Shared analytics vocabulary: what each provider can report, what each event
 * means, and display helpers. Figures always come from the API; this file only
 * holds wording and formatting.
 */
import type {
  AlertKind,
  AlertSeverity,
  CapabilityKey,
  EventType,
  MetricKey,
  ProviderCapabilities,
  ProviderKey,
  RecipientStatus,
  SuppressionSource,
  UnsubscribeMethod,
} from "@/lib/api/types";

/**
 * Which events each route can report. The API returns this with every report so
 * the UI never guesses; this copy is the source for the demo transport and docs.
 */
export const providerCapabilities: Record<ProviderKey, ProviderCapabilities> = {
  ses: {
    accepted: { support: "provider", how: "Amazon SES returns a message ID and publishes a Send event." },
    failed: { support: "provider", how: "Errors from the SES API and SES Reject events." },
    delivered: { support: "provider", how: "SES Delivery event: the recipient's mail server accepted the message. It doesn't show inbox or spam folder." },
    deferred: { support: "provider", how: "SES DeliveryDelay event while SES keeps retrying." },
    bounces: { support: "provider", how: "SES Bounce events: hard bounces, and soft bounces SES stopped retrying." },
    complaints: { support: "provider", how: "SES Complaint events from mailbox providers that run feedback loops. Gmail doesn't send these per message; its spam rate is in Google Postmaster Tools." },
    opens: { support: "mailer", how: "Mailer's tracking image, when open tracking is on." },
    clicks: { support: "mailer", how: "Mailer's link redirects, when click tracking is on." },
    unsubscribes: { support: "mailer", how: "Mailer's unsubscribe page and one-click List-Unsubscribe." },
  },
  gmail: {
    accepted: { support: "provider", how: "The Gmail API returns a message ID when it accepts a message." },
    failed: { support: "provider", how: "Errors returned by the Gmail API, such as rate limits or an expired grant." },
    delivered: { support: "none", how: "The Gmail API doesn't report delivery to recipients." },
    deferred: { support: "none", how: "Not reported by the Gmail API." },
    bounces: { support: "none", how: "Bounce notices arrive as emails in the connected mailbox. Mailer has send-only access and can't read them." },
    complaints: { support: "none", how: "Not reported per message." },
    opens: { support: "mailer", how: "Mailer's tracking image, when open tracking is on." },
    clicks: { support: "mailer", how: "Mailer's link redirects, when click tracking is on." },
    unsubscribes: { support: "mailer", how: "Mailer's unsubscribe page and one-click List-Unsubscribe." },
  },
  microsoft: {
    accepted: { support: "provider", how: "Microsoft Graph answers 202 Accepted: the message was queued, not yet processed." },
    failed: { support: "provider", how: "Errors returned by Microsoft Graph before it accepts the message." },
    delivered: { support: "none", how: "Microsoft Graph doesn't report delivery." },
    deferred: { support: "none", how: "Not reported by Microsoft Graph." },
    bounces: { support: "none", how: "Exchange puts non-delivery reports in the sender's Inbox. Mailer has send-only access and can't read them." },
    complaints: { support: "none", how: "Not reported per message." },
    opens: { support: "mailer", how: "Mailer's tracking image, when open tracking is on." },
    clicks: { support: "mailer", how: "Mailer's link redirects, when click tracking is on." },
    unsubscribes: { support: "mailer", how: "Mailer's unsubscribe page and one-click List-Unsubscribe." },
  },
  zoho: {
    accepted: { support: "provider", how: "The Zoho Mail API confirms it accepted the message." },
    failed: { support: "provider", how: "Errors returned by the Zoho Mail API." },
    delivered: { support: "none", how: "The Zoho Mail API doesn't report delivery." },
    deferred: { support: "none", how: "Not reported by the Zoho Mail API." },
    bounces: { support: "none", how: "Bounce notices go to the connected mailbox. Mailer has send-only access and can't read them." },
    complaints: { support: "none", how: "Not reported per message." },
    opens: { support: "mailer", how: "Mailer's tracking image, when open tracking is on." },
    clicks: { support: "mailer", how: "Mailer's link redirects, when click tracking is on." },
    unsubscribes: { support: "mailer", how: "Mailer's unsubscribe page and one-click List-Unsubscribe." },
  },
};

export const capabilityLabels: Record<CapabilityKey, string> = {
  accepted: "Accepted",
  failed: "Failed",
  delivered: "Delivered",
  deferred: "Delayed",
  bounces: "Bounces",
  complaints: "Complaints",
  opens: "Opens",
  clicks: "Clicks",
  unsubscribes: "Unsubscribes",
};

export const metricInfo: Record<MetricKey, { label: string; short: string; help: string }> = {
  attempted: { label: "Emails attempted", short: "Attempted", help: "Messages Mailer handed to a provider." },
  accepted: { label: "Accepted by provider", short: "Accepted", help: "The provider took the message for delivery. That isn't delivery." },
  delivered: { label: "Delivered", short: "Delivered", help: "The recipient's mail server accepted it. Only Amazon SES reports this. It says nothing about inbox or spam folder." },
  opens: { label: "Opens", short: "Opens", help: "Unique recipients whose tracking image loaded. Approximate: some mail apps load images automatically, others block them." },
  clicks: { label: "Clicks", short: "Clicks", help: "Unique recipients who followed a tracked link. Security scanners can also click links." },
  bounces: { label: "Bounces", short: "Bounces", help: "Hard bounces and soft bounces the provider stopped retrying. Only Amazon SES reports these." },
  unsubscribes: { label: "Unsubscribes", short: "Unsubscribes", help: "Recipients who unsubscribed through Mailer's link or one-click unsubscribe." },
  complaints: { label: "Complaints", short: "Complaints", help: "Recipients who marked the email as spam, where their mailbox provider reports it to Amazon SES." },
  failed: { label: "Failed sends", short: "Failed", help: "The provider refused the message, or Mailer couldn't submit it." },
};

export const eventInfo: Record<EventType, { label: string; tone: "neutral" | "success" | "warning" | "danger" | "info"; what: string; limits?: string }> = {
  submitted: { label: "Submitted", tone: "neutral", what: "Mailer handed the message to the provider." },
  accepted: { label: "Accepted", tone: "info", what: "The provider accepted the message for delivery.", limits: "Acceptance isn't delivery. Mailbox providers don't report what happens next." },
  failed: { label: "Failed", tone: "danger", what: "The provider refused the message before accepting it, or Mailer couldn't submit it (for example, a disconnected account).", limits: "Failed messages aren't retried automatically." },
  deferred: { label: "Delayed", tone: "warning", what: "A receiving server refused the message for now. Amazon SES keeps retrying for a while.", limits: "It becomes a delivery or a bounce once SES stops retrying." },
  delivered: { label: "Delivered", tone: "success", what: "The recipient's mail server accepted the message (reported by Amazon SES).", limits: "It doesn't say whether it reached the inbox or the spam folder, or whether anyone read it." },
  bounced: { label: "Bounced", tone: "danger", what: "The message couldn't be delivered. A hard (permanent) bounce means the address doesn't work; Mailer suppresses it. A soft bounce is reported once SES stops retrying and isn't suppressed automatically.", limits: "Only Amazon SES reports bounces. With a mailbox, bounce notices land in that mailbox." },
  complained: { label: "Complaint", tone: "danger", what: "The recipient marked the email as spam and their mailbox provider told Amazon SES. Mailer suppresses the address.", limits: "Gmail doesn't report individual complaints; its spam rate appears in Google Postmaster Tools. Mailbox providers report none." },
  opened: { label: "Opened", tone: "neutral", what: "Mailer's tracking image loaded.", limits: "Not proof that a person read the email. Apple Mail Privacy Protection and some security tools load images automatically, which over-counts opens; mail apps that block images under-count them." },
  clicked: { label: "Clicked", tone: "neutral", what: "A tracked link was followed through Mailer's redirect.", limits: "Security scanners sometimes follow links before the recipient sees the email." },
  unsubscribed: { label: "Unsubscribed", tone: "warning", what: "The recipient unsubscribed through Mailer's link or one-click unsubscribe in their mail app. Mailer suppresses the contact and records consent as withdrawn." },
};

export const recipientStatusInfo: Record<RecipientStatus, { label: string; tone: "neutral" | "success" | "warning" | "danger" | "info"; help: string }> = {
  delivered: { label: "Delivered", tone: "success", help: "The recipient's server accepted it." },
  bounced: { label: "Bounced", tone: "danger", help: "Couldn't be delivered." },
  deferred: { label: "Delayed", tone: "warning", help: "SES is still retrying." },
  awaiting: { label: "Awaiting result", tone: "neutral", help: "Accepted by SES; no outcome yet." },
  accepted: { label: "Accepted", tone: "info", help: "Accepted by the provider." },
  not_reported: { label: "Accepted · not reported", tone: "info", help: "Accepted by a mailbox provider, which doesn't report delivery." },
  failed: { label: "Failed", tone: "danger", help: "Refused before acceptance." },
};

export const suppressionSourceInfo: Record<SuppressionSource, string> = {
  ses_bounce: "Amazon SES bounce",
  ses_complaint: "Amazon SES complaint",
  unsubscribe_link: "Unsubscribe link",
  one_click_unsubscribe: "One-click unsubscribe",
  import: "Import",
  manual: "Added by your team",
  api: "API",
};

export const unsubscribeMethodInfo: Record<UnsubscribeMethod, string> = {
  link: "Unsubscribe link in the email",
  one_click: "One-click unsubscribe in the mail app",
  manual: "Recorded by your team",
};

export const alertKindInfo: Record<AlertKind, { label: string; what: string }> = {
  bounce_rate: { label: "High bounce rate", what: "Too many messages are bouncing. Usually a list with old or unverified addresses." },
  complaint_rate: { label: "High complaint rate", what: "Too many recipients are marking email as spam." },
  provider_errors: { label: "Sending provider errors", what: "A provider is refusing messages or Mailer's access." },
  domain_auth: { label: "Domain authentication", what: "A sending domain's DKIM, SPF or DMARC records are missing or wrong." },
  account_restriction: { label: "Sending restricted", what: "Sending is paused or limited for this organization or an account." },
  unusual_activity: { label: "Unusual activity", what: "Sending looks very different from your usual pattern." },
};

export const severityTone: Record<AlertSeverity, "danger" | "warning" | "info"> = { critical: "danger", warning: "warning", info: "info" };

export const bounceTypeHelp: Record<string, string> = {
  "Permanent/General": "The receiving server permanently rejected the message.",
  "Permanent/NoEmail": "The address doesn't exist.",
  "Permanent/Suppressed": "Amazon SES didn't send it because the address recently hard-bounced.",
  "Permanent/OnAccountSuppressionList": "The address is on the SES account suppression list.",
  "Transient/General": "Temporary failure; SES stopped retrying.",
  "Transient/MailboxFull": "The recipient's mailbox is full.",
  "Transient/MessageTooLarge": "The message was too large for the receiving server.",
  "Transient/ContentRejected": "The receiving server rejected the content.",
  "Transient/AttachmentRejected": "The receiving server rejected an attachment.",
  "Undetermined/Undetermined": "The receiving server's response didn't say why.",
};

/* ---------- formatting ---------- */

export const fmtN = (n: number) => n.toLocaleString("en-IN");

/** a ÷ b as a percentage string, or "—" when b is 0. */
export function ratio(a: number, b: number, digits = 1) {
  return b ? `${((a / b) * 100).toFixed(digits)}%` : "—";
}

/** A fraction (0.012) as "1.20%". Small rates get more digits. */
export function pctOf(x: number | null | undefined, digits?: number) {
  if (x === null || x === undefined) return "—";
  const d = digits ?? (x < 0.001 ? 3 : x < 0.01 ? 2 : 1);
  return `${(x * 100).toFixed(d)}%`;
}

export function fmtDateTime(iso: string) {
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
}

export function fmtDay(day: string) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/* ---------- dates (organization timezone: Asia/Kolkata) ---------- */

export const ORG_TZ = "Asia/Kolkata";

export function todayInTz(tz = ORG_TZ, now = Date.now()) {
  return new Date(now).toLocaleDateString("en-CA", { timeZone: tz });
}

export function addDays(day: string, n: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 864e5) + 1;
}

export type RangePreset = "7d" | "30d" | "90d" | "custom";

export function presetRange(preset: Exclude<RangePreset, "custom">, today = todayInTz()) {
  const n = preset === "7d" ? 7 : preset === "30d" ? 30 : 90;
  return { from: addDays(today, -(n - 1)), to: today };
}

/* ---------- CSV ---------- */

export function toCsv(rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => {
    if (v === null || v === undefined) return "";
    let s = String(v);
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; // keep spreadsheet apps from running it as a formula
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
}

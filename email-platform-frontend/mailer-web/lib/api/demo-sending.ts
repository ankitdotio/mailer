/**
 * Demo sending pipeline. Mirrors what the backend's provider adapters (SES, Gmail API,
 * Microsoft Graph, Zoho Mail API) write: one normalized OutboundMessage per recipient, with
 * errors mapped to a shared category, a retry decision and the action the customer must take.
 *
 * Nothing here sends email. Message records are derived from the same per-recipient history
 * the analytics module uses, so reports, campaign pages and the message log agree.
 */
import { ApiError } from "./types";
import type {
  AccountSendingHealth,
  Campaign,
  CampaignSending,
  FailureCategory,
  MessagePage,
  MessageQuery,
  MessageStatus,
  OutboundMessage,
  OutboundMessageDetail,
  ProviderCapacity,
  ProviderKey,
  ProviderSendingRules,
  RequiredAction,
  RetryState,
  SendAttempt,
  SendingIssue,
  SendingOperation,
  SendingOverview,
} from "./types";
import type { OrgDetail } from "./types";
import { domainsFor, sendersFor } from "./demo-audience";
import { campaignsFor, sendingOptions } from "./demo-campaigns";
import { demoConnectionsFor } from "./demo-integrations";
import { demoUsage, gate, shape } from "./demo-workspace";
import { apiEvents, hash, hasHistory, recipientsOf, rng, rowsFor } from "./demo-analytics";
import { ROUTES } from "./demo-routes";

type Org = OrgDetail;
type Role = "owner" | "admin" | "editor" | "viewer";
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const RETENTION_DAYS = 30;
const TZ = "Asia/Kolkata";
const wait = (ms = 350) => new Promise((r) => setTimeout(r, ms));
const NAME: Record<ProviderKey, string> = { ses: "Amazon SES", gmail: "Gmail", microsoft: "Microsoft Outlook", zoho: "Zoho Mail" };
const dayOf = (t: number | string) => new Date(t).toLocaleDateString("en-CA", { timeZone: TZ });
const n = (x: number) => x.toLocaleString("en-IN");

/* ================================================================== */
/* Adapter error maps and retry policies                               */
/* ================================================================== */

interface ErrDef {
  httpStatus: number | null;
  category: FailureCategory;
  /** The adapter retries this error on its own. */
  retries: boolean;
  action: RequiredAction;
  message: string;
  meaning: string;
  basis: RetryState["basis"];
}

/**
 * Each adapter maps its provider's errors to Mailer's categories. Keys are the codes the
 * adapter records. Zoho is mapped by HTTP status because Zoho Mail doesn't publish
 * send-specific error codes.
 */
const ERRORS: Record<ProviderKey, Record<string, ErrDef>> = {
  ses: {
    Throttling: { httpStatus: null, category: "rate_limited", retries: true, action: "wait", message: "Throttling: Maximum sending rate exceeded", meaning: "Mailer sent faster than your SES account's per-second rate. SES gives no retry time, so Mailer slows down and retries with backoff, waiting at most 10 minutes between attempts as AWS advises.", basis: "backoff" },
    DailyQuotaExceeded: { httpStatus: null, category: "rate_limited", retries: true, action: "wait", message: "Throttling: Daily message quota exceeded", meaning: "The SES account reached its 24-hour quota. Mailer waits for the quota window to move on, then continues.", basis: "quota_reset" },
    MessageRejected: { httpStatus: 400, category: "permanent", retries: false, action: "review_recipient", message: "MessageRejected", meaning: "SES refused the message before sending, usually because it detected a virus. Retrying the same message won't help.", basis: "none" },
    MailFromDomainNotVerified: { httpStatus: 400, category: "invalid_sender", retries: false, action: "fix_sender", message: "MailFromDomainNotVerifiedException", meaning: "The From address isn't on a verified domain. Fix the domain or sender identity.", basis: "none" },
    SendingPaused: { httpStatus: 400, category: "invalid_sender", retries: false, action: "contact_support", message: "SendingPausedException", meaning: "Sending is paused for this organization's SES account.", basis: "none" },
    ServiceUnavailable: { httpStatus: 503, category: "provider_unavailable", retries: true, action: "wait", message: "503 ServiceUnavailable", meaning: "Amazon SES was unavailable. Mailer retries with backoff.", basis: "backoff" },
  },
  gmail: {
    rateLimitExceeded: { httpStatus: 429, category: "rate_limited", retries: true, action: "wait", message: "429 User-rate limit exceeded (Mail sending)", meaning: "Gmail asked Mailer to slow down. Mailer waits the retry time Gmail returned, then tries again.", basis: "retry_after" },
    dailyLimitExceeded: { httpStatus: 429, category: "rate_limited", retries: true, action: "wait", message: "429 Daily user sending limit exceeded", meaning: "The mailbox reached Google's daily sending limit. This can last hours, so Mailer waits for the rolling 24-hour window rather than retrying quickly. It doesn't switch to another provider.", basis: "quota_reset" },
    invalid_grant: { httpStatus: 400, category: "auth_failure", retries: false, action: "reconnect", message: "invalid_grant", meaning: "Google no longer accepts Mailer's access to this mailbox. Nothing more is sent from it until it's reconnected.", basis: "after_reconnect" },
    invalidArgument: { httpStatus: 400, category: "recipient_rejected", retries: false, action: "review_recipient", message: "400 Invalid To header", meaning: "Gmail didn't accept the recipient address. Check the contact's address.", basis: "none" },
    backendError: { httpStatus: 500, category: "temporary", retries: true, action: "retry", message: "500 Backend Error", meaning: "Gmail had an internal error. Mailer retried with backoff until its retry limit, then stopped.", basis: "backoff" },
    unavailable: { httpStatus: 503, category: "provider_unavailable", retries: true, action: "wait", message: "503 The service is currently unavailable", meaning: "Gmail is temporarily unavailable. Mailer retries with backoff on the same mailbox.", basis: "backoff" },
  },
  microsoft: {
    TooManyRequests: { httpStatus: 429, category: "rate_limited", retries: true, action: "wait", message: "429 TooManyRequests", meaning: "Microsoft Graph throttled the request and returned a Retry-After time. Mailer waits exactly that long.", basis: "retry_after" },
    InvalidAuthenticationToken: { httpStatus: 401, category: "auth_failure", retries: false, action: "reconnect", message: "401 InvalidAuthenticationToken", meaning: "Microsoft no longer accepts Mailer's access to this mailbox. Messages are held until it's reconnected.", basis: "after_reconnect" },
    ErrorSendAsDenied: { httpStatus: 403, category: "invalid_sender", retries: false, action: "fix_sender", message: "403 ErrorSendAsDenied", meaning: "The mailbox isn't allowed to send as this From address.", basis: "none" },
    ErrorInvalidRecipients: { httpStatus: 400, category: "recipient_rejected", retries: false, action: "review_recipient", message: "400 ErrorInvalidRecipients", meaning: "Microsoft didn't accept the recipient address.", basis: "none" },
    ServiceUnavailable: { httpStatus: 503, category: "provider_unavailable", retries: true, action: "wait", message: "503 ServiceUnavailable", meaning: "Microsoft Graph is unavailable. Mailer uses Retry-After when Graph sends it, otherwise backoff.", basis: "retry_after" },
  },
  zoho: {
    "429": { httpStatus: 429, category: "rate_limited", retries: true, action: "wait", message: "429 Too Many Requests", meaning: "Zoho Mail asked Mailer to slow down. Zoho doesn't document a retry time, so Mailer backs off cautiously.", basis: "backoff" },
    "401": { httpStatus: 401, category: "auth_failure", retries: false, action: "reconnect", message: "401 INVALID_OAUTHTOKEN", meaning: "Zoho no longer accepts Mailer's access to this mailbox.", basis: "after_reconnect" },
    "400": { httpStatus: 400, category: "recipient_rejected", retries: false, action: "review_recipient", message: "400 Invalid recipient", meaning: "Zoho Mail didn't accept the recipient address.", basis: "none" },
    "500": { httpStatus: 500, category: "provider_unavailable", retries: true, action: "wait", message: "500 Internal Server Error", meaning: "Zoho Mail had a server error. Mailer retries with backoff.", basis: "backoff" },
  },
};

const MAX_ATTEMPTS: Record<ProviderKey, number> = { ses: 8, gmail: 5, microsoft: 6, zoho: 5 };
const POLICY_SOURCE = "Mailer retry policy (demo values; set by the backend)";

function errDef(p: ProviderKey, code: string): ErrDef {
  return ERRORS[p][code] ?? { httpStatus: null, category: "temporary", retries: false, action: "contact_support", message: code, meaning: `${NAME[p]} returned an error Mailer doesn't recognise. Mailer stopped rather than guess.`, basis: "none" };
}

export async function rules(): Promise<ProviderSendingRules[]> {
  await wait(250);
  const errs = (p: ProviderKey) => Object.values(ERRORS[p]).map((e) => ({ code: e.message, httpStatus: e.httpStatus, category: e.category, retries: e.retries, action: e.action, meaning: e.meaning }));
  return [
    {
      provider: "ses",
      route: ROUTES.ses,
      limits: [
        { label: "Per second", value: "Your account's maximum send rate", source: "Amazon SES account quota (GetAccount)" },
        { label: "Per 24 hours", value: "Your account's daily sending quota", source: "Amazon SES account quota" },
        { label: "Mailer", value: "Your organization's daily limit and monthly plan", source: "Mailer account review and plan" },
      ],
      retry: { retryAfter: "not_sent", strategy: "SES doesn't return a retry time. On “Maximum sending rate exceeded” Mailer slows to the account's send rate and retries with exponential backoff, waiting at most 10 minutes between attempts, as AWS advises. On “Daily message quota exceeded” it waits for the 24-hour window.", maxAttempts: MAX_ATTEMPTS.ses, window: "24 hours", source: POLICY_SOURCE },
      errors: errs("ses"),
      notes: ["SES reports deliveries, bounces and complaints after acceptance; those appear in Analytics."],
    },
    {
      provider: "gmail",
      route: ROUTES.gmail,
      limits: [
        { label: "Per 24 hours (Workspace)", value: "2,000 messages per user, rolling", source: "Google Workspace sending limits" },
        { label: "Per 24 hours (personal Gmail)", value: "Lower; not published", source: "Google" },
        { label: "Per minute", value: "Per-user API quota and concurrent request limit", source: "Gmail API usage limits" },
      ],
      retry: { retryAfter: "honored_when_sent", strategy: "Uses the retry time Gmail returns with a 429 for mail-sending limits; otherwise truncated exponential backoff. Daily-limit errors can last hours, so Mailer waits for the rolling window instead of retrying quickly.", maxAttempts: MAX_ATTEMPTS.gmail, window: "24 hours", source: POLICY_SOURCE },
      errors: errs("gmail"),
      notes: ["A 200 response means Gmail accepted the message. Gmail can still return a limit error for later messages a few minutes after a mailbox goes over its limit.", "Gmail reports acceptance only, not delivery or bounces."],
    },
    {
      provider: "microsoft",
      route: ROUTES.microsoft,
      limits: [
        { label: "Per 24 hours (Exchange Online)", value: "10,000 recipients per mailbox; tenant external limits may be lower", source: "Exchange Online limits" },
        { label: "Per 24 hours (Outlook.com)", value: "Not published", source: "Microsoft" },
        { label: "Throttling", value: "Per app and per mailbox; Graph returns 429 with Retry-After", source: "Microsoft Graph throttling guidance" },
      ],
      retry: { retryAfter: "honored", strategy: "Waits the number of seconds in the Retry-After header from 429 and 503 responses before trying again; exponential backoff when no header is sent.", maxAttempts: MAX_ATTEMPTS.microsoft, window: "24 hours", source: POLICY_SOURCE },
      errors: errs("microsoft"),
      notes: ["Graph's sendMail returns 202 Accepted with no message ID. Mailer records its own message ID instead.", "202 means queued by Microsoft, not delivered."],
    },
    {
      provider: "zoho",
      route: ROUTES.zoho,
      limits: [
        { label: "Per 24 hours", value: "Set dynamically by Zoho, based on reputation", source: "Zoho Mail sending limits" },
        { label: "API", value: "Rate limited; 429 when exceeded", source: "Zoho" },
      ],
      retry: { retryAfter: "honored_when_sent", strategy: "Zoho Mail doesn't document a retry interval. Mailer backs off exponentially, starting at 1 minute and waiting at most 30 minutes, and uses a Retry-After header if Zoho sends one.", maxAttempts: MAX_ATTEMPTS.zoho, window: "24 hours", source: POLICY_SOURCE },
      errors: errs("zoho"),
      notes: ["Errors are mapped by HTTP status, because Zoho Mail doesn't publish send-specific error codes."],
    },
  ];
}

/* ================================================================== */
/* Message records                                                     */
/* ================================================================== */

type Msg = OutboundMessage & { _attempts: () => SendAttempt[]; _day: string; _account: string };

const ops = new Map<string, SendingOperation & { campaignId: string; orgId: string; messageIds: string[] }>();
const opsFor = (org: Org, campaignId: string) => [...ops.values()].filter((o) => o.orgId === org.id && o.campaignId === campaignId).sort((a, b) => (a.requestedAt < b.requestedAt ? 1 : -1));

function providerId(p: ProviderKey, seed: string): { id: string | null; note: string | null } {
  const h = hash(seed).toString(16).padStart(8, "0");
  const h2 = hash(seed + "x").toString(16).padStart(8, "0");
  if (p === "ses") return { id: `010901${h}${h2.slice(0, 2)}-${h2.slice(2, 6)}-${h.slice(0, 4)}-${h2.slice(4, 8)}-${h}${h2.slice(0, 4)}-000000`, note: null };
  if (p === "gmail") return { id: `19${h}${h2}`.slice(0, 16), note: null };
  if (p === "zoho") return { id: `17${(hash(seed) % 1e9).toString().padStart(9, "0")}${(hash(seed + "z") % 1e6).toString().padStart(6, "0")}`, note: null };
  return { id: null, note: "Microsoft Graph accepted the message (202) but returns no message ID. Mailer's own message ID is the reference." };
}

function accountOf(org: Org, c: Campaign): { label: string; id: string } {
  const snd = sendersFor(org).find((x) => x.id === c.senderId);
  if (snd?.source.kind === "domain") return { label: snd.source.domain, id: snd.source.domainId };
  if (snd?.source.kind === "mailbox") return { label: snd.source.mailbox, id: snd.source.connectionId };
  return { label: c.sender?.fromEmail.split("@")[1] ?? "—", id: "" };
}

function attemptsFor(p: ProviderKey, def: ErrDef | null, first: number, count: number, final: "accepted" | "error", seed: string, retryAfterFirst?: number): SendAttempt[] {
  const r = rng(hash(seed));
  const out: SendAttempt[] = [];
  let t = first;
  for (let i = 1; i <= count; i++) {
    const last = i === count;
    const ok = last && final === "accepted";
    const ra = !ok && def?.basis === "retry_after" ? (retryAfterFirst ?? (p === "microsoft" ? 10 : 60)) : null;
    out.push({ n: i, at: new Date(t).toISOString(), outcome: ok ? "accepted" : "error", httpStatus: ok ? (p === "microsoft" ? 202 : 200) : (def?.httpStatus ?? null), code: ok ? null : Object.entries(ERRORS[p]).find(([, e]) => e === def)?.[0] ?? null, retryAfterSeconds: ra, durationMs: 120 + Math.round(r() * 700) });
    t += ra ? ra * 1000 : Math.min(10 * MIN, 2 ** i * 15_000);
  }
  return out;
}

const SYN_FIRST = ["Aarav", "Diya", "Kabir", "Meera", "Rohan", "Isha", "Vihaan", "Arjun", "Sara", "Neha", "Tara", "Dev", "Riya", "Kunal"];
const SYN_LAST = ["Sharma", "Verma", "Gupta", "Mehta", "Iyer", "Reddy", "Nair", "Singh", "Kapoor", "Bose", "Joshi", "Rao"];
const SYN_HOST = ["gmail.com", "outlook.com", "yahoo.co.in", "rediffmail.com", "icloud.com", "hotmail.com"];

const msgCache = new Map<string, Msg[]>();

/** Launch time of a campaign's send, for message timestamps. */
function launchedAt(c: Campaign): number | null {
  if (c.sentAt) return Date.parse(c.sentAt);
  if (c.state === "paused") return Date.now() - 2 * DAY - 3 * HOUR;
  if (c.state === "failed") return Date.parse(c.failure?.at ?? c.updatedAt);
  if (c.state === "queued" || c.state === "cancelled") return Date.parse(c.updatedAt);
  return null;
}

function campaignMessages(org: Org, c: Campaign): Msg[] {
  if (!c.provider || !c.sender || c.state === "draft" || c.state === "scheduled") return [];
  const opSig = opsFor(org, c.id).map((o) => o.id).join(",");
  const key = `${org.id}:${c.id}:${c.state}:${c.recipientCount}:${opSig}:${dayOf(Date.now())}`;
  const hit = msgCache.get(key);
  if (hit) return hit;
  const p = c.provider;
  const start = launchedAt(c);
  if (start === null) return [];
  const acct = accountOf(org, c);
  const now = Date.now();
  const recs = recipientsOf(org, c);
  const requeued = new Set(opsFor(org, c.id).filter((o) => o.status !== "rejected").flatMap((o) => o.messageIds));
  const out: Msg[] = [];
  const launchDay = dayOf(start);
  const createdIso = new Date(start).toISOString();
  const base = (email: string, contactId: string | null, i: number): Omit<Msg, "status" | "timestamps" | "error" | "retry" | "action" | "_attempts" | "providerMessageId" | "providerIdNote"> => ({
    id: `msg_${hash(`${c.id}:${email}:${i}`).toString(36)}${i.toString(36)}`,
    tenantId: org.id,
    idempotencyKey: `${c.id}:${contactId ?? email}`,
    source: "campaign",
    campaignId: c.id,
    campaignName: c.name,
    provider: p,
    sender: { identityId: c.senderId, email: c.sender!.fromEmail, account: acct.label },
    recipient: { email, contactId },
    subject: c.content.subject,
    providerMessageIdHidden: false,
    _day: launchDay,
    _account: acct.id,
  });
  // Retry-After examples on mailbox routes: a few messages were throttled, then accepted.
  const throttledOk = new Set(p === "gmail" || p === "microsoft" ? [3, 11, 17] : []);
  recs.forEach((x, i) => {
    const b = base(x.email, x.contactId, i);
    if (x.status === "failed") {
      const code = x.detail ?? "error";
      const def = errDef(p, code);
      const tries = def.retries ? MAX_ATTEMPTS[p] : 1;
      const attempts = attemptsFor(p, def, x.t0, tries, "error", b.id);
      const failedAt = Date.parse(attempts[attempts.length - 1]!.at);
      const exhausted = def.retries;
      const requeue = requeued.has(b.id);
      out.push({
        ...b,
        status: requeue ? "queued" : "failed",
        providerMessageId: null,
        providerIdNote: null,
        timestamps: { createdAt: createdIso, firstAttemptAt: attempts[0]!.at, lastAttemptAt: attempts[attempts.length - 1]!.at, acceptedAt: null, failedAt: new Date(failedAt).toISOString() },
        error: { category: def.category, providerCode: code, httpStatus: def.httpStatus, providerMessage: def.message, explanation: def.meaning },
        retry: requeue
          ? { willRetry: true, attempt: tries, maxAttempts: tries + MAX_ATTEMPTS[p], nextAttemptAt: null, basis: "none", basisDetail: "Queued again by a retry request. It waits for a send slot." }
          : { willRetry: false, attempt: tries, maxAttempts: MAX_ATTEMPTS[p], nextAttemptAt: null, basis: def.basis === "after_reconnect" ? "after_reconnect" : "none", basisDetail: exhausted ? `Mailer's ${tries} attempts ran out. You can retry it.` : def.basis === "after_reconnect" ? "Not retried. Reconnect the mailbox first." : "Not retried: the same message would be refused again." },
        action: requeue ? "none" : exhausted ? "retry" : def.action,
        _attempts: () => attempts,
      });
      return;
    }
    const throttled = throttledOk.has(i);
    const tdef = throttled ? errDef(p, p === "gmail" ? "rateLimitExceeded" : "TooManyRequests") : null;
    const mk = () => attemptsFor(p, tdef, x.t0, throttled ? 2 : 1, "accepted", b.id);
    const first = new Date(x.t0).toISOString();
    const acc = throttled ? mk()[1]!.at : first;
    const pid = providerId(p, b.id);
    out.push({
      ...b,
      status: "accepted",
      providerMessageId: pid.id,
      providerIdNote: pid.note,
      timestamps: { createdAt: createdIso, firstAttemptAt: first, lastAttemptAt: acc, acceptedAt: acc, failedAt: null },
      error: null,
      retry: null,
      action: "none",
      _attempts: mk,
    });
  });

  // Recipients the campaign hasn't reached.
  const rest = Math.max(0, (c.recipientCount ?? 0) - recs.length);
  const r = rng(hash(c.id + "rest"));
  const throttleN = c.state === "sending" && p === "ses" ? Math.min(rest, 140) : 0;
  for (let j = 0; j < rest; j++) {
    const email = `${SYN_FIRST[Math.floor(r() * SYN_FIRST.length)]}.${SYN_LAST[Math.floor(r() * SYN_LAST.length)]}${j + 7}@${SYN_HOST[Math.floor(r() * SYN_HOST.length)]}`.toLowerCase();
    const b = base(email, null, recs.length + j);
    const ts = { createdAt: createdIso, firstAttemptAt: null, lastAttemptAt: null, acceptedAt: null, failedAt: null };
    if (j < throttleN) {
      const def = errDef(p, "Throttling");
      const attemptsN = 1 + (j % 3);
      const first = now - (8 + (j % 6)) * MIN;
      const attempts = attemptsFor(p, def, first, attemptsN, "error", b.id);
      const next = now + (1 + (j % 9)) * MIN;
      out.push({
        ...b,
        status: "retry_scheduled",
        providerMessageId: null,
        providerIdNote: null,
        timestamps: { ...ts, firstAttemptAt: attempts[0]!.at, lastAttemptAt: attempts[attempts.length - 1]!.at },
        error: { category: def.category, providerCode: "Throttling", httpStatus: def.httpStatus, providerMessage: def.message, explanation: def.meaning },
        retry: { willRetry: true, attempt: attemptsN, maxAttempts: MAX_ATTEMPTS.ses, nextAttemptAt: new Date(next).toISOString(), basis: "backoff", basisDetail: "SES gives no retry time. Mailer's backoff for SES waits up to 10 minutes between attempts." },
        action: "wait",
        _attempts: () => attempts,
      });
      continue;
    }
    const st: MessageStatus = c.state === "paused" ? "held" : c.state === "cancelled" ? "cancelled" : c.state === "failed" ? "not_sent" : "queued";
    const authHold = c.state === "paused" && p !== "ses";
    out.push({
      ...b,
      status: st,
      providerMessageId: null,
      providerIdNote: null,
      timestamps: ts,
      error: null,
      retry:
        st === "held"
          ? { willRetry: false, attempt: 0, maxAttempts: MAX_ATTEMPTS[p], nextAttemptAt: null, basis: authHold ? "after_reconnect" : "none", basisDetail: authHold ? "On hold until the mailbox is reconnected and the campaign is resumed." : "On hold until the campaign is resumed." }
          : null,
      action: st === "held" ? (authHold ? "reconnect" : "none") : "none",
      _attempts: () => [],
    });
  }
  msgCache.set(key, out);
  return out;
}

/** API sends, from the same daily history the analytics module uses. */
function apiMessages(org: Org, from: string, to: string): Msg[] {
  if (!hasHistory(org)) return [];
  const key = `api:${org.id}:${from}:${to}:${dayOf(Date.now())}:${shape(org).kind}`;
  const hit = msgCache.get(key);
  if (hit) return hit;
  const conns = demoConnectionsFor(org);
  const sesSender = sendersFor(org).find((x) => x.provider === "ses" && x.status === "ready");
  const out: Msg[] = [];
  for (const row of rowsFor(org)) {
    if (row.source !== "api" || row.day < from || row.day > to) continue;
    const p = row.provider;
    const mbox = conns.find((x) => x.provider === p && x.status === "connected") ?? conns.find((x) => x.provider === p);
    const sender = p === "ses" ? { identityId: sesSender?.id ?? null, email: "orders@mail.acme.example", account: sesSender?.source.kind === "domain" ? sesSender.source.domain : "mail.acme.example" } : { identityId: null, email: mbox?.email ?? `${p}@acme.example`, account: mbox?.email ?? "" };
    let i = 0;
    for (const e of apiEvents(org, row)) {
      if (!["accepted", "delivered", "deferred", "bounced", "failed"].includes(e.type)) continue;
      if (p !== "ses" && e.type !== "accepted" && e.type !== "failed") continue;
      const id = `msg_${hash(e.id).toString(36)}a${(i++).toString(36)}`;
      const at = Date.parse(e.at);
      const sentAt = at - (e.type === "accepted" || e.type === "failed" ? 0 : 4000);
      const subject = e.detail.startsWith("API · ") ? e.detail.slice(6) : "Transactional message";
      const b = { id, tenantId: org.id, idempotencyKey: `api_${hash(e.id).toString(36)}`, source: "api" as const, campaignId: null, campaignName: null, provider: p, sender, recipient: { email: e.email, contactId: e.contactId }, subject, providerMessageIdHidden: false, _day: row.day, _account: p === "ses" ? (sesSender?.source.kind === "domain" ? sesSender.source.domainId : "") : (mbox?.id ?? "") };
      if (e.type === "failed") {
        const code = e.data?.code ?? "error";
        const def = errDef(p, code);
        const quota = def.basis === "quota_reset";
        const attempts = attemptsFor(p, def, sentAt, quota ? 1 : def.retries ? MAX_ATTEMPTS[p] : 1, "error", id);
        out.push({ ...b, status: "failed", providerMessageId: null, providerIdNote: null, timestamps: { createdAt: new Date(sentAt).toISOString(), firstAttemptAt: attempts[0]!.at, lastAttemptAt: attempts[attempts.length - 1]!.at, acceptedAt: null, failedAt: attempts[attempts.length - 1]!.at }, error: { category: def.category, providerCode: code, httpStatus: def.httpStatus, providerMessage: def.message, explanation: def.meaning }, retry: { willRetry: false, attempt: attempts.length, maxAttempts: MAX_ATTEMPTS[p], nextAttemptAt: null, basis: "none", basisDetail: quota ? "API sends aren't held for the quota window. Your app received this error and can send again later." : def.retries ? "Mailer's attempts ran out." : "Not retried: the same message would be refused again." }, action: def.retries || quota ? "none" : def.action, _attempts: () => attempts });
        continue;
      }
      const pid = providerId(p, id);
      out.push({ ...b, status: "accepted", providerMessageId: pid.id, providerIdNote: pid.note, timestamps: { createdAt: new Date(sentAt).toISOString(), firstAttemptAt: new Date(sentAt).toISOString(), lastAttemptAt: new Date(sentAt).toISOString(), acceptedAt: new Date(sentAt + 600).toISOString(), failedAt: null }, error: null, retry: null, action: "none", _attempts: () => attemptsFor(p, null, sentAt, 1, "accepted", id) });
    }
  }
  // A mailbox with temporary provider errors right now: its newest API sends are waiting to retry.
  const today = dayOf(Date.now());
  if (today >= from && today <= to) {
    for (const cx of conns.filter((x) => x.status === "error")) {
      const def = errDef(cx.provider, cx.provider === "gmail" ? "unavailable" : cx.provider === "microsoft" ? "ServiceUnavailable" : "500");
      for (let k = 0; k < 4; k++) {
        const id = `msg_${hash(cx.id + k).toString(36)}r${k}`;
        const first = Date.now() - (40 - k * 7) * MIN;
        const attempts = attemptsFor(cx.provider, def, first, 2 + (k % 2), "error", id);
        const next = Date.now() + (3 + k * 4) * MIN;
        out.push({ id, tenantId: org.id, idempotencyKey: `api_${id}`, source: "api", campaignId: null, campaignName: null, provider: cx.provider, sender: { identityId: null, email: cx.email, account: cx.email }, recipient: { email: ["ops@northwind.example", "events@contoso.example", "hello@brightlabs.example", "team@fabrikam.example"][k]!, contactId: null }, subject: "Event registration confirmation", status: "retry_scheduled", providerMessageId: null, providerIdNote: null, providerMessageIdHidden: false, timestamps: { createdAt: new Date(first).toISOString(), firstAttemptAt: attempts[0]!.at, lastAttemptAt: attempts[attempts.length - 1]!.at, acceptedAt: null, failedAt: null }, error: { category: def.category, providerCode: cx.provider === "gmail" ? "unavailable" : "ServiceUnavailable", httpStatus: def.httpStatus, providerMessage: def.message, explanation: def.meaning }, retry: { willRetry: true, attempt: attempts.length, maxAttempts: MAX_ATTEMPTS[cx.provider], nextAttemptAt: new Date(next).toISOString(), basis: "backoff", basisDetail: `${NAME[cx.provider]} sent no retry time, so Mailer uses exponential backoff on the same mailbox.` }, action: "wait", _day: today, _account: cx.id, _attempts: () => attempts });
      }
    }
  }
  msgCache.set(key, out);
  return out;
}

function inRetention(c: Campaign) {
  const t = launchedAt(c);
  return t !== null && t >= Date.now() - RETENTION_DAYS * DAY;
}

function allMessages(org: Org, from: string, to: string): Msg[] {
  const camp = campaignsFor(org).filter(inRetention).flatMap((c) => campaignMessages(org, c)).filter((m) => m._day >= from && m._day <= to);
  return [...camp, ...apiMessages(org, from, to)];
}

function present(m: Msg, role: Role): OutboundMessage {
  const { _attempts, _day, _account, ...rest } = m;
  void _attempts;
  void _day;
  void _account;
  const hide = role === "viewer" || role === "editor";
  return { ...rest, providerMessageId: hide ? null : rest.providerMessageId, providerMessageIdHidden: hide && !!rest.providerMessageId };
}

const minDay = () => dayOf(Date.now() - (RETENTION_DAYS - 1) * DAY);

function checkRange(from: string, to: string) {
  if (!from || !to || from > to) throw new ApiError("validation", "Choose a valid date range.");
  if (from < minDay()) throw new ApiError("validation", `Message records are kept for ${RETENTION_DAYS} days. Choose ${minDay()} or later.`);
}

const sortKey = (m: Msg) => m.timestamps.lastAttemptAt ?? m.timestamps.createdAt;

export async function listMessages(org: Org, role: Role, q: MessageQuery): Promise<MessagePage> {
  await gate(org);
  checkRange(q.from, q.to);
  const all = allMessages(org, q.from, q.to);
  const scoped = all.filter((m) => (!q.provider || m.provider === q.provider) && (!q.campaignId || m.campaignId === q.campaignId) && (!q.source || m.source === q.source) && (!q.senderEmail || m.sender.email === q.senderEmail) && (!q.q || m.recipient.email.includes(q.q.trim().toLowerCase())) && (!q.category || m.error?.category === q.category));
  const counts: Partial<Record<MessageStatus, number>> = {};
  for (const m of scoped) counts[m.status] = (counts[m.status] ?? 0) + 1;
  const items = scoped.filter((m) => !q.status || m.status === q.status).sort((a, b) => (sortKey(a) < sortKey(b) ? 1 : -1));
  const senders = [...new Set(all.map((m) => m.sender.email))].sort();
  const pageSize = Math.min(100, Math.max(1, q.pageSize));
  const page = Math.max(1, q.page);
  return { items: items.slice((page - 1) * pageSize, page * pageSize).map((m) => present(m, role)), total: items.length, page, pageSize, counts, senders, dataThrough: new Date(Date.now() - 30_000).toISOString() };
}

export async function getMessage(org: Org, role: Role, id: string): Promise<OutboundMessageDetail> {
  await gate(org);
  const m = allMessages(org, minDay(), dayOf(Date.now())).find((x) => x.id === id);
  if (!m) throw new ApiError("not_found", "That message isn't in this organization's records, or it's older than 30 days.");
  return { ...present(m, role), attempts: m._attempts() };
}

export function exportMessages(org: Org, role: Role, q: Omit<MessageQuery, "page" | "pageSize">): Blob {
  checkRange(q.from, q.to);
  const rows = allMessages(org, q.from, q.to).filter((m) => (!q.provider || m.provider === q.provider) && (!q.campaignId || m.campaignId === q.campaignId) && (!q.source || m.source === q.source) && (!q.senderEmail || m.sender.email === q.senderEmail) && (!q.status || m.status === q.status) && (!q.q || m.recipient.email.includes(q.q.toLowerCase())));
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = ["Mailer message ID", "Created", "Provider", "Source", "Campaign", "Sender", "Recipient", "Status", "Failure category", "Provider error", "Next attempt", "Provider message ID"];
  const lines = rows.map((m) => {
    const v = present(m, role);
    return [v.id, v.timestamps.createdAt, NAME[v.provider], v.source, v.campaignName ?? "", v.sender.email, v.recipient.email, v.status, v.error?.category ?? "", v.error?.providerMessage ?? "", v.retry?.nextAttemptAt ?? "", v.providerMessageIdHidden ? "(hidden for your role)" : (v.providerMessageId ?? "")].map(esc).join(",");
  });
  return new Blob([[head.join(","), ...lines].join("\n")], { type: "text/csv" });
}

/* ================================================================== */
/* Campaign sending status                                             */
/* ================================================================== */

function countsOf(list: Msg[]): Record<MessageStatus, number> {
  const c: Record<MessageStatus, number> = { queued: 0, sending: 0, retry_scheduled: 0, held: 0, accepted: 0, failed: 0, cancelled: 0, not_sent: 0 };
  for (const m of list) c[m.status]++;
  return c;
}

function capacityFor(org: Org, c: Campaign): { capacity: ProviderCapacity | null; account: CampaignSending["account"] } {
  const opt = sendingOptions(org, c).find((o) => o.provider === c.provider);
  const acct = accountOf(org, c);
  const a = opt?.accounts.find((x) => x.id === acct.id) ?? (opt?.route.capacityScope === "shared" ? opt.accounts.find((x) => x.status === "ready") : undefined);
  return { capacity: a?.capacity ?? null, account: { id: acct.id, label: acct.label, status: a?.status ?? "unavailable", statusReason: a?.statusReason } };
}

function summarize(org: Org, c: Campaign, slug: string): CampaignSending {
  const p = c.provider!;
  const msgs = campaignMessages(org, c);
  const counts = countsOf(msgs);
  const recipients = c.recipientCount ?? msgs.length;
  const { capacity, account } = capacityFor(org, c);
  const usage = demoUsage(org);
  const failed = msgs.filter((m) => m.status === "failed");
  const groups = new Map<FailureCategory, { count: number; retriable: boolean; action: RequiredAction }>();
  for (const m of failed) {
    const k = m.error!.category;
    const g = groups.get(k) ?? { count: 0, retriable: false, action: m.action };
    g.count++;
    if (m.action === "retry") g.retriable = true;
    groups.set(k, g);
  }
  const retriableFailed = failed.filter((m) => m.action === "retry").length;
  const retrying = msgs.filter((m) => m.status === "retry_scheduled");
  const nextAt = retrying.map((m) => m.retry!.nextAttemptAt!).sort()[0] ?? null;
  const running = (c.state === "sending" || c.state === "queued") && counts.queued + counts.retry_scheduled + counts.sending > 0;
  const integ = `/app/${slug}/integrations/${p}`;
  let issue: SendingIssue | null = null;
  let stateDetail = "";
  const authFail = msgs.find((m) => m.error?.category === "auth_failure");
  switch (c.state) {
    case "queued":
      stateDetail = `Waiting for a send slot on ${NAME[p]}. ${n(counts.queued)} messages are queued; none has been sent yet.`;
      break;
    case "sending":
      stateDetail = `${NAME[p]} has accepted ${n(counts.accepted)} of ${n(recipients)}. ${n(counts.queued)} queued${counts.retry_scheduled ? `, ${n(counts.retry_scheduled)} waiting to retry` : ""}.`;
      if (retrying.length) {
        const e = retrying[0]!.error!;
        issue = { category: e.category, title: `${NAME[p]} is throttling this campaign`, detail: `${NAME[p]} returned “${e.providerMessage}” for ${n(retrying.length)} messages. Mailer slowed down and retries them on ${NAME[p]}.`, willRetry: true, nextAttemptAt: nextAt, action: "wait", actionHref: null, affected: retrying.length };
      }
      break;
    case "paused":
      stateDetail = `Paused. ${n(counts.held)} messages are on hold and won't be sent until the campaign is resumed.`;
      if (authFail) issue = { category: "auth_failure", title: `${NAME[p]} refused Mailer's access to ${account.label}`, detail: `${NAME[p]} returned “${authFail.error!.providerMessage}”. Mailer paused the campaign. ${n(counts.held)} messages are on hold; they're sent only after you reconnect the mailbox and resume. Mailer won't send them through another provider.`, willRetry: false, nextAttemptAt: null, action: "reconnect", actionHref: integ, affected: counts.held };
      break;
    case "failed":
      stateDetail = `Stopped. ${n(counts.not_sent)} messages weren't sent.`;
      issue = authFail
        ? { category: "auth_failure", title: `${NAME[p]} refused the first message`, detail: `${NAME[p]} returned “${authFail.error!.providerMessage}”. ${authFail.error!.explanation} Nothing was accepted, so no one received this campaign. Reconnect the mailbox, then duplicate the campaign to send it.`, willRetry: false, nextAttemptAt: null, action: "reconnect", actionHref: integ, affected: recipients }
        : { category: "permanent", title: "This campaign failed", detail: c.failure?.reason ?? "The provider refused it.", willRetry: false, nextAttemptAt: null, action: "contact_support", actionHref: `/app/${slug}/help`, affected: recipients };
      break;
    case "partially_sent": {
      stateDetail = `Finished. ${NAME[p]} accepted ${n(counts.accepted)} of ${n(recipients)}; ${n(counts.failed)} weren't accepted.`;
      const perm = failed.length - retriableFailed;
      issue = { category: retriableFailed ? "temporary" : (failed[0]?.error?.category ?? "permanent"), title: `${n(failed.length)} messages weren't accepted by ${NAME[p]}`, detail: [retriableFailed ? `${n(retriableFailed)} hit temporary errors and ran out of retries; you can retry them on ${NAME[p]}.` : "", perm ? `${n(perm)} were refused for reasons a retry won't fix, such as invalid addresses. Fix those contacts first.` : ""].filter(Boolean).join(" "), willRetry: false, nextAttemptAt: null, action: retriableFailed ? "retry" : "review_recipient", actionHref: null, affected: failed.length };
      break;
    }
    case "sent":
      stateDetail = `Finished. ${NAME[p]} accepted ${n(counts.accepted)} of ${n(recipients)}.`;
      break;
    case "cancelled":
      stateDetail = `Cancelled before sending. ${n(counts.cancelled)} messages won't be sent.`;
      break;
    default:
      stateDetail = "";
  }
  const reached = counts.accepted + counts.failed + counts.retry_scheduled;
  return {
    campaignId: c.id,
    state: c.state,
    provider: p,
    route: ROUTES[p],
    sender: { identityId: c.senderId, name: c.sender?.fromName ?? "", email: c.sender?.fromEmail ?? "" },
    account,
    recipients,
    counts,
    capacity,
    usage: { planMessages: recipients, planRemaining: Math.max(0, usage.limit - usage.used), providerNote: ROUTES[p].limitNote },
    running,
    stateDetail,
    stoppedAt: c.state === "paused" || c.state === "failed" ? (reached ? "sending" : "queued") : c.state === "cancelled" ? (c.stats ? "sending" : "scheduled") : undefined,
    issue,
    failures: [...groups.entries()].map(([category, g]) => ({ category, count: g.count, willRetry: false, action: g.action, retriable: g.retriable })),
    retriableFailed,
    operations: opsFor(org, c.id).map(({ campaignId: _c, orgId: _o, messageIds: _m, ...o }) => {
      void _c;
      void _o;
      void _m;
      return o;
    }),
    updatedAt: new Date(Date.now() - 30_000).toISOString(),
  };
}

function findCampaign(org: Org, id: string) {
  const c = campaignsFor(org).find((x) => x.id === id);
  if (!c) throw new ApiError("not_found", "That campaign doesn't exist in this organization.");
  return c;
}

export async function campaignSending(org: Org, slug: string, id: string): Promise<CampaignSending> {
  await gate(org);
  const c = findCampaign(org, id);
  if (!c.provider || c.state === "draft" || c.state === "scheduled") throw new ApiError("validation", c.state === "scheduled" ? "This campaign hasn't been launched yet. Its sending status appears once it's queued." : "Drafts have no sending status yet.");
  return summarize(org, c, slug);
}

export async function retryFailed(org: Org, actor: { name: string }, slug: string, id: string, input: { idempotencyKey: string }): Promise<SendingOperation> {
  await wait(450);
  const key = input.idempotencyKey?.trim();
  if (!key) throw new ApiError("validation", "An idempotency key is required.");
  const seen = ops.get(`${org.id}:${key}`);
  if (seen) {
    if (seen.campaignId !== id) throw new ApiError("conflict", "This idempotency key was already used for another campaign.");
    const { campaignId: _c, orgId: _o, messageIds: _m, ...o } = seen;
    void _c;
    void _o;
    void _m;
    return o;
  }
  const c = findCampaign(org, id);
  if (opsFor(org, id).some((o) => o.status === "accepted")) throw new ApiError("conflict", "A retry for this campaign is already queued. Wait for it to finish before retrying again.");
  if (!["partially_sent", "sending", "paused"].includes(c.state)) throw new ApiError("validation", "Only campaigns with failed messages can be retried.");
  const s = summarize(org, c, slug);
  if (!s.retriableFailed) throw new ApiError("validation", "No failed messages can be retried. Messages refused for permanent reasons need the address or sender fixed first.");
  if (s.account.status !== "ready") throw new ApiError("validation", `${s.account.label} can't send right now${s.account.statusReason ? `: ${s.account.statusReason.toLowerCase()}` : ""}. Fix it first. Mailer won't retry through another provider.`);
  const ids = campaignMessages(org, c).filter((m) => m.status === "failed" && m.action === "retry").map((m) => m.id);
  const op = { id: `op_${hash(key).toString(36)}`, kind: "retry_failed" as const, idempotencyKey: key, status: "accepted" as const, messages: ids.length, detail: `Re-queued ${n(ids.length)} messages on ${NAME[c.provider!]} from ${c.sender?.fromEmail}. In this demo no worker runs, so they stay queued.`, requestedBy: actor.name, requestedAt: new Date().toISOString(), campaignId: id, orgId: org.id, messageIds: ids };
  ops.set(`${org.id}:${key}`, op);
  c.state = "sending";
  const { campaignId: _c, orgId: _o, messageIds: _m, ...o } = op;
  void _c;
  void _o;
  void _m;
  return o;
}

/* ================================================================== */
/* Overview                                                            */
/* ================================================================== */

export async function overview(org: Org, slug: string): Promise<SendingOverview> {
  await gate(org);
  const today = dayOf(Date.now());
  const yesterday = dayOf(Date.now() - DAY);
  const campaigns = campaignsFor(org);
  const live = campaigns.filter((c) => c.provider && ["queued", "sending", "paused", "partially_sent", "failed"].includes(c.state) && inRetention(c));
  const accounts: AccountSendingHealth[] = [];
  const usage = demoUsage(org);
  const msgsByAccount = (id: string) => live.flatMap((c) => campaignMessages(org, c)).concat(apiMessages(org, today, today)).filter((m) => m._account === id);

  const verified = domainsFor(org).filter((d) => d.status === "verified");
  if (verified.length) {
    const sesOpt = sendingOptions(org, { ...(campaigns[0] ?? ({} as Campaign)), provider: "ses", type: "broadcast", audience: { listIds: [], segmentIds: [] } } as Campaign).find((o) => o.provider === "ses");
    const ids = new Set(verified.map((d) => d.id));
    const mine = live.filter((c) => c.provider === "ses").flatMap((c) => campaignMessages(org, c)).filter((m) => ids.has(m._account));
    const retrying = mine.filter((m) => m.status === "retry_scheduled");
    const queued = mine.filter((m) => m.status === "queued").length;
    const next = retrying.map((m) => m.retry!.nextAttemptAt!).sort()[0] ?? null;
    accounts.push({
      provider: "ses",
      accountId: "ses",
      label: verified.map((d) => d.domain).join(", "),
      route: "domain",
      state: usage.restricted ? "restricted" : retrying.length ? "throttled" : queued ? "sending" : "idle",
      detail: usage.restricted ? "Sending is paused for this organization while a deliverability issue is reviewed. Queued SES messages wait; they aren't moved to a mailbox." : retrying.length ? `SES returned “Maximum sending rate exceeded”. Mailer slowed to your account's send rate; ${n(retrying.length)} messages retry with backoff.` : queued ? "Sending normally." : "No messages waiting.",
      resumesAt: usage.restricted ? null : next,
      resumeBasis: usage.restricted ? null : next ? "backoff" : null,
      queued,
      retrying: retrying.length,
      capacity: sesOpt?.accounts.find((a) => a.status === "ready")?.capacity ?? null,
      action: usage.restricted ? "contact_support" : "none",
      actionHref: usage.restricted ? `/app/${slug}/help` : null,
    });
  }
  const opts = sendingOptions(org, { ...(campaigns[0] ?? ({} as Campaign)), provider: "gmail", type: "outreach", audience: { listIds: [], segmentIds: [] } } as Campaign);
  for (const cx of demoConnectionsFor(org)) {
    const mine = msgsByAccount(cx.id);
    const retrying = mine.filter((m) => m.status === "retry_scheduled");
    const queued = mine.filter((m) => m.status === "queued" || m.status === "held").length;
    const cap = opts.find((o) => o.provider === cx.provider)?.accounts.find((a) => a.id === cx.id)?.capacity ?? null;
    const atLimit = cap?.remainingToday === 0;
    const integ = `/app/${slug}/integrations/${cx.provider}`;
    const next = retrying.map((m) => m.retry!.nextAttemptAt!).sort()[0] ?? null;
    const base = { provider: cx.provider, accountId: cx.id, label: cx.email, route: "mailbox" as const, queued, retrying: retrying.length, capacity: cap };
    if (cx.status === "expired" || cx.status === "needs_reauth")
      accounts.push({ ...base, state: "needs_reauth", detail: `${cx.statusReason ?? "The provider needs you to sign in again."} ${queued ? `${n(queued)} messages are on hold.` : "Nothing is waiting."}`, resumesAt: null, resumeBasis: "after_reconnect", action: "reconnect", actionHref: integ });
    else if (cx.status === "revoked") accounts.push({ ...base, state: "disconnected", detail: `${cx.statusReason ?? "Access was removed."} Nothing can be sent from this mailbox until it's connected again.`, resumesAt: null, resumeBasis: "after_reconnect", action: "reconnect", actionHref: integ });
    else if (cx.status === "error") accounts.push({ ...base, state: "provider_outage", detail: `${cx.statusReason ?? "The provider returned temporary errors."} Sends from this mailbox are retrying with backoff on the same provider.`, resumesAt: next, resumeBasis: next ? "backoff" : null, action: "wait", actionHref: `/app/${slug}/sending/activity?status=retry_scheduled` });
    else if (atLimit) accounts.push({ ...base, state: "quota_reached", detail: "The mailbox reached its daily sending limit. Mailer waits for the rolling 24-hour window.", resumesAt: null, resumeBasis: "quota_reset", action: "wait", actionHref: null });
    else accounts.push({ ...base, state: queued ? "sending" : "idle", detail: cap?.dailyLimit ? `${n(cap.sentToday)} of ${n(cap.dailyLimit)} sent in the last 24 hours.` : "Sending normally.", resumesAt: null, resumeBasis: null, action: "none", actionHref: null });
  }

  const recent = allMessages(org, yesterday, today).filter((m) => Date.parse(sortKey(m)) >= Date.now() - DAY);
  const last24h: Partial<Record<MessageStatus, number>> = {};
  for (const m of recent) last24h[m.status] = (last24h[m.status] ?? 0) + 1;
  const cats = new Map<FailureCategory, number>();
  for (const m of recent) if (m.error && (m.status === "failed" || m.status === "retry_scheduled")) cats.set(m.error.category, (cats.get(m.error.category) ?? 0) + 1);
  const order = { queued: 0, sending: 1, paused: 2, partially_sent: 3, failed: 4 } as Record<string, number>;
  return {
    accounts,
    campaigns: live
      .sort((a, b) => (order[a.state] ?? 9) - (order[b.state] ?? 9))
      .map((c) => {
        const s = summarize(org, c, slug);
        return { id: c.id, name: c.name, state: c.state, provider: c.provider, sending: { counts: s.counts, recipients: s.recipients, running: s.running, issue: s.issue, retriableFailed: s.retriableFailed } };
      }),
    last24h,
    failures24h: [...cats.entries()].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count),
    dataThrough: new Date(Date.now() - 30_000).toISOString(),
  };
}


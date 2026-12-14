/**
 * Shared catalogue for domains, senders and contacts: labels, validation and
 * the segment rule language. Used by the UI, and by the demo transport to
 * evaluate segments the same way the API is expected to.
 */
import type {
  ConsentStatus,
  Contact,
  CustomFieldDef,
  CustomFieldType,
  DnsRecordKind,
  DnsRecordStatus,
  DomainStatus,
  SegmentCondition,
  SegmentDefinition,
  SenderStatus,
  SuppressionReason,
} from "@/lib/api/types";

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

const EMAIL_RE = /^[^\s@"(),:;<>[\]\\]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export function isEmail(v: string) {
  const s = v.trim();
  if (s.length > 254 || !EMAIL_RE.test(s)) return false;
  const [local] = s.split("@");
  return !!local && local.length <= 64 && !local.startsWith(".") && !local.endsWith(".") && !local.includes("..");
}

export function normalizeDomain(v: string) {
  return v
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/\.$/, "");
}

/** Mailbox providers' consumer domains: Mailer can't verify these with DNS. */
const FREEMAIL = ["gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "yahoo.com", "yahoo.co.in", "icloud.com", "zoho.com", "zohomail.in", "rediffmail.com", "proton.me", "protonmail.com", "aol.com"];

export function domainError(v: string): string | undefined {
  const d = normalizeDomain(v);
  if (!d) return "Enter the domain you want to send from.";
  if (d.includes("@")) return "Enter just the domain, without a mailbox name. For example: mail.yourbrand.com.";
  if (d.length > 253 || !/^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d)) return "That doesn't look like a domain. For example: mail.yourbrand.com.";
  if (FREEMAIL.includes(d)) return `You can't verify ${d}: it belongs to the mailbox provider. Connect that mailbox in Integrations instead, or use a domain you own.`;
  return undefined;
}

export function fromNameError(v: string): string | undefined {
  const s = v.trim();
  if (!s) return "Enter the name recipients will see.";
  if (s.length > 64) return "Keep the name to 64 characters or fewer.";
  if (/[<>"\r\n]/.test(s)) return "The name can't contain < > \" or line breaks.";
  return undefined;
}

/* ------------------------------------------------------------------ */
/* Labels                                                              */
/* ------------------------------------------------------------------ */

type Tone = "success" | "warning" | "danger" | "neutral" | "info" | "accent";

export const domainStatusInfo: Record<DomainStatus, { label: string; tone: Tone }> = {
  verified: { label: "Verified", tone: "success" },
  pending: { label: "Pending verification", tone: "warning" },
  failed: { label: "Verification failed", tone: "danger" },
  temporary_failure: { label: "Check failed temporarily", tone: "warning" },
};

export const recordStatusInfo: Record<DnsRecordStatus, { label: string; tone: Tone }> = {
  verified: { label: "Found", tone: "success" },
  pending: { label: "Waiting", tone: "warning" },
  not_found: { label: "Not found", tone: "danger" },
  mismatch: { label: "Value doesn't match", tone: "danger" },
  optional: { label: "Not added", tone: "neutral" },
};

export const recordKindInfo: Record<DnsRecordKind, { label: string; purpose: string; detail: string }> = {
  dkim: {
    label: "DKIM",
    purpose: "Signs your email so receivers can check it really came from your domain.",
    detail: "Amazon SES verifies the domain when all three DKIM CNAME records are found. They point to keys SES rotates for you, so publish them exactly as shown.",
  },
  mail_from_mx: {
    label: "Return-path (MX)",
    purpose: "Receives bounces for your custom MAIL FROM domain.",
    detail: "The MX record sends bounce notifications for the return-path subdomain to Amazon SES. It only applies to the MAIL FROM subdomain, never to your main domain, so it doesn't affect where your normal email is delivered.",
  },
  spf: {
    label: "SPF (return-path)",
    purpose: "Authorises Amazon SES to send for the return-path subdomain, so SPF aligns with your domain.",
    detail: "This SPF record goes on the MAIL FROM subdomain only. If that subdomain already has an SPF record, merge the include into it: a host can have only one SPF record.",
  },
  dmarc: {
    label: "DMARC",
    purpose: "Tells receivers what to do when SPF and DKIM don't align, and where to send reports.",
    detail: "DMARC is published on your organizational domain and covers its subdomains. If you already have a DMARC record, keep it and don't add a second one. Start with p=none and tighten once reports look clean.",
  },
};

export const senderStatusInfo: Record<SenderStatus, { label: string; tone: Tone }> = {
  ready: { label: "Ready", tone: "success" },
  domain_pending: { label: "Domain pending", tone: "warning" },
  domain_failed: { label: "Domain failed", tone: "danger" },
  mailbox_attention: { label: "Reconnect mailbox", tone: "danger" },
  source_removed: { label: "Source removed", tone: "danger" },
};

export const consentInfo: Record<ConsentStatus, { label: string; tone: Tone; description: string }> = {
  granted: { label: "Consent given", tone: "success", description: "Marketing consent is recorded with its source." },
  pending: { label: "Awaiting confirmation", tone: "warning", description: "Asked to confirm (double opt-in) but hasn't yet." },
  not_recorded: { label: "Not recorded", tone: "neutral", description: "No marketing consent on record. Don't send marketing to this contact." },
  withdrawn: { label: "Withdrawn", tone: "danger", description: "The contact withdrew consent." },
};

export const suppressionInfo: Record<SuppressionReason, { label: string; description: string }> = {
  hard_bounce: { label: "Hard bounce", description: "The address doesn't exist or permanently rejects mail. Sending again would hurt your reputation." },
  complaint: { label: "Spam complaint", description: "The recipient marked a message as spam. Mailer won't email them again." },
  unsubscribed: { label: "Unsubscribed", description: "The contact used an unsubscribe link. Only they can opt back in." },
  manual: { label: "Suppressed by your team", description: "Someone in your organization stopped email to this contact. It can be lifted." },
  invalid_address: { label: "Invalid address", description: "The address isn't valid, so it can't receive email." },
};

/* ------------------------------------------------------------------ */
/* Segment rules                                                       */
/* ------------------------------------------------------------------ */

export type FieldKind = CustomFieldType | "status" | "consent" | "list" | "activity";

export interface SegmentField {
  id: string;
  label: string;
  kind: FieldKind;
  group: "Contact" | "Custom fields" | "Subscription" | "Activity";
}

export interface SegmentOp {
  id: string;
  label: string;
  /** What the value input looks like. */
  input: "none" | "text" | "number" | "date" | "days" | "status" | "consent" | "list" | "boolean";
}

const textOps: SegmentOp[] = [
  { id: "is", label: "is", input: "text" },
  { id: "is_not", label: "is not", input: "text" },
  { id: "contains", label: "contains", input: "text" },
  { id: "not_contains", label: "doesn't contain", input: "text" },
  { id: "starts_with", label: "starts with", input: "text" },
  { id: "ends_with", label: "ends with", input: "text" },
  { id: "empty", label: "is empty", input: "none" },
  { id: "not_empty", label: "is not empty", input: "none" },
];

export const opsFor: Record<FieldKind, SegmentOp[]> = {
  text: textOps,
  number: [
    { id: "eq", label: "equals", input: "number" },
    { id: "neq", label: "doesn't equal", input: "number" },
    { id: "gt", label: "is more than", input: "number" },
    { id: "lt", label: "is less than", input: "number" },
    { id: "empty", label: "is empty", input: "none" },
    { id: "not_empty", label: "is not empty", input: "none" },
  ],
  date: [
    { id: "before", label: "is before", input: "date" },
    { id: "after", label: "is after", input: "date" },
    { id: "within_days", label: "is in the last", input: "days" },
    { id: "empty", label: "is empty", input: "none" },
  ],
  boolean: [
    { id: "is_true", label: "is yes", input: "none" },
    { id: "is_false", label: "is no", input: "none" },
  ],
  status: [
    { id: "is", label: "is", input: "status" },
    { id: "is_not", label: "is not", input: "status" },
  ],
  consent: [
    { id: "is", label: "is", input: "consent" },
    { id: "is_not", label: "is not", input: "consent" },
  ],
  list: [
    { id: "in", label: "is in", input: "list" },
    { id: "not_in", label: "is not in", input: "list" },
  ],
  activity: [
    { id: "within_days", label: "in the last", input: "days" },
    { id: "not_within_days", label: "not in the last", input: "days" },
  ],
};

export function segmentFields(custom: CustomFieldDef[]): SegmentField[] {
  return [
    { id: "email", label: "Email", kind: "text", group: "Contact" },
    { id: "first_name", label: "First name", kind: "text", group: "Contact" },
    { id: "last_name", label: "Last name", kind: "text", group: "Contact" },
    { id: "phone", label: "Phone", kind: "text", group: "Contact" },
    { id: "created_at", label: "Date added", kind: "date", group: "Contact" },
    ...custom.map((f) => ({ id: `field:${f.key}`, label: f.label, kind: f.type, group: "Custom fields" as const })),
    { id: "status", label: "Status", kind: "status", group: "Subscription" },
    { id: "consent", label: "Marketing consent", kind: "consent", group: "Subscription" },
    { id: "list", label: "List", kind: "list", group: "Subscription" },
    { id: "opened", label: "Opened a campaign", kind: "activity", group: "Activity" },
    { id: "clicked", label: "Clicked a campaign", kind: "activity", group: "Activity" },
  ];
}

/** Returns an error for an incomplete condition, or undefined. */
export function conditionError(c: SegmentCondition, fields: SegmentField[]): string | undefined {
  const f = fields.find((x) => x.id === c.field);
  if (!f) return "Choose a field.";
  const op = opsFor[f.kind].find((o) => o.id === c.op);
  if (!op) return "Choose a condition.";
  if (op.input === "none") return undefined;
  if (c.value === undefined || c.value === null || c.value === "") return "Enter a value.";
  if ((op.input === "number" || op.input === "days") && !Number.isFinite(Number(c.value))) return "Enter a number.";
  if (op.input === "days" && (Number(c.value) < 1 || !Number.isInteger(Number(c.value)))) return "Enter a whole number of days, 1 or more.";
  return undefined;
}

export function definitionErrors(def: SegmentDefinition, fields: SegmentField[]) {
  const errors: Record<string, string> = {};
  def.groups.forEach((g) => g.conditions.forEach((c) => {
    const e = conditionError(c, fields);
    if (e) errors[c.id] = e;
  }));
  return errors;
}

export interface ContactFacts {
  contact: Contact;
  /** ISO times of the contact's opens and clicks. */
  opens: string[];
  clicks: string[];
}

const DAY = 864e5;

function fieldValue(f: ContactFacts, field: string): unknown {
  const c = f.contact;
  switch (field) {
    case "email":
      return c.email;
    case "first_name":
      return c.firstName;
    case "last_name":
      return c.lastName;
    case "phone":
      return c.phone;
    case "created_at":
      return c.createdAt;
    case "status":
      return c.status;
    case "consent":
      return c.consent.status;
    default:
      return field.startsWith("field:") ? c.fields[field.slice(6)] : undefined;
  }
}

export function matchCondition(f: ContactFacts, cond: SegmentCondition, now = Date.now()): boolean {
  const v = cond.value;
  if (cond.field === "list") return cond.op === "in" ? f.contact.listIds.includes(String(v)) : !f.contact.listIds.includes(String(v));
  if (cond.field === "opened" || cond.field === "clicked") {
    const since = now - Number(v) * DAY;
    const hit = (cond.field === "opened" ? f.opens : f.clicks).some((t) => Date.parse(t) >= since);
    return cond.op === "within_days" ? hit : !hit;
  }
  const raw = fieldValue(f, cond.field);
  const empty = raw === null || raw === undefined || raw === "";
  switch (cond.op) {
    case "empty":
      return empty;
    case "not_empty":
      return !empty;
    case "is_true":
      return raw === true;
    case "is_false":
      return raw !== true;
  }
  if (empty) return cond.op === "is_not" || cond.op === "not_contains" || cond.op === "neq";
  const s = String(raw).toLowerCase();
  const t = String(v ?? "").toLowerCase();
  switch (cond.op) {
    case "is":
      return s === t;
    case "is_not":
      return s !== t;
    case "contains":
      return s.includes(t);
    case "not_contains":
      return !s.includes(t);
    case "starts_with":
      return s.startsWith(t);
    case "ends_with":
      return s.endsWith(t);
    case "eq":
      return Number(raw) === Number(v);
    case "neq":
      return Number(raw) !== Number(v);
    case "gt":
      return Number(raw) > Number(v);
    case "lt":
      return Number(raw) < Number(v);
    case "before":
      return Date.parse(String(raw)) < Date.parse(String(v));
    case "after":
      return Date.parse(String(raw)) > Date.parse(String(v)) + DAY - 1;
    case "within_days":
      return Date.parse(String(raw)) >= now - Number(v) * DAY;
  }
  return false;
}

export function matchDefinition(f: ContactFacts, def: SegmentDefinition, now = Date.now()) {
  const groups = def.groups.filter((g) => g.conditions.length > 0);
  if (!groups.length) return true;
  const test = (g: (typeof groups)[number]) => (g.match === "all" ? g.conditions.every((c) => matchCondition(f, c, now)) : g.conditions.some((c) => matchCondition(f, c, now)));
  return def.match === "all" ? groups.every(test) : groups.some(test);
}

/* ------------------------------------------------------------------ */
/* Formatting                                                          */
/* ------------------------------------------------------------------ */

export function contactName(c: Pick<Contact, "firstName" | "lastName">) {
  return [c.firstName, c.lastName].filter(Boolean).join(" ");
}

export function formatDateTime(iso?: string) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
}

export function formatDay(iso?: string) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function formatFieldValue(v: unknown, type?: CustomFieldType) {
  if (v === null || v === undefined || v === "") return "—";
  if (type === "boolean") return v === true ? "Yes" : "No";
  if (type === "date") return formatDay(String(v));
  if (type === "number") return Number(v).toLocaleString("en-IN");
  return String(v);
}

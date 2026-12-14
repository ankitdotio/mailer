/**
 * DEMO STORE for domains, sender identities, contacts, lists, segments and
 * imports. In-memory, per organization, reset on reload, and labelled
 * "Demo data" everywhere in the UI. It follows the same rules the API must
 * enforce (validation, consent, suppression, permissions) so the screens can
 * be exercised end to end without a backend.
 *
 * What it never does: look up real DNS or talk to Amazon SES. Domain checks in
 * demo mode report what the demo store holds; the labelled "Simulate" panel on
 * a domain stands in for SES's answer.
 */
import {
  conditionError,
  definitionErrors,
  domainError,
  fromNameError,
  isEmail,
  matchDefinition,
  normalizeDomain,
  segmentFields,
  type ContactFacts,
} from "@/lib/audience";
import { parseUpload } from "./demo-file";
import { demoConnectionsFor } from "./demo-integrations";
import { gate, shape, type DemoOrgView } from "./demo-workspace";
import {
  ApiError,
  type AddDomainInput,
  type BulkResult,
  type ConsentInput,
  type ConsentRecord,
  type Contact,
  type ContactActivity,
  type ContactBulkAction,
  type ContactCampaignHistory,
  type ContactFilter,
  type ContactInput,
  type ContactList,
  type ContactPage,
  type ContactProfile,
  type ContactQuery,
  type ContactSelection,
  type ContactsSummary,
  type CustomFieldDef,
  type CustomFieldValue,
  type Domain,
  type DomainCheckRun,
  type DomainDnsRecord,
  type DomainHealth,
  type DomainRemovalImpact,
  type DomainRow,
  type DnsRecordStatus,
  type ImportConfig,
  type ImportDraft,
  type ImportJob,
  type ImportValidation,
  type ListInput,
  type RecipientEstimate,
  type Segment,
  type SegmentDefinition,
  type SegmentInput,
  type Suppression,
  type SegmentPreview,
  type Sender,
  type SenderInput,
  type SenderStatus,
} from "./types";

export interface Actor {
  name: string;
}

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const NOW = () => Date.now();
const iso = (msAgo: number) => new Date(NOW() - msAgo).toISOString();
const uid = (p: string) => `${p}_${NOW().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const wait = (ms = 300) => new Promise((r) => setTimeout(r, ms));
const REGION = "ap-south-1";
/** SES keeps looking for DKIM records for 72 hours after an identity is created. */
const SES_DETECTION_WINDOW = 72 * HOUR;
/** Demo stand-in for the API's background re-check interval (the real schedule is the API's). */
const DEMO_RECHECK = 15 * MIN;
/** Demo limit only, because the browser parses the file here. The API sets the real limit. */
export const DEMO_MAX_UPLOAD = 5 * 1024 * 1024;

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/* ================================================================== */
/* Store                                                              */
/* ================================================================== */

interface StoredDomain extends Omit<Domain, "health" | "senderCount" | "autoCheck"> {
  history: DomainCheckRun[];
  sent30d: Domain["health"]["last30d"];
}

interface StoredSender extends Omit<Sender, "status" | "statusReason" | "provider" | "source"> {
  source: { kind: "domain"; domainId: string; domain: string } | { kind: "mailbox"; connectionId: string; mailbox: string; provider: Sender["provider"] & ("gmail" | "microsoft" | "zoho") };
}

interface StoredContact extends Contact {
  consentHistory: ConsentRecord[];
  activity: ContactActivity[];
  campaigns: ContactCampaignHistory[];
  opens: string[];
  clicks: string[];
}

interface Draft extends ImportDraft {
  orgId: string;
  allRows: string[][];
}

interface Job extends ImportJob {
  orgId: string;
  org: DemoOrgView;
  startedAt: number;
  duration: number;
  config: ImportConfig;
  draft: Draft;
  errors: { row: number; value: string; reason: string }[];
  applied: boolean;
  actor: string;
}

interface Store {
  domains: StoredDomain[];
  senders: StoredSender[];
  contacts: StoredContact[];
  lists: Omit<ContactList, "contactCount" | "activeCount">[];
  segments: Omit<Segment, "contactCount">[];
  fields: CustomFieldDef[];
  jobs: Job[];
}

const stores = new Map<string, Store>();
const drafts = new Map<string, Draft>();

function storeFor(org: DemoOrgView): Store {
  const { kind } = shape(org);
  const seeded = org.id === "org_acme" && kind !== "new";
  const key = `${org.id}:${seeded ? "seeded" : "empty"}`;
  let s = stores.get(key);
  if (!s) {
    s = seeded ? seedAcme() : { domains: [], senders: [], contacts: [], lists: [], segments: [], fields: [], jobs: [] };
    stores.set(key, s);
  }
  // "No domain" scenario hides domains without discarding them.
  if (kind === "no_domain") return { ...s, domains: [] };
  return s;
}

/* ================================================================== */
/* Domains                                                            */
/* ================================================================== */

const SUFFIX2 = ["co.in", "org.in", "net.in", "gov.in", "ac.in", "co.uk", "org.uk", "com.au", "co.nz", "com.sg", "co.jp"];

export function organizationalDomain(d: string) {
  const parts = d.split(".");
  const two = parts.slice(-2).join(".");
  return SUFFIX2.includes(two) ? parts.slice(-3).join(".") : two;
}

function token(seed: string, n: number) {
  let h = 2166136261;
  for (const ch of `${seed}:${n}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const r = rng(h >>> 0);
  return Array.from({ length: 32 }, () => "abcdefghijklmnopqrstuvwxyz234567"[Math.floor(r() * 32)]).join("");
}

function makeRecords(domain: string, mailFrom: string | null, st: Partial<Record<string, DnsRecordStatus>> = {}): DomainDnsRecord[] {
  const org = organizationalDomain(domain);
  const recs: DomainDnsRecord[] = [1, 2, 3].map((n) => {
    const t = token(domain, n);
    return { id: `dkim${n}`, kind: "dkim", type: "CNAME", host: `${t}._domainkey.${domain}`, value: `${t}.dkim.amazonses.com`, required: true, status: st[`dkim${n}`] ?? "pending" };
  });
  if (mailFrom) {
    recs.push({ id: "mx", kind: "mail_from_mx", type: "MX", host: mailFrom, value: `feedback-smtp.${REGION}.amazonses.com`, priority: 10, required: false, status: st.mx ?? "pending" });
    recs.push({ id: "spf", kind: "spf", type: "TXT", host: mailFrom, value: '"v=spf1 include:amazonses.com ~all"', required: false, status: st.spf ?? "pending" });
  }
  recs.push({ id: "dmarc", kind: "dmarc", type: "TXT", host: `_dmarc.${org}`, value: `"v=DMARC1; p=none; rua=mailto:dmarc-reports@${org}"`, required: false, status: st.dmarc ?? "optional" });
  return recs;
}

function health(d: StoredDomain): DomainHealth {
  const dk = d.records.filter((r) => r.kind === "dkim");
  const dkim = d.status === "verified" ? "pass" : dk.some((r) => r.status === "mismatch") || d.status === "failed" ? "fail" : "pending";
  const mx = d.records.find((r) => r.kind === "mail_from_mx");
  const spfRec = d.records.find((r) => r.kind === "spf");
  const mailFrom: DomainHealth["mailFrom"] = !d.mailFromDomain ? "not_configured" : mx?.status === "verified" && spfRec?.status === "verified" ? "success" : mx?.status === "mismatch" || spfRec?.status === "mismatch" ? "failed" : "pending";
  const dm = d.records.find((r) => r.kind === "dmarc");
  const dmarcPresent = dm?.status === "verified";
  const policy = dmarcPresent ? (/p=(none|quarantine|reject)/.exec(dm?.found?.[0] ?? dm?.value ?? "")?.[1] as "none" | "quarantine" | "reject" | undefined) : undefined;
  return {
    dkim,
    spf: mailFrom === "success" ? "aligned" : mailFrom === "failed" ? "fail" : mailFrom === "pending" ? "pending" : "not_aligned",
    dmarc: { status: dm?.status === "mismatch" ? "invalid" : dmarcPresent ? "present" : "missing", policy, inherited: dm ? dm.host !== `_dmarc.${d.domain}` : undefined },
    mailFrom,
    last30d: d.sent30d,
  };
}

function autoCheck(d: StoredDomain): Domain["autoCheck"] {
  const created = Date.parse(d.createdAt);
  const endsAt = created + SES_DETECTION_WINDOW;
  if (d.status !== "pending" || NOW() > endsAt) return { active: false, lastAt: d.history[0]?.at };
  const last = d.history.find((h) => h.trigger !== "manual")?.at ?? d.createdAt;
  let next = Date.parse(last) + DEMO_RECHECK;
  while (next < NOW()) next += DEMO_RECHECK;
  return { active: true, lastAt: last, nextAt: new Date(Math.min(next, endsAt)).toISOString(), endsAt: new Date(endsAt).toISOString() };
}

function viewDomain(s: Store, d: StoredDomain): Domain {
  const { history: _h, sent30d: _s, ...rest } = d;
  return { ...structuredClone(rest), health: health(d), autoCheck: autoCheck(d), senderCount: s.senders.filter((x) => x.source.kind === "domain" && x.source.domainId === d.id).length };
}

function run(d: StoredDomain, trigger: DomainCheckRun["trigger"], at: string, message?: string): DomainCheckRun {
  return { id: uid("chk"), at, trigger, result: d.status, records: d.records.map((r) => ({ recordId: r.id, status: r.status })), message };
}

function seedDomains(): StoredDomain[] {
  const mail: StoredDomain = {
    id: "dom_mail",
    domain: "mail.acme.example",
    status: "verified",
    region: REGION,
    mailFromDomain: "bounce.mail.acme.example",
    createdAt: iso(62 * DAY),
    verifiedAt: iso(62 * DAY - 40 * MIN),
    lastCheckedAt: iso(6 * MIN),
    records: makeRecords("mail.acme.example", "bounce.mail.acme.example", { dkim1: "verified", dkim2: "verified", dkim3: "verified", mx: "verified", spf: "verified", dmarc: "verified" }),
    history: [],
    sent30d: { sent: 61240, bounceRate: 0.0082, complaintRate: 0.0003 },
  };
  mail.records.find((r) => r.id === "dmarc")!.found = ['"v=DMARC1; p=none; rua=mailto:dmarc-reports@acme.example"'];
  mail.history = [
    run(mail, "automatic", iso(6 * MIN), "Daily check: all records found."),
    { ...run(mail, "automatic", iso(1 * DAY + 6 * MIN), "Daily check: all records found.") },
    { id: "chk_m3", at: iso(62 * DAY - 40 * MIN), trigger: "automatic", result: "verified", records: mail.records.map((r) => ({ recordId: r.id, status: r.kind === "dmarc" ? "optional" : r.status })), message: "Amazon SES detected all DKIM records. Domain verified." },
    { id: "chk_m4", at: iso(62 * DAY), trigger: "created", result: "pending", records: mail.records.map((r) => ({ recordId: r.id, status: r.kind === "dmarc" ? "optional" : "not_found" })), message: "Identity created in Amazon SES (Asia Pacific, Mumbai)." },
  ];

  const news: StoredDomain = {
    id: "dom_news",
    domain: "news.acme.example",
    status: "pending",
    region: REGION,
    mailFromDomain: "bounce.news.acme.example",
    createdAt: iso(26 * HOUR),
    lastCheckedAt: iso(4 * MIN),
    records: makeRecords("news.acme.example", "bounce.news.acme.example", { dkim1: "verified", dkim2: "not_found", dkim3: "not_found", mx: "not_found", spf: "not_found", dmarc: "verified" }),
    history: [],
    sent30d: null,
  };
  news.records.find((r) => r.id === "dmarc")!.found = ['"v=DMARC1; p=none; rua=mailto:dmarc-reports@acme.example"'];
  news.history = [
    run(news, "automatic", iso(4 * MIN), "1 of 3 DKIM records found. Amazon SES keeps checking."),
    { id: "chk_n2", at: iso(3 * HOUR), trigger: "manual", result: "pending", records: news.records.map((r) => ({ recordId: r.id, status: r.kind === "dmarc" ? "verified" : "not_found" })), message: "No DKIM records found yet." },
    { id: "chk_n3", at: iso(26 * HOUR), trigger: "created", result: "pending", records: news.records.map((r) => ({ recordId: r.id, status: r.kind === "dmarc" ? "verified" : "not_found" })), message: "Identity created in Amazon SES (Asia Pacific, Mumbai)." },
  ];

  const shop: StoredDomain = {
    id: "dom_shop",
    domain: "shop.acme.example",
    status: "failed",
    statusReason: "Amazon SES couldn't find matching DKIM records within 72 hours. Fix the records below, then verify again to restart the check.",
    region: REGION,
    mailFromDomain: null,
    createdAt: iso(15 * DAY),
    lastCheckedAt: iso(12 * DAY),
    records: makeRecords("shop.acme.example", null, { dkim1: "mismatch", dkim2: "not_found", dkim3: "not_found", dmarc: "verified" }),
    history: [],
    sent30d: null,
  };
  const d1 = shop.records[0]!;
  d1.found = [`${d1.value}.shop.acme.example`];
  shop.records.find((r) => r.id === "dmarc")!.found = ['"v=DMARC1; p=none; rua=mailto:dmarc-reports@acme.example"'];
  shop.history = [
    run(shop, "automatic", iso(12 * DAY), "Verification failed: the 72-hour detection window ended. One record has the domain added twice."),
    { id: "chk_s2", at: iso(14 * DAY), trigger: "manual", result: "pending", records: shop.records.map((r) => ({ recordId: r.id, status: r.status })), message: "1 record found with an unexpected value." },
    { id: "chk_s3", at: iso(15 * DAY), trigger: "created", result: "pending", records: shop.records.map((r) => ({ recordId: r.id, status: r.kind === "dmarc" ? "verified" : "not_found" })), message: "Identity created in Amazon SES (Asia Pacific, Mumbai)." },
  ];
  return [mail, news, shop];
}

function findDomain(s: Store, id: string) {
  const d = s.domains.find((x) => x.id === id);
  if (!d) throw new ApiError("not_found", "We couldn't find that domain in this organization.");
  return d;
}

export async function listDomains(org: DemoOrgView) {
  await gate(org);
  const s = storeFor(org);
  return s.domains.map((d) => viewDomain(s, d));
}

export async function getDomain(org: DemoOrgView, id: string) {
  await gate(org);
  const s = storeFor(org);
  return viewDomain(s, findDomain(s, id));
}

export async function addDomain(org: DemoOrgView, input: AddDomainInput) {
  await wait(700);
  const s = storeFor(org);
  const domain = normalizeDomain(input.domain);
  const err = domainError(domain);
  if (err) throw new ApiError("validation", err, { domain: err });
  if (s.domains.some((d) => d.domain === domain)) throw new ApiError("validation", `${domain} is already in this organization.`, { domain: "Already added." });
  const sub = input.mailFromSubdomain?.trim().toLowerCase() || null;
  if (sub && !/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(sub)) throw new ApiError("validation", "Use letters, numbers and hyphens only.", { mailFromSubdomain: "Use letters, numbers and hyphens only, like bounce." });
  const mailFrom = sub ? `${sub}.${domain}` : null;
  const d: StoredDomain = {
    id: uid("dom"),
    domain,
    status: "pending",
    region: REGION,
    mailFromDomain: mailFrom,
    createdAt: new Date().toISOString(),
    lastCheckedAt: new Date().toISOString(),
    records: makeRecords(domain, mailFrom, { dkim1: "not_found", dkim2: "not_found", dkim3: "not_found", mx: "not_found", spf: "not_found", dmarc: "not_found" }),
    history: [],
    sent30d: null,
  };
  d.records.find((r) => r.kind === "dmarc")!.status = "optional";
  d.history.unshift(run(d, "created", d.createdAt, "Identity created in Amazon SES (Asia Pacific, Mumbai)."));
  s.domains.unshift(d);
  return viewDomain(s, d);
}

export async function verifyDomain(org: DemoOrgView, id: string) {
  await wait(1200);
  const s = storeFor(org);
  const d = findDomain(s, id);
  // Demo mode can't query DNS or SES: it re-reports the stored state. A failed identity restarts its detection window.
  if (d.status === "failed") {
    d.status = "pending";
    d.statusReason = undefined;
    d.createdAt = new Date().toISOString();
  }
  d.lastCheckedAt = new Date().toISOString();
  const found = d.records.filter((r) => r.kind === "dkim" && r.status === "verified").length;
  d.history.unshift(run(d, "manual", d.lastCheckedAt, d.status === "verified" ? "All records found." : `${found} of 3 DKIM records found. Demo mode can't look up DNS, so nothing changed.`));
  return viewDomain(s, d);
}

/** Demo-only stand-in for Amazon SES's answer, used by the labelled "Simulate" panel. */
export function simulateDomain(org: DemoOrgView, id: string, outcome: "verified" | "failed" | "mismatch") {
  const s = storeFor(org);
  const d = findDomain(s, id);
  const at = new Date().toISOString();
  for (const r of d.records) {
    if (outcome === "verified") {
      r.status = r.kind === "dmarc" && r.status === "optional" ? "optional" : "verified";
      if (r.status === "verified") r.found = [r.value];
    } else if (outcome === "mismatch" && r.id === "dkim2") {
      r.status = "mismatch";
      r.found = [`${r.value}.${d.domain}`];
    } else if (outcome === "failed" && r.kind === "dkim") r.status = r.status === "verified" ? "verified" : "not_found";
  }
  d.status = outcome === "verified" ? "verified" : outcome === "failed" ? "failed" : "pending";
  d.statusReason = outcome === "failed" ? "Amazon SES couldn't find the DKIM records within 72 hours. Fix the records, then verify again to restart the check." : undefined;
  if (outcome === "verified") d.verifiedAt = at;
  d.lastCheckedAt = at;
  d.history.unshift(run(d, "automatic", at, outcome === "verified" ? "Amazon SES detected all DKIM records. Domain verified." : outcome === "failed" ? "Verification failed: the detection window ended." : "A DKIM record has an unexpected value."));
}

export async function domainHistory(org: DemoOrgView, id: string) {
  await gate(org);
  return structuredClone(findDomain(storeFor(org), id).history);
}

export async function domainRemovalImpact(org: DemoOrgView, id: string): Promise<DomainRemovalImpact> {
  await wait(250);
  const s = storeFor(org);
  findDomain(s, id);
  const senders = s.senders.filter((x) => x.source.kind === "domain" && x.source.domainId === id);
  return { senders: senders.map((x) => ({ id: x.id, fromEmail: x.fromEmail })), scheduledCampaigns: senders.reduce((n, x) => n + x.usage.scheduledCampaigns, 0) };
}

export async function removeDomain(org: DemoOrgView, id: string) {
  await wait(600);
  const s = storeFor(org);
  findDomain(s, id);
  s.domains = s.domains.filter((d) => d.id !== id);
}

/** Overview, search and SES screens read domains through these summaries. */
export function domainRows(org: DemoOrgView): DomainRow[] {
  const s = storeFor(org);
  return s.domains.map((d) => {
    const dk = d.records.filter((r) => r.kind === "dkim");
    const h = health(d);
    return {
      id: d.id,
      domain: d.domain,
      state: d.status === "verified" ? "verified" : d.status === "failed" ? "failed" : "pending",
      checks: [
        { key: "dkim", label: "DKIM", status: h.dkim === "pass" ? "verified" : h.dkim === "fail" ? "failed" : "pending", required: true, detail: `${dk.filter((r) => r.status === "verified").length} of 3 CNAME records found.` },
        { key: "mf", label: "Custom MAIL FROM (SPF)", status: h.mailFrom === "success" ? "verified" : h.mailFrom === "failed" ? "failed" : h.mailFrom === "pending" ? "pending" : "recommended", required: false, detail: d.mailFromDomain ?? "Not set up" },
        { key: "dmarc", label: "DMARC", status: h.dmarc.status === "present" ? "verified" : "recommended", required: false, detail: h.dmarc.policy ? `p=${h.dmarc.policy}` : "Not found" },
      ],
      records: [],
      lastChecked: d.lastCheckedAt ?? d.createdAt,
      addedAt: d.createdAt,
      issue: d.status === "failed" ? "DKIM records not found or don't match" : undefined,
    };
  });
}

export function sesIdentities(org: DemoOrgView) {
  return storeFor(org).domains.map((d) => {
    const h = health(d);
    return {
      domainId: d.id,
      domain: d.domain,
      status: d.status,
      dkim: h.dkim === "pass" ? ("success" as const) : h.dkim === "fail" ? ("failed" as const) : ("pending" as const),
      mailFrom: h.mailFrom === "not_configured" ? ("not_configured" as const) : h.mailFrom === "success" ? ("success" as const) : h.mailFrom === "failed" ? ("failed" as const) : ("pending" as const),
    };
  });
}

/* ================================================================== */
/* Senders                                                            */
/* ================================================================== */

function senderStatus(s: Store, org: DemoOrgView, x: StoredSender): { status: SenderStatus; statusReason?: string } {
  if (x.source.kind === "domain") {
    const src = x.source;
    const d = s.domains.find((dd) => dd.id === src.domainId);
    if (!d) return { status: "source_removed", statusReason: `${src.domain} was removed from Sending domains.` };
    if (d.status === "verified") return { status: "ready" };
    if (d.status === "failed") return { status: "domain_failed", statusReason: `${d.domain} failed verification. Fix its DNS records.` };
    return { status: "domain_pending", statusReason: `${d.domain} is waiting for DNS verification.` };
  }
  const src = x.source;
  const c = demoConnectionsFor(org).find((cc) => cc.id === src.connectionId);
  if (!c) return { status: "source_removed", statusReason: `${src.mailbox} was disconnected.` };
  if (c.status !== "connected") return { status: "mailbox_attention", statusReason: `${c.email} needs reconnecting in Integrations.` };
  return { status: "ready" };
}

function viewSender(s: Store, org: DemoOrgView, x: StoredSender): Sender {
  const st = senderStatus(s, org, x);
  return { ...structuredClone(x), provider: x.source.kind === "domain" ? "ses" : x.source.provider, ...st } as Sender;
}

function seedSenders(): StoredSender[] {
  const t = iso(40 * DAY);
  return [
    { id: "snd_news", fromName: "Acme Retail", fromEmail: "news@mail.acme.example", replyTo: "hello@acme.example", source: { kind: "domain", domainId: "dom_mail", domain: "mail.acme.example" }, createdAt: t, updatedAt: t, usage: { scheduledCampaigns: 1 } },
    { id: "snd_offers", fromName: "Acme Offers", fromEmail: "offers@news.acme.example", replyTo: null, source: { kind: "domain", domainId: "dom_news", domain: "news.acme.example" }, createdAt: iso(1 * DAY), updatedAt: iso(1 * DAY), usage: { scheduledCampaigns: 0 } },
    { id: "snd_priya", fromName: "Priya Sharma", fromEmail: "priya@acme.example", replyTo: null, source: { kind: "mailbox", connectionId: "con_gmail_priya", mailbox: "priya@acme.example", provider: "gmail" }, createdAt: iso(20 * DAY), updatedAt: iso(20 * DAY), usage: { scheduledCampaigns: 0 } },
    { id: "snd_sales", fromName: "Acme Sales", fromEmail: "sales@acme.example", replyTo: "sales-team@acme.example", source: { kind: "mailbox", connectionId: "con_ms_sales", mailbox: "sales@acme.example", provider: "microsoft" }, createdAt: iso(55 * DAY), updatedAt: iso(55 * DAY), usage: { scheduledCampaigns: 0 } },
  ];
}

export async function listSenders(org: DemoOrgView) {
  await gate(org);
  const s = storeFor(org);
  return s.senders.map((x) => viewSender(s, org, x));
}

function senderErrors(input: Pick<SenderInput, "fromName" | "fromEmail" | "replyTo">) {
  const fields: Record<string, string> = {};
  const n = fromNameError(input.fromName);
  if (n) fields.fromName = n;
  if (!isEmail(input.fromEmail)) fields.fromEmail = "Enter a valid email address.";
  if (input.replyTo && !isEmail(input.replyTo)) fields.replyTo = "Enter a valid email address, or leave this empty.";
  return fields;
}

export async function createSender(org: DemoOrgView, input: SenderInput) {
  await wait(500);
  const s = storeFor(org);
  const fields = senderErrors(input);
  let source: StoredSender["source"];
  const email = input.fromEmail.trim().toLowerCase();
  if (input.source.kind === "domain") {
    const id = input.source.domainId;
    const d = s.domains.find((x) => x.id === id);
    if (!d) throw new ApiError("validation", "Choose a sending domain.", { source: "Choose a sending domain." });
    if (d.status !== "verified") throw new ApiError("validation", `${d.domain} isn't verified yet.`, { source: `${d.domain} isn't verified yet. Senders can use verified domains only.` });
    if (!fields.fromEmail && !email.endsWith(`@${d.domain}`)) fields.fromEmail = `The address must end in @${d.domain}.`;
    source = { kind: "domain", domainId: d.id, domain: d.domain };
  } else {
    const id = input.source.connectionId;
    const c = demoConnectionsFor(org).find((x) => x.id === id);
    if (!c) throw new ApiError("validation", "Choose a connected mailbox.", { source: "Choose a connected mailbox." });
    if (c.status !== "connected") throw new ApiError("validation", `${c.email} needs reconnecting first.`, { source: `${c.email} needs reconnecting in Integrations first.` });
    if (email !== c.sendingIdentity.toLowerCase()) fields.fromEmail = `Mail from this mailbox is sent as ${c.sendingIdentity}.`;
    source = { kind: "mailbox", connectionId: c.id, mailbox: c.sendingIdentity, provider: c.provider };
  }
  if (Object.keys(fields).length) throw new ApiError("validation", "Check the highlighted fields.", fields);
  if (s.senders.some((x) => x.fromEmail.toLowerCase() === email && x.fromName.trim() === input.fromName.trim())) throw new ApiError("validation", "A sender with this name and address already exists.", { fromName: "A sender with this name and address already exists." });
  const now = new Date().toISOString();
  const x: StoredSender = { id: uid("snd"), fromName: input.fromName.trim(), fromEmail: email, replyTo: input.replyTo?.trim() || null, source, createdAt: now, updatedAt: now, usage: { scheduledCampaigns: 0 } };
  s.senders.unshift(x);
  return viewSender(s, org, x);
}

export async function updateSender(org: DemoOrgView, id: string, input: Pick<SenderInput, "fromName" | "fromEmail" | "replyTo">) {
  await wait(400);
  const s = storeFor(org);
  const x = s.senders.find((y) => y.id === id);
  if (!x) throw new ApiError("not_found", "That sender identity no longer exists.");
  const fields = senderErrors(input);
  const email = input.fromEmail.trim().toLowerCase();
  if (x.source.kind === "domain" && !fields.fromEmail && !email.endsWith(`@${x.source.domain}`)) fields.fromEmail = `The address must end in @${x.source.domain}.`;
  if (x.source.kind === "mailbox" && email !== x.source.mailbox.toLowerCase()) fields.fromEmail = `Mail from this mailbox is sent as ${x.source.mailbox}.`;
  if (Object.keys(fields).length) throw new ApiError("validation", "Check the highlighted fields.", fields);
  Object.assign(x, { fromName: input.fromName.trim(), fromEmail: email, replyTo: input.replyTo?.trim() || null, updatedAt: new Date().toISOString() });
  return viewSender(s, org, x);
}

export async function removeSender(org: DemoOrgView, id: string) {
  await wait(400);
  const s = storeFor(org);
  const x = s.senders.find((y) => y.id === id);
  if (!x) throw new ApiError("not_found", "That sender identity no longer exists.");
  if (x.usage.scheduledCampaigns > 0) throw new ApiError("validation", `${x.fromEmail} is used by ${x.usage.scheduledCampaigns} scheduled campaign${x.usage.scheduledCampaigns > 1 ? "s" : ""}. Change their sender or cancel them first.`);
  s.senders = s.senders.filter((y) => y.id !== id);
}

/* ================================================================== */
/* Contacts                                                           */
/* ================================================================== */

const FIRST = ["Aarav", "Vivaan", "Aditya", "Ishaan", "Arjun", "Sai", "Reyansh", "Krishna", "Rohan", "Kabir", "Ananya", "Diya", "Saanvi", "Aadhya", "Kiara", "Myra", "Anika", "Ira", "Meera", "Riya", "Neha", "Pooja", "Rahul", "Vikram", "Sneha", "Karan", "Nisha", "Arnav", "Tara", "Dev"];
const LAST = ["Sharma", "Verma", "Gupta", "Mehta", "Iyer", "Reddy", "Nair", "Singh", "Kapoor", "Bose", "Das", "Joshi", "Patel", "Rao", "Khanna", "Malhotra", "Agarwal", "Chopra", "Menon", "Pillai"];
const CITIES = ["Delhi", "Noida", "Gurugram", "Mumbai", "Bengaluru", "Pune", "Hyderabad", "Chennai", "Kolkata", "Jaipur"];
const MAILHOSTS = ["gmail.com", "outlook.com", "yahoo.co.in", "rediffmail.com", "acmecorp.example", "brightlabs.example"];

const SEED_FIELDS: CustomFieldDef[] = [
  { key: "city", label: "City", type: "text" },
  { key: "plan", label: "Plan", type: "text" },
  { key: "lifetime_value", label: "Lifetime value (₹)", type: "number" },
  { key: "last_order", label: "Last order", type: "date" },
];

const CAMPAIGNS = [
  { id: "cmp_2", name: "Cyber week — final hours", at: 5 * DAY, list: "lst_cust" },
  { id: "cmp_4", name: "Diwali offer — returning customers", at: 36 * DAY, list: "lst_ret" },
  { id: "cmp_1", name: "December product update", at: 6 * HOUR, list: "lst_news" },
] as const;

function seedContacts(): StoredContact[] {
  const r = rng(2026);
  const out: StoredContact[] = [];
  const seen = new Set<string>();
  for (let i = 0; out.length < 248; i++) {
    const fn = FIRST[Math.floor(r() * FIRST.length)]!;
    const ln = LAST[Math.floor(r() * LAST.length)]!;
    const host = MAILHOSTS[Math.floor(r() * MAILHOSTS.length)]!;
    const email = `${fn}.${ln}${r() > 0.6 ? Math.floor(r() * 90 + 10) : ""}@${host}`.toLowerCase();
    if (seen.has(email)) continue;
    seen.add(email);
    const created = Math.floor(r() * 400 * DAY) + DAY;
    const listIds = ["lst_news", "lst_cust", "lst_web", "lst_ret"].filter((_, k) => r() < [0.7, 0.45, 0.15, 0.25][k]!);
    if (listIds.includes("lst_ret") && !listIds.includes("lst_cust")) listIds.push("lst_cust");
    const roll = r();
    const suppression: Contact["suppression"] =
      roll < 0.012
        ? { reason: "hard_bounce", at: iso(5 * DAY), source: "Amazon SES bounce event", campaignId: "cmp_2", liftable: false }
        : roll < 0.02
          ? { reason: "complaint", at: iso(36 * DAY), source: "Amazon SES complaint event", campaignId: "cmp_4", liftable: false }
          : roll < 0.045
            ? { reason: "unsubscribed", at: iso(Math.floor(r() * 60) * DAY + DAY), source: "Unsubscribe link", liftable: false }
            : roll < 0.052
              ? { reason: "manual", at: iso(10 * DAY), source: "Added by Rahul Mehta", liftable: true }
              : null;
    const cr = r();
    const consentStatus: Contact["consent"]["status"] = suppression?.reason === "unsubscribed" || suppression?.reason === "complaint" ? "withdrawn" : cr < 0.78 ? "granted" : cr < 0.84 ? "pending" : "not_recorded";
    const id = `ct_${(1000 + out.length).toString(36)}`;
    const createdAt = iso(created);
    const customer = listIds.includes("lst_cust");
    const fields: Record<string, CustomFieldValue> = {
      city: r() < 0.85 ? CITIES[Math.floor(r() * CITIES.length)]! : null,
      plan: customer ? (["Basic", "Pro", "Business"] as const)[Math.floor(r() * 3)]! : null,
      lifetime_value: customer ? Math.round(r() * 45000 + 500) : null,
      last_order: customer ? new Date(NOW() - Math.floor(r() * 120) * DAY).toISOString().slice(0, 10) : null,
    };
    const consentHistory: ConsentRecord[] = [];
    if (consentStatus !== "not_recorded")
      consentHistory.push({
        id: `cr_${id}_1`,
        status: consentStatus === "withdrawn" ? "granted" : consentStatus,
        at: createdAt,
        method: consentStatus === "pending" ? "double_opt_in" : r() < 0.5 ? "form" : "import_attestation",
        source: consentStatus === "pending" ? "Website newsletter form — confirmation email sent" : r() < 0.5 ? "Website newsletter form (acme.example/subscribe)" : "Checkout opt-in checkbox, imported from store export",
        recordedBy: r() < 0.5 ? "Priya Sharma" : undefined,
      });
    if (consentStatus === "withdrawn")
      consentHistory.unshift({ id: `cr_${id}_2`, status: "withdrawn", at: suppression!.at, method: suppression!.reason === "complaint" ? "complaint" : "unsubscribe", source: suppression!.reason === "complaint" ? "Marked a campaign as spam" : "Unsubscribe link in “Cyber week — final hours”" });
    const opens: string[] = [];
    const clicks: string[] = [];
    const campaigns: ContactCampaignHistory[] = [];
    for (const c of CAMPAIGNS) {
      if (!listIds.includes(c.list) || created < c.at) continue; // joined after this campaign went out
      const sentAt = iso(c.at);
      const ev: ContactCampaignHistory["events"] = [{ kind: "sent", at: sentAt }];
      if (suppression?.reason === "hard_bounce" && suppression.campaignId === c.id) ev.push({ kind: "bounced", at: iso(c.at - 2 * MIN) });
      else {
        ev.push({ kind: "delivered", at: iso(c.at - MIN) });
        if (r() < 0.42) {
          const o = iso(c.at - Math.floor(r() * 20) * HOUR - HOUR);
          ev.push({ kind: "opened", at: o });
          opens.push(o);
          if (r() < 0.25) {
            const k = iso(Date.now() - Date.parse(o) - 5 * MIN);
            ev.push({ kind: "clicked", at: k });
            clicks.push(k);
          }
        }
        if (suppression?.reason === "complaint" && suppression.campaignId === c.id) ev.push({ kind: "complained", at: suppression.at });
      }
      campaigns.push({ campaignId: c.id, campaignName: c.name, provider: "ses", sentAt, events: ev });
    }
    const activity: ContactActivity[] = [
      { id: `ac_${id}_1`, at: createdAt, kind: r() < 0.5 ? "imported" : "created", text: r() < 0.5 ? "Imported from store-export.csv" : "Added from the website form" },
    ];
    if (suppression) activity.unshift({ id: `ac_${id}_2`, at: suppression.at, kind: "suppressed", text: `Suppressed: ${suppression.source}` });
    out.push({
      id,
      email,
      firstName: fn,
      lastName: r() < 0.93 ? ln : null,
      phone: r() < 0.6 ? `+91 9${Math.floor(r() * 1e9).toString().padStart(9, "0")}` : null,
      fields,
      listIds,
      status: suppression ? "suppressed" : "active",
      consent: { status: consentStatus, updatedAt: consentHistory[0]?.at },
      suppression,
      source: activity[activity.length - 1]!.kind === "imported" ? "import" : "form",
      createdAt,
      updatedAt: createdAt,
      consentHistory,
      activity,
      campaigns,
      opens,
      clicks,
    });
  }
  return out;
}

function seedAcme(): Store {
  const t = iso(300 * DAY);
  const contacts = seedContacts();
  return {
    domains: seedDomains(),
    senders: seedSenders(),
    contacts,
    fields: structuredClone(SEED_FIELDS),
    lists: [
      { id: "lst_news", name: "Newsletter subscribers", description: "Signed up on the website for the monthly newsletter.", createdAt: t, updatedAt: iso(2 * DAY) },
      { id: "lst_cust", name: "Customers", description: "Everyone who has placed an order.", createdAt: t, updatedAt: iso(5 * DAY) },
      { id: "lst_ret", name: "Returning customers", description: "Two or more orders.", createdAt: iso(120 * DAY), updatedAt: iso(36 * DAY) },
      { id: "lst_web", name: "Webinar list", description: "Registered for a product webinar.", createdAt: iso(60 * DAY), updatedAt: iso(20 * DAY) },
      { id: "lst_beta", name: "Beta waitlist", description: null, createdAt: iso(3 * DAY), updatedAt: iso(3 * DAY) },
    ],
    segments: [
      {
        id: "seg_ncr",
        name: "Customers in Delhi NCR",
        description: "Customers in Delhi, Noida or Gurugram.",
        definition: {
          match: "all",
          groups: [
            { id: "g1", match: "all", conditions: [{ id: "c1", field: "list", op: "in", value: "lst_cust" }] },
            {
              id: "g2",
              match: "any",
              conditions: [
                { id: "c2", field: "field:city", op: "is", value: "Delhi" },
                { id: "c3", field: "field:city", op: "is", value: "Noida" },
                { id: "c4", field: "field:city", op: "is", value: "Gurugram" },
              ],
            },
          ],
        },
        createdAt: iso(40 * DAY),
        updatedAt: iso(6 * DAY),
      },
      {
        id: "seg_engaged",
        name: "Engaged in the last 30 days",
        description: "Opened or clicked any campaign in the last 30 days.",
        definition: {
          match: "all",
          groups: [
            {
              id: "g1",
              match: "any",
              conditions: [
                { id: "c1", field: "opened", op: "within_days", value: 30 },
                { id: "c2", field: "clicked", op: "within_days", value: 30 },
              ],
            },
          ],
        },
        createdAt: iso(20 * DAY),
        updatedAt: iso(20 * DAY),
      },
      {
        id: "seg_vip",
        name: "High-value, consented",
        description: null,
        definition: {
          match: "all",
          groups: [
            {
              id: "g1",
              match: "all",
              conditions: [
                { id: "c1", field: "field:lifetime_value", op: "gt", value: 25000 },
                { id: "c2", field: "consent", op: "is", value: "granted" },
                { id: "c3", field: "status", op: "is", value: "active" },
              ],
            },
          ],
        },
        createdAt: iso(9 * DAY),
        updatedAt: iso(9 * DAY),
      },
    ],
    jobs: [],
  };
}

const facts = (c: StoredContact): ContactFacts => ({ contact: c, opens: c.opens, clicks: c.clicks });

function viewContact(c: StoredContact): Contact {
  const { consentHistory: _a, activity: _b, campaigns: _c, opens: _d, clicks: _e, ...rest } = c;
  return structuredClone(rest);
}

function profile(c: StoredContact): ContactProfile {
  const { opens: _d, clicks: _e, ...rest } = c;
  return structuredClone(rest);
}

function filterContacts(s: Store, f: ContactFilter) {
  let rows = s.contacts;
  if (f.segmentId) {
    const seg = s.segments.find((x) => x.id === f.segmentId);
    if (!seg) throw new ApiError("not_found", "That segment no longer exists.");
    rows = rows.filter((c) => matchDefinition(facts(c), seg.definition));
  }
  if (f.listId) rows = rows.filter((c) => c.listIds.includes(f.listId!));
  if (f.status) rows = rows.filter((c) => c.status === f.status);
  if (f.consent) rows = rows.filter((c) => c.consent.status === f.consent);
  const q = f.q?.trim().toLowerCase();
  if (q) rows = rows.filter((c) => c.email.includes(q) || `${c.firstName ?? ""} ${c.lastName ?? ""}`.toLowerCase().includes(q) || (c.phone ?? "").replace(/\s/g, "").includes(q.replace(/\s/g, "")));
  return rows;
}

function findContact(s: Store, id: string) {
  const c = s.contacts.find((x) => x.id === id);
  if (!c) throw new ApiError("not_found", "That contact doesn't exist in this organization. It may have been deleted.");
  return c;
}

export async function contactsSummary(org: DemoOrgView): Promise<ContactsSummary> {
  await gate(org);
  const s = storeFor(org);
  const active = s.contacts.filter((c) => c.status === "active");
  return {
    total: s.contacts.length,
    active: active.length,
    suppressed: s.contacts.length - active.length,
    marketable: active.filter((c) => c.consent.status === "granted").length,
    lists: s.lists.length,
    segments: s.segments.length,
    fields: structuredClone(s.fields),
  };
}

export async function listContacts(org: DemoOrgView, q: ContactQuery): Promise<ContactPage> {
  await gate(org);
  const s = storeFor(org);
  const rows = [...filterContacts(s, q)];
  const key = (c: StoredContact) => (q.sort === "email" ? c.email : q.sort === "name" ? `${c.firstName ?? "~"} ${c.lastName ?? ""}`.toLowerCase() : c.createdAt);
  rows.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0) * (q.dir === "asc" ? 1 : -1));
  const pageSize = Math.min(Math.max(q.pageSize, 1), 100);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(Math.max(q.page, 1), pages);
  return { items: rows.slice((page - 1) * pageSize, page * pageSize).map(viewContact), total: rows.length, page, pageSize };
}

export async function getContact(org: DemoOrgView, id: string) {
  await gate(org);
  return profile(findContact(storeFor(org), id));
}

function checkContactInput(s: Store, input: ContactInput, selfId?: string) {
  const fields: Record<string, string> = {};
  const email = input.email.trim().toLowerCase();
  if (!isEmail(email)) fields.email = "Enter a valid email address.";
  else if (s.contacts.some((c) => c.email === email && c.id !== selfId)) fields.email = "A contact with this email already exists.";
  if (input.phone && !/^\+?[0-9 ()-]{7,20}$/.test(input.phone.trim())) fields.phone = "Enter a phone number with digits, spaces or + only.";
  for (const l of input.listIds) if (!s.lists.some((x) => x.id === l)) fields.listIds = "One of the lists no longer exists.";
  for (const def of s.fields) {
    const v = input.fields[def.key];
    if (v === null || v === undefined || v === "") continue;
    if (def.type === "number" && !Number.isFinite(Number(v))) fields[`field:${def.key}`] = "Enter a number.";
    if (def.type === "date" && Number.isNaN(Date.parse(String(v)))) fields[`field:${def.key}`] = "Enter a valid date.";
  }
  if (Object.keys(fields).length) throw new ApiError("validation", "Check the highlighted fields.", fields);
  return email;
}

function cleanFields(s: Store, f: Record<string, CustomFieldValue>) {
  const out: Record<string, CustomFieldValue> = {};
  for (const def of s.fields) {
    const v = f[def.key];
    out[def.key] = v === undefined || v === "" ? null : def.type === "number" && v !== null ? Number(v) : v;
  }
  return out;
}

function listName(s: Store, id: string) {
  return s.lists.find((l) => l.id === id)?.name ?? "a list";
}

/**
 * The suppression list also holds addresses that aren't contacts yet (bounces and
 * complaints from API sends). A contact created with one of them starts suppressed.
 * Registered by demo-analytics, which owns the list.
 */
let suppressionLookup: ((org: DemoOrgView, email: string) => Suppression | null) | null = null;
export function setSuppressionLookup(fn: typeof suppressionLookup) {
  suppressionLookup = fn;
}
function applyListSuppression(org: DemoOrgView, c: StoredContact) {
  if (c.suppression) return;
  const sp = suppressionLookup?.(org, c.email);
  if (!sp) return;
  c.suppression = sp;
  c.status = "suppressed";
  c.activity.unshift({ id: uid("ac"), at: new Date().toISOString(), kind: "suppressed", text: `Already on the suppression list: ${sp.source}` });
}

export async function createContact(org: DemoOrgView, actor: Actor, input: ContactInput, consent: ConsentInput | null) {
  await wait(450);
  const s = storeFor(org);
  const email = checkContactInput(s, input);
  if (consent && consent.status === "granted" && !consent.source.trim()) throw new ApiError("validation", "Say how this contact gave consent.", { consentSource: "Say how and where this contact agreed, for example “Signed up at our Diwali stall, 2 Nov”." });
  const now = new Date().toISOString();
  const c: StoredContact = {
    id: uid("ct"),
    email,
    firstName: input.firstName?.trim() || null,
    lastName: input.lastName?.trim() || null,
    phone: input.phone?.trim() || null,
    fields: cleanFields(s, input.fields),
    listIds: [...new Set(input.listIds)],
    status: "active",
    consent: consent?.status === "granted" ? { status: "granted", updatedAt: now } : { status: "not_recorded" },
    suppression: null,
    source: "manual",
    createdAt: now,
    updatedAt: now,
    consentHistory: consent?.status === "granted" ? [{ id: uid("cr"), status: "granted", at: now, method: consent.method, source: consent.source.trim(), recordedBy: actor.name }] : [],
    activity: [{ id: uid("ac"), at: now, kind: "created", text: `Added by ${actor.name}` }, ...input.listIds.map((l) => ({ id: uid("ac"), at: now, kind: "list_added" as const, text: `Added to ${listName(s, l)}` }))],
    campaigns: [],
    opens: [],
    clicks: [],
  };
  applyListSuppression(org, c);
  s.contacts.unshift(c);
  return viewContact(c);
}

export async function updateContact(org: DemoOrgView, actor: Actor, id: string, input: ContactInput) {
  await wait(400);
  const s = storeFor(org);
  const c = findContact(s, id);
  const email = checkContactInput(s, input, id);
  const now = new Date().toISOString();
  const added = input.listIds.filter((l) => !c.listIds.includes(l));
  const removed = c.listIds.filter((l) => !input.listIds.includes(l));
  const blocked = added.filter((l) => optedOut(org, c.id, l));
  if (blocked.length) throw new ApiError("validation", `${c.email} left ${blocked.map((l) => `“${listName(s, l)}”`).join(" and ")} themselves in the preference centre. Only they can rejoin.`, { listIds: "This contact left one of these lists themselves." });
  Object.assign(c, { email, firstName: input.firstName?.trim() || null, lastName: input.lastName?.trim() || null, phone: input.phone?.trim() || null, fields: cleanFields(s, input.fields), listIds: [...new Set(input.listIds)], updatedAt: now });
  applyListSuppression(org, c);
  c.activity.unshift(
    ...added.map((l) => ({ id: uid("ac"), at: now, kind: "list_added" as const, text: `Added to ${listName(s, l)} by ${actor.name}` })),
    ...removed.map((l) => ({ id: uid("ac"), at: now, kind: "list_removed" as const, text: `Removed from ${listName(s, l)} by ${actor.name}` })),
    { id: uid("ac"), at: now, kind: "updated", text: `Details edited by ${actor.name}` },
  );
  return profile(c);
}

export async function removeContact(org: DemoOrgView, id: string) {
  await wait(400);
  const s = storeFor(org);
  findContact(s, id);
  s.contacts = s.contacts.filter((c) => c.id !== id);
}

export async function recordConsent(org: DemoOrgView, actor: Actor, id: string, input: ConsentInput) {
  await wait(400);
  const s = storeFor(org);
  const c = findContact(s, id);
  if (!input.source.trim()) throw new ApiError("validation", "Say where this came from.", { source: "Say how and where this was given or withdrawn." });
  if (input.status === "granted" && c.suppression && (c.suppression.reason === "unsubscribed" || c.suppression.reason === "complaint"))
    throw new ApiError("validation", c.suppression.reason === "unsubscribed" ? "This contact unsubscribed. Only they can opt back in, by signing up again themselves." : "This contact marked your email as spam. Mailer won't record new consent for them.");
  const now = new Date().toISOString();
  c.consentHistory.unshift({ id: uid("cr"), status: input.status, at: now, method: input.method, source: input.source.trim(), recordedBy: actor.name });
  c.consent = { status: input.status, updatedAt: now };
  c.activity.unshift({ id: uid("ac"), at: now, kind: "consent", text: `Consent ${input.status === "granted" ? "recorded" : "withdrawn"} by ${actor.name}` });
  c.updatedAt = now;
  return profile(c);
}

function suppressContact(c: StoredContact, actor: Actor, now: string) {
  c.suppression = { reason: "manual", at: now, source: `Added by ${actor.name}`, liftable: true };
  c.status = "suppressed";
  c.activity.unshift({ id: uid("ac"), at: now, kind: "suppressed", text: `Suppressed by ${actor.name}` });
  c.updatedAt = now;
}

export async function suppress(org: DemoOrgView, actor: Actor, id: string) {
  await wait(350);
  const c = findContact(storeFor(org), id);
  if (c.suppression) throw new ApiError("validation", "This contact is already suppressed.");
  suppressContact(c, actor, new Date().toISOString());
  return profile(c);
}

export async function unsuppress(org: DemoOrgView, actor: Actor, id: string) {
  await wait(350);
  const c = findContact(storeFor(org), id);
  if (!c.suppression) throw new ApiError("validation", "This contact isn't suppressed.");
  if (!c.suppression.liftable) throw new ApiError("validation", "Only suppressions your team added can be lifted. Bounces, complaints and unsubscribes stay suppressed.");
  const now = new Date().toISOString();
  c.suppression = null;
  c.status = "active";
  c.activity.unshift({ id: uid("ac"), at: now, kind: "unsuppressed", text: `Suppression lifted by ${actor.name}` });
  c.updatedAt = now;
  return profile(c);
}

export async function bulkContacts(org: DemoOrgView, actor: Actor, sel: ContactSelection, action: ContactBulkAction): Promise<BulkResult> {
  await wait(600);
  const s = storeFor(org);
  const targets = "ids" in sel ? s.contacts.filter((c) => sel.ids.includes(c.id)) : [...filterContacts(s, sel.filter)];
  const now = new Date().toISOString();
  let affected = 0;
  let optedOutSkips = 0;
  if ((action.action === "add_to_list" || action.action === "remove_from_list") && !s.lists.some((l) => l.id === action.listId)) throw new ApiError("validation", "Choose a list.");
  for (const c of targets) {
    if (action.action === "add_to_list") {
      if (c.listIds.includes(action.listId)) continue;
      if (optedOut(org, c.id, action.listId)) {
        optedOutSkips++;
        continue;
      }
      c.listIds.push(action.listId);
      c.activity.unshift({ id: uid("ac"), at: now, kind: "list_added", text: `Added to ${listName(s, action.listId)} by ${actor.name}` });
    } else if (action.action === "remove_from_list") {
      if (!c.listIds.includes(action.listId)) continue;
      c.listIds = c.listIds.filter((l) => l !== action.listId);
      c.activity.unshift({ id: uid("ac"), at: now, kind: "list_removed", text: `Removed from ${listName(s, action.listId)} by ${actor.name}` });
    } else if (action.action === "suppress") {
      if (c.suppression) continue;
      suppressContact(c, actor, now);
    }
    affected++;
  }
  if (action.action === "delete") {
    const ids = new Set(targets.map((c) => c.id));
    s.contacts = s.contacts.filter((c) => !ids.has(c.id));
    affected = ids.size;
  }
  return { affected, skipped: targets.length - affected, optedOut: optedOutSkips };
}

/* ================================================================== */
/* Lists                                                              */
/* ================================================================== */

function viewList(s: Store, l: Store["lists"][number]): ContactList {
  const members = s.contacts.filter((c) => c.listIds.includes(l.id));
  return { ...l, contactCount: members.length, activeCount: members.filter((c) => c.status === "active").length };
}

function checkList(s: Store, input: ListInput, selfId?: string) {
  const name = input.name.trim();
  if (!name) throw new ApiError("validation", "Name the list.", { name: "Name the list." });
  if (name.length > 80) throw new ApiError("validation", "Keep the name to 80 characters or fewer.", { name: "Keep the name to 80 characters or fewer." });
  if (s.lists.some((l) => l.name.toLowerCase() === name.toLowerCase() && l.id !== selfId)) throw new ApiError("validation", "A list with this name already exists.", { name: "A list with this name already exists." });
  return { name, description: input.description?.trim() || null };
}

export async function listLists(org: DemoOrgView) {
  await gate(org);
  const s = storeFor(org);
  return s.lists.map((l) => viewList(s, l));
}

export async function getList(org: DemoOrgView, id: string) {
  await gate(org);
  const s = storeFor(org);
  const l = s.lists.find((x) => x.id === id);
  if (!l) throw new ApiError("not_found", "That list doesn't exist in this organization.");
  return viewList(s, l);
}

export async function createList(org: DemoOrgView, input: ListInput) {
  await wait(350);
  const s = storeFor(org);
  const v = checkList(s, input);
  const now = new Date().toISOString();
  const l = { id: uid("lst"), ...v, createdAt: now, updatedAt: now };
  s.lists.unshift(l);
  return viewList(s, l);
}

export async function updateList(org: DemoOrgView, id: string, input: ListInput) {
  await wait(350);
  const s = storeFor(org);
  const l = s.lists.find((x) => x.id === id);
  if (!l) throw new ApiError("not_found", "That list doesn't exist in this organization.");
  Object.assign(l, checkList(s, input, id), { updatedAt: new Date().toISOString() });
  return viewList(s, l);
}

export async function removeList(org: DemoOrgView, id: string) {
  await wait(400);
  const s = storeFor(org);
  if (!s.lists.some((x) => x.id === id)) throw new ApiError("not_found", "That list doesn't exist in this organization.");
  const used = s.segments.filter((g) => g.definition.groups.some((gr) => gr.conditions.some((c) => c.field === "list" && c.value === id)));
  if (used.length) throw new ApiError("validation", `Segments use this list: ${used.map((u) => u.name).join(", ")}. Change those segments first.`);
  s.lists = s.lists.filter((x) => x.id !== id);
  for (const c of s.contacts) c.listIds = c.listIds.filter((x) => x !== id);
}

/* ================================================================== */
/* Segments                                                           */
/* ================================================================== */

function checkSegment(s: Store, input: SegmentInput, selfId?: string) {
  const fields: Record<string, string> = {};
  const name = input.name.trim();
  if (!name) fields.name = "Name the segment.";
  else if (name.length > 80) fields.name = "Keep the name to 80 characters or fewer.";
  else if (s.segments.some((g) => g.name.toLowerCase() === name.toLowerCase() && g.id !== selfId)) fields.name = "A segment with this name already exists.";
  const conds = input.definition.groups.flatMap((g) => g.conditions);
  if (!conds.length) fields.definition = "Add at least one condition.";
  const errs = definitionErrors(input.definition, segmentFields(s.fields));
  for (const c of conds) if (c.field === "list" && c.value && !s.lists.some((l) => l.id === c.value)) errs[c.id] = "That list no longer exists.";
  Object.assign(fields, errs);
  if (Object.keys(fields).length) throw new ApiError("validation", "Check the segment's name and conditions.", fields);
  return { name, description: input.description?.trim() || null, definition: structuredClone(input.definition) };
}

const segCount = (s: Store, def: SegmentDefinition) => s.contacts.filter((c) => matchDefinition(facts(c), def)).length;

export async function listSegments(org: DemoOrgView) {
  await gate(org);
  const s = storeFor(org);
  return s.segments.map((g) => ({ ...structuredClone(g), contactCount: segCount(s, g.definition) }));
}

export async function getSegment(org: DemoOrgView, id: string) {
  await gate(org);
  const s = storeFor(org);
  const g = s.segments.find((x) => x.id === id);
  if (!g) throw new ApiError("not_found", "That segment doesn't exist in this organization.");
  return { ...structuredClone(g), contactCount: segCount(s, g.definition) };
}

export async function createSegment(org: DemoOrgView, input: SegmentInput) {
  await wait(400);
  const s = storeFor(org);
  const v = checkSegment(s, input);
  const now = new Date().toISOString();
  const g = { id: uid("seg"), ...v, createdAt: now, updatedAt: now };
  s.segments.unshift(g);
  return { ...structuredClone(g), contactCount: segCount(s, g.definition) };
}

export async function updateSegment(org: DemoOrgView, id: string, input: SegmentInput) {
  await wait(400);
  const s = storeFor(org);
  const g = s.segments.find((x) => x.id === id);
  if (!g) throw new ApiError("not_found", "That segment doesn't exist in this organization.");
  Object.assign(g, checkSegment(s, input, id), { updatedAt: new Date().toISOString() });
  return { ...structuredClone(g), contactCount: segCount(s, g.definition) };
}

export async function removeSegment(org: DemoOrgView, id: string) {
  await wait(350);
  const s = storeFor(org);
  s.segments = s.segments.filter((x) => x.id !== id);
}

export async function previewSegment(org: DemoOrgView, def: SegmentDefinition): Promise<SegmentPreview> {
  await wait(250);
  const s = storeFor(org);
  const fields = segmentFields(s.fields);
  const valid: SegmentDefinition = { ...def, groups: def.groups.map((g) => ({ ...g, conditions: g.conditions.filter((c) => !conditionError(c, fields)) })) };
  const rows = s.contacts.filter((c) => matchDefinition(facts(c), valid));
  return { count: rows.length, sample: rows.slice(0, 5).map(viewContact) };
}

/* ================================================================== */
/* Imports                                                            */
/* ================================================================== */

export async function uploadImport(org: DemoOrgView, file: File): Promise<ImportDraft> {
  await gate(org);
  const name = file.name.toLowerCase();
  if (name.endsWith(".xls")) throw new ApiError("validation", "Older .xls files aren't supported. Save the file as .xlsx or CSV and upload it again.");
  if (!name.endsWith(".csv") && !name.endsWith(".xlsx")) throw new ApiError("validation", "Upload a CSV or Excel (.xlsx) file.");
  if (file.size === 0) throw new ApiError("validation", "This file is empty.");
  if (file.size > DEMO_MAX_UPLOAD) throw new ApiError("validation", "Demo mode reads files in your browser, so it accepts files up to 5 MB. The Mailer API sets the limit in production.");
  let parsed;
  try {
    parsed = await parseUpload(file);
  } catch {
    throw new ApiError("validation", "Mailer couldn't read this file. Check it opens in a spreadsheet app, then save it as CSV or .xlsx and try again.");
  }
  if (!parsed.rows.length) throw new ApiError("validation", "This file has no rows.");
  const looksEmail = (r?: string[]) => !!r?.some((c) => isEmail(c));
  const d: Draft = {
    id: uid("imp"),
    orgId: org.id,
    fileName: file.name,
    format: parsed.format,
    sizeBytes: file.size,
    sheetName: parsed.sheetName,
    totalRows: parsed.rows.length,
    rows: parsed.rows.slice(0, 21),
    headerDetected: !looksEmail(parsed.rows[0]) && looksEmail(parsed.rows[1]),
    allRows: parsed.rows,
  };
  drafts.set(d.id, d);
  const { allRows: _a, orgId: _o, ...view } = d;
  return view;
}

function draftFor(org: DemoOrgView, id: string) {
  const d = drafts.get(id);
  if (!d || d.orgId !== org.id) throw new ApiError("not_found", "This upload has expired. Upload the file again.");
  return d;
}

function checkConfig(s: Store, d: Draft, cfg: ImportConfig) {
  const targets = Object.values(cfg.mapping);
  const emails = targets.filter((t) => t.kind === "email").length;
  if (emails === 0) throw new ApiError("validation", "Choose the column that holds email addresses.", { mapping: "Choose the column that holds email addresses." });
  if (emails > 1) throw new ApiError("validation", "Only one column can be the email address.", { mapping: "Only one column can be the email address." });
  const seen = new Set<string>();
  for (const t of targets) {
    if (t.kind === "skip") continue;
    const k = t.kind === "field" ? `field:${t.key}` : t.kind === "new_field" ? `new:${t.label.trim().toLowerCase()}` : t.kind;
    if (t.kind === "new_field" && !t.label.trim()) throw new ApiError("validation", "Name each new field.", { mapping: "Name each new field." });
    if (seen.has(k)) throw new ApiError("validation", "Two columns are mapped to the same field.", { mapping: "Two columns are mapped to the same field. Skip one of them." });
    seen.add(k);
  }
  if (cfg.list && "create" in cfg.list) checkList(s, cfg.list.create);
  if (cfg.list && "id" in cfg.list && !s.lists.some((l) => l.id === (cfg.list as { id: string }).id)) throw new ApiError("validation", "That list no longer exists.", { list: "That list no longer exists." });
  if (cfg.consent.status === "granted" && !cfg.consent.source.trim()) throw new ApiError("validation", "Say how these contacts gave consent.", { consentSource: "Say how and where these contacts agreed to marketing email." });
  return cfg.hasHeader ? d.allRows.slice(1) : d.allRows;
}

function classify(s: Store, d: Draft, cfg: ImportConfig) {
  const rows = checkConfig(s, d, cfg);
  const emailCol = Number(Object.entries(cfg.mapping).find(([, t]) => t.kind === "email")![0]);
  const byEmail = new Map(s.contacts.map((c) => [c.email, c]));
  const seen = new Set<string>();
  const out = { create: [] as { row: string[]; email: string }[], update: [] as { row: string[]; c: StoredContact }[], invalid: [] as { row: number; value: string; reason: string }[], duplicates: [] as { row: number; value: string; reason: string }[], suppressed: [] as { row: number; value: string; reason: string }[] };
  rows.forEach((row, i) => {
    const n = i + 1 + (cfg.hasHeader ? 1 : 0);
    const raw = (row[emailCol] ?? "").trim();
    const email = raw.toLowerCase();
    if (!raw) return out.invalid.push({ row: n, value: "", reason: "No email address" });
    if (!isEmail(email)) return out.invalid.push({ row: n, value: raw, reason: "Not a valid email address" });
    if (seen.has(email)) return out.duplicates.push({ row: n, value: raw, reason: "Appears earlier in the file" });
    seen.add(email);
    const existing = byEmail.get(email);
    if (existing?.suppression) return out.suppressed.push({ row: n, value: raw, reason: `Already suppressed (${existing.suppression.reason.replace("_", " ")}); left unchanged` });
    if (existing) out.update.push({ row, c: existing });
    else out.create.push({ row, email });
  });
  return out;
}

export async function validateImport(org: DemoOrgView, id: string, cfg: ImportConfig): Promise<ImportValidation> {
  await wait(900);
  const s = storeFor(org);
  const d = draftFor(org, id);
  const c = classify(s, d, cfg);
  const total = c.create.length + c.update.length + c.invalid.length + c.duplicates.length + c.suppressed.length;
  return {
    total,
    valid: c.create.length + c.update.length,
    toCreate: c.create.length,
    toUpdate: c.update.length,
    invalid: c.invalid.length,
    duplicates: c.duplicates.length,
    suppressed: c.suppressed.length,
    invalidSamples: c.invalid.slice(0, 5),
  };
}

export async function startImport(org: DemoOrgView, actor: Actor, id: string, cfg: ImportConfig): Promise<ImportJob> {
  await wait(500);
  const s = storeFor(org);
  const d = draftFor(org, id);
  const c = classify(s, d, cfg);
  const total = c.create.length + c.update.length + c.invalid.length + c.duplicates.length + c.suppressed.length;
  const listName = cfg.list ? ("create" in cfg.list ? cfg.list.create.name.trim() : s.lists.find((l) => l.id === (cfg.list as { id: string }).id)?.name ?? null) : null;
  const job: Job = {
    id: uid("job"),
    orgId: org.id,
    org,
    fileName: d.fileName,
    status: "queued",
    total,
    processed: 0,
    listId: cfg.list && "id" in cfg.list ? cfg.list.id : null,
    listName,
    consent: cfg.consent.status,
    createdAt: new Date().toISOString(),
    hasErrorReport: false,
    startedAt: NOW(),
    duration: Math.min(6000, 2500 + total * 8),
    config: structuredClone(cfg),
    draft: d,
    errors: [...c.invalid, ...c.duplicates, ...c.suppressed].sort((a, b) => a.row - b.row),
    applied: false,
    actor: actor.name,
  };
  s.jobs.unshift(job);
  return viewJob(s, job);
}

function applyJob(s: Store, job: Job) {
  const cfg = job.config;
  const c = classify(s, job.draft, cfg);
  const now = new Date().toISOString();
  let listId: string | null = null;
  if (cfg.list) {
    if ("create" in cfg.list) {
      const name = cfg.list.create.name.trim();
      const existing = s.lists.find((l) => l.name.toLowerCase() === name.toLowerCase());
      listId = existing?.id ?? uid("lst");
      if (!existing) s.lists.unshift({ id: listId, name, description: cfg.list.create.description?.trim() || null, createdAt: now, updatedAt: now });
    } else listId = cfg.list.id;
  }
  // Columns → fields, creating new custom fields first.
  const colTarget: [number, { kind: string; key?: string }][] = [];
  for (const [col, t] of Object.entries(cfg.mapping)) {
    if (t.kind === "skip" || t.kind === "email") continue;
    if (t.kind === "new_field") {
      const key = t.label.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") || `field_${col}`;
      if (!s.fields.some((f) => f.key === key)) s.fields.push({ key, label: t.label.trim(), type: t.type });
      colTarget.push([Number(col), { kind: "field", key }]);
    } else colTarget.push([Number(col), t]);
  }
  const typed = (key: string, v: string): CustomFieldValue => {
    const def = s.fields.find((f) => f.key === key);
    if (!v) return null;
    if (def?.type === "number") return Number.isFinite(Number(v.replace(/[,₹\s]/g, ""))) ? Number(v.replace(/[,₹\s]/g, "")) : null;
    if (def?.type === "boolean") return /^(y|yes|true|1)$/i.test(v);
    if (def?.type === "date") return Number.isNaN(Date.parse(v)) ? null : new Date(v).toISOString().slice(0, 10);
    return v;
  };
  const fill = (ct: StoredContact, row: string[], onlyEmpty: boolean) => {
    for (const [col, t] of colTarget) {
      const v = (row[col] ?? "").trim();
      if (!v) continue;
      if (t.kind === "first_name" && (!onlyEmpty || !ct.firstName)) ct.firstName = v;
      if (t.kind === "last_name" && (!onlyEmpty || !ct.lastName)) ct.lastName = v;
      if (t.kind === "phone" && (!onlyEmpty || !ct.phone)) ct.phone = v;
      if (t.kind === "field" && t.key && (!onlyEmpty || ct.fields[t.key] == null)) ct.fields[t.key] = typed(t.key, v);
    }
  };
  const consentRecord = (): ConsentRecord | null =>
    cfg.consent.status === "granted" ? { id: uid("cr"), status: "granted", at: now, method: "import_attestation", source: `${cfg.consent.source.trim()}${cfg.consent.collectedOn ? ` (collected ${cfg.consent.collectedOn})` : ""}`, recordedBy: job.actor, importId: job.id } : null;
  for (const { row, email } of c.create) {
    const ct: StoredContact = {
      id: uid("ct"),
      email,
      firstName: null,
      lastName: null,
      phone: null,
      fields: Object.fromEntries(s.fields.map((f) => [f.key, null])),
      listIds: listId ? [listId] : [],
      status: "active",
      consent: { status: "not_recorded" },
      suppression: null,
      source: "import",
      createdAt: now,
      updatedAt: now,
      consentHistory: [],
      activity: [{ id: uid("ac"), at: now, kind: "imported", text: `Imported from ${job.fileName} by ${job.actor}` }],
      campaigns: [],
      opens: [],
      clicks: [],
    };
    fill(ct, row, false);
    const rec = consentRecord();
    if (rec) {
      ct.consentHistory.unshift(rec);
      ct.consent = { status: "granted", updatedAt: now };
    }
    applyListSuppression(job.org, ct);
    s.contacts.unshift(ct);
  }
  for (const { row, c: ct } of c.update) {
    fill(ct, row, !cfg.updateExisting);
    // A recipient who left this list in the preference centre isn't put back by an import.
    if (listId && !ct.listIds.includes(listId) && !optedOut(job.org, ct.id, listId)) ct.listIds.push(listId);
    const rec = consentRecord();
    // Never overrides a withdrawal; only records consent where none is on file.
    if (rec && (ct.consent.status === "not_recorded" || ct.consent.status === "pending")) {
      ct.consentHistory.unshift(rec);
      ct.consent = { status: "granted", updatedAt: now };
    }
    ct.activity.unshift({ id: uid("ac"), at: now, kind: "imported", text: `Updated by import of ${job.fileName}` });
    ct.updatedAt = now;
  }
  job.listId = listId;
  job.result = { created: c.create.length, updated: c.update.length, invalid: c.invalid.length, duplicates: c.duplicates.length, suppressed: c.suppressed.length };
  job.hasErrorReport = job.errors.length > 0;
  job.applied = true;
}

function viewJob(s: Store, job: Job): ImportJob {
  const elapsed = NOW() - job.startedAt;
  if (job.status !== "completed" && job.status !== "failed") {
    if (elapsed < 600) job.status = "queued";
    else if (elapsed < job.duration) {
      job.status = "processing";
      job.processed = Math.min(job.total, Math.floor((job.total * (elapsed - 600)) / (job.duration - 600)));
    } else {
      if (!job.applied) applyJob(s, job);
      job.status = "completed";
      job.processed = job.total;
      job.finishedAt = new Date().toISOString();
    }
  }
  const { orgId: _o, org: _og, startedAt: _s, duration: _d, config: _c, draft: _dr, errors: _e, applied: _a, actor: _ac, ...view } = job;
  return structuredClone(view);
}

export async function getImport(org: DemoOrgView, id: string) {
  await wait(150);
  const s = storeFor(org);
  const job = s.jobs.find((j) => j.id === id);
  if (!job) throw new ApiError("not_found", "That import doesn't exist in this organization.");
  return viewJob(s, job);
}

export async function listImports(org: DemoOrgView) {
  await gate(org);
  const s = storeFor(org);
  return s.jobs.map((j) => viewJob(s, j));
}

export async function importErrorReport(org: DemoOrgView, id: string) {
  await wait(200);
  const s = storeFor(org);
  const job = s.jobs.find((j) => j.id === id);
  if (!job || job.status !== "completed") throw new ApiError("not_found", "The error report isn't ready.");
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = ["row,email,reason", ...job.errors.map((e) => [String(e.row), esc(e.value), esc(e.reason)].join(","))];
  return new Blob([lines.join("\n")], { type: "text/csv" });
}

/* ================================================================== */
/* For the campaign store                                             */
/* ================================================================== */

/** Unique contacts in the selected lists and segments, split into eligible and excluded. */
export function estimateAudience(org: DemoOrgView, audience: { listIds: string[]; segmentIds: string[] }): RecipientEstimate {
  const s = storeFor(org);
  const segs = audience.segmentIds.map((id) => s.segments.find((g) => g.id === id)).filter((g): g is NonNullable<typeof g> => !!g);
  let hits = 0;
  const matched: StoredContact[] = [];
  for (const c of s.contacts) {
    const n = audience.listIds.filter((l) => c.listIds.includes(l)).length + segs.filter((g) => matchDefinition(facts(c), g.definition)).length;
    if (!n) continue;
    hits += n;
    matched.push(c);
  }
  const suppressed = matched.filter((c) => c.status === "suppressed");
  const active = matched.filter((c) => c.status === "active");
  const eligible = active.filter((c) => c.consent.status === "granted");
  const byReason: RecipientEstimate["excluded"]["bySuppressionReason"] = {};
  for (const c of suppressed) if (c.suppression) byReason[c.suppression.reason] = (byReason[c.suppression.reason] ?? 0) + 1;
  return {
    matched: matched.length,
    eligible: eligible.length,
    excluded: { suppressed: suppressed.length, noConsent: active.length - eligible.length, bySuppressionReason: byReason },
    overlaps: hits - matched.length,
    sample: eligible.slice(0, 6).map(viewContact),
    suppressedSample: suppressed.slice(0, 4).map(viewContact),
  };
}

/** Eligible contacts with their values, for personalization checks. */
export function eligibleContacts(org: DemoOrgView, audience: { listIds: string[]; segmentIds: string[] }): Contact[] {
  const s = storeFor(org);
  const segs = audience.segmentIds.map((id) => s.segments.find((g) => g.id === id)).filter((g): g is NonNullable<typeof g> => !!g);
  return s.contacts
    .filter((c) => c.status === "active" && c.consent.status === "granted" && (audience.listIds.some((l) => c.listIds.includes(l)) || segs.some((g) => matchDefinition(facts(c), g.definition))))
    .map(viewContact);
}

export function sendersFor(org: DemoOrgView): Sender[] {
  const s = storeFor(org);
  return s.senders.map((x) => viewSender(s, org, x));
}

export function domainsFor(org: DemoOrgView): Domain[] {
  const s = storeFor(org);
  return s.domains.map((d) => viewDomain(s, d));
}

export function fieldsFor(org: DemoOrgView): CustomFieldDef[] {
  return structuredClone(storeFor(org).fields);
}

export function listsAndSegments(org: DemoOrgView) {
  const s = storeFor(org);
  return { lists: s.lists.map((l) => ({ id: l.id, name: l.name })), segments: s.segments.map((g) => ({ id: g.id, name: g.name })) };
}

/* ---------- Hooks for the suppression list and analytics (demo) ---------- */

/** Live contact records (not copies): the suppression list reads and updates them. */
export function contactRecords(org: DemoOrgView) {
  return storeFor(org).contacts as (Contact & { activity: ContactActivity[]; campaigns: ContactCampaignHistory[]; consentHistory: ConsentRecord[] })[];
}

/** Marks a contact suppressed with the given reason and source text, recording it in their activity. */
export function markSuppressed(org: DemoOrgView, contactId: string, suppression: NonNullable<Contact["suppression"]>) {
  const c = storeFor(org).contacts.find((x) => x.id === contactId);
  if (!c || c.suppression) return;
  c.suppression = suppression;
  c.status = "suppressed";
  c.activity.unshift({ id: uid("ac"), at: suppression.at, kind: "suppressed", text: `Suppressed: ${suppression.source}` });
  c.updatedAt = suppression.at;
}

export function markUnsuppressed(org: DemoOrgView, contactId: string, by: string) {
  const c = storeFor(org).contacts.find((x) => x.id === contactId);
  if (!c || !c.suppression) return;
  const now = new Date().toISOString();
  c.suppression = null;
  c.status = "active";
  c.activity.unshift({ id: uid("ac"), at: now, kind: "unsuppressed", text: `Suppression lifted by ${by}` });
  c.updatedAt = now;
}

/* ---------- Recipient actions (demo): what the public unsubscribe API does ---------- */

export interface RecipientContactView {
  id: string;
  email: string;
  listIds: string[];
  consent: Contact["consent"]["status"];
  suppression: Contact["suppression"];
  optedOutLists: string[];
}

const optOuts = new Map<string, Set<string>>();
const optKey = (org: DemoOrgView, id: string) => `${org.id}:${id}`;
/** True when the contact left this list themselves; customers can't re-add them. */
export function optedOut(org: DemoOrgView, contactId: string, listId: string) {
  return !!optOuts.get(optKey(org, contactId))?.has(listId);
}

export function recipientContact(org: DemoOrgView, contactId: string): RecipientContactView | null {
  const c = storeFor(org).contacts.find((x) => x.id === contactId);
  if (!c) return null;
  return { id: c.id, email: c.email, listIds: [...c.listIds], consent: c.consent.status, suppression: c.suppression ? { ...c.suppression } : null, optedOutLists: [...(optOuts.get(optKey(org, c.id)) ?? [])] };
}

/** First contact matching a predicate, for demo links. */
export function findRecipient(org: DemoOrgView, pred: (c: Contact) => boolean) {
  return storeFor(org).contacts.find(pred)?.id ?? null;
}

/**
 * Full marketing unsubscribe: consent withdrawn, contact suppressed with reason "unsubscribed".
 * The send pipeline checks this before choosing any provider, so no route can send marketing to them.
 */
export function recipientUnsubscribeAll(org: DemoOrgView, contactId: string, method: "link" | "one_click", context: string) {
  const c = storeFor(org).contacts.find((x) => x.id === contactId)!;
  const now = new Date().toISOString();
  if (c.consent.status !== "withdrawn") {
    c.consentHistory.unshift({ id: uid("cr"), status: "withdrawn", at: now, method: "unsubscribe", source: method === "one_click" ? `One-click unsubscribe from the inbox (${context})` : `Unsubscribe page (${context})` });
    c.consent = { status: "withdrawn", updatedAt: now };
  }
  if (!c.suppression || c.suppression.liftable) {
    c.suppression = { reason: "unsubscribed", at: now, source: method === "one_click" ? "One-click unsubscribe" : "Unsubscribe link", liftable: false };
    c.status = "suppressed";
    c.activity.unshift({ id: uid("ac"), at: now, kind: "suppressed", text: method === "one_click" ? "Unsubscribed with one click from their inbox" : "Unsubscribed from all marketing on the unsubscribe page" });
  }
  c.updatedAt = now;
}

/** List-level opt-out: removed from the list and remembered, so the list can't be re-added for them by import. */
export function recipientLeaveLists(org: DemoOrgView, contactId: string, listIds: string[]) {
  const s = storeFor(org);
  const c = s.contacts.find((x) => x.id === contactId)!;
  const now = new Date().toISOString();
  const set = optOuts.get(optKey(org, c.id)) ?? new Set<string>();
  for (const l of listIds) {
    if (c.listIds.includes(l)) {
      c.listIds = c.listIds.filter((x) => x !== l);
      c.activity.unshift({ id: uid("ac"), at: now, kind: "list_removed", text: `Left “${s.lists.find((x) => x.id === l)?.name ?? l}” in the preference centre` });
    }
    set.add(l);
  }
  optOuts.set(optKey(org, c.id), set);
  c.updatedAt = now;
}

/** The recipient rejoins lists they left themselves. Only lists they opted out of can be rejoined here. */
export function recipientRejoinLists(org: DemoOrgView, contactId: string, listIds: string[]) {
  const s = storeFor(org);
  const c = s.contacts.find((x) => x.id === contactId)!;
  const set = optOuts.get(optKey(org, c.id)) ?? new Set<string>();
  const now = new Date().toISOString();
  for (const l of listIds) {
    if (!set.has(l) || c.listIds.includes(l)) continue;
    set.delete(l);
    c.listIds.push(l);
    c.activity.unshift({ id: uid("ac"), at: now, kind: "list_added", text: `Rejoined “${s.lists.find((x) => x.id === l)?.name ?? l}” in the preference centre` });
  }
  c.updatedAt = now;
}

/** The recipient opts back in themselves, from their own link. Never available after a complaint. */
export function recipientResubscribe(org: DemoOrgView, contactId: string) {
  const c = storeFor(org).contacts.find((x) => x.id === contactId)!;
  const now = new Date().toISOString();
  if (c.suppression?.reason === "unsubscribed") {
    c.suppression = null;
    c.status = "active";
  }
  c.consentHistory.unshift({ id: uid("cr"), status: "granted", at: now, method: "form", source: "Opted back in themselves on the preference centre" });
  c.consent = { status: "granted", updatedAt: now };
  c.activity.unshift({ id: uid("ac"), at: now, kind: "consent", text: "Opted back in to marketing from their own preference link" });
  c.updatedAt = now;
}

export function listNames(org: DemoOrgView) {
  return storeFor(org).lists.map((l) => ({ id: l.id, name: l.name, description: l.description }));
}
export const recipientUnsubscribeOneClickNote = "Unsubscribed (one-click)";

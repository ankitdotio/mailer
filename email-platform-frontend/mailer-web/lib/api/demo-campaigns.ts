/**
 * DEMO STORE for templates, assets and campaigns. In-memory, per organization,
 * labelled "Demo data" in the UI. It applies the rules the API must enforce:
 * revision-checked autosave, provider eligibility, preflight checks and
 * launch validation.
 *
 * What it never does: send email. Test sends and "Send now" need the Mailer
 * API and a provider, so they return `demo_unavailable`. Scheduling is
 * recorded, but no worker runs in demo mode, so scheduled campaigns never send.
 */
import { ROUTES } from "./demo-routes";
import { analyzeHtml, findTags, mergeTags, needsFooter } from "@/lib/email";
import { blankTemplateHtml, starterTemplates } from "@/lib/starter-templates";
import { readZip } from "@/lib/zip";
import { domainsFor, eligibleContacts, estimateAudience, fieldsFor, listsAndSegments, sendersFor } from "./demo-audience";
import { demoConnectionsFor } from "./demo-integrations";
import { acmeCampaigns, demoUsage, gate, shape } from "./demo-workspace";
import {
  ApiError,
  type Asset,
  type Campaign,
  type CampaignPage,
  type CampaignPatch,
  type CampaignQuery,
  type CampaignRow,
  type CampaignState,
  type CampaignType,
  type EmailTemplate,
  type HtmlImport,
  type LaunchInput,
  type OrgDetail,
  type PreflightCheck,
  type PreflightReport,
  type ProviderKey,
  type SendingAccount,
  type SendingOption,
  type TemplateCategory,
  type TemplateInput,
} from "./types";

type Org = OrgDetail;

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();
const uid = (p: string) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const wait = (ms = 300) => new Promise((r) => setTimeout(r, ms));
/** Demo only: images are embedded as data: URLs because nothing is hosted. The API hosts them. */
const DEMO_MAX_IMAGE = 1024 * 1024;

interface Store {
  templates: EmailTemplate[];
  assets: Asset[];
  campaigns: Campaign[];
}

const stores = new Map<string, Store>();

function storeFor(org: Org): Store {
  const { kind } = shape(org);
  const seeded = org.id === "org_acme" && kind !== "new";
  const key = `${org.id}:${seeded ? "seeded" : "empty"}`;
  let s = stores.get(key);
  if (!s) {
    s = seeded ? seed() : { templates: [], assets: [], campaigns: [] };
    stores.set(key, s);
  }
  return s;
}

const starters: EmailTemplate[] = starterTemplates.map((t) => ({ ...t, starter: true, createdAt: "2026-10-01T00:00:00.000Z", updatedAt: "2026-10-01T00:00:00.000Z", revision: 1 }));

function seed(): Store {
  const nl = starterTemplates[0]!;
  const promo = starterTemplates[2]!;
  const templates: EmailTemplate[] = [
    { id: "tpl_dec", name: "December update", category: "newsletter", html: nl.html.replace("here's this month's roundup", "here's what happened in December"), subject: "December at {{company_name}}", previewText: "New arrivals and a year-end thank you", starter: false, createdAt: iso(9 * DAY), updatedAt: iso(2 * DAY), updatedBy: "Priya Sharma", revision: 4 },
    { id: "tpl_cyber", name: "Cyber week offer", category: "promotion", html: promo.html.replace("FESTIVE20", "CYBER25").replace("20% off everything", "25% off for Cyber week"), subject: "Cyber week: 25% off ends tonight", previewText: "Code CYBER25", starter: false, createdAt: iso(12 * DAY), updatedAt: iso(6 * DAY), updatedBy: "Rahul Mehta", revision: 2 },
  ];
  const rows = acmeCampaigns();
  const meta: Record<string, Partial<Campaign> & { type: CampaignType }> = {
    cmp_1: { type: "broadcast", audience: { listIds: ["lst_news"], segmentIds: [] }, senderId: "snd_news", sentAt: iso(3 * HOUR) },
    cmp_2: { type: "broadcast", audience: { listIds: [], segmentIds: ["seg_ncr"] }, senderId: "snd_news", sentAt: iso(5 * DAY) },
    cmp_3: { type: "outreach", audience: { listIds: ["lst_web"], segmentIds: [] }, senderId: "snd_priya", sentAt: iso(7 * DAY) },
    cmp_4: { type: "broadcast", audience: { listIds: ["lst_ret"], segmentIds: [] }, senderId: "snd_news", sentAt: iso(36 * DAY) },
    cmp_5: { type: "broadcast", audience: { listIds: ["lst_web"], segmentIds: [] }, senderId: "snd_news", schedule: { sendAt: "2027-01-09T04:30:00.000Z", timezone: "Asia/Kolkata" } },
    cmp_6: { type: "outreach", audience: { listIds: ["lst_cust"], segmentIds: [] }, senderId: "snd_sales", pausedReason: "Paused automatically: Microsoft stopped accepting Mailer's access to sales@acme.example. Reconnect it in Integrations, then resume." },
    cmp_7: { type: "broadcast", audience: { listIds: [], segmentIds: [] }, senderId: null },
  };
  const senderSnap: Record<string, Campaign["sender"]> = {
    snd_news: { fromName: "Acme Retail", fromEmail: "news@mail.acme.example", replyTo: "hello@acme.example" },
    snd_priya: { fromName: "Priya Sharma", fromEmail: "priya@acme.example", replyTo: null },
    snd_sales: { fromName: "Acme Sales", fromEmail: "sales@acme.example", replyTo: "sales-team@acme.example" },
  };
  const campaigns: Campaign[] = rows.map((r: CampaignRow, i) => {
    const m = meta[r.id]!;
    const draft = r.state === "draft";
    return {
      id: r.id,
      name: r.name,
      type: m.type,
      state: r.state as CampaignState,
      revision: 3,
      audience: m.audience!,
      provider: draft ? null : r.provider,
      senderId: m.senderId ?? null,
      sender: m.senderId ? senderSnap[m.senderId]! : null,
      content: { subject: draft ? "" : r.name, previewText: "", html: draft ? "" : (i % 2 ? promo.html : nl.html), templateId: null },
      schedule: m.schedule ?? null,
      recipientCount: draft ? null : r.recipients,
      stats: r.sent ? { recipients: r.recipients, sent: r.sent, delivered: r.delivered, opens: r.opens, clicks: r.clicks, bounces: r.bounces, complaints: r.complaints, unsubscribes: r.unsubscribes } : null,
      sentAt: m.sentAt,
      pausedReason: m.pausedReason,
      createdAt: iso((i + 2) * 5 * DAY),
      updatedAt: draft ? iso(50 * MIN) : iso((i + 1) * DAY),
      updatedBy: "Priya Sharma",
    };
  });
  campaigns.push(
    {
      id: "cmp_8",
      name: "Black Friday early access",
      type: "broadcast",
      state: "cancelled",
      revision: 5,
      audience: { listIds: ["lst_cust"], segmentIds: [] },
      provider: "ses",
      senderId: "snd_news",
      sender: senderSnap.snd_news!,
      content: { subject: "Early access starts now", previewText: "", html: promo.html, templateId: null },
      schedule: null,
      recipientCount: 96,
      stats: null,
      createdAt: iso(20 * DAY),
      updatedAt: iso(14 * DAY),
      updatedBy: "Rahul Mehta",
    },
    {
      id: "cmp_9",
      name: "Partner webinar reminder",
      type: "outreach",
      state: "failed",
      revision: 2,
      audience: { listIds: ["lst_web"], segmentIds: [] },
      provider: "gmail",
      senderId: "snd_priya",
      sender: senderSnap.snd_priya!,
      content: { subject: "Reminder: webinar tomorrow", previewText: "", html: nl.html, templateId: null },
      schedule: null,
      recipientCount: 34,
      stats: { recipients: 34, sent: 0, delivered: 0, opens: 0, clicks: 0, bounces: 0, complaints: 0, unsubscribes: 0 },
      failure: { reason: "Google rejected the first message: the connected account's access had expired (invalid_grant). Nothing was sent. Reconnect the mailbox, then duplicate this campaign.", at: iso(9 * DAY) },
      createdAt: iso(10 * DAY),
      updatedAt: iso(9 * DAY),
      updatedBy: "Priya Sharma",
    },
    {
      id: "cmp_10",
      name: "Weekly digest — 4 Dec",
      type: "broadcast",
      state: "queued",
      revision: 6,
      audience: { listIds: ["lst_news"], segmentIds: [] },
      provider: "ses",
      senderId: "snd_news",
      sender: senderSnap.snd_news!,
      content: { subject: "This week at Acme", previewText: "New arrivals, store hours and more", html: nl.html, templateId: null },
      schedule: null,
      recipientCount: 3240,
      stats: null,
      createdAt: iso(2 * DAY),
      updatedAt: iso(6 * MIN),
      updatedBy: "Priya Sharma",
    },
    {
      id: "cmp_11",
      name: "Customer advisory board invites",
      type: "outreach",
      state: "partially_sent",
      revision: 4,
      audience: { listIds: ["lst_web"], segmentIds: [] },
      provider: "gmail",
      senderId: "snd_priya",
      sender: senderSnap.snd_priya!,
      content: { subject: "Would you join our customer advisory board?", previewText: "", html: nl.html, templateId: null },
      schedule: null,
      recipientCount: 58,
      stats: { recipients: 58, sent: 52, delivered: 0, opens: 21, clicks: 9, bounces: 0, complaints: 0, unsubscribes: 1 },
      sentAt: iso(2 * DAY + 3 * HOUR),
      createdAt: iso(4 * DAY),
      updatedAt: iso(2 * DAY),
      updatedBy: "Priya Sharma",
    },
  );
  return { templates, assets: [], campaigns };
}

/* ================================================================== */
/* Templates                                                          */
/* ================================================================== */

function checkTemplate(input: TemplateInput) {
  const fields: Record<string, string> = {};
  if (!input.name.trim()) fields.name = "Name the template.";
  else if (input.name.trim().length > 100) fields.name = "Keep the name to 100 characters or fewer.";
  if (input.html.length > 1024 * 1024) fields.html = "The HTML is larger than 1 MB.";
  if (Object.keys(fields).length) throw new ApiError("validation", "Check the highlighted fields.", fields);
}

export async function listTemplates(org: Org, f?: { q?: string; category?: TemplateCategory }) {
  await gate(org);
  const all = [...starters, ...storeFor(org).templates.slice().sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))];
  const q = f?.q?.trim().toLowerCase();
  return structuredClone(all.filter((t) => (!f?.category || t.category === f.category) && (!q || t.name.toLowerCase().includes(q) || t.subject.toLowerCase().includes(q))));
}

function findTemplate(org: Org, id: string) {
  const t = starters.find((x) => x.id === id) ?? storeFor(org).templates.find((x) => x.id === id);
  if (!t) throw new ApiError("not_found", "That template doesn't exist in this organization.");
  return t;
}

export async function getTemplate(org: Org, id: string) {
  await gate(org);
  return structuredClone(findTemplate(org, id));
}

export async function createTemplate(org: Org, actor: string, input: TemplateInput) {
  await wait(400);
  checkTemplate(input);
  const now = new Date().toISOString();
  const t: EmailTemplate = { id: uid("tpl"), ...input, name: input.name.trim(), starter: false, createdAt: now, updatedAt: now, updatedBy: actor, revision: 1 };
  storeFor(org).templates.unshift(t);
  return structuredClone(t);
}

export async function updateTemplate(org: Org, actor: string, id: string, input: TemplateInput, revision: number) {
  await wait(350);
  const t = findTemplate(org, id);
  if (t.starter) throw new ApiError("validation", "Starter templates can't be changed. Duplicate it to edit your own copy.");
  if (t.revision !== revision) throw new ApiError("conflict", `${t.updatedBy ?? "Someone"} saved this template while you were editing.`);
  checkTemplate(input);
  Object.assign(t, input, { name: input.name.trim(), updatedAt: new Date().toISOString(), updatedBy: actor, revision: t.revision + 1 });
  return structuredClone(t);
}

export async function duplicateTemplate(org: Org, actor: string, id: string) {
  await wait(350);
  const t = findTemplate(org, id);
  return createTemplate(org, actor, { name: t.starter ? t.name : `Copy of ${t.name}`, category: t.category, html: t.html, subject: t.subject, previewText: t.previewText });
}

export async function removeTemplate(org: Org, id: string) {
  await wait(350);
  const t = findTemplate(org, id);
  if (t.starter) throw new ApiError("validation", "Starter templates can't be deleted.");
  const s = storeFor(org);
  s.templates = s.templates.filter((x) => x.id !== id);
}

/* ================================================================== */
/* Assets and HTML import                                             */
/* ================================================================== */

const IMG = /\.(png|jpe?g|gif|webp)$/i;
const mime = (n: string) => ({ png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml" })[n.split(".").pop()!.toLowerCase()] ?? "application/octet-stream";

function dataUrl(bytes: Uint8Array, type: string) {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(bin)}`;
}

function makeAsset(org: Org, name: string, bytes: Uint8Array): Asset {
  if (bytes.length > DEMO_MAX_IMAGE) throw new ApiError("validation", `${name} is larger than 1 MB. Demo mode embeds images in the page, so it keeps them small; the Mailer API hosts larger images.`);
  const a: Asset = { id: uid("ast"), name, url: dataUrl(bytes, mime(name)), contentType: mime(name), sizeBytes: bytes.length, createdAt: new Date().toISOString() };
  storeFor(org).assets.unshift(a);
  return a;
}

export async function listAssets(org: Org) {
  await gate(org);
  return structuredClone(storeFor(org).assets);
}

export async function uploadAsset(org: Org, file: File) {
  await wait(400);
  if (/\.svg$/i.test(file.name)) throw new ApiError("validation", "Gmail and Outlook don't display SVG images in email. Export it as PNG and upload that.");
  if (!IMG.test(file.name)) throw new ApiError("validation", "Upload a PNG, JPG, GIF or WebP image.");
  if (file.size === 0) throw new ApiError("validation", "This file is empty.");
  return structuredClone(makeAsset(org, file.name, new Uint8Array(await file.arrayBuffer())));
}

export async function removeAsset(org: Org, id: string) {
  await wait(250);
  const s = storeFor(org);
  s.assets = s.assets.filter((a) => a.id !== id);
}

export async function importFile(org: Org, file: File): Promise<HtmlImport> {
  await wait(500);
  const name = file.name.toLowerCase();
  if (name.endsWith(".html") || name.endsWith(".htm")) {
    const html = await file.text();
    if (!html.trim()) throw new ApiError("validation", "This file is empty.");
    return { html, assets: [], warnings: /<img[^>]+src=["'](?!https?:|data:|\{\{)/i.test(html) ? ["Some images use relative paths. Upload them in Assets, or import a ZIP that includes them."] : [] };
  }
  if (!name.endsWith(".zip")) throw new ApiError("validation", "Upload an .html file or a .zip containing one.");
  let files: Map<string, Uint8Array>;
  try {
    files = await readZip(await file.arrayBuffer(), (n) => !n.startsWith("__MACOSX/") && (/\.html?$/i.test(n) || IMG.test(n) || /\.css$/i.test(n)));
  } catch {
    throw new ApiError("validation", "Mailer couldn't read this ZIP. Make sure it's a standard .zip file.");
  }
  const htmlName = [...files.keys()].find((n) => /(^|\/)index\.html?$/i.test(n)) ?? [...files.keys()].find((n) => /\.html?$/i.test(n));
  if (!htmlName) throw new ApiError("validation", "The ZIP has no .html file.");
  let html = new TextDecoder().decode(files.get(htmlName)!);
  const dir = htmlName.includes("/") ? htmlName.slice(0, htmlName.lastIndexOf("/") + 1) : "";
  const warnings: string[] = [];
  const assets: Asset[] = [];
  const missing = new Set<string>();
  html = html.replace(/(<img[^>]+src=["'])([^"']+)(["'])/gi, (m, a: string, src: string, b: string) => {
    if (/^(https?:|data:|\{\{)/i.test(src)) return m;
    const clean = decodeURIComponent(src.replace(/^\.\//, "").split(/[?#]/)[0]!);
    const key = [dir + clean, clean].find((k) => files.has(k));
    if (!key) {
      missing.add(src);
      return m;
    }
    let asset = assets.find((x) => x.name === key);
    if (!asset) {
      asset = makeAsset(org, key.split("/").pop()!, files.get(key)!);
      asset.name = key;
      assets.push(asset);
    }
    return a + asset.url + b;
  });
  if (missing.size) warnings.push(`${missing.size} image${missing.size > 1 ? "s" : ""} referenced in the HTML weren't in the ZIP: ${[...missing].slice(0, 3).join(", ")}`);
  if ([...files.keys()].some((n) => /\.css$/i.test(n))) warnings.push("CSS files in the ZIP aren't linked automatically. Put styles in a <style> block; Mailer inlines them when sending.");
  if (assets.length) warnings.push(`${assets.length} image${assets.length > 1 ? "s" : ""} added to Assets. In demo mode they're embedded; the Mailer API hosts them on its image domain.`);
  return { html, assets: structuredClone(assets), warnings };
}

/* ================================================================== */
/* Campaigns                                                          */
/* ================================================================== */

function findCampaign(org: Org, id: string) {
  const c = storeFor(org).campaigns.find((x) => x.id === id);
  if (!c) throw new ApiError("not_found", "That campaign doesn't exist in this organization.");
  return c;
}

const dateOf = (c: Campaign) => c.sentAt ?? c.schedule?.sendAt ?? c.updatedAt;

export async function listCampaigns(org: Org, q: CampaignQuery): Promise<CampaignPage> {
  await gate(org);
  const all = storeFor(org).campaigns;
  const t = q.q?.trim().toLowerCase();
  const base = all.filter((c) => (!t || c.name.toLowerCase().includes(t) || c.content.subject.toLowerCase().includes(t)) && (!q.provider || c.provider === q.provider) && (!q.type || c.type === q.type));
  const counts = Object.fromEntries((["draft", "scheduled", "queued", "sending", "partially_sent", "sent", "paused", "cancelled", "failed"] as CampaignState[]).map((s) => [s, base.filter((c) => c.state === s).length])) as Record<CampaignState, number>;
  const rows = base.filter((c) => !q.state || c.state === q.state);
  const key = (c: Campaign): string | number => (q.sort === "name" ? c.name.toLowerCase() : q.sort === "date" ? dateOf(c) : q.sort === "recipients" ? c.recipientCount ?? -1 : c.updatedAt);
  rows.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0) * (q.dir === "asc" ? 1 : -1));
  const pageSize = Math.min(Math.max(q.pageSize, 1), 100);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.min(Math.max(q.page, 1), pages);
  return { items: structuredClone(rows.slice((page - 1) * pageSize, page * pageSize)), total: rows.length, page, pageSize, counts };
}

export async function getCampaign(org: Org, id: string) {
  await gate(org);
  return structuredClone(findCampaign(org, id));
}

function checkName(name: string) {
  if (!name.trim()) throw new ApiError("validation", "Name the campaign.", { name: "Name the campaign." });
  if (name.trim().length > 120) throw new ApiError("validation", "Keep the name to 120 characters or fewer.", { name: "Keep the name to 120 characters or fewer." });
}

export async function createCampaign(org: Org, actor: string, input: { name: string; type: CampaignType }) {
  await wait(450);
  checkName(input.name);
  const now = new Date().toISOString();
  const c: Campaign = {
    id: uid("cmp"),
    name: input.name.trim(),
    type: input.type,
    state: "draft",
    revision: 1,
    audience: { listIds: [], segmentIds: [] },
    provider: null,
    senderId: null,
    sender: null,
    content: { subject: "", previewText: "", html: "", templateId: null },
    schedule: null,
    recipientCount: null,
    stats: null,
    createdAt: now,
    updatedAt: now,
    updatedBy: actor,
  };
  storeFor(org).campaigns.unshift(c);
  return structuredClone(c);
}

export async function updateCampaign(org: Org, actor: string, id: string, patch: CampaignPatch, revision: number) {
  await wait(250);
  const c = findCampaign(org, id);
  if (c.state !== "draft") throw new ApiError("validation", c.state === "scheduled" ? "This campaign is scheduled. Unschedule it to make changes." : "Only draft campaigns can be edited.");
  if (c.revision !== revision) throw new ApiError("conflict", `${c.updatedBy ?? "Someone"} changed this campaign while you were editing.`);
  if (patch.name !== undefined) checkName(patch.name);
  const provider = patch.provider !== undefined ? patch.provider : c.provider;
  if (patch.senderId) {
    const snd = sendersFor(org).find((x) => x.id === patch.senderId);
    if (!snd) throw new ApiError("validation", "That sender identity no longer exists.", { senderId: "Choose another sender identity." });
    // A sender only sends through its own provider: never mix a mailbox sender with another route.
    if (snd.provider !== provider) throw new ApiError("validation", `${snd.fromEmail} sends through ${providerName[snd.provider]}, not ${provider ? providerName[provider] : "the chosen provider"}.`, { senderId: "Choose a sender for the selected provider." });
    c.sender = { fromName: snd.fromName, fromEmail: snd.fromEmail, replyTo: snd.replyTo };
  }
  if (patch.senderId === null) c.sender = null;
  // Changing provider clears a sender that belongs to the old one; the user picks a new one explicitly.
  if (patch.provider !== undefined && patch.provider !== c.provider && patch.senderId === undefined && c.senderId) {
    const cur = sendersFor(org).find((x) => x.id === c.senderId);
    if (!cur || cur.provider !== patch.provider) {
      patch = { ...patch, senderId: null };
      c.sender = null;
    }
  }
  Object.assign(c, structuredClone(patch), { revision: c.revision + 1, updatedAt: new Date().toISOString(), updatedBy: actor });
  if (patch.name) c.name = patch.name.trim();
  if (patch.audience) c.recipientCount = estimateAudience(org, c.audience).eligible;
  return structuredClone(c);
}

export async function duplicateCampaign(org: Org, actor: string, id: string) {
  await wait(400);
  const src = findCampaign(org, id);
  const c = await createCampaign(org, actor, { name: `Copy of ${src.name}`.slice(0, 120), type: src.type });
  const stored = findCampaign(org, c.id);
  Object.assign(stored, { audience: structuredClone(src.audience), provider: src.provider, senderId: src.senderId, sender: structuredClone(src.sender), content: structuredClone(src.content), recipientCount: estimateAudience(org, src.audience).eligible });
  return structuredClone(stored);
}

export async function removeCampaign(org: Org, id: string) {
  await wait(350);
  const c = findCampaign(org, id);
  if (!["draft", "cancelled", "failed"].includes(c.state)) throw new ApiError("validation", "Only drafts, cancelled and failed campaigns can be deleted.");
  const s = storeFor(org);
  s.campaigns = s.campaigns.filter((x) => x.id !== id);
}

export async function campaignRecipients(org: Org, audience: Campaign["audience"]) {
  await wait(300);
  return estimateAudience(org, audience);
}

/* ------------------------------------------------------------------ */
/* Provider eligibility                                                */
/* ------------------------------------------------------------------ */

const providerName: Record<ProviderKey, string> = { ses: "Amazon SES", gmail: "Gmail", microsoft: "Microsoft Outlook", zoho: "Zoho Mail" };

/** Why a mailbox can't carry a broadcast. Each is the provider's own stated policy. */
const mailboxBulkPolicy: Record<Exclude<ProviderKey, "ses">, string> = {
  gmail: "Gmail's sending limits are for person-to-person email; Google asks bulk senders to use a dedicated sending service.",
  microsoft: "Microsoft states that Exchange Online doesn't support bulk email.",
  zoho: "Zoho's business usage policy doesn't permit bulk email from a mailbox.",
};

export function sendingOptions(org: Org, c: Campaign): SendingOption[] {
  const n = estimateAudience(org, c.audience).eligible;
  const senders = sendersFor(org);
  const domains = domainsFor(org);
  const usage = demoUsage(org);
  const out: SendingOption[] = [];

  // Amazon SES
  {
    const verified = domains.filter((d) => d.status === "verified");
    const dailyCap = org.review.state === "approved" ? org.review.dailyCap : null;
    const sentToday = verified.length ? 2184 : 0;
    const accounts: SendingAccount[] = domains.map((d) => ({
      id: d.id,
      label: d.domain,
      status: d.status === "verified" ? "ready" : "unavailable",
      statusReason: d.status === "verified" ? undefined : d.status === "failed" ? "Verification failed" : "Not verified yet",
      capacity: { dailyLimit: dailyCap, sentToday, remainingToday: dailyCap === null ? null : Math.max(0, dailyCap - sentToday), basis: dailyCap === null ? "Daily limit is set after account review" : "Your organization's daily limit from account review" },
    }));
    const mine = senders.filter((x) => x.provider === "ses");
    const blockers: string[] = [];
    if (usage.restricted || org.status === "suspended") blockers.push("Sending is paused for this organization while a deliverability issue is reviewed.");
    if (!verified.length) blockers.push("No verified sending domain. Verify a domain in Sending domains.");
    else if (!mine.some((x) => x.status === "ready")) blockers.push("No sender identity on a verified domain. Add one in Sender identities.");
    if (org.review.state !== "approved") blockers.push("Your account review isn't approved yet, so Amazon SES sending isn't enabled.");
    const remainingMonth = Math.max(0, usage.limit - usage.used);
    if (n > remainingMonth) blockers.push(`This campaign has ${n.toLocaleString("en-IN")} recipients but your plan has ${remainingMonth.toLocaleString("en-IN")} emails left this month.`);
    const rem = accounts.find((a) => a.status === "ready")?.capacity.remainingToday;
    if (rem !== null && rem !== undefined && n > rem) blockers.push(`${n.toLocaleString("en-IN")} recipients is more than today's remaining ${rem.toLocaleString("en-IN")}. Schedule it after the daily limit resets, or send to fewer people.`);
    out.push({
      provider: "ses",
      eligible: blockers.length === 0,
      blockers,
      restrictions: ["Sends from addresses on your verified domains, with DKIM signing.", "Bounces and complaints are reported and suppress contacts automatically.", "Suited to newsletters, promotions and other bulk email."],
      accounts,
      senders: mine,
      route: ROUTES.ses,
    });
  }

  // Mailbox providers
  const conns = demoConnectionsFor(org);
  for (const p of ["gmail", "microsoft", "zoho"] as const) {
    const mineConns = conns.filter((x) => x.provider === p);
    const accounts: SendingAccount[] = mineConns.map((x) => {
      const limit = p === "gmail" ? (x.workspace ? 2000 : null) : p === "microsoft" ? (x.accountType === "personal" ? null : 10000) : null;
      const basis =
        p === "gmail"
          ? x.workspace
            ? "Google Workspace: 2,000 messages a day per user (rolling 24 hours; 500 during a Workspace free trial)"
            : "Google sets lower, unpublished limits for personal Gmail accounts"
          : p === "microsoft"
            ? x.accountType === "personal"
              ? "Microsoft doesn't publish a fixed limit for Outlook.com accounts"
              : "Exchange Online: 10,000 recipients a day and 30 messages a minute per mailbox; your tenant may have a lower external limit"
            : "Zoho sets external sending limits dynamically, based on reputation";
      return {
        id: x.id,
        label: x.sendingIdentity,
        status: x.status === "connected" ? "ready" : "attention",
        statusReason: x.status === "connected" ? undefined : "Needs reconnecting in Integrations",
        capacity: { dailyLimit: limit, sentToday: x.sentToday, remainingToday: limit === null ? null : Math.max(0, limit - x.sentToday), basis },
      };
    });
    const mine = senders.filter((x) => x.provider === p);
    const chosenSender = c.provider === p ? mine.find((x) => x.id === c.senderId) : undefined;
    const acct = chosenSender && chosenSender.source.kind === "mailbox" ? accounts.find((a) => a.id === (chosenSender.source as { connectionId: string }).connectionId) : accounts.find((a) => a.status === "ready");
    const blockers: string[] = [];
    if (c.type === "broadcast") blockers.push(`Broadcast campaigns are sent only through Amazon SES. ${mailboxBulkPolicy[p]} Choose Outreach in step 1 for small, person-to-person sends.`);
    if (!mineConns.length) blockers.push(`No ${providerName[p]} mailbox is connected.`);
    else if (!accounts.some((a) => a.status === "ready")) blockers.push(`Every connected ${providerName[p]} mailbox needs reconnecting in Integrations.`);
    else if (!mine.some((x) => x.status === "ready")) blockers.push(`Add a sender identity for a connected ${providerName[p]} mailbox.`);
    const leftMonth = Math.max(0, usage.limit - usage.used);
    if (c.type === "outreach" && n > leftMonth) blockers.push(`This campaign has ${n.toLocaleString("en-IN")} recipients but your plan has ${leftMonth.toLocaleString("en-IN")} emails left this month.`);
    const rem = acct?.capacity.remainingToday;
    if (c.type === "outreach" && rem !== null && rem !== undefined && n > rem)
      blockers.push(`${n.toLocaleString("en-IN")} recipients is more than ${acct!.label} can send today (${rem.toLocaleString("en-IN")} left of ${acct!.capacity.dailyLimit!.toLocaleString("en-IN")}).`);
    const sesOk = out[0]!.eligible || domains.some((d) => d.status === "verified");
    out.push({
      provider: p,
      eligible: blockers.length === 0,
      blockers,
      restrictions: [
        "Sends one message per recipient from the mailbox, and each appears in its Sent folder.",
        "The provider's limits are rolling 24-hour windows and can change without notice.",
        "Providers report acceptance, not delivery or bounces.",
        "A connected mailbox doesn't authorize bulk marketing; recipients still need consent.",
      ],
      accounts,
      senders: mine,
      route: ROUTES[p],
      alternative: blockers.length && (c.type === "broadcast" || (rem !== null && rem !== undefined && n > rem)) ? { provider: "ses", reason: sesOk ? "Send from a verified domain through Amazon SES instead." : "Verify a domain to send at this size through Amazon SES." } : undefined,
    });
  }
  return out;
}

export async function campaignSendingOptions(org: Org, id: string) {
  await wait(300);
  return sendingOptions(org, findCampaign(org, id));
}

/* ------------------------------------------------------------------ */
/* Preflight                                                           */
/* ------------------------------------------------------------------ */

export function preflight(org: Org, c: Campaign): PreflightReport {
  const fields = fieldsFor(org);
  const checks: PreflightCheck[] = [];
  const add = (group: PreflightCheck["group"], id: string, label: string, status: PreflightCheck["status"], detail: string) => checks.push({ id, group, label, status, detail });
  const html = c.content.html;
  const a = analyzeHtml(html, fields);
  const subjTags = findTags(c.content.subject);
  const known = new Set(mergeTags(fields).map((d) => d.key));

  // Content
  if (!c.content.subject.trim()) add("content", "subject", "Subject line", "fail", "Add a subject line.");
  else if (c.content.subject.length > 80) add("content", "subject", "Subject line", "warn", `${c.content.subject.length} characters. Many inboxes cut subjects after about 60.`);
  else add("content", "subject", "Subject line", "pass", c.content.subject);
  const badSubj = subjTags.filter((t) => !known.has(t.key));
  if (badSubj.length) add("content", "subject-tags", "Subject merge tags", "fail", `Unknown: ${badSubj.map((t) => `{{${t.key}}}`).join(", ")}`);
  add("content", "preview", "Preview text", c.content.previewText.trim() ? "pass" : "warn", c.content.previewText.trim() ? c.content.previewText : "Empty. Inboxes will show the first text of the email instead.");
  const issue = (id: string) => a.issues.find((i) => i.id === id);
  if (issue("empty")) add("content", "html", "Email content", "fail", "The email has no content.");
  else add("content", "html", "Email content", "pass", `${a.links.length} link${a.links.length === 1 ? "" : "s"}, ${a.images.length} image${a.images.length === 1 ? "" : "s"}`);
  const tagIssue = issue("unknown-tags") ?? issue("broken-tags");
  add("content", "merge-tags", "Merge tags", tagIssue ? "fail" : "pass", tagIssue ? `${tagIssue.message}: ${tagIssue.detail ?? ""}` : `${a.tags.length} merge tag${a.tags.length === 1 ? "" : "s"} recognized`);
  const broken = issue("broken-links");
  add("content", "links", "Links", broken ? "fail" : issue("http-links") ? "warn" : "pass", broken ? broken.detail ?? broken.message : issue("http-links")?.message ?? "All links are complete https, mailto or tel links.");
  add("content", "links-live", "Link destinations", "info", "Whether each page loads is checked by the Mailer API when you send a test or launch. Demo mode can't fetch pages.");
  const alt = issue("alt-text");
  add("content", "alt", "Image alt text", alt ? "warn" : "pass", alt ? alt.message : a.images.length ? "Every image has alt text." : "No images.");
  const relImg = issue("relative-images");
  if (relImg) add("content", "images", "Image sources", "fail", relImg.detail ?? relImg.message);
  add("content", "size", "HTML size", issue("size") ? "warn" : "pass", issue("size")?.detail ?? `${(a.bytes / 1024).toFixed(1)} KB, under Gmail's clipping point (about 102 KB).`);
  const unsafe = [issue("unsafe-elements"), issue("event-handlers"), issue("meta-refresh"), issue("external-css")].filter(Boolean);
  add("content", "sanitize", "Unsupported or unsafe HTML", unsafe.length ? "warn" : "pass", unsafe.length ? unsafe.map((u) => `${u!.message}${u!.detail ? ` (${u!.detail})` : ""}`).join(" · ") : "Nothing to remove. Mailer still sanitizes and inlines CSS when sending.");

  // Personalization against real recipients
  const eligible = eligibleContacts(org, c.audience);
  const noFallback = [...a.tags, ...subjTags].filter((t) => t.fallback === undefined && ["first_name", "last_name", "phone", ...fields.map((f) => f.key)].includes(t.key));
  const gaps = [...new Set(noFallback.map((t) => t.key))]
    .map((key) => ({ key, n: eligible.filter((ct) => (key === "first_name" ? !ct.firstName : key === "last_name" ? !ct.lastName : key === "phone" ? !ct.phone : ct.fields[key] == null || ct.fields[key] === "")).length }))
    .filter((g) => g.n > 0);
  add("content", "fallbacks", "Personalization fallbacks", gaps.length ? "warn" : "pass", gaps.length ? gaps.map((g) => `{{${g.key}}} is empty for ${g.n.toLocaleString("en-IN")} recipient${g.n > 1 ? "s" : ""} and has no fallback`).join(" · ") : "Every merge tag has a value or a fallback.");

  // Recipients
  const est = estimateAudience(org, c.audience);
  if (!c.audience.listIds.length && !c.audience.segmentIds.length) add("recipients", "audience", "Recipients", "fail", "Choose at least one list or segment.");
  else if (!est.eligible) add("recipients", "audience", "Recipients", "fail", "No one in the selection is eligible: they're suppressed or have no marketing consent.");
  else add("recipients", "audience", "Recipients", "pass", `${est.eligible.toLocaleString("en-IN")} eligible recipient${est.eligible > 1 ? "s" : ""}`);
  if (est.excluded.suppressed + est.excluded.noConsent) add("recipients", "excluded", "Excluded contacts", "info", `${est.excluded.suppressed.toLocaleString("en-IN")} suppressed and ${est.excluded.noConsent.toLocaleString("en-IN")} without consent won't receive it.`);

  // Sending
  const opts = sendingOptions(org, c);
  const opt = opts.find((o) => o.provider === c.provider);
  if (!c.provider || !opt) add("sending", "provider", "Sending provider", "fail", "Choose how this campaign is sent.");
  else add("sending", "provider", "Sending provider", opt.eligible ? "pass" : "fail", opt.eligible ? `${providerName[c.provider]} can send this campaign.` : opt.blockers.join(" "));
  const snd = opt?.senders.find((x) => x.id === c.senderId);
  if (!c.senderId || !snd) add("sending", "sender", "Sender identity", "fail", c.senderId ? "The chosen sender doesn't belong to this provider." : "Choose a sender identity.");
  else add("sending", "sender", "Sender identity", snd.status === "ready" ? "pass" : "fail", snd.status === "ready" ? `${snd.fromName} <${snd.fromEmail}> is verified.` : snd.statusReason ?? "This sender can't send right now.");

  // Compliance: every campaign is marketing, whichever route sends it.
  const prefsOn = !!org.settings.preferenceCentre?.enabled;
  add("compliance", "marketing", "Marketing rules", "pass", `Campaigns are marketing email. Consent, unsubscribes and suppression are checked for every recipient before a route is chosen, so ${c.provider ? providerName[c.provider] : "the chosen route"} can't send to anyone the rules exclude.`);
  add("compliance", "unsubscribe", "Unsubscribe link", "pass", needsFooter(html) ? `Mailer adds its footer with your name, address and an unsubscribe link${prefsOn ? " and a preference centre link" : ""}.` : "Your email has its own {{unsubscribe_url}} link and {{company_address}}.");
  const oneClick: Record<string, ["pass" | "warn", string]> = {
    ses: ["pass", "Mailer adds List-Unsubscribe and List-Unsubscribe-Post (RFC 8058), signed with DKIM, so inboxes can show their own unsubscribe button."],
    gmail: ["pass", "Mailer builds the full message for the Gmail API, including List-Unsubscribe and List-Unsubscribe-Post."],
    microsoft: ["pass", "Mailer sends through Microsoft Graph as a MIME message, because Graph's standard send only accepts x- headers. That lets it include List-Unsubscribe and List-Unsubscribe-Post."],
    zoho: ["warn", "Mailer can't confirm that Zoho Mail's API passes List-Unsubscribe headers, so inboxes may not show their own unsubscribe button. The footer unsubscribe link always works."],
  };
  const oc = c.provider ? oneClick[c.provider] : undefined;
  add("compliance", "list-unsubscribe", "One-click unsubscribe header", oc ? oc[0] : "info", oc ? oc[1] : "Depends on the sending route.");
  const address = org.profile.address?.trim();
  add("compliance", "address", "Business address in footer", address ? "pass" : "fail", address ? address : "Add your business postal address in Settings → Organization profile. Marketing email must include it.");
  if (!prefsOn && [...a.tags].some((t) => t.key === "preferences_url")) add("compliance", "preferences-link", "Preference centre link", "warn", "Your email uses {{preferences_url}}, but the preference centre is off, so that link opens the unsubscribe page. Turn it on in Settings → Sending defaults, or remove the link.");
  add("compliance", "preferences", "Preference centre", "info", prefsOn ? "On: the footer links to your preference centre, where recipients can leave individual lists." : "Off: recipients can only unsubscribe from all marketing. Turn it on in Settings → Sending defaults.");
  add("compliance", "consent", "Consent", "pass", "Only contacts with recorded marketing consent who haven't unsubscribed or been suppressed are included.");

  return { checks, ready: !checks.some((x) => x.status === "fail"), htmlBytes: a.bytes, checkedAt: new Date().toISOString() };
}

export async function campaignPreflight(org: Org, id: string) {
  await wait(700);
  return preflight(org, findCampaign(org, id));
}

/* ------------------------------------------------------------------ */
/* Launch and state changes                                            */
/* ------------------------------------------------------------------ */

export async function launch(org: Org, actor: string, id: string, input: LaunchInput) {
  await wait(700);
  const c = findCampaign(org, id);
  if (c.state !== "draft") throw new ApiError("validation", "This campaign isn't a draft any more.");
  if (c.revision !== input.revision) throw new ApiError("conflict", "The campaign changed after you reviewed it. Review it again.");
  if (!input.consentConfirmed) throw new ApiError("validation", "Confirm the recipients agreed to receive this email.");
  const report = preflight(org, c);
  if (!report.ready) throw new ApiError("validation", `Fix these before sending: ${report.checks.filter((x) => x.status === "fail").map((x) => x.label).join(", ")}.`);
  if (input.mode === "now") throw new ApiError("demo_unavailable", `Demo mode doesn't send email. In production, POST /v1/orgs/:org/campaigns/:id/launch queues the send through ${providerName[c.provider!]} from ${c.sender?.fromEmail}. Your draft is saved.`);
  const at = Date.parse(input.schedule?.sendAt ?? "");
  if (!input.schedule || Number.isNaN(at)) throw new ApiError("validation", "Choose a date and time.", { schedule: "Choose a date and time." });
  if (at < Date.now() + 5 * MIN) throw new ApiError("validation", "Choose a time at least 5 minutes from now.", { schedule: "Choose a time at least 5 minutes from now." });
  if (at > Date.now() + 365 * DAY) throw new ApiError("validation", "Choose a time within the next year.", { schedule: "Choose a time within the next year." });
  Object.assign(c, { state: "scheduled", schedule: input.schedule, recipientCount: estimateAudience(org, c.audience).eligible, revision: c.revision + 1, updatedAt: new Date().toISOString(), updatedBy: actor });
  return structuredClone(c);
}

function transition(org: Org, actor: string, id: string, from: CampaignState[], to: CampaignState, msg: string) {
  const c = findCampaign(org, id);
  if (!from.includes(c.state)) throw new ApiError("validation", msg);
  Object.assign(c, { state: to, revision: c.revision + 1, updatedAt: new Date().toISOString(), updatedBy: actor });
  return c;
}

export async function unschedule(org: Org, actor: string, id: string) {
  await wait(350);
  const c = transition(org, actor, id, ["scheduled"], "draft", "Only scheduled campaigns can be unscheduled.");
  c.schedule = null;
  return structuredClone(c);
}

export async function pause(org: Org, actor: string, id: string) {
  await wait(350);
  const c = transition(org, actor, id, ["queued", "sending"], "paused", "Only queued or sending campaigns can be paused.");
  c.pausedReason = `Paused by ${actor}.`;
  return structuredClone(c);
}

/** Resume requests already handled, by idempotency key: a repeat returns the same result. */
const resumeKeys = new Map<string, string>();

export async function resume(org: Org, actor: string, id: string, idempotencyKey: string) {
  await wait(350);
  if (!idempotencyKey) throw new ApiError("validation", "An idempotency key is required.");
  const seen = resumeKeys.get(`${org.id}:${idempotencyKey}`);
  if (seen) {
    if (seen !== id) throw new ApiError("conflict", "This idempotency key was already used for another campaign.");
    return structuredClone(findCampaign(org, id));
  }
  const c = findCampaign(org, id);
  if (c.state !== "paused") throw new ApiError("validation", "Only paused campaigns can be resumed.");
  const opt = sendingOptions(org, c).find((o) => o.provider === c.provider);
  const snd = opt?.senders.find((x) => x.id === c.senderId);
  if (!snd || snd.status !== "ready") throw new ApiError("validation", `${c.sender?.fromEmail ?? "The sender"} can't send right now: ${snd?.statusReason ?? "the sender identity was removed"}. Fix it, then resume. Mailer won't switch to another provider.`);
  const r = transition(org, actor, id, ["paused"], "sending", "");
  r.pausedReason = undefined;
  resumeKeys.set(`${org.id}:${idempotencyKey}`, id);
  return structuredClone(r);
}

export async function cancel(org: Org, actor: string, id: string) {
  await wait(350);
  const c = transition(org, actor, id, ["scheduled", "queued", "sending", "paused"], "cancelled", "Only scheduled, queued, sending or paused campaigns can be cancelled.");
  c.schedule = null;
  return structuredClone(c);
}

export function audienceLabel(org: Org, c: Campaign) {
  const { lists, segments } = listsAndSegments(org);
  const names = [...c.audience.listIds.map((id) => lists.find((l) => l.id === id)?.name), ...c.audience.segmentIds.map((id) => segments.find((g) => g.id === id)?.name)].filter(Boolean);
  return names.join(", ") || "No recipients chosen";
}

/** Recent launched campaigns for the dashboard. */
export function recentRows(org: Org): CampaignRow[] {
  return storeFor(org)
    .campaigns.filter((c) => c.state !== "draft" && c.state !== "cancelled" && c.state !== "failed")
    .sort((a, b) => (dateOf(a) < dateOf(b) ? 1 : -1))
    .slice(0, 5)
    .map((c) => ({
      id: c.id,
      name: c.name,
      state: c.state === "cancelled" || c.state === "failed" ? "sent" : c.state,
      provider: c.provider ?? "ses",
      identity: c.sender?.fromEmail ?? "",
      audience: audienceLabel(org, c),
      recipients: c.stats?.recipients ?? c.recipientCount ?? 0,
      sent: c.stats?.sent ?? 0,
      delivered: c.stats?.delivered ?? 0,
      opens: c.stats?.opens ?? 0,
      clicks: c.stats?.clicks ?? 0,
      bounces: c.stats?.bounces ?? 0,
      complaints: c.stats?.complaints ?? 0,
      unsubscribes: c.stats?.unsubscribes ?? 0,
      date: new Date(dateOf(c)).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }),
    }));
}

export function searchCampaigns(org: Org, q: string) {
  const t = q.trim().toLowerCase();
  return storeFor(org).campaigns.filter((c) => c.name.toLowerCase().includes(t));
}

export const blankHtml = blankTemplateHtml;

/** Demo: live campaign records, for analytics. */
export function campaignsFor(org: { id: string }): Campaign[] {
  return storeFor(org as Org).campaigns;
}

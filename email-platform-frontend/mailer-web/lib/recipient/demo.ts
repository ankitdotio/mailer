/**
 * Demo transport for recipient pages. Demo tokens map to real contacts in the Acme Retail demo
 * organization, and actions update the same records the customer app shows (consent history,
 * suppression list, list membership), the way the real API updates the suppression system.
 *
 * Tokens: demo-ok, demo-unsubscribed, demo-no-centre, demo-no-lists, demo-complained, demo-expired,
 * demo-invalid, demo-error, demo-flaky (fails the first submit only).
 */
import { ApiError } from "@/lib/api";
import { demoOrgForRecipient } from "@/lib/api/demo";
import { findRecipient, listNames, recipientContact, recipientLeaveLists, recipientRejoinLists, recipientResubscribe, recipientUnsubscribeAll, recipientUnsubscribeOneClickNote } from "@/lib/api/demo-audience";
import type { RecipientApi, RecipientContext } from "./types";

const wait = (ms = 450) => new Promise((r) => setTimeout(r, ms));
const mask = (e: string) => {
  const [u, d] = e.split("@");
  return `${u![0]}${"•".repeat(Math.max(3, Math.min(6, u!.length - 1)))}@${d}`;
};

interface Binding {
  contactId: string;
  noCentre?: boolean;
}
const bindings = new Map<string, Binding>();
const seen = new Set<string>();
const done = new Map<string, RecipientContext>();
let flakyFailed = false;

function org() {
  const o = demoOrgForRecipient("org_acme");
  if (!o) throw new ApiError("server", "Demo organization missing.");
  return o;
}

function bind(token: string): Binding {
  if (token === "demo-invalid" || !token.startsWith("demo-")) throw new ApiError("token_invalid", "This link isn't valid.");
  if (token === "demo-expired") throw new ApiError("token_expired", "This link has expired.");
  if (token === "demo-error") throw new ApiError("server", "Something went wrong on our side.");
  const b = bindings.get(token);
  if (b) return b;
  const o = org();
  const used = new Set([...bindings.values()].map((x) => x.contactId));
  let id: string | null = null;
  if (token === "demo-unsubscribed") id = findRecipient(o, (c) => c.suppression?.reason === "unsubscribed" && !used.has(c.id));
  else if (token === "demo-complained") id = findRecipient(o, (c) => c.suppression?.reason === "complaint" && !used.has(c.id));
  else if (token === "demo-no-lists") id = findRecipient(o, (c) => c.status === "active" && c.consent.status === "granted" && !c.listIds.some((l) => o.settings.preferenceCentre.listIds.includes(l)) && !used.has(c.id));
  else id = findRecipient(o, (c) => c.status === "active" && c.consent.status === "granted" && c.listIds.includes("lst_news") && c.listIds.includes("lst_cust") && !used.has(c.id));
  if (!id) throw new ApiError("token_invalid", "This link isn't valid.");
  const nb = { contactId: id, noCentre: token === "demo-no-centre" };
  bindings.set(token, nb);
  return nb;
}

function context(token: string): RecipientContext {
  const b = bind(token);
  const o = org();
  const c = recipientContact(o, b.contactId)!;
  const offered = o.settings.preferenceCentre.enabled && !b.noCentre ? o.settings.preferenceCentre.listIds : [];
  const names = listNames(o);
  const unsub = c.consent === "withdrawn" || c.suppression?.reason === "unsubscribed" || c.suppression?.reason === "complaint";
  return {
    sender: { name: o.name, website: o.profile.website || null, address: o.profile.address ?? null },
    email: mask(c.email),
    message: { subject: "December product update", sentAt: new Date(Date.now() - 6 * 3600_000).toISOString() },
    status: unsub ? "unsubscribed" : "subscribed",
    unsubscribedAt: unsub ? c.suppression?.at ?? new Date().toISOString() : null,
    canResubscribe: c.suppression?.reason !== "complaint" && unsub,
    preferenceCentre: {
      enabled: offered.length > 0,
      lists: offered
        .map((id) => names.find((l) => l.id === id))
        .filter((l): l is NonNullable<typeof l> => !!l && (c.listIds.includes(l.id) || c.optedOutLists.includes(l.id)))
        .map((l) => ({ id: l.id, name: l.name, description: l.description, subscribed: c.listIds.includes(l.id) })),
    },
  };
}

async function once(key: string, fn: () => RecipientContext) {
  if (done.has(key)) return done.get(key)!;
  const r = fn();
  done.set(key, r);
  return r;
}
function flaky(token: string) {
  if (token === "demo-flaky" && !flakyFailed) {
    flakyFailed = true;
    throw new ApiError("server", "Something went wrong on our side.");
  }
}

export const demoRecipientApi: RecipientApi = {
  mode: "demo",
  async context(token) {
    await wait(seen.has(token) ? 200 : 600);
    seen.add(token);
    return context(token);
  },
  async unsubscribe(token, input) {
    await wait();
    flaky(token);
    const b = bind(token);
    return once(input.idempotencyKey, () => {
      const o = org();
      if (input.scope === "all") recipientUnsubscribeAll(o, b.contactId, "link", "December product update");
      else {
        const offered = new Set(o.settings.preferenceCentre.listIds);
        const bad = input.listIds.filter((l) => !offered.has(l));
        if (bad.length || !input.listIds.length) throw new ApiError("validation", "Choose at least one of the lists shown.");
        recipientLeaveLists(o, b.contactId, input.listIds);
      }
      return context(token);
    });
  },
  async updatePreferences(token, input) {
    await wait();
    flaky(token);
    const b = bind(token);
    return once(input.idempotencyKey, () => {
      const o = org();
      const ctx = context(token);
      if (!ctx.preferenceCentre.enabled && input.marketing) throw new ApiError("validation", "This sender doesn't offer list preferences.");
      if (!input.marketing) {
        recipientUnsubscribeAll(o, b.contactId, "link", "Preference centre");
        return context(token);
      }
      if (ctx.status === "unsubscribed") {
        if (!ctx.canResubscribe) throw new ApiError("forbidden", "You can't opt back in from this link.");
        recipientResubscribe(o, b.contactId);
      }
      const offered = ctx.preferenceCentre.lists.map((l) => l.id);
      const keep = input.listIds.filter((l) => offered.includes(l));
      if (offered.length && !keep.length) throw new ApiError("validation", "Choose at least one list, or turn off all marketing email.");
      recipientLeaveLists(o, b.contactId, offered.filter((l) => !keep.includes(l)));
      recipientRejoinLists(o, b.contactId, keep);
      return context(token);
    });
  },
  async resubscribe(token, input) {
    await wait();
    const b = bind(token);
    return once(input.idempotencyKey, () => {
      const ctx = context(token);
      if (!ctx.canResubscribe) throw new ApiError("forbidden", "You can't opt back in from this link. Contact the sender if you'd like to hear from them again.");
      recipientResubscribe(org(), b.contactId);
      return context(token);
    });
  },
  async requestNewLink(token) {
    await wait();
    if (token !== "demo-expired") throw new ApiError("token_invalid", "This link isn't valid.");
    return { sentTo: "r•••••@gmail.example" };
  },
};

/** Demo only: what the one-click endpoint does after the API validates the POST. */
export function demoOneClick(token: string) {
  const b = bind(token);
  recipientUnsubscribeAll(org(), b.contactId, "one_click", "List-Unsubscribe-Post");
  return recipientUnsubscribeOneClickNote;
}

/** Tests only: the demo contact a token is bound to. */
export function demoContactIdFor(token: string) {
  return bind(token).contactId;
}

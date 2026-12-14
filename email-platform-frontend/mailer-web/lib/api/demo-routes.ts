/**
 * Route descriptions the API returns with every sending option, so the UI never needs to know
 * which provider sends from a domain and which from a mailbox. In the real backend these come
 * from each provider adapter's declared capabilities.
 */
import type { ProviderKey, RouteInfo } from "./types";

export const ROUTES: Record<ProviderKey, RouteInfo> = {
  ses: { kind: "domain", accountNoun: "verified domain", capacityScope: "shared", allowedTypes: ["broadcast", "outreach"], limitNote: null },
  gmail: { kind: "mailbox", accountNoun: "connected mailbox", capacityScope: "per_account", allowedTypes: ["outreach"], limitNote: "Google's daily sending limit for the mailbox also applies." },
  microsoft: { kind: "mailbox", accountNoun: "connected mailbox", capacityScope: "per_account", allowedTypes: ["outreach"], limitNote: "Microsoft's limits for the mailbox also apply: 10,000 recipients a day and 30 messages a minute. Mailer paces sends to stay under them." },
  zoho: { kind: "mailbox", accountNoun: "connected mailbox", capacityScope: "per_account", allowedTypes: ["outreach"], limitNote: "Zoho's sending limits for the mailbox also apply; Zoho sets them dynamically." },
};

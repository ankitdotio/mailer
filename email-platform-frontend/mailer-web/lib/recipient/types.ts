/**
 * Public recipient API. Used by people who received a Mailer customer's email; no Mailer account.
 * The token in the link is the only credential: signed by the API, scoped to one recipient in one
 * organization, carrying no readable personal data. Requests send no cookies.
 */

export interface RecipientSender {
  /** The Mailer customer who sent the email, as shown in their footer. */
  name: string;
  website: string | null;
  /** Physical business address from the customer's organization profile. */
  address: string | null;
}

export interface PreferenceList {
  id: string;
  /** Public name chosen by the sender for the preference centre. */
  name: string;
  description: string | null;
  subscribed: boolean;
}

export type FeedbackReason = "too_many" | "not_relevant" | "never_signed_up" | "other";

export interface RecipientContext {
  sender: RecipientSender;
  /** Masked: the page must not reveal a full address to whoever holds the link. */
  email: string;
  /** The email the link came from, if known. */
  message: { subject: string; sentAt: string } | null;
  /** Marketing state for this sender. Transactional email isn't affected by any of this. */
  status: "subscribed" | "unsubscribed";
  unsubscribedAt: string | null;
  /** Unsubscribed through this link (not a complaint), so they can opt back in themselves. */
  canResubscribe: boolean;
  preferenceCentre: { enabled: boolean; lists: PreferenceList[] };
}

export type UnsubscribeInput = ({ scope: "all" } | { scope: "lists"; listIds: string[] }) & { feedback?: { reason: FeedbackReason; comment?: string }; idempotencyKey: string };

export interface PreferencesInput {
  /** false = unsubscribe from all marketing from this sender. */
  marketing: boolean;
  /** Lists to stay on when marketing is true. Only lists offered in the preference centre. */
  listIds: string[];
  idempotencyKey: string;
}

export interface RecipientApi {
  mode: "http" | "demo";
  context(token: string): Promise<RecipientContext>;
  unsubscribe(token: string, input: UnsubscribeInput): Promise<RecipientContext>;
  updatePreferences(token: string, input: PreferencesInput): Promise<RecipientContext>;
  resubscribe(token: string, input: { idempotencyKey: string }): Promise<RecipientContext>;
  /** For an expired but genuine link: emails a fresh link to the original address only. */
  requestNewLink(token: string): Promise<{ sentTo: string }>;
}

/**
 * Wording for the sending pipeline. Provider-neutral: anything provider-specific (error codes,
 * retry policies, limits) comes from the API's normalized records and ProviderSendingRules.
 */
import type { AccountSendingHealth, FailureCategory, MessageStatus, RequiredAction, RetryState } from "@/lib/api/types";

type Tone = "neutral" | "info" | "success" | "warning" | "danger" | "accent";

export const messageStatusInfo: Record<MessageStatus, { label: string; tone: Tone; description: string }> = {
  queued: { label: "Queued", tone: "info", description: "Waiting for a send slot. Not sent to the provider yet." },
  sending: { label: "Sending", tone: "accent", description: "The request to the provider is in progress." },
  retry_scheduled: { label: "Retrying", tone: "warning", description: "The provider returned a temporary error. Mailer will try again on the same provider." },
  held: { label: "On hold", tone: "warning", description: "Not attempted because the campaign is paused." },
  accepted: { label: "Accepted", tone: "success", description: "The provider accepted the message. Whether it was delivered is reported separately, by providers that report it." },
  failed: { label: "Failed", tone: "danger", description: "The provider refused it and Mailer isn't retrying on its own." },
  cancelled: { label: "Cancelled", tone: "neutral", description: "Not sent because the campaign was cancelled." },
  not_sent: { label: "Not sent", tone: "neutral", description: "Not sent because the campaign stopped after a failure." },
};

export const statusOrder: MessageStatus[] = ["accepted", "retry_scheduled", "queued", "sending", "held", "failed", "cancelled", "not_sent"];

export const failureInfo: Record<FailureCategory, { label: string; description: string }> = {
  temporary: { label: "Temporary failure", description: "A short-lived error on the provider's side. Retrying later usually works." },
  permanent: { label: "Permanent failure", description: "The provider refused the message for a reason a retry won't fix." },
  rate_limited: { label: "Rate limited", description: "The provider asked Mailer to slow down, or a sending limit was reached." },
  auth_failure: { label: "Authentication failure", description: "The provider no longer accepts Mailer's access to the account. Reconnect it." },
  invalid_sender: { label: "Invalid sender", description: "The From address isn't allowed for this account or domain." },
  recipient_rejected: { label: "Recipient rejected", description: "The provider refused the recipient's address." },
  provider_unavailable: { label: "Provider unavailable", description: "The provider's service was unavailable or timed out." },
};

export const actionInfo: Record<RequiredAction, { label: string; needsYou: boolean; description: string }> = {
  none: { label: "Nothing to do", needsYou: false, description: "No action needed." },
  wait: { label: "Nothing to do", needsYou: false, description: "Mailer retries automatically on the same provider." },
  reconnect: { label: "Reconnect", needsYou: true, description: "Reconnect the account in Integrations, then resume." },
  fix_sender: { label: "Fix the sender", needsYou: true, description: "Check the sender identity and its domain or mailbox." },
  retry: { label: "Retry", needsYou: true, description: "Mailer's retries ran out. You can retry these messages." },
  review_recipient: { label: "Check the address", needsYou: true, description: "Fix or remove the recipient's address." },
  contact_support: { label: "Contact support", needsYou: true, description: "Mailer support needs to look at this." },
};

export const retryBasisInfo: Record<RetryState["basis"], string> = {
  retry_after: "Time the provider asked for (Retry-After)",
  backoff: "Mailer's backoff for this provider",
  quota_reset: "When the sending limit resets",
  after_reconnect: "After the account is reconnected",
  none: "Not retrying",
};

export const accountStateInfo: Record<AccountSendingHealth["state"], { label: string; tone: Tone }> = {
  sending: { label: "Sending", tone: "success" },
  idle: { label: "Idle", tone: "neutral" },
  throttled: { label: "Throttled", tone: "warning" },
  quota_reached: { label: "Limit reached", tone: "warning" },
  needs_reauth: { label: "Needs reconnecting", tone: "danger" },
  disconnected: { label: "Disconnected", tone: "danger" },
  provider_outage: { label: "Provider errors", tone: "warning" },
  restricted: { label: "Paused by Mailer", tone: "danger" },
  error: { label: "Error", tone: "danger" },
};

/** A fresh key for one user intent (one dialog). Reused when that same intent is retried after a network error. */
export function newIdempotencyKey(prefix: string) {
  const rnd = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  return `${prefix}_${rnd}`;
}

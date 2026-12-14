/** Display labels shared by the admin console. */
import type { ProviderKey } from "@/lib/api/types";
import type { AccountStatus, AdminRole, AuditAction, Restriction, ReviewStatus, RiskLevel, SignalKind, SubscriptionState, SuppressionReason } from "./types";

export const roleName: Record<AdminRole, string> = { super_admin: "Super admin", operations: "Operations", trust_safety: "Trust and safety", billing: "Billing", support: "Support" };
export const statusName: Record<AccountStatus, string> = { active: "Active", under_review: "Under review", restricted: "Restricted", suspended: "Suspended", closed: "Closed" };
export const statusTone: Record<AccountStatus, "success" | "info" | "warning" | "danger" | "neutral"> = { active: "success", under_review: "info", restricted: "warning", suspended: "danger", closed: "neutral" };
export const reviewName: Record<ReviewStatus, string> = { pending: "Pending", needs_info: "Info requested", approved: "Approved", rejected: "Rejected" };
export const reviewTone: Record<ReviewStatus, "success" | "info" | "warning" | "danger"> = { pending: "info", needs_info: "warning", approved: "success", rejected: "danger" };
export const riskTone: Record<RiskLevel, "success" | "warning" | "danger"> = { low: "success", elevated: "warning", high: "danger" };
export const riskName: Record<RiskLevel, string> = { low: "Low", elevated: "Elevated", high: "High" };
export const subName: Record<SubscriptionState, string> = { none: "Free", active: "Active", pending: "Payment pending", past_due: "Past due", cancelled: "Cancelled" };
export const subTone: Record<SubscriptionState, "success" | "info" | "warning" | "danger" | "neutral"> = { none: "neutral", active: "success", pending: "info", past_due: "danger", cancelled: "neutral" };
export const kindName: Record<SignalKind, string> = { bounce_rate: "High bounce rate", complaint_rate: "High complaint rate", suspicious_pattern: "Suspicious pattern", volume_spike: "Unusual volume", unsubscribe_spike: "Unsubscribe spike", suppression_issue: "Suppression issue" };
export const reasonName: Record<SuppressionReason, string> = { hard_bounce: "Hard bounce", complaint: "Complaint", unsubscribe: "Unsubscribe", spam_trap: "Spam trap", invalid_address: "Invalid address", legal_request: "Legal request", manual: "Manual" };
export const providerName: Record<ProviderKey, string> = { ses: "Amazon SES", gmail: "Gmail", microsoft: "Microsoft Outlook", zoho: "Zoho Mail" };

export function restrictionLabel(x: Pick<Restriction, "type" | "provider" | "dailyCap">) {
  return x.type === "pause_all" ? "All sending paused" : x.type === "daily_cap" ? `Daily cap of ${x.dailyCap?.toLocaleString("en-IN")} emails` : x.type === "block_provider" ? `Sending through ${providerName[x.provider!]} blocked` : "Marketing campaigns blocked (transactional allowed)";
}

export const actionName: Record<AuditAction, string> = {
  "admin.sign_in": "Admin signed in",
  "admin.sign_in_failed": "Sign-in failed",
  "admin.step_up": "Step-up MFA",
  "admin.session_revoked": "Session revoked",
  "org.status_changed": "Status changed",
  "org.restriction_applied": "Restriction applied",
  "org.restriction_removed": "Restriction removed",
  "org.note_added": "Note added",
  "review.approved": "Review approved",
  "review.rejected": "Review rejected",
  "review.info_requested": "Information requested",
  "signal.acknowledged": "Signal acknowledged",
  "signal.dismissed": "Signal dismissed",
  "suppression.added": "Suppression added",
  "suppression.release_requested": "Release requested",
  "suppression.released": "Suppression released",
  "pii.revealed": "Personal data revealed",
  "job.retried": "Job retried",
  "job.discarded": "Job discarded",
  "billing.refund_requested": "Refund requested",
  "billing.credit_note_issued": "Credit note issued",
  "billing.email_credits_adjusted": "Email credits adjusted",
  "access.denied": "Access denied",
};

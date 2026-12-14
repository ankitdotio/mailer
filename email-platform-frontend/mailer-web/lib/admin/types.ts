/**
 * Internal admin console types. The admin API is a separate service (own host, own cookie,
 * own CSRF token) from the customer API. Every endpoint checks the admin's role, MFA state
 * and session on the server; the console only mirrors those rules to hide controls.
 *
 * Nothing here ever carries an OAuth token, refresh token, API key or provider secret.
 * Connection records expose status, account address and granted permission names only.
 */
import type { PlanId, ProviderKey } from "@/lib/api/types";

export type { PlanId, ProviderKey };

/* ------------------------------------------------------------------ */
/* Admin identity, roles, sessions                                     */
/* ------------------------------------------------------------------ */

export type AdminRole = "super_admin" | "operations" | "trust_safety" | "billing" | "support";

export type AdminPermission =
  | "orgs.view"
  | "orgs.status"
  | "orgs.restrict"
  | "orgs.notes"
  | "review.decide"
  | "abuse.act"
  | "suppressions.manage"
  | "suppressions.release_protected"
  | "pii.reveal"
  | "providers.operate"
  | "billing.view"
  | "billing.adjust"
  | "billing.refund"
  | "audit.view"
  | "admins.manage";

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
}

export interface AdminSession {
  admin: AdminUser;
  /** Permissions the API granted this session. The console only uses this to hide controls. */
  permissions: AdminPermission[];
  mfa: { method: "totp" | "webauthn"; verifiedAt: string };
  /** High-risk actions need a fresh MFA check; null when none is current. */
  stepUpValidUntil: string | null;
  expiresAt: string;
  idleTimeoutMinutes: number;
  ip: string;
}

export interface AdminLoginResult {
  /** Admin sign-in always needs a second factor. */
  mfaRequired: true;
  challengeId: string;
  method: "totp" | "webauthn";
}

export interface AdminSessionRow {
  id: string;
  admin: AdminUser;
  ip: string;
  userAgent: string;
  startedAt: string;
  lastActiveAt: string;
  current: boolean;
}

export interface RolePermissionRow {
  permission: AdminPermission;
  label: string;
  roles: Record<AdminRole, boolean>;
  stepUp: boolean;
}

/* ------------------------------------------------------------------ */
/* Organizations                                                       */
/* ------------------------------------------------------------------ */

export type AccountStatus = "active" | "under_review" | "restricted" | "suspended" | "closed";
export type ReviewStatus = "pending" | "needs_info" | "approved" | "rejected";
export type SubscriptionState = "none" | "active" | "pending" | "past_due" | "cancelled";
export type RiskLevel = "low" | "elevated" | "high";

export type RestrictionType = "pause_all" | "daily_cap" | "block_provider" | "block_marketing";

export interface Restriction {
  id: string;
  type: RestrictionType;
  /** block_provider only. */
  provider?: ProviderKey;
  /** daily_cap only. */
  dailyCap?: number;
  reason: string;
  appliedBy: string;
  appliedAt: string;
  expiresAt: string | null;
}

export interface AdminOrgSummary {
  id: string;
  name: string;
  slug: string;
  plan: PlanId;
  subscription: SubscriptionState;
  status: AccountStatus;
  review: ReviewStatus;
  risk: RiskLevel;
  country: string;
  industry: string;
  createdAt: string;
  ownerName: string;
  /** Masked unless the admin revealed it (pii.reveal, audited). */
  ownerEmail: string;
  sent30d: number;
  bounceRate: number | null;
  complaintRate: number | null;
  providers: ProviderKey[];
  openSignals: number;
  restrictions: number;
}

export interface OrgQuery {
  q?: string;
  status?: AccountStatus;
  plan?: PlanId;
  review?: ReviewStatus;
  risk?: RiskLevel;
  provider?: ProviderKey;
  sort?: "created" | "volume" | "risk" | "name";
  page: number;
  pageSize: number;
}

export interface Page<T> {
  items: T[];
  total: number;
}

export interface BusinessInfo {
  legalName: string;
  website: string;
  industry: string;
  country: string;
  gstin: string | null;
  address: string;
  expectedMonthlyVolume: string;
  useCase: string;
  contactSource: string;
  /** Automated checks the API ran; results, not raw data. */
  checks: { label: string; result: "pass" | "warn" | "fail" | "pending"; detail: string }[];
  submittedAt: string;
}

export interface OrgOwner {
  name: string;
  email: string;
  emailVerified: boolean;
  mfaEnabled: boolean;
  signedUpAt: string;
  lastSignInAt: string | null;
  members: number;
}

export interface OrgBilling {
  plan: PlanId;
  interval: "monthly" | "annual";
  status: SubscriptionState;
  /** Monthly recurring amount in paise, excluding GST; null on Free or custom contracts. */
  mrrPaise: number | null;
  nextBillingDate: string | null;
  credits: number;
  lastPayment: AdminPayment | null;
}

export interface OrgUsage {
  period: { start: string; end: string };
  emails: { used: number; limit: number | null };
  contacts: { used: number; limit: number | null };
  /** Mailer's own daily limit set at review; null until approved. */
  dailyLimit: number | null;
  sentToday: number;
  /** One row per sending route. Never summed across providers. */
  routes: { provider: ProviderKey; account: string; sentToday: number; sent30d: number; providerDailyLimit: number | null; basis: string }[];
  series: { labels: string[]; sent: number[]; bounced: number[]; complaints: number[] };
}

export interface OrgConnection {
  id: string;
  provider: ProviderKey;
  /** Mailbox address, or the SES identity domain. */
  account: string;
  status: "connected" | "expired" | "revoked" | "needs_reauth" | "error";
  /** Permission names only, never token values. */
  permissions: string[];
  connectedAt: string;
  lastCheckAt: string | null;
  lastError: string | null;
}

export interface OrgDomain {
  id: string;
  domain: string;
  status: "pending" | "verified" | "failed" | "temporary_failure";
  dkim: "pass" | "fail" | "pending";
  spf: "pass" | "fail" | "pending" | "not_set";
  dmarc: "pass" | "fail" | "pending" | "not_set";
  verifiedAt: string | null;
  lastCheckedAt: string | null;
}

export interface InternalNote {
  id: string;
  author: string;
  body: string;
  at: string;
  /** Notes are internal and never shown to the customer. */
  pinned: boolean;
}

export interface AdminOrgDetail extends AdminOrgSummary {
  business: BusinessInfo;
  owner: OrgOwner;
  billing: OrgBilling;
  usage: OrgUsage;
  connections: OrgConnection[];
  domains: OrgDomain[];
  restrictionList: Restriction[];
  notes: InternalNote[];
  reviewDecision: { decision: ReviewStatus; by: string; at: string; reason: string; dailyLimit: number | null } | null;
}

export interface OrgHistoryEntry {
  id: string;
  at: string;
  kind: "admin" | "system" | "customer";
  actor: string;
  summary: string;
  reason: string | null;
}

/* ------------------------------------------------------------------ */
/* Overview                                                            */
/* ------------------------------------------------------------------ */

export interface AdminOverview {
  generatedAt: string;
  orgs: { total: number; active: number; underReview: number; restricted: number; suspended: number; newThisWeek: number };
  plans: { plan: PlanId; count: number }[];
  subscriptions: Record<SubscriptionState, number>;
  volume: { labels: string[]; byProvider: Record<ProviderKey, number[]>; total30d: number; prev30d: number };
  providerErrors: { provider: ProviderKey; errors24h: number; rate24h: number; topCode: string | null }[];
  rates: { labels: string[]; bounce: (number | null)[]; complaint: (number | null)[] };
  policy: AbusePolicy;
  reviewQueue: AdminOrgSummary[];
  openSignals: number;
  openIncidents: number;
  failedJobs: number;
}

/* ------------------------------------------------------------------ */
/* Provider operations                                                 */
/* ------------------------------------------------------------------ */

export type ServiceState = "operational" | "degraded" | "outage" | "unknown";

export interface ProviderHealth {
  provider: ProviderKey;
  state: ServiceState;
  /** Where the state comes from: the provider's own status feed and/or Mailer's observed errors. */
  source: string;
  checkedAt: string;
  sent1h: number;
  errorRate1h: number | null;
  throttled1h: number;
  latencyP95Ms: number | null;
  /** Mailbox providers only. */
  connections?: { total: number; healthy: number; needsAttention: number };
  oauthErrorRate24h?: number | null;
  /** SES only: account-level sending state reported by AWS. */
  sesAccount?: { sendingEnabled: boolean; enforcementStatus: string; maxSendRate: number; max24HourSend: number; sentLast24h: number };
  note?: string;
}

export interface ProviderOps {
  health: ProviderHealth[];
  oauth: { labels: string[]; failures: Record<"gmail" | "microsoft" | "zoho", number[]>; attempts: Record<"gmail" | "microsoft" | "zoho", number[]> };
  errorCodes: { provider: ProviderKey; code: string; kind: "throttled" | "auth" | "temporary" | "permanent" | "config"; count1h: number; count24h: number }[];
  throttling: { provider: ProviderKey; account: string; org: string; orgId: string; retryAfterSec: number | null; since: string; queued: number }[];
  incidents: Incident[];
  queues: QueueStat[];
  failedJobs: FailedJob[];
}

export interface Incident {
  id: string;
  provider: ProviderKey | "mailer";
  title: string;
  status: "investigating" | "identified" | "monitoring" | "resolved";
  impact: "minor" | "major" | "critical";
  source: "aws_health" | "provider_status" | "internal_monitoring";
  startedAt: string;
  resolvedAt: string | null;
  affectedOrgs: number;
  updates: { at: string; text: string; by: string }[];
}

export interface QueueStat {
  name: string;
  description: string;
  depth: number;
  oldestAgeSec: number;
  consumers: number;
  inFlight: number;
  dlqDepth: number;
  state: "healthy" | "backlogged" | "stalled";
}

export interface FailedJob {
  id: string;
  type: "send_batch" | "domain_check" | "connection_check" | "event_ingest" | "import" | "export" | "webhook_delivery";
  orgId: string | null;
  orgName: string | null;
  provider: ProviderKey | null;
  error: string;
  attempts: number;
  failedAt: string;
  retryable: boolean;
  status: "failed" | "retry_queued" | "discarded";
}

/* ------------------------------------------------------------------ */
/* Abuse and compliance                                                */
/* ------------------------------------------------------------------ */

export interface AbusePolicy {
  /** Set by Mailer's trust and safety policy on the server. The demo's values are placeholders. */
  bounce: { warning: number; critical: number };
  complaint: { warning: number; critical: number };
  unsubscribe: { warning: number };
  volumeSpikeMultiplier: number;
  minimumVolume: number;
  placeholder: boolean;
}

export type SignalKind = "bounce_rate" | "complaint_rate" | "suspicious_pattern" | "volume_spike" | "unsubscribe_spike" | "suppression_issue";

export interface AbuseSignal {
  id: string;
  orgId: string;
  orgName: string;
  kind: SignalKind;
  severity: "warning" | "critical";
  value: string;
  threshold: string;
  window: string;
  detail: string;
  provider: ProviderKey | null;
  detectedAt: string;
  status: "open" | "acknowledged" | "actioned" | "dismissed";
  handledBy: string | null;
}

export interface SignalQuery {
  kind?: SignalKind;
  status?: AbuseSignal["status"];
  severity?: AbuseSignal["severity"];
  page: number;
  pageSize: number;
}

/* ------------------------------------------------------------------ */
/* Global suppression                                                  */
/* ------------------------------------------------------------------ */

export type SuppressionReason = "hard_bounce" | "complaint" | "unsubscribe" | "spam_trap" | "invalid_address" | "legal_request" | "manual";

export interface GlobalSuppression {
  id: string;
  /** Masked unless revealed (pii.reveal, audited). */
  email: string;
  reason: SuppressionReason;
  /** Where the record came from: provider event, unsubscribe endpoint, admin, legal request. */
  source: string;
  scope: "global" | "organization";
  orgId: string | null;
  orgName: string | null;
  createdAt: string;
  status: "active" | "release_requested" | "released";
  /** Complaints, spam traps and legal requests can only be released by a super admin. */
  protected: boolean;
  history: { at: string; by: string; action: string; reason: string }[];
}

export interface SuppressionQuery {
  q?: string;
  reason?: SuppressionReason;
  status?: GlobalSuppression["status"];
  scope?: GlobalSuppression["scope"];
  page: number;
  pageSize: number;
}

export interface SuppressionCheck {
  email: string;
  blocked: boolean;
  /** The same answer applies to every sending route; listed to make that explicit. */
  routes: { provider: ProviderKey; blocked: boolean }[];
  matches: { id: string; reason: SuppressionReason; scope: GlobalSuppression["scope"]; orgName: string | null }[];
}

/* ------------------------------------------------------------------ */
/* Billing operations                                                  */
/* ------------------------------------------------------------------ */

export interface AdminPayment {
  id: string;
  orgId: string;
  orgName: string;
  razorpayPaymentId: string | null;
  amountPaise: number;
  refundedPaise: number;
  method: string | null;
  description: string;
  status: "succeeded" | "failed" | "pending" | "refunded" | "partially_refunded";
  failureReason: string | null;
  at: string;
  invoiceNumber: string | null;
}

export interface AdminInvoice {
  id: string;
  number: string;
  orgId: string;
  orgName: string;
  issuedAt: string;
  totalPaise: number;
  gstPaise: number;
  status: "paid" | "open" | "void" | "credited";
  gstin: string | null;
}

export interface AdminSubscription {
  orgId: string;
  orgName: string;
  plan: PlanId;
  interval: "monthly" | "annual";
  status: SubscriptionState;
  mrrPaise: number | null;
  nextBillingDate: string | null;
  cancelAtPeriodEnd: boolean;
}

export interface BillingAdjustment {
  id: string;
  kind: "refund" | "credit_note" | "email_credits";
  orgId: string;
  orgName: string;
  amountPaise: number | null;
  emails: number | null;
  paymentId: string | null;
  invoiceNumber: string | null;
  reason: string;
  requestedBy: string;
  requestedAt: string;
  /** Refunds stay pending until Razorpay's refund webhook confirms them. */
  status: "pending" | "processed" | "failed";
  razorpayRefundId: string | null;
  auditId: string;
}

export interface BillingOps {
  totals: { mrrPaise: number; activeSubscriptions: number; pastDue: number; failedPayments30d: number; refunds30dPaise: number };
  subscriptions: AdminSubscription[];
  payments: AdminPayment[];
  invoices: AdminInvoice[];
  adjustments: BillingAdjustment[];
}

/* ------------------------------------------------------------------ */
/* Audit                                                               */
/* ------------------------------------------------------------------ */

export type AuditAction =
  | "admin.sign_in"
  | "admin.sign_in_failed"
  | "admin.step_up"
  | "admin.session_revoked"
  | "org.status_changed"
  | "org.restriction_applied"
  | "org.restriction_removed"
  | "org.note_added"
  | "review.approved"
  | "review.rejected"
  | "review.info_requested"
  | "signal.acknowledged"
  | "signal.dismissed"
  | "suppression.added"
  | "suppression.release_requested"
  | "suppression.released"
  | "pii.revealed"
  | "job.retried"
  | "job.discarded"
  | "billing.refund_requested"
  | "billing.credit_note_issued"
  | "billing.email_credits_adjusted"
  | "access.denied";

export interface AuditEntry {
  id: string;
  at: string;
  admin: AdminUser;
  action: AuditAction;
  summary: string;
  orgId: string | null;
  orgName: string | null;
  reason: string | null;
  /** Operation details as recorded by the API. Never contains tokens or secrets. */
  details: Record<string, string | number | boolean | null>;
  result: "success" | "denied" | "failed";
  ip: string;
  sessionId: string;
}

export interface AuditQuery {
  q?: string;
  adminId?: string;
  action?: AuditAction;
  orgId?: string;
  result?: AuditEntry["result"];
  from?: string;
  to?: string;
  page: number;
  pageSize: number;
}

/* ------------------------------------------------------------------ */
/* Action inputs                                                       */
/* ------------------------------------------------------------------ */

/** Every state-changing admin request carries a reason and an idempotency key. */
export interface Reasoned {
  reason: string;
  idempotencyKey: string;
}

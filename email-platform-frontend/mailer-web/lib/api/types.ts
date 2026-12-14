/**
 * Contracts between the web app and the Mailer API (api.mailer.example/v1).
 * The backend owns authentication: sessions are HttpOnly cookies it sets, and
 * the browser never sees or stores passwords, session tokens or OAuth tokens.
 */

export type Role = "owner" | "admin" | "editor" | "viewer";
export type OrgStatus = "active" | "under_review" | "suspended";
export type PlanId = "free" | "starter" | "growth" | "scale";

export interface User {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  /** True when the account requires a second step (email OTP) at sign-in. */
  otpEnabled: boolean;
}

export interface OrgSummary {
  id: string;
  slug: string;
  name: string;
  role: Role;
  status: OrgStatus;
  plan: PlanId;
}

export interface Session {
  user: User;
  orgs: OrgSummary[];
}

export type Industry =
  | "saas"
  | "ecommerce"
  | "education"
  | "fintech"
  | "healthcare"
  | "media"
  | "agency"
  | "nonprofit"
  | "other";

export type Volume = "lt_10k" | "10k_50k" | "50k_250k" | "250k_1m" | "gt_1m";

export interface OrgProfile {
  name: string;
  website: string;
  industry: Industry;
  country: string;
  gstin?: string;
  monthlyVolume: Volume;
  /** What they send, to whom, and how contacts opted in — used by account review. */
  businessDescription: string;
  /** Physical address used in campaign footers. */
  address?: string;
}

export interface PolicyAcceptance {
  terms: boolean;
  privacy: boolean;
  antiSpam: boolean;
}

export interface OrgSettings {
  timezone: string;
  defaultFromName: string;
  defaultReplyTo: string;
  trackOpens: boolean;
  trackClicks: boolean;
  /**
   * Recipient preference centre. When enabled, campaign footers also link to it and recipients can
   * leave individual lists (only the lists named here, under their public names).
   */
  preferenceCentre: { enabled: boolean; listIds: string[] };
}

export interface Member {
  id: string;
  name: string;
  email: string;
  role: Role;
  status: "active" | "invited";
  joinedAt?: string;
}

export type ChecklistStep = "business_profile" | "plan" | "sending" | "sender" | "contacts" | "campaign";

export interface OrgDetail extends OrgSummary {
  profile: OrgProfile;
  settings: OrgSettings;
  checklist: Record<ChecklistStep, boolean>;
  review: { state: "pending" | "approved" | "rejected"; dailyCap: number; submittedAt: string };
  billing: { lastPayment?: { status: "succeeded" | "failed"; at: string; reason?: string } };
  createdAt: string;
}

/* ---------- Requests ---------- */

export interface SignupInput {
  name: string;
  email: string;
  password: string;
  acceptTerms: true;
}

export interface LoginInput {
  email: string;
  password: string;
}

export type LoginResult =
  | { status: "signed_in"; session: Session }
  | { status: "otp_required"; challengeId: string; emailHint: string }
  | { status: "verification_required"; email: string };

export interface CreateOrgInput {
  profile: OrgProfile;
  policies: PolicyAcceptance;
}

export interface CheckoutResult {
  /** Razorpay order to open in Razorpay Checkout; the API verifies the payment server-side. */
  orderId: string;
  amountPaise: number;
  currency: "INR";
  keyId: string;
}

/* ---------- Errors ---------- */

export type ApiErrorCode =
  /** Autosave: the record changed since the client's revision. */
  | "conflict"
  | "invalid_credentials"
  | "email_taken"
  | "code_invalid"
  | "code_expired"
  | "token_expired"
  | "email_unverified"
  | "session_expired"
  | "forbidden"
  /** Admin API: a high-risk action needs a fresh MFA check before it can run. */
  | "step_up_required"
  /** Recipient pages: the link's signature doesn't verify, or it names nothing Mailer knows. */
  | "token_invalid"
  /** Recipient pages: a genuine link that is past its validity. */
  | "token_expired"
  /** Admin API: the session hasn't completed MFA. */
  | "mfa_required"
  | "not_found"
  | "rate_limited"
  | "payment_failed"
  /** Razorpay hasn't confirmed the payment yet (UPI, netbanking); poll billing.payment. */
  | "payment_pending"
  | "validation"
  | "network"
  | "server"
  /** Integrations: plan or product limit on connected mailboxes reached. */
  | "limit_reached"
  /** Demo transport only: the action needs the real Mailer API or an external provider. */
  | "demo_unavailable";

export class ApiError extends Error {
  constructor(
    public code: ApiErrorCode,
    message: string,
    public fields?: Record<string, string>,
    public retryAfter?: number,
  ) {
    super(message);
  }
}

/* ------------------------------------------------------------------ */
/* Workspace (dashboard and modules)                                   */
/* ------------------------------------------------------------------ */

export type ProviderKey = "ses" | "gmail" | "microsoft" | "zoho";
/** Connection status shared by the Integrations Centre, dashboard and senders. */
export type IntegrationStatus = "not_connected" | "connecting" | "connected" | "expired" | "revoked" | "needs_reauth" | "error";
export type ProviderState = IntegrationStatus;
export type Range = "7d" | "30d" | "90d";

export interface ProviderStatus {
  provider: ProviderKey;
  state: ProviderState;
  /** Domain for SES, mailbox address for OAuth providers. */
  identity?: string;
  detail: string;
  sentThisMonth: number;
  sentToday?: number;
  dailyLimit?: number;
  connectedAt?: string;
  lastUsed?: string;
  scopes?: { scope: string; why: string }[];
  dataCenter?: string;
}

export interface DnsCheck {
  key: string;
  label: string;
  status: "verified" | "pending" | "failed" | "checking" | "recommended";
  detail: string;
  required: boolean;
}

export interface DnsRecordRow {
  type: "CNAME" | "TXT" | "MX";
  host: string;
  value: string;
  priority?: number;
  status: DnsCheck["status"];
  purpose: string;
}

export interface DomainRow {
  id: string;
  domain: string;
  state: "verified" | "pending" | "failed";
  checks: DnsCheck[];
  records: DnsRecordRow[];
  lastChecked: string;
  addedAt: string;
  issue?: string;
}

export type CampaignStateKey = "draft" | "scheduled" | "queued" | "sending" | "partially_sent" | "paused" | "sent" | "cancelled" | "failed";

export interface CampaignRow {
  id: string;
  name: string;
  state: CampaignStateKey;
  provider: ProviderKey;
  identity: string;
  audience: string;
  recipients: number;
  sent: number;
  delivered: number;
  opens: number;
  clicks: number;
  bounces: number;
  complaints: number;
  unsubscribes: number;
  date: string;
}

export interface Series {
  labels: string[];
  sent: number[];
  delivered: number[];
  opens: number[];
  clicks: number[];
  bounces: number[];
}

export interface MetricTotals {
  sent: number;
  delivered: number;
  opens: number;
  clicks: number;
  bounces: number;
  complaints: number;
}

export interface Usage {
  plan: PlanId;
  used: number;
  limit: number;
  periodEnd: string;
  byProvider: { provider: ProviderKey; used: number }[];
  credits: number;
}

export interface Overview {
  range: Range;
  totals: MetricTotals;
  previous: MetricTotals;
  series: Series;
  recentCampaigns: CampaignRow[];
  providers: ProviderStatus[];
  domains: { verified: number; pending: number; issues: number; items: DomainRow[] };
  usage: Usage;
  restriction?: { reason: string; since: string };
}

export interface NotificationItem {
  id: string;
  category?: NotificationCategory;
  kind: "info" | "success" | "warning" | "danger";
  title: string;
  body: string;
  at: string;
  read: boolean;
  href?: string;
}

export interface SupportTicketInput {
  topic: "sending" | "domains" | "billing" | "account" | "other";
  subject: string;
  message: string;
}

export interface SearchResult {
  kind: "campaign" | "domain" | "sender" | "page";
  title: string;
  subtitle: string;
  href: string;
}

/* ------------------------------------------------------------------ */
/* Integrations Centre                                                 */
/* ------------------------------------------------------------------ */

export type MailboxProvider = Exclude<ProviderKey, "ses">;
export type ZohoDataCenterId = "us" | "eu" | "in" | "au" | "jp" | "ca" | "sa" | "cn";
export type MicrosoftAccountType = "work_school" | "personal";

export interface ConnectionCheck {
  /** ISO time of the check. */
  at: string;
  ok: boolean;
  /** Human-readable result written by the API, e.g. "Token refreshed". */
  message?: string;
}

/**
 * A connected Gmail / Microsoft / Zoho mailbox. Never contains tokens: the API
 * stores access and refresh tokens encrypted server-side and only returns this view.
 */
export interface MailboxConnection {
  id: string;
  provider: MailboxProvider;
  /** Address of the account that approved access. */
  email: string;
  displayName?: string;
  status: Exclude<IntegrationStatus, "not_connected" | "connecting">;
  /** Machine reason from the API, e.g. "invalid_grant", "consent_revoked", "password_changed". */
  statusCode?: string;
  /** Human explanation from the API; the UI falls back to its own text per status. */
  statusReason?: string;
  /** Scopes the provider actually granted (may differ from what was requested). */
  grantedScopes: string[];
  /** Microsoft only. */
  accountType?: MicrosoftAccountType;
  /** Gmail only: true for Google Workspace accounts. */
  workspace?: boolean;
  /** Zoho only: data centre the account lives in (from Zoho's `location`). */
  dataCenter?: ZohoDataCenterId;
  /** Zoho only: Zoho Mail account ID needed by the send API. */
  zohoAccountId?: string;
  /** Address Mailer sends from. Equals `email` for Gmail and Microsoft. */
  sendingIdentity: string;
  connectedAt: string;
  connectedBy: { name: string; email: string };
  lastCheck?: ConnectionCheck;
  /** Last check that succeeded. */
  lastSuccessfulCheckAt?: string;
  lastSentAt?: string;
  sentToday: number;
}

export type AuthorizationStep = "redirected" | "exchanging" | "identifying" | "retrieving_account" | "selecting_identity" | "verifying";

export type AuthorizationErrorCode =
  | "access_denied"
  | "scope_not_granted"
  | "admin_consent_required"
  | "admin_policy"
  | "account_mismatch"
  | "unsupported_account"
  | "state_invalid"
  | "zoho_account_lookup_failed"
  | "zoho_no_sending_identity"
  | "limit_reached"
  | "provider_error"
  | "server";

export interface ZohoAccountCandidate {
  accountId: string;
  displayName: string;
  addresses: { address: string; primary: boolean }[];
}

/** One attempt to connect or reconnect a mailbox. State, PKCE verifier and code exchange live on the API. */
export interface AuthorizationAttempt {
  id: string;
  provider: MailboxProvider;
  mode: "connect" | "reconnect";
  status: "awaiting_user" | "processing" | "needs_selection" | "succeeded" | "failed" | "cancelled" | "expired";
  /** Current step while processing; the failing step when failed. */
  step?: AuthorizationStep;
  createdAt: string;
  expiresAt: string;
  reconnectConnectionId?: string;
  /** Email the reconnection must use. */
  expectedEmail?: string;
  /** Zoho: data centre the user chose, and the one Zoho reported back. */
  dataCenter?: ZohoDataCenterId;
  detectedDataCenter?: ZohoDataCenterId;
  accountType?: MicrosoftAccountType;
  error?: { code: AuthorizationErrorCode; message?: string; providerError?: string };
  /** Set when succeeded. */
  connection?: MailboxConnection;
  /** True when the account was already connected and its access was refreshed instead. */
  reconnected?: boolean;
  /** Zoho, when status is needs_selection. */
  zohoAccounts?: ZohoAccountCandidate[];
}

export interface StartAuthorizationInput {
  dataCenter?: ZohoDataCenterId;
  accountType?: MicrosoftAccountType;
  /** Reconnect an existing connection (the API adds login_hint and forces consent). */
  connectionId?: string;
}

export interface StartAuthorizationResult {
  authorizationId: string;
  /** Provider consent URL built by the API (contains state, PKCE challenge, scopes). */
  authorizationUrl: string;
  expiresAt: string;
}

export interface SesIdentity {
  domainId: string;
  domain: string;
  status: "verified" | "pending" | "failed" | "temporary_failure";
  dkim: "success" | "pending" | "failed";
  mailFrom: "success" | "pending" | "failed" | "not_configured";
}

export interface SesStatus {
  status: IntegrationStatus;
  statusReason?: string;
  infrastructure: {
    status: "operational" | "degraded" | "unavailable";
    /** Mailer operates the AWS account; customers never supply AWS credentials. */
    managedBy: "mailer";
    region: string;
    regionName: string;
    lastCheck?: ConnectionCheck;
    lastSuccessfulCheckAt?: string;
  };
  account: {
    sendingEnabled: boolean;
    enforcementStatus: "HEALTHY" | "PROBATION" | "SHUTDOWN";
    productionAccess: boolean;
  };
  quota: {
    /** Amazon SES account limits (GetAccount.SendQuota Max24HourSend, MaxSendRate). Usage of the shared account is never returned to customers. */
    max24HourSend: number;
    maxSendRate: number;
    /** This organization's daily limit set by its Mailer plan; null when not set. */
    orgDailyLimit: number | null;
    orgSentToday: number;
  };
  identities: SesIdentity[];
  configurationSet: {
    name: string;
    status: "active" | "not_created" | "error";
    sendingEnabled: boolean;
    reputationMetrics: boolean;
    tlsPolicy: "REQUIRE" | "OPTIONAL";
    lastCheckAt?: string;
  } | null;
  eventDelivery: {
    status: "receiving" | "delayed" | "not_configured" | "error";
    pipeline: string;
    eventTypes: string[];
    lastEventAt?: string;
    backlog?: number;
  };
  suppression: {
    accountLevel: { enabled: boolean; reasons: ("BOUNCE" | "COMPLAINT")[] };
    configurationSet: "account_default" | "override_disabled" | "override_custom";
    orgList: { count: number };
  };
}

export interface IntegrationsOverview {
  ses: Pick<SesStatus, "status" | "statusReason"> & { verifiedDomains: number; pendingDomains: number; lastSuccessfulCheckAt?: string };
  connections: MailboxConnection[];
  /** Attempts still awaiting the user or being processed. */
  pending: AuthorizationAttempt[];
  limits: {
    /** Plan limit on connected mailboxes; null when the product hasn't set one. */
    maxMailboxConnections: number | null;
  };
  config: {
    /** Zoho data centres enabled for Mailer's Zoho API Console client. */
    zohoDataCenters: ZohoDataCenterId[];
  };
}

/* ------------------------------------------------------------------ */
/* Domains (Amazon SES identities)                                     */
/* ------------------------------------------------------------------ */

/**
 * Domain status comes only from the API, which reads Amazon SES
 * (GetEmailIdentity: VerificationStatus / DkimAttributes.Status). The UI never
 * derives "verified" from its own DNS lookups.
 */
export type DomainStatus = "pending" | "verified" | "failed" | "temporary_failure";
export type DnsRecordKind = "dkim" | "spf" | "mail_from_mx" | "dmarc";
/** not_found: nothing published at the host. mismatch: something is published but differs. */
export type DnsRecordStatus = "verified" | "pending" | "not_found" | "mismatch" | "optional";

export interface DomainDnsRecord {
  id: string;
  kind: DnsRecordKind;
  type: "CNAME" | "TXT" | "MX";
  /** Fully qualified host name. */
  host: string;
  value: string;
  priority?: number;
  /** Required for verification (DKIM) vs recommended (MAIL FROM, DMARC). */
  required: boolean;
  status: DnsRecordStatus;
  /** Values the API's last DNS lookup found at this host, to explain a mismatch. */
  found?: string[];
}

export interface DomainCheckRun {
  id: string;
  at: string;
  trigger: "created" | "manual" | "automatic";
  /** SES identity status after the check. */
  result: DomainStatus;
  records: { recordId: string; status: DnsRecordStatus }[];
  message?: string;
}

export interface DomainHealth {
  dkim: "pass" | "pending" | "fail";
  spf: "aligned" | "not_aligned" | "pending" | "fail";
  dmarc: { status: "present" | "missing" | "invalid"; policy?: "none" | "quarantine" | "reject"; inherited?: boolean };
  mailFrom: "success" | "pending" | "failed" | "not_configured";
  /** Sending through this domain, last 30 days; null when nothing was sent. */
  last30d: { sent: number; bounceRate: number; complaintRate: number } | null;
}

export interface Domain {
  id: string;
  domain: string;
  status: DomainStatus;
  statusReason?: string;
  region: string;
  /** Custom MAIL FROM (return-path) domain, or null to use Amazon SES's default. */
  mailFromDomain: string | null;
  createdAt: string;
  verifiedAt?: string;
  lastCheckedAt?: string;
  /** Background re-checks while the domain is pending. Schedule is set by the API. */
  autoCheck: { active: boolean; lastAt?: string; nextAt?: string; endsAt?: string };
  records: DomainDnsRecord[];
  health: DomainHealth;
  senderCount: number;
}

export interface AddDomainInput {
  domain: string;
  /** Subdomain label for the custom MAIL FROM, e.g. "bounce"; null to skip. */
  mailFromSubdomain: string | null;
}

export interface DomainRemovalImpact {
  senders: { id: string; fromEmail: string }[];
  scheduledCampaigns: number;
}

/* ------------------------------------------------------------------ */
/* Sender identities                                                   */
/* ------------------------------------------------------------------ */

export type SenderSource =
  | { kind: "domain"; domainId: string; domain: string }
  | { kind: "mailbox"; connectionId: string; provider: MailboxProvider; mailbox: string };

/** Computed by the API from the domain's SES status or the mailbox connection's status. */
export type SenderStatus = "ready" | "domain_pending" | "domain_failed" | "mailbox_attention" | "source_removed";

export interface Sender {
  id: string;
  fromName: string;
  fromEmail: string;
  replyTo: string | null;
  source: SenderSource;
  provider: ProviderKey;
  status: SenderStatus;
  statusReason?: string;
  createdAt: string;
  updatedAt: string;
  usage: { scheduledCampaigns: number };
}

export interface SenderInput {
  fromName: string;
  /** Domain senders: any address on the verified domain. Mailbox senders: must equal the mailbox's sending identity. */
  fromEmail: string;
  replyTo: string | null;
  source: { kind: "domain"; domainId: string } | { kind: "mailbox"; connectionId: string };
}

/* ------------------------------------------------------------------ */
/* Contacts                                                            */
/* ------------------------------------------------------------------ */

/**
 * Marketing consent belongs to the contact and is recorded with its source.
 * It is independent of how mail is sent: a connected mailbox or verified
 * domain never implies permission to market to anyone.
 */
export type ConsentStatus = "granted" | "pending" | "not_recorded" | "withdrawn";
export type SuppressionReason = "hard_bounce" | "complaint" | "unsubscribed" | "manual" | "invalid_address";

export interface Suppression {
  reason: SuppressionReason;
  at: string;
  /** e.g. "Amazon SES bounce event", "Unsubscribe link", "Added by Priya Sharma". */
  source: string;
  campaignId?: string;
  /** Only manual suppressions can be lifted; bounces, complaints and unsubscribes cannot. */
  liftable: boolean;
}

export type ContactStatus = "active" | "suppressed";
export type CustomFieldType = "text" | "number" | "date" | "boolean";
export type CustomFieldValue = string | number | boolean | null;

export interface CustomFieldDef {
  key: string;
  label: string;
  type: CustomFieldType;
}

export interface Contact {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  fields: Record<string, CustomFieldValue>;
  listIds: string[];
  status: ContactStatus;
  consent: { status: ConsentStatus; updatedAt?: string };
  suppression: Suppression | null;
  source: "import" | "manual" | "api" | "form";
  createdAt: string;
  updatedAt: string;
}

export interface ConsentRecord {
  id: string;
  status: ConsentStatus;
  at: string;
  method: "import_attestation" | "manual" | "form" | "double_opt_in" | "unsubscribe" | "complaint";
  /** How and where consent was given, as stated by the person who recorded it. */
  source: string;
  recordedBy?: string;
  importId?: string;
}

export interface ContactActivity {
  id: string;
  at: string;
  kind: "created" | "updated" | "imported" | "list_added" | "list_removed" | "consent" | "suppressed" | "unsuppressed";
  text: string;
}

export type CampaignInteraction = "sent" | "delivered" | "opened" | "clicked" | "bounced" | "complained" | "unsubscribed";

export interface ContactCampaignHistory {
  campaignId: string;
  campaignName: string;
  provider: ProviderKey;
  sentAt: string;
  events: { kind: CampaignInteraction; at: string }[];
}

export interface ContactProfile extends Contact {
  consentHistory: ConsentRecord[];
  activity: ContactActivity[];
  campaigns: ContactCampaignHistory[];
}

export interface ContactFilter {
  q?: string;
  status?: ContactStatus;
  consent?: ConsentStatus;
  listId?: string;
  segmentId?: string;
}

export interface ContactQuery extends ContactFilter {
  sort: "email" | "name" | "createdAt";
  dir: "asc" | "desc";
  page: number;
  pageSize: number;
}

export interface ContactPage {
  items: Contact[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ContactsSummary {
  total: number;
  active: number;
  suppressed: number;
  /** Active with marketing consent granted. */
  marketable: number;
  lists: number;
  segments: number;
  fields: CustomFieldDef[];
}

export interface ContactInput {
  email: string;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  fields: Record<string, CustomFieldValue>;
  listIds: string[];
}

export interface ConsentInput {
  status: "granted" | "withdrawn";
  method: "manual" | "form";
  source: string;
}

/** Bulk actions apply to explicit ids or to everything matching a filter. */
export type ContactSelection = { ids: string[] } | { filter: ContactFilter };
export type ContactBulkAction = { action: "add_to_list"; listId: string } | { action: "remove_from_list"; listId: string } | { action: "suppress" } | { action: "delete" };

export interface BulkResult {
  affected: number;
  skipped: number;
  /** add_to_list: contacts not added because they left that list themselves. Included in skipped. */
  optedOut?: number;
}

/* ------------------------------------------------------------------ */
/* Lists and segments                                                  */
/* ------------------------------------------------------------------ */

export interface ContactList {
  id: string;
  name: string;
  description: string | null;
  contactCount: number;
  activeCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ListInput {
  name: string;
  description: string | null;
}

/**
 * Field ids: "email" | "first_name" | "last_name" | "phone" | "status" | "consent"
 * | "list" | "created_at" | "opened" | "clicked" | "field:<key>".
 */
export interface SegmentCondition {
  id: string;
  field: string;
  op: string;
  value?: string | number | boolean | null;
}

/** Groups are combined with the definition's match; conditions with the group's match. */
export interface SegmentGroup {
  id: string;
  match: "all" | "any";
  conditions: SegmentCondition[];
}

export interface SegmentDefinition {
  match: "all" | "any";
  groups: SegmentGroup[];
}

export interface Segment {
  id: string;
  name: string;
  description: string | null;
  definition: SegmentDefinition;
  contactCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SegmentInput {
  name: string;
  description: string | null;
  definition: SegmentDefinition;
}

export interface SegmentPreview {
  count: number;
  sample: Contact[];
}

/* ------------------------------------------------------------------ */
/* Contact import                                                      */
/* ------------------------------------------------------------------ */

export type ImportTarget =
  | { kind: "skip" }
  | { kind: "email" | "first_name" | "last_name" | "phone" }
  | { kind: "field"; key: string }
  | { kind: "new_field"; label: string; type: CustomFieldType };

/** Returned after upload. The API parses CSV and Excel (first sheet); the browser only previews. */
export interface ImportDraft {
  id: string;
  fileName: string;
  format: "csv" | "xlsx";
  sizeBytes: number;
  sheetName?: string;
  /** Rows in the file, including a header row if there is one. */
  totalRows: number;
  /** First rows of the file, raw. */
  rows: string[][];
  headerDetected: boolean;
}

export interface ImportConfig {
  hasHeader: boolean;
  /** Column index → target. */
  mapping: Record<number, ImportTarget>;
  list: { id: string } | { create: ListInput } | null;
  consent: { status: "granted"; source: string; collectedOn: string | null } | { status: "not_recorded" };
  updateExisting: boolean;
}

export interface ImportValidation {
  total: number;
  valid: number;
  /** New contacts that will be created. */
  toCreate: number;
  /** Existing contacts that will be updated or added to the list. */
  toUpdate: number;
  invalid: number;
  duplicates: number;
  suppressed: number;
  invalidSamples: { row: number; value: string; reason: string }[];
}

export interface ImportResult {
  created: number;
  updated: number;
  invalid: number;
  duplicates: number;
  suppressed: number;
}

export interface ImportJob {
  id: string;
  fileName: string;
  status: "queued" | "processing" | "completed" | "failed" | "cancelled";
  total: number;
  processed: number;
  listId: string | null;
  listName: string | null;
  consent: ConsentStatus;
  createdAt: string;
  finishedAt?: string;
  result?: ImportResult;
  error?: string;
  /** Rows that weren't imported, with reasons; available once completed. */
  hasErrorReport: boolean;
}

/* ------------------------------------------------------------------ */
/* Templates and assets                                                */
/* ------------------------------------------------------------------ */

export type TemplateCategory = "newsletter" | "announcement" | "promotion" | "welcome" | "product_update" | "other";

export interface EmailTemplate {
  id: string;
  name: string;
  category: TemplateCategory;
  /** Raw HTML as authored. The API sanitizes, inlines CSS and processes links when it is sent, not when saved. */
  html: string;
  subject: string;
  previewText: string;
  /** Mailer's starter templates are read-only; duplicate one to edit it. */
  starter: boolean;
  createdAt: string;
  updatedAt: string;
  updatedBy?: string;
  revision: number;
}

export interface TemplateInput {
  name: string;
  category: TemplateCategory;
  html: string;
  subject: string;
  previewText: string;
}

/** An image hosted by Mailer (uploaded directly or extracted from a ZIP). */
export interface Asset {
  id: string;
  name: string;
  /** Public HTTPS URL on Mailer's asset host. */
  url: string;
  contentType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  createdAt: string;
}

/** Result of importing an .html or .zip file. Images in a ZIP are hosted and their src rewritten. */
export interface HtmlImport {
  html: string;
  assets: Asset[];
  /** e.g. "2 images referenced in the HTML weren't in the ZIP". */
  warnings: string[];
}

/* ------------------------------------------------------------------ */
/* Campaigns                                                           */
/* ------------------------------------------------------------------ */

/**
 * broadcast: marketing to lists/segments, sent only through Amazon SES from a verified domain.
 * outreach: small one-to-one style sends, may use a connected mailbox within its provider's capacity.
 */
export type CampaignType = "broadcast" | "outreach";
/**
 * draft → scheduled → queued → sending → sent | partially_sent. paused, cancelled and failed can
 * branch off. queued: launched and waiting for a send slot. partially_sent: finished, but some
 * messages were never accepted by the provider.
 */
export type CampaignState = "draft" | "scheduled" | "queued" | "sending" | "partially_sent" | "sent" | "paused" | "cancelled" | "failed";

export interface CampaignStats {
  recipients: number;
  sent: number;
  delivered: number;
  opens: number;
  clicks: number;
  bounces: number;
  complaints: number;
  unsubscribes: number;
}

export interface CampaignContent {
  subject: string;
  previewText: string;
  html: string;
  /** Template the content started from; content is a copy, so later template edits don't change it. */
  templateId: string | null;
}

export interface Campaign {
  id: string;
  name: string;
  type: CampaignType;
  state: CampaignState;
  /** Increments on every save; send it back with updates to detect concurrent edits. */
  revision: number;
  audience: { listIds: string[]; segmentIds: string[] };
  /** Chosen explicitly by the user. The API never re-routes to another provider. */
  provider: ProviderKey | null;
  senderId: string | null;
  /** Snapshot for display. */
  sender: { fromName: string; fromEmail: string; replyTo: string | null } | null;
  content: CampaignContent;
  schedule: { sendAt: string; timezone: string } | null;
  /** Eligible recipients when last computed (drafts) or the frozen count (launched). */
  recipientCount: number | null;
  stats: CampaignStats | null;
  sentAt?: string;
  pausedReason?: string;
  failure?: { reason: string; at: string };
  createdAt: string;
  updatedAt: string;
  updatedBy?: string;
}

export type CampaignPatch = Partial<Pick<Campaign, "name" | "type" | "audience" | "provider" | "senderId" | "content" | "schedule">>;

export interface CampaignQuery {
  q?: string;
  state?: CampaignState;
  provider?: ProviderKey;
  type?: CampaignType;
  sort: "updated" | "name" | "date" | "recipients";
  dir: "asc" | "desc";
  page: number;
  pageSize: number;
}

export interface CampaignPage {
  items: Campaign[];
  total: number;
  page: number;
  pageSize: number;
  /** Counts per state for the tabs, ignoring the state filter. */
  counts: Record<CampaignState, number>;
}

export interface RecipientEstimate {
  /** Unique contacts in the selected lists and segments. */
  matched: number;
  /** Active, not suppressed, with marketing consent. */
  eligible: number;
  excluded: { suppressed: number; noConsent: number; bySuppressionReason: Partial<Record<SuppressionReason, number>> };
  /** Contacts that appear in more than one selected list or segment (sent once). */
  overlaps: number;
  sample: Contact[];
  suppressedSample: Contact[];
}

export interface ProviderCapacity {
  /** Provider's daily sending limit for this account, if known. Null when the provider sets it dynamically. */
  dailyLimit: number | null;
  sentToday: number;
  remainingToday: number | null;
  /** Where the limit comes from, e.g. "Google Workspace: 2,000 messages per day per user". */
  basis: string;
}

export interface SendingAccount {
  /** Domain id for SES, connection id for mailboxes. */
  id: string;
  label: string;
  status: "ready" | "attention" | "unavailable";
  statusReason?: string;
  capacity: ProviderCapacity;
}

export interface SendingOption {
  provider: ProviderKey;
  eligible: boolean;
  /** Why it can't be used for this campaign as it stands. */
  blockers: string[];
  /** Restrictions and facts that apply even when eligible. */
  restrictions: string[];
  accounts: SendingAccount[];
  senders: Sender[];
  /** Offered when blocked, e.g. "Use Amazon SES with a verified domain". Never applied automatically. */
  alternative?: { provider: ProviderKey; reason: string };
  /** How this route sends: from a verified domain or a connected mailbox. Display only. */
  route: RouteInfo;
}

/** Provider-neutral description of a sending route, so the UI never branches on provider names. */
export interface RouteInfo {
  kind: "domain" | "mailbox";
  /** Singular noun for an account on this route: "verified domain", "connected mailbox". */
  accountNoun: string;
  /** "shared": one capacity for every account (e.g. an SES account quota). "per_account": each account has its own. */
  capacityScope: "shared" | "per_account";
  allowedTypes: CampaignType[];
  /** Extra limit that applies on top of Mailer's plan, shown next to usage estimates. */
  limitNote: string | null;
}

export type CheckStatus = "pass" | "warn" | "fail" | "info";

export interface PreflightCheck {
  id: string;
  group: "content" | "recipients" | "sending" | "compliance";
  label: string;
  status: CheckStatus;
  detail: string;
}

export interface PreflightReport {
  checks: PreflightCheck[];
  /** True when no check failed. */
  ready: boolean;
  /** Final HTML size after Mailer's footer, before CSS inlining. */
  htmlBytes: number;
  checkedAt: string;
}

export interface TestRecipient {
  email: string;
  /** Team members are authorized; other addresses must be verified by the API first. */
  source: "member" | "verified";
}

export interface TestSend {
  id: string;
  recipients: string[];
  status: "queued" | "sent" | "failed";
  /** Provider message id once the provider accepted the message. */
  providerMessageId?: string;
  error?: string;
  createdAt: string;
}

export interface LaunchInput {
  mode: "now" | "schedule";
  schedule?: { sendAt: string; timezone: string };
  /** The user confirmed recipients agreed to receive this email. */
  consentConfirmed: true;
  /** Revision the user reviewed; the API refuses if the campaign changed since. */
  revision: number;
}

/* ------------------------------------------------------------------ */
/* Analytics, tracking and deliverability                              */
/* ------------------------------------------------------------------ */

/** Where a message came from: a campaign, or Mailer's sending API. */
export type AnalyticsSource = "all" | "campaigns" | "api";

export interface AnalyticsQuery {
  /** Inclusive dates (YYYY-MM-DD) in the organization's timezone. */
  from: string;
  to: string;
  provider?: ProviderKey;
  source?: AnalyticsSource;
  /** Narrows to one campaign (implies source "campaigns"). */
  campaignId?: string;
}

export type MetricKey = "attempted" | "accepted" | "delivered" | "opens" | "clicks" | "bounces" | "unsubscribes" | "complaints" | "failed";

/**
 * complete: every message in scope went through a route that reports this metric.
 * partial: some routes report it, others don't (`notCovered` says how many messages).
 * unavailable: no route in scope reports it.
 * tracking_off: Mailer's own tracking was off for every message in scope.
 */
export type MetricAvailability = "complete" | "partial" | "unavailable" | "tracking_off";

export interface MetricValue {
  key: MetricKey;
  /** null when nothing in scope can report this metric. Unique count for opens and clicks. */
  value: number | null;
  availability: MetricAvailability;
  /** Messages the value is measured over (rate denominator). */
  basis: number;
  /** Accepted messages in scope whose route or settings don't report this metric. */
  notCovered: number;
  /** Opens and clicks: all events, including repeats. */
  total?: number;
}

/**
 * Message outcomes. submitted = failed + accepted;
 * accepted = delivered + bounced + deferred + awaiting + notReported.
 */
export interface DeliveryBreakdown {
  /** Handed to the provider by Mailer. */
  submitted: number;
  /** Refused by the provider's API or rejected before acceptance. Not retried. */
  failed: number;
  /** The provider accepted the message for delivery. Not proof of delivery. */
  accepted: number;
  /** The receiving server accepted the message (reported by Amazon SES). */
  delivered: number;
  /** Hard bounces and soft bounces the provider stopped retrying. */
  bounced: number;
  /** The provider is still retrying after a temporary failure. */
  deferred: number;
  /** The route reports outcomes but none has arrived yet. */
  awaiting: number;
  /** The route doesn't report delivery outcomes (mailbox providers). */
  notReported: number;
}

/** provider: reported by the sending provider. mailer: measured by Mailer itself. none: no source. */
export type EventSupport = "provider" | "mailer" | "none";
export type CapabilityKey = "accepted" | "failed" | "delivered" | "deferred" | "bounces" | "complaints" | "opens" | "clicks" | "unsubscribes";
export type ProviderCapabilities = Record<CapabilityKey, { support: EventSupport; how: string }>;

export type SeriesKey = "attempted" | "accepted" | "failed" | "delivered" | "bounces" | "complaints" | "opens" | "clicks" | "unsubscribes";
export interface AnalyticsSeries {
  /** YYYY-MM-DD */
  days: string[];
  labels: string[];
  values: Record<SeriesKey, number[]>;
}

export interface ProviderBreakdownRow {
  provider: ProviderKey;
  attempted: number;
  accepted: number;
  failed: number;
  /** null: this provider doesn't report it. */
  delivered: number | null;
  bounces: number | null;
  complaints: number | null;
  opens: number;
  clicks: number;
  unsubscribes: number;
}

export interface CampaignPerformanceRow {
  id: string;
  name: string;
  provider: ProviderKey;
  type: CampaignType;
  state: CampaignState;
  sentAt?: string;
  attempted: number;
  accepted: number;
  failed: number;
  delivered: number | null;
  bounces: number | null;
  complaints: number | null;
  opens: number;
  clicks: number;
  unsubscribes: number;
}

export interface TrackingSettings {
  openTracking: boolean;
  clickTracking: boolean;
  /** Host that serves the open pixel and click redirects. */
  trackingDomain: { domain: string; kind: "mailer_shared" | "custom"; status: "active" | "pending" | "failed" };
  updatedAt?: string;
  updatedBy?: string;
}

export interface AnalyticsOverview {
  query: AnalyticsQuery;
  /** Events processed up to this time. */
  dataThrough: string;
  metrics: Record<MetricKey, MetricValue>;
  /** Same metrics for the preceding period of equal length. */
  previous: Record<MetricKey, number | null>;
  delivery: DeliveryBreakdown;
  series: AnalyticsSeries;
  byProvider: ProviderBreakdownRow[];
  campaigns: CampaignPerformanceRow[];
  capabilities: Record<ProviderKey, ProviderCapabilities>;
  tracking: TrackingSettings;
}

export type EventType = "submitted" | "accepted" | "failed" | "deferred" | "delivered" | "bounced" | "complained" | "opened" | "clicked" | "unsubscribed";

export interface MessageEvent {
  id: string;
  type: EventType;
  at: string;
  provider: ProviderKey;
  email: string;
  contactId: string | null;
  campaignId: string | null;
  campaignName: string | null;
  /** Who observed it: the sending provider, or Mailer (tracking, unsubscribe endpoint). */
  observedBy: "provider" | "mailer";
  detail: string;
  /** Raw facts from the event, e.g. bounce type, SMTP response, link URL. */
  data?: Record<string, string>;
}

export interface EventQuery {
  from: string;
  to: string;
  type?: EventType;
  provider?: ProviderKey;
  campaignId?: string;
  /** Recipient address contains. */
  q?: string;
  page: number;
  pageSize: number;
}

export interface EventPage {
  items: MessageEvent[];
  total: number;
  page: number;
  pageSize: number;
  /** Per-message events are kept this many days. */
  retentionDays: number;
}

export interface LinkStat {
  url: string;
  text: string;
  /** Order in the email, from 1. */
  position: number;
  uniqueClicks: number;
  totalClicks: number;
}

export type UnsubscribeMethod = "link" | "one_click" | "manual";

export interface TimelineSeries {
  labels: string[];
  accepted: number[];
  delivered: number[];
  opens: number[];
  clicks: number[];
  bounces: number[];
  unsubscribes: number[];
  complaints: number[];
}

export interface CampaignReport {
  campaign: {
    id: string;
    name: string;
    type: CampaignType;
    state: CampaignState;
    provider: ProviderKey;
    subject: string;
    sender: Campaign["sender"];
    sentAt?: string;
    recipientCount: number | null;
    failure?: { reason: string; at: string };
    pausedReason?: string;
  };
  dataThrough: string;
  metrics: Record<MetricKey, MetricValue>;
  delivery: DeliveryBreakdown;
  /** First 72 hours after sending started, hourly. */
  hourly: TimelineSeries;
  /** Daily since sending started (up to 30 days). */
  daily: TimelineSeries;
  links: LinkStat[];
  /** null: the provider doesn't report bounces. */
  bounces: { hard: number; soft: number; types: { type: "Permanent" | "Transient" | "Undetermined"; subType: string; count: number }[] } | null;
  /** null: the provider doesn't report complaints. */
  complaints: { count: number; feedbackTypes: { type: string; count: number }[] } | null;
  unsubscribes: { count: number; methods: { method: UnsubscribeMethod; count: number }[] };
  failures: { count: number; reasons: { code: string; message: string; count: number }[] };
  capabilities: ProviderCapabilities;
  /** Tracking as it was when the campaign was sent. */
  tracking: { openTracking: boolean; clickTracking: boolean };
}

export type RecipientStatus = "failed" | "accepted" | "awaiting" | "deferred" | "delivered" | "bounced" | "not_reported";

export interface RecipientActivity {
  email: string;
  name: string | null;
  /** null: no longer a contact, or (demo) a generated sample recipient. */
  contactId: string | null;
  status: RecipientStatus;
  opens: number;
  clicks: number;
  unsubscribed: boolean;
  complained: boolean;
  lastEvent: EventType;
  lastEventAt: string;
  detail?: string;
}

export interface RecipientQuery {
  q?: string;
  status?: RecipientStatus;
  activity?: "opened" | "clicked" | "unsubscribed" | "complained" | "no_activity";
  page: number;
  pageSize: number;
}

export interface RecipientPage {
  items: RecipientActivity[];
  total: number;
  page: number;
  pageSize: number;
}

export type ReportSection = "summary" | "links" | "recipients" | "bounces" | "complaints" | "unsubscribes";
export type ExportFormat = "csv" | "pdf";

/* Provider analytics */

export interface ProviderErrorRow {
  code: string;
  message: string;
  /** What it means and what to do. */
  meaning: string;
  count: number;
  lastAt: string;
  account?: string;
  action?: { label: string; href: string };
}

export interface ProviderActivity {
  days: string[];
  labels: string[];
  attempted: number[];
  accepted: number[];
  failed: number[];
}

interface ProviderAnalyticsBase {
  query: { from: string; to: string };
  dataThrough: string;
  totals: { attempted: number; accepted: number; failed: number };
  activity: ProviderActivity;
  errors: ProviderErrorRow[];
  capabilities: ProviderCapabilities;
}

export interface Thresholds {
  bounceRate: { warning: number; critical: number };
  complaintRate: { warning: number; critical: number };
  /** Who set them and over what window, as the API reports it. */
  source: string;
  window: string;
}

export interface RateReading {
  /** Fraction, e.g. 0.012 = 1.2%. null when there's too little volume to measure. */
  value: number | null;
  basis: number;
  window: string;
  /** Status from the API, not computed in the browser. */
  status: "healthy" | "warning" | "critical" | "insufficient_data";
}

export interface DeliverabilityInsight {
  id: string;
  impact: "high" | "medium" | "low";
  title: string;
  detail: string;
  resource?: string;
  source: string;
  detectedAt: string;
  href?: string;
}

export interface SesDomainIndicators {
  domainId: string;
  domain: string;
  status: DomainStatus;
  /** DKIM, SPF alignment, DMARC and MAIL FROM as Amazon SES and DNS report them. */
  health: DomainHealth;
  sent: number;
  bounceRate: RateReading;
  complaintRate: RateReading;
}

export interface SesAnalytics extends ProviderAnalyticsBase {
  provider: "ses";
  quota: { orgDailyLimit: number | null; orgSentToday: number; maxSendRate: number; monthUsed: number; monthLimit: number; periodEnd: string };
  account: { enforcementStatus: "HEALTHY" | "PROBATION" | "SHUTDOWN"; sendingEnabled: boolean; restriction?: { reason: string; since: string } };
  outcomes: { days: string[]; labels: string[]; delivered: number[]; bounces: number[]; complaints: number[]; deferred: number[] };
  bounceRate: RateReading;
  complaintRate: RateReading;
  thresholds: Thresholds;
  bounceTypes: { type: "Permanent" | "Transient" | "Undetermined"; subType: string; count: number }[];
  recentEvents: MessageEvent[];
  domains: SesDomainIndicators[];
  /** Amazon SES Virtual Deliverability Manager recommendations, when enabled for Mailer's account. */
  insights: { available: boolean; reason?: string; items: DeliverabilityInsight[] };
}

export interface MailboxAccountActivity {
  connectionId: string;
  email: string;
  status: MailboxConnection["status"];
  attempted: number;
  accepted: number;
  failed: number;
  sentToday: number;
  /** Published provider limit for this account type; null when the provider sets it dynamically. */
  dailyLimit: number | null;
  lastError?: { code: string; message: string; at: string };
}

export interface PostmasterDomain {
  domain: string;
  access: "verified" | "not_verified" | "insufficient_volume";
  /** Compliance status as Google reports it. */
  compliance?: { requirement: string; status: "compliant" | "needs_work" | "not_applicable"; detail: string }[];
  spamRate?: { days: string[]; labels: string[]; values: (number | null)[] };
  /** Share of traffic that passed, 0–1. */
  authentication?: { spf: number; dkim: number; dmarc: number };
  encryption?: number;
  deliveryErrors?: { type: string; ratio: number }[];
  dataThrough?: string;
}

export interface PostmasterStatus {
  state: "not_connected" | "connected" | "error";
  connectedAs?: string;
  error?: string;
  domains: PostmasterDomain[];
}

export interface MailboxAnalytics extends ProviderAnalyticsBase {
  provider: MailboxProvider;
  accounts: MailboxAccountActivity[];
}

export interface GmailAnalytics extends MailboxAnalytics {
  provider: "gmail";
  postmaster: PostmasterStatus;
}

export interface MicrosoftAnalytics extends MailboxAnalytics {
  provider: "microsoft";
  /** SNDS and JMRP need control of the sending IPs. */
  snds: { applicable: boolean; reason: string; ips: { ip: string; filterResult: string; complaintRate: number | null }[] };
}

export interface ZohoAnalytics extends MailboxAnalytics {
  provider: "zoho";
}

export type ProviderAnalytics = SesAnalytics | GmailAnalytics | MicrosoftAnalytics | ZohoAnalytics;

/* Deliverability Centre */

export interface DomainHealthRow {
  id: string;
  domain: string;
  status: DomainStatus;
  health: DomainHealth;
  postmaster: "verified" | "not_verified" | "not_connected";
  sent30d: number;
  bounceRate: RateReading;
  complaintRate: RateReading;
  issue?: string;
}

export interface ProviderHealth {
  provider: ProviderKey;
  account?: string;
  connectionId?: string;
  status: "healthy" | "attention" | "error" | "not_connected";
  detail: string;
  /** failed ÷ attempted over the last 7 days; null with no sends. */
  errorRate: number | null;
  attempted7d: number;
  lastError?: { code: string; message: string; at: string };
  restrictions: string[];
  href: string;
}

export interface SendingWarning {
  id: string;
  severity: "info" | "warning" | "danger";
  title: string;
  detail: string;
  href?: string;
  actionLabel?: string;
}

export interface Recommendation {
  id: string;
  impact: "high" | "medium" | "low";
  title: string;
  why: string;
  steps: string[];
  href?: string;
  actionLabel?: string;
}

export interface RateTrend extends RateReading {
  days: string[];
  labels: string[];
  /** Daily rate; null on days with too little volume. */
  values: (number | null)[];
}

export interface DeliverabilityOverview {
  dataThrough: string;
  bounce: RateTrend;
  complaint: RateTrend;
  thresholds: Thresholds;
  domains: DomainHealthRow[];
  providers: ProviderHealth[];
  suppression: { total: number; byReason: Record<SuppressionReason, number>; added30d: number };
  warnings: SendingWarning[];
  recommendations: Recommendation[];
  alerts: { open: number; critical: number };
  restriction?: { reason: string; since: string };
}

/* Suppression list */

export type SuppressionSource = "ses_bounce" | "ses_complaint" | "unsubscribe_link" | "one_click_unsubscribe" | "import" | "manual" | "api";

export interface SuppressionHistoryItem {
  id: string;
  at: string;
  kind: "added" | "reviewed" | "lifted" | "re_added";
  by: string;
  text: string;
}

export interface SuppressionEntry {
  id: string;
  email: string;
  contactId: string | null;
  reason: SuppressionReason;
  source: SuppressionSource;
  /** e.g. "smtp; 550 5.1.1 user unknown" or "Added by Priya Sharma". */
  sourceDetail: string;
  campaignId?: string;
  campaignName?: string;
  addedAt: string;
  /** Only suppressions your team added can be lifted. */
  liftable: boolean;
  lastReviewedAt?: string;
  history: SuppressionHistoryItem[];
}

export interface SuppressionQuery {
  q?: string;
  reason?: SuppressionReason;
  source?: SuppressionSource;
  sort: "added" | "email";
  dir: "asc" | "desc";
  page: number;
  pageSize: number;
}

export interface SuppressionPage {
  items: SuppressionEntry[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<SuppressionReason, number>;
}

/* Reputation alerts — raised by the API; the browser only displays them. */

export type AlertKind = "bounce_rate" | "complaint_rate" | "provider_errors" | "domain_auth" | "account_restriction" | "unusual_activity";
export type AlertSeverity = "critical" | "warning" | "info";
export type AlertStatus = "open" | "acknowledged" | "resolved";

export interface ReputationAlert {
  id: string;
  kind: AlertKind;
  severity: AlertSeverity;
  status: AlertStatus;
  title: string;
  summary: string;
  /** The reading that triggered it, with the threshold the API applied. */
  measurement?: { label: string; value: number; threshold: number; unit: "percent" | "count" | "ratio"; window: string; source: string };
  scope: { type: "organization" | "provider" | "connection" | "domain" | "campaign"; label: string; href?: string };
  openedAt: string;
  updatedAt: string;
  resolvedAt?: string;
  acknowledged?: { by: string; at: string; note?: string };
  actions: { label: string; href: string }[];
  history: { at: string; text: string; by?: string }[];
}

export interface AlertQuery {
  status?: AlertStatus | "active";
  kind?: AlertKind;
}

export interface AlertList {
  items: ReputationAlert[];
  counts: Record<AlertStatus, number>;
}

/* ------------------------------------------------------------------ */
/* Sending management                                                  */
/* ------------------------------------------------------------------ */

/**
 * Status of one outbound message in Mailer's send pipeline. It ends at "accepted": whether the
 * message was later delivered or bounced is analytics (MessageEvent), and only some providers say.
 */
export type MessageStatus =
  | "queued" // waiting for a send slot
  | "sending" // request to the provider in flight
  | "retry_scheduled" // a retriable error; the next attempt time is known
  | "held" // not attempted because the campaign is paused
  | "accepted" // the provider returned a message id
  | "failed" // the provider refused it and Mailer won't retry on its own
  | "cancelled" // not sent because the campaign was cancelled
  | "not_sent"; // not sent because the campaign failed

export type FailureCategory = "temporary" | "permanent" | "rate_limited" | "auth_failure" | "invalid_sender" | "recipient_rejected" | "provider_unavailable";

/** What the customer needs to do, decided by the API from the error. */
export type RequiredAction = "none" | "wait" | "reconnect" | "fix_sender" | "retry" | "review_recipient" | "contact_support";

/** Provider error normalized by the adapter. providerMessage is the provider's own text. */
export interface SendError {
  category: FailureCategory;
  providerCode: string;
  httpStatus: number | null;
  providerMessage: string;
  /** Plain-language meaning, from Mailer's error map for this provider. */
  explanation: string;
}

export interface RetryState {
  willRetry: boolean;
  attempt: number;
  maxAttempts: number;
  nextAttemptAt: string | null;
  /**
   * retry_after: the provider said when (Retry-After header or equivalent).
   * backoff: the provider gave no time; the adapter's backoff for this provider applies.
   * quota_reset: waiting for a daily quota window.
   * after_reconnect: resumes only once the account is reconnected.
   * none: not retrying.
   */
  basis: "retry_after" | "backoff" | "quota_reset" | "after_reconnect" | "none";
  basisDetail: string;
}

export interface SendAttempt {
  n: number;
  at: string;
  outcome: "accepted" | "error";
  httpStatus: number | null;
  code: string | null;
  /** Seconds the provider asked Mailer to wait, when it said. */
  retryAfterSeconds: number | null;
  durationMs: number;
}

/** The normalized record every provider adapter produces. */
export interface OutboundMessage {
  /** Mailer's message id. */
  id: string;
  tenantId: string;
  /** Same key on every attempt, so the provider and Mailer can't send it twice. */
  idempotencyKey: string;
  source: "campaign" | "api";
  campaignId: string | null;
  campaignName: string | null;
  provider: ProviderKey;
  sender: { identityId: string | null; email: string; account: string };
  recipient: { email: string; contactId: string | null };
  subject: string;
  status: MessageStatus;
  /** Set only once the provider accepted the message. Null with providerMessageIdHidden when the viewer's role can't see it. */
  providerMessageId: string | null;
  providerMessageIdHidden: boolean;
  /** Why there is no provider id when the provider accepted it (e.g. Microsoft Graph returns none). */
  providerIdNote: string | null;
  timestamps: { createdAt: string; firstAttemptAt: string | null; lastAttemptAt: string | null; acceptedAt: string | null; failedAt: string | null };
  error: SendError | null;
  retry: RetryState | null;
  action: RequiredAction;
}

export interface OutboundMessageDetail extends OutboundMessage {
  attempts: SendAttempt[];
}

export interface MessageQuery {
  from: string;
  to: string;
  provider?: ProviderKey;
  campaignId?: string;
  /** "api" for API sends only. */
  source?: "campaign" | "api";
  senderEmail?: string;
  status?: MessageStatus;
  category?: FailureCategory;
  /** Recipient address contains. */
  q?: string;
  page: number;
  pageSize: number;
}

export interface MessagePage {
  items: OutboundMessage[];
  total: number;
  page: number;
  pageSize: number;
  counts: Partial<Record<MessageStatus, number>>;
  /** Senders seen in the range, for the filter. */
  senders: string[];
  dataThrough: string;
}

/** Headline problem for a campaign or account, chosen by the API. */
export interface SendingIssue {
  category: FailureCategory;
  title: string;
  detail: string;
  willRetry: boolean;
  nextAttemptAt: string | null;
  action: RequiredAction;
  actionHref: string | null;
  affected: number;
}

export interface SendingOperation {
  id: string;
  kind: "retry_failed" | "resume" | "pause" | "cancel";
  idempotencyKey: string;
  /** accepted: the API took the request; completed: messages re-queued; rejected: nothing changed. */
  status: "accepted" | "completed" | "rejected";
  messages: number;
  detail: string;
  requestedBy: string;
  requestedAt: string;
}

export interface CampaignSending {
  campaignId: string;
  state: CampaignState;
  provider: ProviderKey;
  route: RouteInfo;
  sender: { identityId: string | null; name: string; email: string };
  account: { id: string; label: string; status: "ready" | "attention" | "unavailable"; statusReason?: string };
  recipients: number;
  /** Message counts from the backend's records. Not a live stream. */
  counts: Record<MessageStatus, number>;
  capacity: ProviderCapacity | null;
  usage: { planMessages: number; planRemaining: number | null; providerNote: string | null };
  /** True while workers are still sending or retrying for this campaign. */
  running: boolean;
  /** One line from the API on what is happening now, e.g. "Waiting for a send slot". */
  stateDetail: string;
  /** Where the campaign stopped, for the lifecycle rail. */
  stoppedAt?: "scheduled" | "queued" | "sending";
  issue: SendingIssue | null;
  failures: { category: FailureCategory; count: number; willRetry: boolean; action: RequiredAction; retriable: boolean }[];
  /** Failed messages that a retry request would re-queue (temporary errors whose retries ran out). */
  retriableFailed: number;
  operations: SendingOperation[];
  updatedAt: string;
}

export interface AccountSendingHealth {
  provider: ProviderKey;
  accountId: string;
  label: string;
  route: RouteInfo["kind"];
  state: "sending" | "idle" | "throttled" | "quota_reached" | "needs_reauth" | "disconnected" | "provider_outage" | "restricted" | "error";
  detail: string;
  /** When sending can resume, if known, and why that time. */
  resumesAt: string | null;
  resumeBasis: RetryState["basis"] | null;
  queued: number;
  retrying: number;
  capacity: ProviderCapacity | null;
  action: RequiredAction;
  actionHref: string | null;
}

export interface SendingOverview {
  accounts: AccountSendingHealth[];
  /** Campaigns that are queued, sending, paused or need attention. */
  campaigns: (Pick<Campaign, "id" | "name" | "state" | "provider"> & { sending: Pick<CampaignSending, "counts" | "recipients" | "running" | "issue" | "retriableFailed"> })[];
  last24h: Partial<Record<MessageStatus, number>>;
  failures24h: { category: FailureCategory; count: number }[];
  dataThrough: string;
}

/** One provider's sending rules, as the API applies them. */
export interface ProviderSendingRules {
  provider: ProviderKey;
  route: RouteInfo;
  limits: { label: string; value: string; source: string }[];
  retry: { retryAfter: "honored" | "honored_when_sent" | "not_sent"; strategy: string; maxAttempts: number; window: string; source: string };
  errors: { code: string; httpStatus: number | null; category: FailureCategory; retries: boolean; action: RequiredAction; meaning: string }[];
  notes: string[];
}

/* ------------------------------------------------------------------ */
/* Billing and subscriptions                                           */
/* ------------------------------------------------------------------ */

export type BillingInterval = "monthly" | "annual";

/** One plan from Mailer's billing configuration. Prices are data, never hard-coded in the UI. */
export interface PlanConfig {
  id: PlanId;
  name: string;
  description: string;
  /** Amounts in paise, excluding GST. null: not offered on that interval or not configured yet. */
  prices: { monthly: number | null; annual: number | null };
  contactSales: boolean;
  /** null: unlimited or set per contract. */
  limits: { emailsPerMonth: number | null; contacts: number | null; teamMembers: number | null; sendingDomains: number | null; mailboxes: number | null };
  features: string[];
}

export interface CreditPack {
  id: string;
  emails: number;
  /** Paise excluding GST; null when not configured. */
  pricePaise: number | null;
  /** Credits expire this many days after purchase. */
  validDays: number;
}

export interface PlanCatalog {
  currency: "INR";
  /** False while prices are placeholders. The UI says so wherever it shows a price. */
  pricesFinal: boolean;
  source: string;
  taxNote: string;
  plans: PlanConfig[];
  creditPacks: CreditPack[];
}

export interface PaymentMethod {
  /** Razorpay token id. Card numbers and UPI details never reach Mailer. */
  id: string;
  type: "card" | "upi" | "emandate";
  label: string;
  expires: string | null;
  isDefault: boolean;
}

export type PaymentStatus = "succeeded" | "failed" | "pending" | "refunded";

export interface Payment {
  id: string;
  razorpayPaymentId: string | null;
  at: string;
  amountPaise: number;
  description: string;
  method: string | null;
  status: PaymentStatus;
  failureReason?: string;
  invoiceId: string | null;
}

export interface Invoice {
  id: string;
  number: string;
  issuedAt: string;
  period: { start: string; end: string } | null;
  description: string;
  subtotalPaise: number;
  gstPaise: number;
  totalPaise: number;
  status: "paid" | "open" | "void";
  /** GSTIN printed on the invoice, from the organization profile at issue time. */
  gstin: string | null;
}

export interface Subscription {
  plan: PlanId;
  interval: BillingInterval;
  /** none: Free plan, no subscription. pending: payment authorised but not yet confirmed by Razorpay. */
  status: "none" | "active" | "pending" | "past_due" | "cancelled";
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  nextBillingDate: string | null;
  cancelAtPeriodEnd: boolean;
  scheduledChange: { plan: PlanId; interval: BillingInterval; effectiveAt: string } | null;
  paymentMethod: PaymentMethod | null;
  lastPayment: Payment | null;
}

export interface UsageMeter {
  used: number;
  /** null: no limit on this plan. */
  limit: number | null;
}

/** One sending route's own limit. Never added together with other routes or the plan. */
export interface ProviderUsage {
  provider: ProviderKey;
  account: string;
  sentToday: number;
  dailyLimit: number | null;
  basis: string;
}

export interface UsageSummary {
  period: { start: string; end: string };
  emails: UsageMeter;
  contacts: UsageMeter;
  teamMembers: UsageMeter;
  sendingDomains: UsageMeter;
  mailboxes: UsageMeter;
  credits: { balance: number; expiring: { amount: number; at: string } | null };
  /** Decided by the API from the plan allowance plus credits. */
  quotaState: "ok" | "low" | "exceeded";
  providers: ProviderUsage[];
  /** Mailer's own daily limit from account review, separate from provider limits. */
  orgDailyLimit: { sentToday: number; limit: number | null };
}

export interface PlanChangePreview {
  kind: "upgrade" | "downgrade" | "interval_change" | "same";
  /** When the change applies. Upgrades apply now; downgrades at the end of the paid period. */
  effective: "now" | "period_end";
  effectiveAt: string | null;
  /** Computed by the API (proration included); null when nothing is charged now. */
  amountDuePaise: number | null;
  blockers: string[];
  notes: string[];
}

export type PlanChangeResult = { kind: "checkout"; checkout: CheckoutResult } | { kind: "scheduled"; subscription: Subscription } | { kind: "applied"; subscription: Subscription };

/* ------------------------------------------------------------------ */
/* Team                                                                */
/* ------------------------------------------------------------------ */

export interface Invitation {
  id: string;
  email: string;
  role: Role;
  invitedBy: string;
  sentAt: string;
  expiresAt: string;
  status: "pending" | "expired";
}

export interface MemberDetail extends Member {
  lastActiveAt: string | null;
  twoFactor: boolean;
  invitedBy?: string;
}

export interface PermissionRow {
  area: string;
  capability: string;
  roles: Record<Role, boolean>;
}

/* ------------------------------------------------------------------ */
/* Personal account                                                    */
/* ------------------------------------------------------------------ */

export interface AccountProfile {
  name: string;
  email: string;
  /** New address waiting for verification, if a change is in progress. */
  pendingEmail: string | null;
  language: string;
  languages: { code: string; label: string; available: boolean }[];
  twoFactor: { emailCode: boolean; authenticatorApp: boolean };
  passwordSetAt: string | null;
  /** Signed up with Google only: no password yet. */
  hasPassword: boolean;
}

export interface UserSession {
  id: string;
  device: string;
  browser: string;
  /** Approximate, from IP; masked IP only. */
  location: string;
  ip: string;
  signedInAt: string;
  lastActiveAt: string;
  current: boolean;
}

export type NotificationCategory = "quota" | "payment" | "campaign" | "provider" | "domain" | "deliverability" | "account_review" | "team";

export interface NotificationPrefs {
  categories: { key: NotificationCategory; label: string; description: string; email: boolean; inApp: boolean; /** Security and payment failures can't be turned off. */ locked: boolean }[];
}

/* ------------------------------------------------------------------ */
/* Data and privacy                                                    */
/* ------------------------------------------------------------------ */

export type ExportPart = "contacts" | "lists" | "campaigns" | "templates" | "message_events" | "suppressions" | "team" | "billing";

export interface DataExport {
  id: string;
  scope: "organization" | "account";
  parts: ExportPart[];
  status: "queued" | "running" | "ready" | "expired" | "failed";
  requestedBy: string;
  requestedAt: string;
  readyAt: string | null;
  expiresAt: string | null;
  sizeBytes: number | null;
}

export interface PrivacySettings {
  /** Always true: Mailer only sends marketing to contacts with recorded consent. */
  consentRequired: true;
  doubleOptIn: boolean;
  eventRetentionDays: 30 | 90 | 365;
  anonymizeIp: boolean;
  dpa: { accepted: boolean; at: string | null; by: string | null; version: string };
}

export interface DeletionCheck {
  /** Reasons deletion can't go ahead yet, each with where to fix it. */
  blockers: { text: string; href: string | null }[];
  effects: string[];
  graceDays: number;
}

/* ------------------------------------------------------------------ */
/* Notifications and support                                           */
/* ------------------------------------------------------------------ */

export interface NotificationQuery {
  category?: NotificationCategory;
  unreadOnly?: boolean;
  page: number;
  pageSize: number;
}

export interface NotificationPage {
  items: (NotificationItem & { category: NotificationCategory })[];
  total: number;
  unread: number;
  counts: Partial<Record<NotificationCategory, number>>;
}

export interface SupportTicket {
  id: string;
  subject: string;
  topic: SupportTicketInput["topic"];
  status: "open" | "awaiting_you" | "closed";
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  messages: { id: string; from: "you" | "support"; author: string; body: string; at: string }[];
}

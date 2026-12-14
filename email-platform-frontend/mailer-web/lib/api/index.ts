import { API_MODE } from "./mode";
import type {
  AccountProfile,
  BillingInterval,
  DataExport,
  DeletionCheck,
  ExportPart,
  Invitation,
  Invoice,
  MemberDetail,
  NotificationPage,
  NotificationPrefs,
  NotificationQuery,
  Payment,
  PaymentMethod,
  PermissionRow,
  PlanCatalog,
  PlanChangePreview,
  PlanChangeResult,
  PrivacySettings,
  Subscription,
  SupportTicket,
  UsageSummary,
  UserSession,
  CampaignSending,
  MessagePage,
  MessageQuery,
  OutboundMessageDetail,
  ProviderSendingRules,
  SendingOperation,
  SendingOverview,
  AlertList,
  AlertQuery,
  AnalyticsOverview,
  AnalyticsQuery,
  CampaignReport,
  DeliverabilityOverview,
  EventPage,
  EventQuery,
  ExportFormat,
  MessageEvent,
  ProviderAnalytics,
  RecipientPage,
  RecipientQuery,
  ReportSection,
  ReputationAlert,
  SuppressionEntry,
  SuppressionPage,
  SuppressionQuery,
  TrackingSettings,
  Asset,
  Campaign,
  CampaignPage,
  CampaignPatch,
  CampaignQuery,
  CampaignType,
  EmailTemplate,
  HtmlImport,
  LaunchInput,
  PreflightReport,
  RecipientEstimate,
  SendingOption,
  TemplateCategory,
  TemplateInput,
  TestRecipient,
  TestSend,
  AddDomainInput,
  BulkResult,
  ConsentInput,
  Contact,
  ContactBulkAction,
  ContactInput,
  ContactList,
  ContactPage,
  ContactProfile,
  ContactQuery,
  ContactSelection,
  ContactsSummary,
  Domain,
  DomainCheckRun,
  DomainRemovalImpact,
  ImportConfig,
  ImportDraft,
  ImportJob,
  ImportValidation,
  ListInput,
  Segment,
  SegmentDefinition,
  SegmentInput,
  SegmentPreview,
  Sender,
  SenderInput,
  AuthorizationAttempt,
  IntegrationsOverview,
  MailboxConnection,
  MailboxProvider,
  SesStatus,
  StartAuthorizationInput,
  StartAuthorizationResult,
  NotificationItem,
  Overview,
  ProviderKey,
  Range,
  SearchResult,
  SupportTicketInput,
  CheckoutResult,
  CreateOrgInput,
  LoginInput,
  LoginResult,
  Member,
  OrgDetail,
  OrgProfile,
  OrgSettings,
  OrgSummary,
  PlanId,
  Role,
  Session,
  SignupInput,
} from "./types";
import { httpApi } from "./http";
import { demoApi } from "./demo";

/**
 * Everything the web app may ask of the backend. Org-scoped calls always take
 * the org id explicitly; the API must still check membership on every request.
 */
export interface MailerApi {
  mode: "http" | "demo";
  auth: {
    me(): Promise<Session | null>;
    signup(input: SignupInput): Promise<{ email: string }>;
    login(input: LoginInput): Promise<LoginResult>;
    verifyLoginOtp(challengeId: string, code: string): Promise<Session>;
    resendLoginOtp(challengeId: string): Promise<void>;
    verifyEmail(email: string, code: string): Promise<Session>;
    resendVerification(email: string): Promise<void>;
    forgotPassword(email: string): Promise<void>;
    checkResetToken(token: string): Promise<{ email: string }>;
    resetPassword(token: string, password: string): Promise<void>;
    logout(): Promise<void>;
    /** Full-page redirect target that starts Google OAuth on the API (PKCE and state live server-side). */
    googleStartUrl(next?: string): string;
  };
  orgs: {
    create(input: CreateOrgInput): Promise<OrgSummary>;
    list(): Promise<OrgSummary[]>;
    get(orgId: string): Promise<OrgDetail>;
    updateProfile(orgId: string, profile: OrgProfile): Promise<OrgDetail>;
    updateSettings(orgId: string, settings: OrgSettings): Promise<OrgDetail>;
    members(orgId: string): Promise<MemberDetail[]>;
    member(orgId: string, memberId: string): Promise<MemberDetail>;
    invite(orgId: string, email: string, role: Role): Promise<Member>;
    invitations(orgId: string): Promise<Invitation[]>;
    resendInvitation(orgId: string, id: string): Promise<Invitation>;
    revokeInvitation(orgId: string, id: string): Promise<void>;
    /** What each role may do. The API enforces this on every request; the UI only reflects it. */
    permissions(orgId: string): Promise<PermissionRow[]>;
    changeRole(orgId: string, memberId: string, role: Role): Promise<Member>;
    removeMember(orgId: string, memberId: string): Promise<void>;
  };
  workspace: {
    overview(orgId: string, range: Range): Promise<Overview>;
    notifications(orgId: string): Promise<NotificationItem[]>;
    markNotificationsRead(orgId: string, ids: string[]): Promise<void>;
    notificationCentre(orgId: string, q: NotificationQuery): Promise<NotificationPage>;
    markAllNotificationsRead(orgId: string): Promise<void>;
    search(orgId: string, q: string): Promise<SearchResult[]>;
    createTicket(orgId: string, input: SupportTicketInput): Promise<{ id: string }>;
  };
  /**
   * Integrations Centre. OAuth runs on the API: it builds the consent URL (state + PKCE),
   * receives the provider's redirect, exchanges the code and stores tokens encrypted.
   * The browser only ever sees authorization ids and connection views — never tokens.
   */
  integrations: {
    overview(orgId: string): Promise<IntegrationsOverview>;
    ses(orgId: string): Promise<SesStatus>;
    /** Re-reads SES account, configuration set and event pipeline state. */
    checkSes(orgId: string): Promise<SesStatus>;
    startAuthorization(orgId: string, provider: MailboxProvider, input: StartAuthorizationInput): Promise<StartAuthorizationResult>;
    authorization(orgId: string, authorizationId: string): Promise<AuthorizationAttempt>;
    /** Zoho: choose the account and from-address when Zoho returns more than one. */
    selectZohoIdentity(orgId: string, authorizationId: string, input: { accountId: string; address: string }): Promise<AuthorizationAttempt>;
    cancelAuthorization(orgId: string, authorizationId: string): Promise<void>;
    /** Refreshes the token with the provider and records the result. Sends nothing. */
    checkConnection(orgId: string, connectionId: string): Promise<MailboxConnection>;
    /** Revokes at the provider where it supports revocation, then deletes stored tokens. */
    disconnect(orgId: string, connectionId: string): Promise<void>;
  };
  /** Sending domains. Status always comes from Amazon SES via the API. */
  domains: {
    list(orgId: string): Promise<Domain[]>;
    get(orgId: string, domainId: string): Promise<Domain>;
    /** Creates the SES identity (Easy DKIM, optional custom MAIL FROM) and returns the records to publish. */
    add(orgId: string, input: AddDomainInput): Promise<Domain>;
    /** Looks up DNS and asks SES for the identity's status now; records a manual check. */
    verify(orgId: string, domainId: string): Promise<Domain>;
    history(orgId: string, domainId: string): Promise<DomainCheckRun[]>;
    removalImpact(orgId: string, domainId: string): Promise<DomainRemovalImpact>;
    /** Deletes the SES identity. Senders on the domain stop working. */
    remove(orgId: string, domainId: string): Promise<void>;
  };
  senders: {
    list(orgId: string): Promise<Sender[]>;
    create(orgId: string, input: SenderInput): Promise<Sender>;
    update(orgId: string, senderId: string, input: Pick<SenderInput, "fromName" | "fromEmail" | "replyTo">): Promise<Sender>;
    remove(orgId: string, senderId: string): Promise<void>;
  };
  contacts: {
    summary(orgId: string): Promise<ContactsSummary>;
    list(orgId: string, query: ContactQuery): Promise<ContactPage>;
    get(orgId: string, contactId: string): Promise<ContactProfile>;
    create(orgId: string, input: ContactInput, consent: ConsentInput | null): Promise<Contact>;
    update(orgId: string, contactId: string, input: ContactInput): Promise<ContactProfile>;
    remove(orgId: string, contactId: string): Promise<void>;
    /** Appends a consent record; never edits history. */
    recordConsent(orgId: string, contactId: string, input: ConsentInput): Promise<ContactProfile>;
    suppress(orgId: string, contactId: string): Promise<ContactProfile>;
    /** Only for manual suppressions. */
    unsuppress(orgId: string, contactId: string): Promise<ContactProfile>;
    bulk(orgId: string, selection: ContactSelection, action: ContactBulkAction): Promise<BulkResult>;
  };
  lists: {
    list(orgId: string): Promise<ContactList[]>;
    get(orgId: string, listId: string): Promise<ContactList>;
    create(orgId: string, input: ListInput): Promise<ContactList>;
    update(orgId: string, listId: string, input: ListInput): Promise<ContactList>;
    /** Deletes the list only; its contacts stay. */
    remove(orgId: string, listId: string): Promise<void>;
  };
  segments: {
    list(orgId: string): Promise<Segment[]>;
    get(orgId: string, segmentId: string): Promise<Segment>;
    create(orgId: string, input: SegmentInput): Promise<Segment>;
    update(orgId: string, segmentId: string, input: SegmentInput): Promise<Segment>;
    remove(orgId: string, segmentId: string): Promise<void>;
    preview(orgId: string, definition: SegmentDefinition): Promise<SegmentPreview>;
  };
  imports: {
    /** Multipart upload; the API parses the file and keeps it until the import finishes or expires. */
    upload(orgId: string, file: File): Promise<ImportDraft>;
    validate(orgId: string, draftId: string, config: ImportConfig): Promise<ImportValidation>;
    /** Queues the background import. */
    start(orgId: string, draftId: string, config: ImportConfig): Promise<ImportJob>;
    get(orgId: string, jobId: string): Promise<ImportJob>;
    list(orgId: string): Promise<ImportJob[]>;
    /** CSV of rows that weren't imported, with reasons. */
    errorReport(orgId: string, jobId: string): Promise<Blob>;
  };
  templates: {
    /** Starter templates first, then the organization's. */
    list(orgId: string, filter?: { q?: string; category?: TemplateCategory }): Promise<EmailTemplate[]>;
    get(orgId: string, templateId: string): Promise<EmailTemplate>;
    create(orgId: string, input: TemplateInput): Promise<EmailTemplate>;
    /** Autosave. Refused with "conflict" if `revision` isn't the latest. */
    update(orgId: string, templateId: string, input: TemplateInput, revision: number): Promise<EmailTemplate>;
    duplicate(orgId: string, templateId: string): Promise<EmailTemplate>;
    remove(orgId: string, templateId: string): Promise<void>;
    /** Upload an .html or .zip; the API extracts the HTML, hosts images and rewrites their src. */
    importFile(orgId: string, file: File): Promise<HtmlImport>;
  };
  assets: {
    list(orgId: string): Promise<Asset[]>;
    /** Hosts an image on Mailer's asset domain. */
    upload(orgId: string, file: File): Promise<Asset>;
    remove(orgId: string, assetId: string): Promise<void>;
  };
  campaigns: {
    list(orgId: string, query: CampaignQuery): Promise<CampaignPage>;
    get(orgId: string, campaignId: string): Promise<Campaign>;
    create(orgId: string, input: { name: string; type: CampaignType }): Promise<Campaign>;
    /** Autosave a draft. Refused with "conflict" if `revision` isn't the latest. */
    update(orgId: string, campaignId: string, patch: CampaignPatch, revision: number): Promise<Campaign>;
    duplicate(orgId: string, campaignId: string): Promise<Campaign>;
    /** Drafts, cancelled and failed campaigns only. */
    remove(orgId: string, campaignId: string): Promise<void>;
    recipients(orgId: string, audience: Campaign["audience"]): Promise<RecipientEstimate>;
    /** Eligibility of each provider for this campaign as saved. */
    sendingOptions(orgId: string, campaignId: string): Promise<SendingOption[]>;
    /** Server-side checks: content, links, recipients, provider eligibility, quota. */
    preflight(orgId: string, campaignId: string): Promise<PreflightReport>;
    testRecipients(orgId: string): Promise<TestRecipient[]>;
    /** Sends through the campaign's own provider and sender. */
    sendTest(orgId: string, campaignId: string, recipients: string[]): Promise<TestSend>;
    getTest(orgId: string, campaignId: string, testId: string): Promise<TestSend>;
    /** Re-runs preflight; refuses if anything fails or the revision changed. */
    launch(orgId: string, campaignId: string, input: LaunchInput): Promise<Campaign>;
    /** Back to draft (scheduled only). */
    unschedule(orgId: string, campaignId: string): Promise<Campaign>;
    pause(orgId: string, campaignId: string): Promise<Campaign>;
    /**
     * Continues on the same provider and sender. The idempotency key makes a repeated request
     * (double click, network retry) a no-op instead of a second resume.
     */
    resume(orgId: string, campaignId: string, idempotencyKey: string): Promise<Campaign>;
    cancel(orgId: string, campaignId: string): Promise<Campaign>;
  };
  /**
   * Sending pipeline. Every provider adapter (SES, Gmail, Microsoft Graph, Zoho Mail) writes the
   * same OutboundMessage record; the UI reads only these normalized shapes.
   */
  sending: {
    overview(orgId: string): Promise<SendingOverview>;
    campaign(orgId: string, campaignId: string): Promise<CampaignSending>;
    messages(orgId: string, query: MessageQuery): Promise<MessagePage>;
    message(orgId: string, messageId: string): Promise<OutboundMessageDetail>;
    /**
     * Re-queues failed messages whose errors are retriable, on the campaign's own provider and
     * sender. Same idempotency key → same operation returned, never a second retry.
     */
    retryFailed(orgId: string, campaignId: string, input: { idempotencyKey: string }): Promise<SendingOperation>;
    rules(orgId: string): Promise<ProviderSendingRules[]>;
    exportMessages(orgId: string, query: Omit<MessageQuery, "page" | "pageSize">): Promise<Blob>;
  };
  /**
   * Reporting. Delivery, bounce and complaint figures come from provider events
   * (Amazon SES only); opens, clicks and unsubscribes from Mailer's own tracking.
   * Every response says which metrics each provider can report.
   */
  analytics: {
    overview(orgId: string, query: AnalyticsQuery): Promise<AnalyticsOverview>;
    /** Daily figures for the query. CSV, or a PDF rendered by the API. */
    export(orgId: string, query: AnalyticsQuery, format: ExportFormat): Promise<Blob>;
    campaignReport(orgId: string, campaignId: string): Promise<CampaignReport>;
    campaignRecipients(orgId: string, campaignId: string, query: RecipientQuery): Promise<RecipientPage>;
    recipientEvents(orgId: string, campaignId: string, email: string): Promise<MessageEvent[]>;
    exportCampaign(orgId: string, campaignId: string, section: ReportSection, format: ExportFormat): Promise<Blob>;
    /** Per-message events, newest first, within the retention window. */
    events(orgId: string, query: EventQuery): Promise<EventPage>;
    provider(orgId: string, provider: ProviderKey, range: { from: string; to: string }): Promise<ProviderAnalytics>;
    /** Starts Google's OAuth consent for read-only Postmaster Tools access; returns where to send the browser. */
    connectPostmaster(orgId: string): Promise<{ authorizationUrl: string }>;
  };
  tracking: {
    get(orgId: string): Promise<TrackingSettings>;
    /** Applies to messages sent after the change. */
    update(orgId: string, input: Pick<TrackingSettings, "openTracking" | "clickTracking">): Promise<TrackingSettings>;
  };
  deliverability: {
    /** Rates, statuses, warnings and recommendations are computed by the API. */
    overview(orgId: string): Promise<DeliverabilityOverview>;
  };
  suppressions: {
    list(orgId: string, query: SuppressionQuery): Promise<SuppressionPage>;
    get(orgId: string, id: string): Promise<SuppressionEntry>;
    /** Manual suppression. Existing entries are skipped. */
    add(orgId: string, input: { emails: string[]; note: string }): Promise<{ added: number; skipped: number }>;
    /** Records a review note; the address stays suppressed. */
    review(orgId: string, id: string, note: string): Promise<SuppressionEntry>;
    /** Manual suppressions only. */
    lift(orgId: string, id: string, reason: string): Promise<void>;
    export(orgId: string, query: Omit<SuppressionQuery, "page" | "pageSize">): Promise<Blob>;
  };
  /** Raised by the API against thresholds it owns. The browser never computes them. */
  alerts: {
    list(orgId: string, query: AlertQuery): Promise<AlertList>;
    acknowledge(orgId: string, alertId: string, note?: string): Promise<ReputationAlert>;
  };
  billing: {
    createCheckout(orgId: string, plan: PlanId): Promise<CheckoutResult>;
    /** Called with Razorpay's response; the API verifies the signature before activating the plan. */
    confirmPayment(orgId: string, payload: { orderId: string; paymentId: string; signature: string }): Promise<OrgDetail>;
    selectFree(orgId: string): Promise<OrgDetail>;
    /** Plan and credit-pack configuration. Prices come from here only. */
    catalog(orgId: string): Promise<PlanCatalog>;
    subscription(orgId: string): Promise<Subscription>;
    /** Plan allowance, credits, and each sending route's own limit, kept separate. */
    usage(orgId: string): Promise<UsageSummary>;
    previewChange(orgId: string, input: { plan: PlanId; interval: BillingInterval }): Promise<PlanChangePreview>;
    /** Upgrades return a Razorpay order; downgrades are scheduled for the period end. */
    changePlan(orgId: string, input: { plan: PlanId; interval: BillingInterval; idempotencyKey: string }): Promise<PlanChangeResult>;
    /** Cancels at the end of the paid period. */
    cancelSubscription(orgId: string, input: { reason: string }): Promise<Subscription>;
    /** Undoes a cancellation or scheduled downgrade before it takes effect. */
    keepSubscription(orgId: string): Promise<Subscription>;
    buyCredits(orgId: string, input: { packId: string; idempotencyKey: string }): Promise<CheckoutResult>;
    /** Razorpay confirms some methods (UPI, netbanking) later by webhook: poll this for pending payments. */
    payment(orgId: string, paymentId: string): Promise<Payment>;
    payments(orgId: string): Promise<Payment[]>;
    paymentMethods(orgId: string): Promise<PaymentMethod[]>;
    /** Opens Razorpay to save a card, UPI or e-mandate. Mailer never sees the details. */
    addPaymentMethod(orgId: string): Promise<CheckoutResult>;
    setDefaultPaymentMethod(orgId: string, id: string): Promise<PaymentMethod[]>;
    removePaymentMethod(orgId: string, id: string): Promise<PaymentMethod[]>;
    invoices(orgId: string): Promise<Invoice[]>;
    downloadInvoice(orgId: string, invoiceId: string): Promise<Blob>;
  };
  /** The signed-in person, across organizations. */
  account: {
    profile(): Promise<AccountProfile>;
    updateProfile(input: { name: string; language: string }): Promise<AccountProfile>;
    /** Sends a verification code to the new address; the change applies once verified. */
    changeEmail(input: { email: string; password: string }): Promise<AccountProfile>;
    verifyEmailChange(code: string): Promise<AccountProfile>;
    cancelEmailChange(): Promise<AccountProfile>;
    changePassword(input: { current: string; next: string }): Promise<void>;
    setEmailCode(enabled: boolean, password: string): Promise<AccountProfile>;
    /** Authenticator app (TOTP) setup runs on the API: secret and recovery codes are generated there. */
    startAuthenticator(): Promise<{ otpauthUrl: string; setupId: string }>;
    sessions(): Promise<UserSession[]>;
    revokeSession(id: string): Promise<UserSession[]>;
    revokeOtherSessions(): Promise<UserSession[]>;
    notificationPrefs(): Promise<NotificationPrefs>;
    updateNotificationPrefs(prefs: NotificationPrefs): Promise<NotificationPrefs>;
    deletionCheck(): Promise<DeletionCheck>;
    deleteAccount(input: { password: string; confirm: string }): Promise<void>;
  };
  privacy: {
    settings(orgId: string): Promise<PrivacySettings>;
    updateSettings(orgId: string, input: Omit<PrivacySettings, "consentRequired" | "dpa">): Promise<PrivacySettings>;
    acceptDpa(orgId: string): Promise<PrivacySettings>;
    exports(orgId: string): Promise<DataExport[]>;
    requestExport(orgId: string, input: { scope: DataExport["scope"]; parts: ExportPart[]; idempotencyKey: string }): Promise<DataExport>;
    downloadExport(orgId: string, exportId: string): Promise<Blob>;
    orgDeletionCheck(orgId: string): Promise<DeletionCheck>;
    deleteOrg(orgId: string, input: { confirmName: string; password: string }): Promise<void>;
  };
  support: {
    tickets(orgId: string): Promise<SupportTicket[]>;
    ticket(orgId: string, id: string): Promise<SupportTicket>;
    reply(orgId: string, id: string, body: string): Promise<SupportTicket>;
    close(orgId: string, id: string): Promise<SupportTicket>;
  };
}

/**
 * Transport choice. Production uses the real API. Demo mode exists only to
 * walk through the screens without a backend and must be switched on
 * explicitly (NEXT_PUBLIC_API_MODE=demo); the UI labels it everywhere.
 */
export { API_MODE };

export const api: MailerApi = API_MODE === "demo" ? demoApi : httpApi;

export * from "./types";
export type { ProviderKey };

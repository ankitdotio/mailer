# Mailer web app ↔ API contract

The web app calls the Mailer API through `lib/api/http.ts`. These endpoints are
**proposed contracts**: the frontend is built against them, and the backend must
implement them. Types live in `lib/api/types.ts`.

All requests: `credentials: include` (HttpOnly session cookie set by the API),
`X-CSRF-Token` from the `mailer_csrf` cookie on non-GET requests, and
`X-Mailer-Org: <orgId>` on organization-scoped calls. Errors return
`{ "error": { "code", "message", "fields?" } }` with codes from `ApiErrorCode`.
The API must check organization membership and role on **every** org-scoped request.

## Authentication
| Method | Path | Notes |
|---|---|---|
| GET | /v1/auth/session | Current user + orgs, 401 when signed out |
| POST | /v1/auth/signup | `{name, email, password, acceptTerms}` → sends verification code |
| POST | /v1/auth/login | → `signed_in` \| `otp_required` \| `verification_required` |
| POST | /v1/auth/login/otp, /login/otp/resend | Second step |
| POST | /v1/auth/verify-email, /verify-email/resend | 6-digit code |
| POST | /v1/auth/password/forgot, /password/check, /password/reset | Reset token flow |
| POST | /v1/auth/logout | Clears session cookie |
| GET | /v1/auth/google/start?next= | Google OAuth (state + PKCE server-side), redirects back to `/auth/google/callback` |

## Organizations, team, settings, billing
| Method | Path |
|---|---|
| POST, GET | /v1/orgs |
| GET | /v1/orgs/:org |
| PATCH | /v1/orgs/:org/profile, /v1/orgs/:org/settings |
| GET, POST | /v1/orgs/:org/members |
| PATCH, DELETE | /v1/orgs/:org/members/:id |
| POST | /v1/orgs/:org/billing/checkout (creates Razorpay order), /billing/confirm (verifies signature server-side), /billing/free |

## Workspace (dashboard and modules)
| Method | Path | Notes |
|---|---|---|
| GET | /v1/orgs/:org/overview?range=7d\|30d\|90d | Totals, previous period, daily series, recent campaigns, provider status, domain health, usage |
| GET | /v1/orgs/:org/notifications | |
| POST | /v1/orgs/:org/notifications/read | `{ids}` |
| GET | /v1/orgs/:org/search?q= | Org-scoped search over campaigns, domains, senders |
| POST | /v1/orgs/:org/support/tickets | `{topic, subject, message}` |

## Integrations Centre
Types: `lib/api/types.ts` (Integrations Centre section). Every route checks org membership; write routes need the `manage` permission (owner/admin).
Responses never contain access or refresh tokens, authorization codes, PKCE verifiers or client secrets.

| Method | Path | Notes |
|---|---|---|
| GET | /v1/orgs/:org/integrations | `IntegrationsOverview`: SES summary, mailbox connections, pending attempts, mailbox limit (`null` until decided), enabled Zoho data centres |
| GET | /v1/orgs/:org/integrations/ses | `SesStatus`: infrastructure, GetAccount (sending enabled, enforcement, production access), SES limits, org daily limit, identities, configuration set, event pipeline, suppression. Never returns usage of the shared SES account |
| POST | /v1/orgs/:org/integrations/ses/check | Re-reads the above and records a check |
| POST | /v1/orgs/:org/integrations/:provider/authorizations | `{dataCenter?, accountType?, connectionId?}` → `{authorizationId, authorizationUrl, expiresAt}`. API creates `state` + PKCE, stores them with org, user and return path |
| GET | /v1/orgs/:org/integrations/authorizations/:id | `AuthorizationAttempt`, polled by the callback page |
| POST | /v1/orgs/:org/integrations/authorizations/:id/zoho-identity | `{accountId, address}` when Zoho returns several send-as addresses |
| DELETE | /v1/orgs/:org/integrations/authorizations/:id | Cancel |
| POST | /v1/orgs/:org/integrations/connections/:id/check | Refreshes the token with the provider, sends nothing, returns `MailboxConnection` |
| DELETE | /v1/orgs/:org/integrations/connections/:id | Revokes at the provider where supported (Google `oauth2/revoke`, Zoho token revoke), deletes stored tokens, pauses senders using it |

### OAuth flow (Gmail, Microsoft, Zoho)
1. Browser calls `POST …/authorizations`; the UI only opens the returned URL if its host is `accounts.google.com`, `login.microsoftonline.com` or a Zoho `accounts.zoho.*` host.
2. Provider redirects to the **API** redirect URI (`/v1/oauth/:provider/callback`). The API validates `state`, exchanges the code with the PKCE verifier, encrypts tokens at rest, and identifies the account.
3. The API redirects the browser to `/app/:orgSlug/integrations/:provider/callback?authorization=:id` (never with codes or tokens in the URL). The page polls the attempt until `succeeded`, `failed` or `needs_selection`.
4. A connection is shown as connected only when the API returns it with `status: "connected"`.

Scopes requested:
- **Gmail**: `https://www.googleapis.com/auth/gmail.send`, `openid`, `email` (identity only: `gmail.send` can't read the address). `access_type=offline`, `prompt=consent` on reconnect, `login_hint` for the expected account. Granular consent: if `gmail.send` is unticked → `scope_not_granted`.
- **Microsoft** (`/common` or `/organizations`/`/consumers` by account type): delegated `Mail.Send`, `User.Read` (mailbox address and account id), `offline_access`. `AADSTS65001/90094` → `admin_consent_required`.
- **Zoho** (per data centre `accounts.zoho.{com,eu,in,com.au,jp,ca,sa,com.cn}`): `ZohoMail.messages.CREATE`, `ZohoMail.accounts.READ`, `access_type=offline`. Use the `location`/`accounts-server` returned on callback for the token exchange; then `GET /api/accounts` for the account ID and send-as addresses.

Error codes the UI explains with recovery steps: `access_denied`, `scope_not_granted`, `admin_consent_required`, `admin_policy`, `account_mismatch`, `unsupported_account`, `state_invalid`, `zoho_account_lookup_failed`, `zoho_no_sending_identity`, `limit_reached`, `provider_error`, `server`.

## Domains, senders, contacts
Types: `lib/api/types.ts` (Domains, Sender identities, Contacts, Lists and segments, Contact import).
Roles: domain writes need owner/admin; sender, contact, list, segment and import writes need owner/admin/editor; viewers read only.

### Domains (Amazon SES identities)
| Method | Path | Notes |
|---|---|---|
| GET | /v1/orgs/:org/domains | `Domain[]` with records, health and auto-check schedule |
| POST | /v1/orgs/:org/domains | `{domain, mailFromSubdomain}`. `CreateEmailIdentity` (Easy DKIM 2048) in ap-south-1, `PutEmailIdentityMailFromAttributes` when a MAIL FROM subdomain is given. Rejects consumer mailbox domains and duplicates |
| GET | /v1/orgs/:org/domains/:id | |
| POST | /v1/orgs/:org/domains/:id/verify | DNS lookup of every record (stores `found` values) plus `GetEmailIdentity`; records a manual check. For a FAILED identity, restarts DKIM verification |
| GET | /v1/orgs/:org/domains/:id/checks | `DomainCheckRun[]`, newest first |
| GET | /v1/orgs/:org/domains/:id/removal-impact | Senders and scheduled campaigns using the domain |
| DELETE | /v1/orgs/:org/domains/:id | `DeleteEmailIdentity` |

`status` is `verified` only when SES reports the identity verified. Background job: re-check pending domains on a schedule until SES's 72-hour DKIM window ends, and verified domains daily (alert if a record disappears).

### Sender identities
| Method | Path | Notes |
|---|---|---|
| GET, POST | /v1/orgs/:org/senders | POST `{fromName, fromEmail, replyTo, source}`. Domain source: domain must be verified, address must be on it. Mailbox source: connection must be connected, `fromEmail` must equal its sending identity |
| PATCH, DELETE | /v1/orgs/:org/senders/:id | Source can't change. DELETE refuses while scheduled campaigns use the sender |

`status` is computed on read from the domain's SES status or the connection's status.

### Contacts
| Method | Path | Notes |
|---|---|---|
| GET | /v1/orgs/:org/contacts/summary | Totals, marketable count, list/segment counts, custom field definitions |
| GET | /v1/orgs/:org/contacts?q&status&consent&listId&segmentId&sort&dir&page&pageSize | Server-side search, filters, sort and pagination (pageSize ≤ 100) |
| POST | /v1/orgs/:org/contacts | `{...ContactInput, consent}`. Email unique per org (case-insensitive). If the address is on the org's suppression list, it is created suppressed |
| GET, PATCH, DELETE | /v1/orgs/:org/contacts/:id | GET returns `ContactProfile` (consent history, activity, campaign history). DELETE keeps the address on the suppression list if suppressed |
| POST | /v1/orgs/:org/contacts/:id/consent | Appends a `ConsentRecord`. Refuses `granted` after an unsubscribe or complaint |
| POST, DELETE | /v1/orgs/:org/contacts/:id/suppression | Manual suppression; DELETE only lifts `manual` suppressions |
| POST | /v1/orgs/:org/contacts/bulk | `{selection: {ids} \| {filter}, action, listId?}` → `{affected, skipped}` |

Amazon SES hard-bounce and complaint events, and Mailer's own unsubscribe link and one-click unsubscribe, suppress addresses automatically. Gmail, Microsoft and Zoho report no bounces or complaints to Mailer (send-only access), so mailbox sends can't trigger automatic suppression. Consent and suppression never depend on how mail is sent.

### Lists and segments
| Method | Path | Notes |
|---|---|---|
| GET, POST | /v1/orgs/:org/lists | Names unique per org |
| GET, PATCH, DELETE | /v1/orgs/:org/lists/:id | DELETE keeps the contacts; refuses while a segment references the list |
| GET, POST | /v1/orgs/:org/segments | `{name, description, definition}` |
| GET, PATCH, DELETE | /v1/orgs/:org/segments/:id | `contactCount` evaluated on read |
| POST | /v1/orgs/:org/segments/preview | `{definition}` → `{count, sample}`; incomplete conditions ignored |

Segment rules: fields and operators are in `lib/audience.ts` (`segmentFields`, `opsFor`); `matchDefinition` is the reference evaluator the API's SQL must match.

### Contact import
| Method | Path | Notes |
|---|---|---|
| POST | /v1/orgs/:org/imports | Multipart `file` (.csv or .xlsx, first sheet). Returns `ImportDraft` (first 21 rows, row count, header guess). API sets the size and row limits |
| POST | /v1/orgs/:org/imports/:id/validate | `ImportConfig` → `ImportValidation` |
| POST | /v1/orgs/:org/imports/:id/start | Queues the background job → `ImportJob` |
| GET | /v1/orgs/:org/imports, /imports/:id | Jobs with progress and results |
| GET | /v1/orgs/:org/imports/:id/errors.csv | Skipped rows with reasons |

Import rules: one email column required; duplicates in the file keep the first row; suppressed contacts and contacts who withdrew consent are never changed; consent `granted` records an `import_attestation` with the source, date and the user who confirmed it.

## Templates, editor and campaigns
Types: `lib/api/types.ts` (Templates and assets, Campaigns). Writes need owner/admin/editor. Content rules shared with the UI: `lib/email.ts` (merge tags, footer, static checks).

### Templates and assets
| Method | Path | Notes |
|---|---|---|
| GET | /v1/orgs/:org/templates?q&category | Mailer starter templates (read-only) and the org's |
| POST | /v1/orgs/:org/templates | `TemplateInput` |
| GET, PATCH, DELETE | /v1/orgs/:org/templates/:id | PATCH is autosave: `{...TemplateInput, revision}`; `409 conflict` if the revision isn't current. Starters refuse PATCH/DELETE |
| POST | /v1/orgs/:org/templates/:id/duplicate | |
| POST | /v1/orgs/:org/templates/import | Multipart `.html` or `.zip`. Extracts index.html (or the first .html), uploads referenced images to the asset host and rewrites `src`; returns `HtmlImport` with warnings |
| GET, POST | /v1/orgs/:org/assets | POST multipart image (PNG, JPG, GIF, WebP; SVG rejected because major mail clients don't render it, and it can carry script). The API sets the size limit, checks the file's magic bytes rather than its name, strips metadata, and serves it from a separate cookieless asset domain → public HTTPS URL |
| DELETE | /v1/orgs/:org/assets/:id | |

Saving never sanitizes or changes the authored HTML. At send time the API must, in order: render merge tags (HTML-escaped values, `default:` fallbacks), sanitize (remove script, iframe, object, embed, form controls, `on*` attributes, `javascript:` URLs, meta refresh, base), inline `<style>` CSS, host any `data:` images, rewrite links for click tracking, add Mailer's footer when there is no `{{unsubscribe_url}}`, and add `List-Unsubscribe` + `List-Unsubscribe-Post` headers. The browser preview runs in a sandboxed iframe and is not a safety check.

Merge tags: `{{key}}` or `{{key | default: "fallback"}}`. Keys: first_name, last_name, email, phone, any custom field key, company_name, company_address, unsubscribe_url, current_year. Unknown keys fail preflight.

### Campaigns
| Method | Path | Notes |
|---|---|---|
| GET | /v1/orgs/:org/campaigns?q&state&provider&type&sort&dir&page&pageSize | `CampaignPage` with per-state counts |
| POST | /v1/orgs/:org/campaigns | `{name, type}` → draft |
| GET, PATCH, DELETE | /v1/orgs/:org/campaigns/:id | PATCH is draft autosave `{...CampaignPatch, revision}` (`409 conflict` on a stale revision; refused unless draft). DELETE only draft/cancelled/failed |
| POST | /v1/orgs/:org/campaigns/:id/duplicate | New draft with content, audience, provider and sender |
| POST | /v1/orgs/:org/campaigns/recipients | `{listIds, segmentIds}` → `RecipientEstimate` (unique contacts; eligible = active + consent granted) |
| GET | /v1/orgs/:org/campaigns/:id/sending-options | `SendingOption[]` for SES, Gmail, Microsoft, Zoho |
| POST | /v1/orgs/:org/campaigns/:id/preflight | `PreflightReport`. Also fetches every link (HEAD/GET, redirects followed) and reports unreachable ones |
| GET | /v1/orgs/:org/test-recipients | Team members plus addresses verified for tests |
| POST, GET | /v1/orgs/:org/campaigns/:id/tests, /tests/:testId | Sends `[TEST]` copies through the campaign's own provider and sender, only to test recipients; result shows only after the provider responds (message id or error). Doesn't count against the plan |
| POST | /v1/orgs/:org/campaigns/:id/launch | `LaunchInput`. Re-runs preflight and refuses on any failure, on a stale `revision`, or without `consentConfirmed`. `schedule.sendAt` ≥ 5 minutes ahead, ≤ 1 year |
| POST | /v1/orgs/:org/campaigns/:id/unschedule, /pause, /resume, /cancel | Resume refuses if the provider or sender can't send (no re-routing) |

### Provider rules (enforced by the API, explained by the UI)
- The campaign's `provider` is chosen by the user and never changed by Mailer. If it becomes ineligible, launch and resume fail with the reason; the UI may offer an alternative but only the user can switch.
- `broadcast` campaigns: Amazon SES only, from a sender on a verified domain. Mailbox providers are refused: Microsoft states Exchange Online doesn't support bulk email; Zoho's usage policy doesn't permit bulk email from a mailbox; Gmail's limits are for person-to-person email.
- `outreach` campaigns: SES or a connected mailbox whose connection is `connected` and whose sender identity is ready, and only if eligible recipients fit the account's remaining daily capacity.
- Capacity per account comes from the provider where published: Google Workspace 2,000 messages/day/user (rolling 24 h); Exchange Online 10,000 recipients/day/mailbox (tenant external-recipient limits may be lower). Personal Gmail, Outlook.com and Zoho set limits dynamically: `dailyLimit: null`; the API must stop and pause on the provider's limit error rather than retry through another provider.
- SES: the org's daily limit from account review and the plan's monthly allowance; no sending from unverified identities, and none while the org is restricted.
- Every campaign sends only to active contacts with recorded marketing consent, whatever the provider.

## Analytics, tracking and deliverability
Types: `lib/api/types.ts` (Analytics, Provider analytics, Deliverability Centre, Suppression list, Reputation alerts). Wording shared with the UI: `lib/analytics.ts`.

### Metric model
- Every figure is computed by the API from stored events. The browser never derives rates, statuses or scores.
- Outcomes: `submitted = failed + accepted`; `accepted = delivered + bounced + deferred + awaiting + notReported`. Acceptance is never reported as delivery.
- Each `MetricValue` carries `availability` (`complete`, `partial`, `unavailable`, `tracking_off`), its `basis` (rate denominator) and `notCovered`. `value: null` means no source exists; the UI shows "Not reported".
- What each route can report (`ProviderCapabilities`, returned with every report):

| Event | Amazon SES | Gmail / Microsoft / Zoho |
|---|---|---|
| Accepted, failed | SES API, Send and Reject events | API response (Graph returns 202 Accepted: queued, not processed) |
| Delivered, delayed, bounced | Delivery, DeliveryDelay, Bounce events | Not reported (NDRs land in the mailbox; Mailer has send-only access) |
| Complaints | Complaint events (feedback-loop providers; not Gmail) | Not reported |
| Opens, clicks, unsubscribes | Mailer tracking pixel, redirects, unsubscribe endpoint | Same |

SES must publish Send, Reject, Delivery, Bounce, Complaint and DeliveryDelay to Mailer's event pipeline (configuration set → SNS → SQS). Mailer measures opens and clicks itself rather than through SES Open/Click events, so mailbox routes are measured the same way.

### Endpoints
| Method | Path | Notes |
|---|---|---|
| GET | /v1/orgs/:org/analytics?from&to&provider&campaignId&source | `AnalyticsOverview`: metrics, previous period, delivery breakdown, daily series, by provider, by campaign, capabilities, tracking. Dates in the org timezone, max 366 days |
| GET | /v1/orgs/:org/analytics/export?…&format=csv\|pdf | Daily figures. PDF is rendered server-side |
| GET | /v1/orgs/:org/campaigns/:id/report | `CampaignReport`; `422 validation` when the campaign hasn't sent |
| GET | /v1/orgs/:org/campaigns/:id/report/recipients?q&status&activity&page&pageSize | `RecipientPage` |
| GET | /v1/orgs/:org/campaigns/:id/report/recipients/:email/events | Per-recipient event timeline |
| GET | /v1/orgs/:org/campaigns/:id/report/export?section&format | Sections: summary, links, recipients, bounces, complaints, unsubscribes. PDF for summary only |
| GET | /v1/orgs/:org/events?from&to&type&provider&campaignId&q&page&pageSize | Message events within the retention window (`retentionDays`) |
| GET, PATCH | /v1/orgs/:org/tracking | Open/click tracking (owner/admin). Applies to messages sent after the change |
| GET | /v1/orgs/:org/analytics/providers/:provider?from&to | `SesAnalytics` (account quota and enforcement status from GetAccount, outcomes, bounce types, per-domain indicators, VDM insights where enabled) or `GmailAnalytics` / `MicrosoftAnalytics` / `ZohoAnalytics` (per-account activity and API errors) |
| POST | /v1/orgs/:org/postmaster/authorizations | Starts Google OAuth for read-only Postmaster Tools access (owner/admin); returns `authorizationUrl` |
| GET | /v1/orgs/:org/deliverability | `DeliverabilityOverview`: rate trends with statuses, thresholds, domain and provider health, suppression totals, warnings, recommendations, alert counts, restriction |
| GET, POST | /v1/orgs/:org/suppressions | List with filters and per-reason counts; POST `{emails, note}` adds manual suppressions (max 1,000, existing skipped) |
| GET | /v1/orgs/:org/suppressions/:id | Entry with full history |
| POST | /v1/orgs/:org/suppressions/:id/reviews | `{note}`; the address stays suppressed |
| POST | /v1/orgs/:org/suppressions/:id/lift | `{reason}`; only `liftable` (team-added) entries. Lifting never records consent |
| GET | /v1/orgs/:org/suppressions/export.csv | |
| GET | /v1/orgs/:org/alerts?status&kind | `AlertList`. `status=active` = open + acknowledged |
| POST | /v1/orgs/:org/alerts/:id/acknowledge | `{note?}`; only open alerts. Resolution is the API's decision |

### Rules the API owns
- Suppression is per organization and per address, independent of provider and contact record. Every send (campaign or API, any provider) skips suppressed addresses. A contact created or imported with a suppressed address starts suppressed; lifting a team-added entry also lifts the matching contact.
- Sources: `ses_bounce` (Permanent bounces only), `ses_complaint`, `unsubscribe_link`, `one_click_unsubscribe` (RFC 8058 List-Unsubscribe-Post), `import`, `manual`, `api`. Only `manual`/`api` entries are liftable.
- Thresholds (`Thresholds`), rate statuses (`RateReading.status`), warnings, recommendations and alerts are computed by the API from Mailer's sending policy. The demo's values (bounce 2%/5%, complaint 0.05%/0.1% over 7 days of SES sends) are placeholders until the policy is set. Rates below a minimum volume return `insufficient_data`.
- Alert kinds: bounce_rate, complaint_rate, provider_errors, domain_auth, account_restriction, unusual_activity. Each carries the measurement, the level applied, window and source where one exists, plus history.
- No reputation score and no inbox-placement figure is produced. Google retired Postmaster Tools domain and IP reputation; Postmaster v2 supplies compliance status, spam rate, authentication, encryption and delivery errors for verified domains with enough Gmail volume. Microsoft SNDS/JMRP are per IP and apply only to IPs the customer controls (not shared SES IPs or mailbox-provider servers).
- Temporary provider errors (connection `error`) are retried on the same provider; revoked or expired grants pause sending from that account. Neither moves mail to another provider.

## Sending management and provider routing
Types: `lib/api/types.ts` (Sending management). Wording: `lib/sending.ts`. The UI reads only these normalized shapes; it has no provider-specific logic.

### Provider adapters (backend)
One `ProviderAdapter` interface, four implementations: Amazon SES (SESv2 `SendEmail`), Gmail (`users.messages.send`), Microsoft Graph (`/users/{id}/sendMail`), Zoho Mail (`/accounts/{id}/messages`). Each adapter:
- takes one `OutboundMessage` (Mailer message id, tenant id, idempotency key, sender identity, recipient, rendered MIME) and returns `{ outcome: "accepted", providerMessageId | null, at }` or `{ outcome: "error", httpStatus, providerCode, providerMessage, retryAfterSeconds | null }`;
- maps its errors to `FailureCategory` (temporary, permanent, rate_limited, auth_failure, invalid_sender, recipient_rejected, provider_unavailable) and a `RequiredAction`, from its own error table (`ProviderSendingRules.errors`);
- owns its retry policy. Never shared between providers:
  - SES: no Retry-After. "Maximum sending rate exceeded" → slow to the account's `MaxSendRate`, exponential backoff capped at 10 minutes (AWS guidance). "Daily message quota exceeded" → wait for the 24-hour window.
  - Gmail: use the retry time returned with 429 mail-sending limit errors; otherwise truncated exponential backoff. Daily limit errors can persist for hours: wait for the rolling window.
  - Microsoft Graph: wait exactly `Retry-After` seconds on 429/503; exponential backoff when absent. `sendMail` returns 202 with no message id: store `providerMessageId: null` and Mailer's own Message-ID.
  - Zoho Mail: no documented retry interval. Exponential backoff from 1 minute, max 30 minutes; honour Retry-After if present. Errors mapped by HTTP status.
- never sends through another provider. A campaign's provider and sender are fixed at launch; if they can't send, messages wait (`retry_scheduled`, `held`) or fail.

Idempotency: each message has a stable key (`campaignId:contactId`, or the API request's key). Workers claim messages with a lease; an accepted message is never re-submitted. Retries reuse the same message id and key. SES and Graph requests carry Mailer's Message-ID header so a duplicate can be traced.

Demo retry limits (8 SES, 5 Gmail, 6 Microsoft, 5 Zoho attempts within 24 hours) are placeholders labelled as such.

### Lifecycle
Campaign: `draft → scheduled → queued → sending → sent | partially_sent`; `paused`, `cancelled`, `failed` branch off. `partially_sent` = finished with some messages never accepted.
Message (`MessageStatus`): `queued`, `sending`, `retry_scheduled`, `held` (campaign paused), `accepted`, `failed`, `cancelled`, `not_sent`. The pipeline ends at `accepted`; delivery, bounces and complaints are analytics events and only some providers report them.

### Endpoints
| Method | Path | Notes |
|---|---|---|
| GET | /v1/orgs/:org/sending | `SendingOverview`: per-account health (throttled, quota reached, needs reauth, disconnected, provider errors, restricted), next attempt time and its basis, queued/retrying counts; campaigns in progress or needing attention; last-24h counts and failure categories |
| GET | /v1/orgs/:org/campaigns/:id/sending | `CampaignSending`: provider, route, sender identity, account and its status, recipients, counts by message status, capacity, estimated plan usage, `running`, `stateDetail`, headline `issue`, failure breakdown, `retriableFailed`, retry operations |
| GET | /v1/orgs/:org/messages?from&to&provider&campaignId&source&senderEmail&status&category&q&page&pageSize | `MessagePage`, newest first, with per-status counts. 30-day retention |
| GET | /v1/orgs/:org/messages/:id | `OutboundMessageDetail` with every attempt (HTTP status, provider code, Retry-After seconds) |
| GET | /v1/orgs/:org/messages/export.csv?… | Same filters |
| POST | /v1/orgs/:org/campaigns/:id/retries | `{ idempotencyKey }` → `SendingOperation`. Re-queues failed messages whose retries ran out on temporary errors, on the same provider and sender. Same key → same operation (never a second retry); a different key while one is pending → `409 conflict`. Refused if the account can't send |
| POST | /v1/orgs/:org/campaigns/:id/resume | Now takes `{ idempotencyKey }`; a repeat returns the campaign unchanged |
| GET | /v1/orgs/:org/sending/rules | `ProviderSendingRules[]`: route info, limits with sources, retry policy, error map, notes |

Sending options (`SendingOption`) now include `route: RouteInfo` (domain or mailbox, account noun, shared or per-account capacity, allowed campaign types, provider limit note) so the wizard never branches on provider names.

Authorization: provider message ids are returned to Owners and Admins only; for Editors and Viewers `providerMessageId` is null with `providerMessageIdHidden: true`. Retry and resume need Owner, Admin or Editor.

The UI shows figures as of `updatedAt`/`dataThrough` with a manual Refresh. It never animates progress the backend hasn't reported, and shows `accepted` only for messages the provider acknowledged.

## Account management

### Billing (Razorpay)
- `GET /orgs/:org/billing/catalog` returns `PlanCatalog` from billing configuration: prices in paise (null = not offered for that interval), limits (null = custom), credit packs, `pricesFinal`, tax note. The UI never hard-codes a price; the marketing pricing page reads the same config.
- `GET /billing/subscription`, `GET /billing/usage` (`UsageSummary`: plan meters, credits, `quotaState`, Mailer's org daily limit and **one row per sending route** with that provider's own limit — never summed).
- `POST /billing/preview-change {plan, interval}` → amount due (prorated, incl. GST), effective date, blockers (usage above the new plan's limits, contact-sales plans, unpriced intervals). `POST /billing/change {plan, interval, idempotencyKey}` → `checkout` (Razorpay order) for upgrades, `scheduled` for downgrades at period end.
- `POST /billing/confirm {orderId, paymentId, signature}`: the API verifies the Razorpay signature server-side; the plan changes only then. `payment_failed` and `payment_pending` (UPI/netbanking) are distinct error codes. Razorpay webhooks (`payment.captured`, `payment.failed`, `subscription.*`, `refund.*`) are the source of truth and reconcile pending payments.
- `POST /billing/cancel {reason}` (cancel at period end), `POST /billing/keep`, `POST /billing/credits {packId, idempotencyKey}`.
- Payment methods are Razorpay tokens; Mailer stores a label only. `POST /billing/payment-methods` returns a Razorpay setup session.
- `GET /billing/invoices`, `GET /billing/invoices/:id/pdf` (GST invoice with the org's GSTIN, numbered per financial year), `GET /billing/payments`.
- Owner-only for every write; Admins can read.

### Team and roles
`GET /orgs/:org/members`, `GET /members/:id`, `POST /invitations`, `POST /invitations/:id/resend`, `DELETE /invitations/:id`, `PATCH /members/:id {role}`, `DELETE /members/:id`, `GET /permissions` (matrix). **The API enforces the role on every request, per organization.** Rules: only Owners create, change or remove Owners; the last Owner can't be removed or demoted; members can't change their own role; pending invitations count toward the plan's team limit; invitation links expire after 7 days.

### Personal account (`/me`)
Profile and language; email change with a 6-digit code to the new address; password change (ends other sessions); email-code 2FA (password confirmation); TOTP setup runs on the API (`/me/2fa/totp/start` returns an otpauth URL, secret and recovery codes never stored in the browser); sessions list/revoke (masked IP, approximate location); notification preferences per category (payment failures and security notices locked on); `GET /me/deletion-check`, `POST /me/delete {password, confirm}` with a grace period. Session cookies are HttpOnly.

### Data and privacy
`GET/PUT /orgs/:org/privacy` (double opt-in, IP anonymization, event retention 30/90/365 days; consent is always required and not a setting), `POST /privacy/dpa`, `GET/POST /exports` (background job, ZIP of CSVs, idempotent, signed download link valid 7 days, one pending at a time), `GET /deletion-check`, `POST /delete {confirmName, password}`. Org deletion is Owner-only, blocked while a subscription is active or campaigns are live, and runs after a grace period as a background job that also revokes mailbox tokens and deletes SES identities.

### Notifications and support
`GET /orgs/:org/notifications?category&unreadOnly&page`, `POST /notifications/read`, `POST /notifications/read-all`. Categories: quota, payment, campaign, provider, domain, deliverability, account_review, team. `GET/POST /support/tickets`, `GET /support/tickets/:id`, `POST /support/tickets/:id/reply`, `POST /support/tickets/:id/close`.

## Recipient pages, unsubscribe and compliance

Pages for people who received a customer's email: `/u/{token}/` (unsubscribe), `/u/{token}/preferences/` (preference centre), `/u/{token}/one-click/` (RFC 8058). No Mailer account, no customer providers, no cookies, no analytics. `noindex`, `Referrer-Policy: no-referrer`, `no-store`, `X-Frame-Options: DENY`. Code: `components/recipient/*`, `lib/recipient/*`, `app/(recipient)/*`.

### Tokens
Opaque, signed by the API (HMAC or similar), per recipient × organization (and message, for context). No readable personal data. The API returns `token_invalid` (bad signature or unknown) or `token_expired` (genuine but past validity: choose a long validity, since links in old emails must keep working, and inbox one-click must work for at least the period mailbox providers require). Pages only ever see a **masked** address.

### Public endpoints (no credentials, `credentials: "omit"`, rate-limited by token and IP)
- `GET /v1/public/recipients/{token}` → sender name, website, postal address, masked email, originating message, marketing status, `canResubscribe`, preference centre (only lists the organization chose to offer **and** the recipient is on or left themselves).
- `POST .../unsubscribe` `{scope: "all" | "lists", listIds?, feedback?, idempotencyKey}`.
  - `all`: withdraw marketing consent (consent record, method `unsubscribe`) and suppress the contact for the organization with reason `unsubscribed` (non-liftable by the customer).
  - `lists`: remove from those lists and remember the opt-out, so imports can't silently re-add them.
  - Feedback `never_signed_up` is a consent dispute and feeds the admin abuse signals.
- `PUT .../preferences` `{marketing, listIds, idempotencyKey}`: the same rules. Turning marketing back on is allowed only for the recipient themselves, from their own link, and never after a complaint.
- `POST .../resubscribe`, `POST .../renew` (emails a fresh link to the original address only; nothing is sent elsewhere).
- `POST .../one-click`: called by the Next route handler.

### One-click (RFC 8058)
Headers on every campaign message, both covered by the DKIM signature:
```
List-Unsubscribe: <https://{app-host}/u/{token}/one-click/>, <mailto:unsubscribe+{token}@{unsub-domain}>
List-Unsubscribe-Post: List-Unsubscribe=One-Click
```
`app/(recipient)/u/[token]/one-click/route.ts`:
- **POST**: needs `application/x-www-form-urlencoded` or `multipart/form-data` (otherwise 415) with `List-Unsubscribe=One-Click` (otherwise 400). It forwards to the API and answers 200 (idempotent), 404 for an unknown or expired token, 503 to retry.
- **GET** never unsubscribes (link scanners): 303 to the confirmation page.
- Use the trailing-slash URL. The site redirects slashless paths, and a one-click POST mustn't depend on a redirect.
- The `mailto:` address needs an inbound handler that validates the token the same way.

Header support by route:
- **Amazon SES** (raw message) and **Gmail API** (raw RFC 822): yes.
- **Microsoft Graph**: its JSON `internetMessageHeaders` only accepts `x-` headers, so the backend must send campaign mail as a MIME message to include these headers.
- **Zoho Mail API**: custom header support isn't confirmed. Preflight warns and the footer link is still present.

### Footer
`footerHtml()` in `lib/email.ts`: sender name, postal address, unsubscribe link, and the preference centre link when `settings.preferenceCentre.enabled`. Mailer appends it unless the email has both `{{unsubscribe_url}}` and `{{company_address}}`. A campaign can't launch without the organization's postal address. `{{unsubscribe_url}}` and `{{preferences_url}}` are per-recipient signed links. Organizations choose which lists appear (`settings.preferenceCentre.listIds`, at least one when enabled).

### Marketing vs transactional (enforced by the API)
- **Campaigns (broadcast and outreach) are always marketing**, on every route. The send pipeline checks the following per recipient **after a campaign is launched and before route selection**, so connecting or switching to Gmail, Microsoft or Zoho can never bypass it:
  - the Mailer global suppression;
  - the organization's suppression (bounces, complaints, unsubscribes);
  - marketing consent (`granted` only);
  - the recipient's list opt-outs.

  Then footer and headers are added.
- **Transactional** messages are sent through the API with `category: "transactional"`:
  - no marketing consent is needed, and a marketing unsubscribe doesn't stop them;
  - hard bounces, complaints and the Mailer global suppression still block them;
  - no promotional content (acceptable use policy; trust and safety may audit and reclassify);
  - no `List-Unsubscribe` is required.

## Internal admin and operations console

A separate surface for Mailer staff. UI under `/admin` (`components/admin/*`, `lib/admin/*`); never linked from the customer app.

### Separation and security (all enforced server-side)
- **Separate admin API** at `NEXT_PUBLIC_ADMIN_API_URL`, reachable only from Mailer's network or VPN. Its own HttpOnly session cookie and `mailer_admin_csrf` token; customer sessions are never accepted, and admin sessions never reach the customer API.
- **Separate host**: with `ADMIN_HOST` set, `proxy.ts` serves `/admin` only on that host (404 elsewhere) and redirects everything else on it to `/admin`. `/admin` responses carry `no-store`, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `Referrer-Policy: no-referrer`, `noindex`.
- **MFA at every sign-in** (TOTP or WebAuthn). `POST /session` returns a challenge; `POST /session/mfa` creates the session. Five wrong codes end the challenge.
- **Step-up**: permissions marked step-up (`review.decide`, `orgs.restrict`, `orgs.status`, `suppressions.manage`, `suppressions.release_protected`, `billing.adjust`, `billing.refund`, `admins.manage`) return `step_up_required` unless the session has a fresh code (`POST /session/step-up`, valid 5 minutes). Sign-in alone doesn't count.
- **Sessions**: 8-hour maximum, 30-minute idle timeout (both enforced by the API; the console mirrors them), super admins can revoke any session.
- **RBAC** — roles `super_admin`, `operations`, `trust_safety`, `billing`, `support`; matrix from `GET /roles`. Every request checks the permission; refusals return `forbidden` **and are written to the audit log** as `access.denied`. The console hides controls only for convenience.
- **No secrets**: connection records expose provider, account, status, permission names and last error. OAuth access/refresh tokens, API keys and provider secrets are never returned by any admin endpoint.
- **PII masking**: owner and suppressed addresses are masked; `.../reveal` returns one value, needs `pii.reveal` and a reason, and is audited.

### Every state change
Body includes `reason` (≥ 10 characters) and `idempotencyKey` (also sent as `Idempotency-Key`). The API writes an audit record — admin, role, action, organization, timestamp, reason, operation details, result, masked IP, session id — in the same transaction as the change. Audit entries are append-only (no update or delete endpoint).

### Endpoints
- `GET /overview` — org counts by status, plan and subscription distribution, 30-day volume per provider, provider errors, platform bounce/complaint series, abuse policy, review queue, open incidents, failed jobs.
- Organizations: `GET /orgs?q&status&plan&review&risk&provider&sort&page`, `GET /orgs/:id` (business info + automated KYC check results, owner, billing, usage with **one row per sending route**, connections, SES domain status, restrictions, notes, review decision), `GET /orgs/:id/history`, `POST /orgs/:id/status`, `POST /orgs/:id/restrictions` (`pause_all`, `daily_cap`, `block_provider`, `block_marketing`, optional expiry), `POST /orgs/:id/restrictions/:rid/remove`, `POST /orgs/:id/notes` (internal only), `POST /orgs/:id/review` (`approved` needs `dailyLimit`; `needs_info` needs `messageToCustomer`; `rejected` suspends), `POST /orgs/:id/owner/reveal`.
- Restrictions and account status are enforced by the sending pipeline **before route selection**, so changing provider never avoids them.
- Providers: `GET /providers` — per-provider health (state + source: AWS Health/SES account status, provider status pages, Mailer's observed results), OAuth refresh series, error codes, throttled accounts with Retry-After, incidents, queue depths/DLQ, failed jobs. `POST /jobs/:id/retry` (same idempotency key, honours Retry-After) and `/discard`.
- Abuse: `GET /abuse/signals?kind&status&severity`, `POST .../acknowledge`, `POST .../dismiss`. Pausing/capping uses the restriction endpoint. Thresholds come from the policy object; the demo's are placeholders.
- Global suppression: `GET /suppressions` (exact address or @domain search only), `POST /suppressions/check`, `POST /suppressions`, `POST /suppressions/:id/release-request`, `POST /suppressions/:id/release` (**two-person rule**: approver ≠ requester; complaint, spam-trap and legal reasons need `super_admin`), `POST /suppressions/:id/reveal`. Suppression is checked on the normalized address after a message is accepted and before routing, identically for SES and every mailbox provider; new bounces/complaints from any provider re-suppress.
- Billing: `GET /billing`, `POST /billing/payments/:id/refunds` (Razorpay refund, `pending` until the `refund.processed` webhook), `POST /billing/invoices/:id/credit-notes` (GST credit note), `POST /billing/orgs/:id/email-credits`.
- Audit: `GET /audit?q&adminId&action&orgId&result&from&to&page`, `GET /audit/export` (CSV), `GET /admins`.
- Auth: `GET/POST/DELETE /session`, `POST /session/mfa`, `POST /session/step-up`, `GET /sessions`, `POST /sessions/:id/revoke`, `GET /roles`.

### Demo transport
`lib/admin/demo.ts` — seeded, in-memory, labelled "Demo data". Staff accounts per role (password `Admin#Pass2026`, code `123456`). It applies the same permission, step-up, reason, idempotency, two-person and audit rules; session state is memory-only. It doesn't share state with the customer demo store.

## Provider facts the backend must enforce (checked against provider docs, Dec 2026)
These are the provider rules the UI already states; the API is what enforces them.
- **Amazon SES**: a domain is usable only when `GetEmailIdentity` reports `VerifiedForSendingStatus: true` (Easy DKIM: three CNAMEs; DNS can take up to 72 hours). Account quota (`Max24HourSend`, `MaxSendRate`), sandbox/production access and enforcement status come from `GetAccount`. SES reviews an account at a 5% bounce or 0.1% complaint rate and may pause it at 10% / 0.5%; Mailer's own warning and auto-pause levels must sit below those (open decision above). Sending in a region with a configuration set whose event destination feeds the event pipeline.
- **Gmail**: `gmail.send` is a sensitive scope, so the Google Cloud app needs OAuth verification before external users can connect; while the app is in Testing, refresh tokens expire after 7 days. Google Workspace allows 2,000 messages a day per user (500 on a trial) on a rolling 24 hours; each `messages.send` costs 100 quota units against 15,000 units per user per minute (about 150 sends a minute). Refresh tokens are revoked on password change and after 6 months unused; `invalid_grant` → `needs_reauth`.
- **Microsoft**: Exchange Online allows 10,000 recipients a day and 30 messages a minute per mailbox; tenants may set a lower external recipient limit (TERRL). Graph returns 429 with `Retry-After` (limits: 10,000 requests per 10 minutes and 4 concurrent requests per app per mailbox) and the sender must honour it. Refresh tokens last 90 days, roll on use, and are revoked by an admin password reset.
- **Zoho**: start authorization at `accounts.zoho.com` with Multi-DC; the callback's `location` and `accounts-server` decide where to exchange the code, and the token response's `api_domain` decides the Mail API host. The account id comes from `GET /api/accounts`; send is `POST /api/accounts/{accountId}/messages`. Access tokens last 1 hour; a user can hold 20 refresh tokens per client (the oldest is deleted), so reconnecting reuses rather than mints. A user may still pick a data centre when connecting; it's a hint, not a requirement.

## External dependencies (credentials the backend needs)
- **Amazon SES** (ap-south-1): production access, configuration sets, SNS→SQS event pipeline.
- **Google**: Google Cloud OAuth app (sign-in, and `gmail.send` for connected mailboxes); OAuth verification before public launch.
- **Microsoft**: Entra app registration with delegated `Mail.Send`, `User.Read`, `offline_access`.
- **Zoho**: API Console client per data centre (`ZohoMail.accounts.READ`, `ZohoMail.messages.CREATE`).
- **Razorpay**: key id/secret for Checkout, webhook secret, Plans/Subscriptions and saved tokens enabled on the account.
- **Recipient links**: a signing key for recipient tokens (rotatable with key IDs), an inbound mail handler for the `mailto:` unsubscribe address, and DKIM signing that covers the List-Unsubscribe headers.
- **Admin identity**: an IdP or admin user store with TOTP/WebAuthn, VPN or zero-trust access for `ADMIN_HOST`, and AWS Health API access for SES status.
- **Transactional email** for invitations, email-change codes and notification emails.
- **Google Postmaster Tools API**: OAuth scope `postmaster.readonly` on the same Google Cloud app; each customer verifies their domain in Postmaster Tools.
- **Amazon SES Virtual Deliverability Manager** (optional, paid): for SES deliverability insights.
- **Tracking domain**: Mailer-owned host (TLS) for the open pixel, click redirects and unsubscribe endpoint; optional customer CNAME.

## Open product decisions (not invented in the UI)
- Per-mailbox daily caps for connected Gmail / Outlook / Zoho mailboxes. The UI shows "sent today" with no cap until these are set.
- Final plan prices and limits, annual prices, and credit pack prices and validity (`lib/plan-config.ts` holds labelled placeholders).
- How long recipient links stay valid.
- Abuse thresholds, risk scoring, KYC checks to run, refund approval limits, and admin role assignments.
- Team limits per plan, account and organization deletion grace periods, and the offered event retention options.
- Bounce / complaint warning and auto-pause levels, minimum volume for a rate, and the unusual-activity rule. The API returns them; the demo's values are labelled placeholders.
- Retry limits per provider, the Zoho backoff ceiling, and which roles may see provider message ids.
- Event retention period and whether opens from known privacy proxies (Apple Mail Privacy Protection) are flagged separately.

## Demo transport
`NEXT_PUBLIC_API_MODE=demo` swaps in `lib/api/demo.ts`: in-memory, labelled "Demo mode" / "Demo data"
everywhere, never the default. Actions that need a provider (connection checks, SES checks, campaign test sends, "Send now", invoice PDFs, adding payment methods, authenticator setup, final account/org deletion) return
`demo_unavailable` and the UI names the endpoint instead of faking success. Domains, senders,
contacts, lists, segments and imports run against an in-memory demo store (`lib/api/demo-audience.ts`)
that applies the same rules the API must. Demo mode never looks up DNS: a domain only becomes verified
through the labelled "Simulate Amazon SES's answer" panel, which stands in for SES. Templates, assets
and campaign drafts run against `lib/api/demo-campaigns.ts`; scheduling is recorded but no worker runs, so
scheduled demo campaigns never send. Sending status, message records and retry requests run on `lib/api/demo-sending.ts`, derived from the same history (a retry request is recorded and its messages stay queued: no worker runs). Billing, team, personal settings, privacy, notifications and support tickets run on `lib/api/demo-account.ts`; the demo checkout lets you choose a successful, failed or pending payment and never charges anything. Analytics, reports, suppressions and alerts run on `lib/api/demo-analytics.ts`: a deterministic message history labelled as demo data. PDF exports and the Postmaster Tools connection return `demo_unavailable`. Uploaded images are embedded as data: URLs (max 1 MB) because nothing is hosted. Mailbox connection runs through a labelled
"Simulate <provider>'s answer" page instead of the provider's consent screen, so every success and
failure state can be walked through; it exists only in demo mode and creates nothing real.

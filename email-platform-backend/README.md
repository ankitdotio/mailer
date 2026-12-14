# Email Platform Backend

A TypeScript/Express backend starter for a multi-tenant email SaaS built on Amazon SES v2, SQS, S3, PostgreSQL/Aurora and Redis. It implements the core backend flows discussed in the product roadmap: accounts/workspaces, API keys, SES domain verification, asynchronous email sending, event processing, templates, attachments with malware scanning, contacts/imports, lists, campaigns, webhook delivery, usage metering and an inbound-email processing path.

> This is a substantial backend v1 foundation, not a turnkey Resend/Brevo feature-parity product. It does not include the dashboard, a drag-and-drop editor UI, a general-purpose SMTP listener, Stripe subscription checkout, direct Mailchimp/HubSpot migration connectors, or a full automation workflow builder. Inbound receipt rules and SES/EventBridge routing must be provisioned in AWS as described below. Review and load-test it in staging before exposing public signups.

## Stack

- Node.js 22+, TypeScript, Express 5
- PostgreSQL 16 / Amazon Aurora PostgreSQL
- Redis / Amazon ElastiCache
- AWS SDK for JavaScript v3
- Amazon SES v2, SQS, S3
- Handlebars templates + `sanitize-html`
- `csv-parse` contact import and `mailparser` inbound MIME parsing
- ClamAV scanning for uploaded attachments
- Pino structured logging

## What is implemented

| Area | Implementation |
|---|---|
| Auth | Signup, email OTP verification, login, rotating refresh cookie, logout, workspace switching |
| Multi-tenancy | Workspaces, memberships, roles, workspace-scoped queries |
| API keys | `ep_live_` keys, HMAC-hashed at rest, scopes, expiry, revocation |
| Domains | SES v2 identity creation, Easy DKIM DNS records, verification refresh |
| Sending | REST email API, SQS queue, worker, idempotency key, SES v2 send, provider tags |
| Attachments | S3 presigned POST, size constraints, ClamAV scan, SES v2 attachment objects |
| Templates | HTML/text templates, Handlebars variables, HTML sanitisation, version history |
| Analytics | SES event processing, deduplication, event timeline, statuses |
| Contacts | CRUD, lists, CSV import worker, custom properties, consent fields |
| Campaigns | List-based campaign snapshot/queue, recipient jobs, scheduled campaign polling, pause, aggregate event counts |
| Suppression | Workspace suppressions, one-click unsubscribe, permanent bounce and complaint suppression |
| Webhooks | HMAC signatures, delivery records, retries via SQS redrive, public-HTTPS endpoint checks |
| Inbound | SES S3 receipt-object processing, MIME parsing, attachment extraction, inbound records and webhook event |
| Usage | Append-only usage ledger and current-period usage endpoint |

## Quick start (Docker)

1. Copy the environment file:

   ```bash
   cp .env.example .env
   ```

2. The example configuration uses LocalStack for S3/SQS and console mail mode. It is intended for local development only. Replace all secrets before using any non-local environment.

3. Start the dependencies, API and workers:

   ```bash
   docker compose up --build
   ```

   The API container runs SQL migrations before starting on `http://localhost:4000`. The worker polls the SQS queues. LocalStack creates the S3 bucket and queues when ready.

4. Check health:

   ```bash
   curl http://localhost:4000/health/live
   curl http://localhost:4000/health/ready
   ```

5. Read the OpenAPI file at `http://localhost:4000/openapi.yaml`.

Development signup verification codes are written to the API log:

```bash
docker compose logs -f api
```

Use the six-digit code with `POST /v1/auth/verify-email`.

### Running without Docker for the API process

Install packages and run migrations:

```bash
npm install
cp .env.example .env
# Change AWS_ENDPOINT_URL and queue URLs to localhost if the app runs on your host.
npm run db:migrate
npm run dev
```

In another terminal:

```bash
npm run dev:worker
```

The worker requires PostgreSQL, Redis, LocalStack S3/SQS and a reachable ClamAV daemon. The Docker Compose setup provides these services.

## First API flow

### 1. Sign up

```bash
curl -X POST http://localhost:4000/v1/auth/signup \
  -H 'content-type: application/json' \
  -d '{"email":"dev@example.test","password":"a-long-password-123","fullName":"Dev User","workspaceName":"Acme"}'
```

Copy the verification code from API logs, then:

```bash
curl -i -X POST http://localhost:4000/v1/auth/verify-email \
  -H 'content-type: application/json' \
  -d '{"email":"dev@example.test","code":"123456"}'
```

The response contains an access token and sets an HttpOnly refresh cookie. Use the access token in the `Authorization: Bearer ...` header.

### 2. Create an API key

```bash
curl -X POST http://localhost:4000/v1/api-keys \
  -H "authorization: Bearer $ACCESS_TOKEN" \
  -H 'content-type: application/json' \
  -d '{"name":"local test key","scopes":["*"]}'
```

Copy the API key once. The database stores only its HMAC digest.

### 3. Add a sending domain

```bash
curl -X POST http://localhost:4000/v1/domains \
  -H "authorization: Bearer $ACCESS_TOKEN" \
  -H 'content-type: application/json' \
  -d '{"domain":"example.com"}'
```

In real SES mode, publish the returned DKIM CNAME records in the domain's DNS. Refresh verification:

```bash
curl -X POST http://localhost:4000/v1/domains/DOMAIN_ID/refresh \
  -H "authorization: Bearer $ACCESS_TOKEN"
```

In local console mode, refresh marks the mock identity verified so the send pipeline can be exercised without SES credentials.

### 4. Send a transactional email

```bash
curl -X POST http://localhost:4000/v1/emails \
  -H "authorization: Bearer $API_KEY" \
  -H 'content-type: application/json' \
  -H 'idempotency-key: local-message-001' \
  -d '{
    "from":"hello@example.com",
    "to":["recipient@example.net"],
    "subject":"Hello from Email Platform",
    "html":"<h1>Hello</h1><p>Your first queued email.</p>",
    "text":"Hello. Your first queued email."
  }'
```

The API returns `202 Accepted`. In `MAIL_PROVIDER=console` mode, the worker logs a **mock accepted** message and simulates a delivery event. It does not deliver an email.

### 5. Create a template

```bash
curl -X POST http://localhost:4000/v1/templates \
  -H "authorization: Bearer $ACCESS_TOKEN" \
  -H 'content-type: application/json' \
  -d '{"name":"Welcome","subject":"Welcome, {{first_name}}","html":"<h1>Hello {{first_name}}</h1><p>{{body}}</p>","text":"Hello {{first_name}}"}'
```

Send with `templateId` and a `variables` object through `POST /v1/emails`.

## S3 attachment flow

`POST /v1/files/upload-url` returns an S3 presigned **POST** URL, form fields and a `fileId`.

1. Send a multipart/form-data POST to `uploadUrl`, including every returned `fields` entry and then the file field named `file`.
2. Call `POST /v1/files/:id/complete`.
3. The API verifies the exact content length and queues a ClamAV scan.
4. Poll `GET /v1/files` until the file shows `upload_status=uploaded` and `scan_status=clean`.
5. Pass its ID in the `attachments` array to `POST /v1/emails`.

The app defaults to a 25 MiB combined raw-attachment cap and a 35 MiB estimated encoded-message cap. The upload completion flow requires S3 bucket versioning and pins the exact scanned object version, preventing a still-valid presigned upload from replacing a file after scanning. SES v2 has a 40 MB total message size limit; the platform intentionally leaves room for MIME and message overhead. AWS SDK v3 sends attachment bytes via the `RawContent` field and handles API transport encoding. See [AWS SES attachment documentation](https://docs.aws.amazon.com/ses/latest/dg/attachments.html).

## Contact import flow

1. Create a CSV file with an `email` column. Optional columns include `first_name`, `last_name`, `phone`, `status`; remaining columns become custom properties.
2. Request an S3 upload URL from `POST /v1/files/upload-url` using `text/csv` and `purpose=contact_import`.
3. Upload and call `/v1/files/:id/complete`.
4. Wait for `scan_status=clean`.
5. Call `POST /v1/contacts/imports` with `{ "fileId": "...", "consentConfirmed": true, "listId": "..." }`.
6. Poll `GET /v1/contacts/imports/:id`.

`consentConfirmed` is a customer attestation; do not treat it as proof that a list is lawfully marketable. Imported rows default to `pending` unless the CSV has `status=subscribed` and the customer has confirmed consent. The worker never changes an existing `unsubscribed` contact back to subscribed.

## Campaign flow

1. Create a contact list with `POST /v1/contact-lists`.
2. Add contacts to it with `POST /v1/contact-lists/:id/contacts`.
3. Ensure recipients have `marketing_status=subscribed` and have not been suppressed.
4. Create a marketing email template.
5. Create a campaign with `POST /v1/campaigns` using `listId`, `templateId`, `from` and `subject`.
6. Call `POST /v1/campaigns/:id/send`.

Future `scheduledAt` campaigns are picked up by the worker scheduler every 30 seconds. The campaign worker pages contacts and creates one send job per eligible recipient. Campaigns are resumable at the cursor level, but this initial release should still be load-tested and reviewed for large-volume operations before production use.

## Webhooks

Create a webhook with `POST /v1/webhooks`. The signing secret is returned once and encrypted at rest with AES-256-GCM using `WEBHOOK_ENCRYPTION_KEY`.

Each request includes:

- `x-emailplatform-event`
- `x-emailplatform-timestamp`
- `x-emailplatform-signature: v1=<hex HMAC-SHA256>`

The signature is calculated over `${timestamp}.${raw JSON body}`. Verify it with constant-time comparison and reject old timestamps. Webhook delivery retries are governed by the SQS queue's visibility timeout and redrive/DLQ policy. The included HTTPS/DNS check is a first guard, not a complete SSRF defence; production deployments should also use an egress firewall or proxy that blocks private, link-local and metadata IP ranges at connection time.

## Configure real AWS SES

Set `MAIL_PROVIDER=ses`, remove `AWS_ENDPOINT_URL`, and use an ECS task role rather than long-lived access keys. Set `AWS_REGION`, `S3_BUCKET`, `SES_CONFIGURATION_SET`, queue URLs and the system sender identity. The SES account must be out of the sandbox and have an adequate sending quota in that region.

The ECS task role needs least-privilege access to:

- SES v2: `ses:CreateEmailIdentity`, `ses:GetEmailIdentity`, `ses:SendEmail` and any configuration-set read operations used by your deployment.
- S3: `s3:PutObject`, `s3:GetObject`, `s3:HeadObject`/`s3:GetObjectAttributes` as needed for the upload and worker flow; `s3:ListBucket` is not required by the runtime.
- SQS: `sqs:SendMessage`, `sqs:ReceiveMessage`, `sqs:DeleteMessage`, `sqs:ChangeMessageVisibility`, `sqs:GetQueueAttributes`.
- KMS permissions if buckets or queues use customer-managed keys.

Create an SES Configuration Set with event publishing enabled. Add an EventBridge event destination for `SEND`, `REJECT`, `BOUNCE`, `COMPLAINT`, `DELIVERY`, `DELIVERY_DELAY`, `OPEN`, `CLICK`, `RENDERING_FAILURE` and `SUBSCRIPTION`. Create an EventBridge rule for SES sending events and target the `ses-events` SQS queue. Add an SQS queue policy that allows only the EventBridge rule ARN to call `sqs:SendMessage`. SES event destinations are configured on a Configuration Set; see [AWS EventBridge destination setup](https://docs.aws.amazon.com/ses/latest/dg/event-publishing-add-event-destination-eventbridge.html).

Also configure:

- SQS redrive policies and DLQs for each queue.
- Visibility timeout longer than the maximum worker processing time.
- Queue encryption and retention policies.
- CloudWatch alarms for queue age, DLQ depth, SES bounce/complaint rates and worker errors.
- SES account-level suppression and a documented incident process.

The platform sets the `app_message_id`, `workspace_id` and `category` SES message tags so events can be correlated with database records. A sending domain is globally assigned to one workspace in this v1 because SES identities are account/region-level resources; add an explicit domain-sharing/ownership workflow before allowing shared identities across workspaces.

## Configure inbound email

SES receiving is region-specific. Configure a supported receiving region and create an SES receipt rule set with an S3 action targeting the inbound raw-email bucket/prefix. Configure the S3 object-created notification (or SNS → SQS adapter) to deliver to the `inbound-email` queue. The worker accepts native S3 event records and SNS-wrapped S3 notifications.

For each customer domain:

1. Verify the domain identity with SES.
2. Add the inbound MX record returned by `POST /v1/inbound-domains`.
3. Call `POST /v1/inbound-domains/:id/verify-mx`.
4. Provision/confirm the SES receipt rule and S3 notification path for that identity.
5. Call `POST /v1/inbound-domains/:id/activate`.

The API does not currently create SES receipt rules automatically. That operation requires a separately managed, privileged AWS control-plane workflow and should not be exposed to arbitrary workspace users. Inbound raw messages are stored in S3. Extracted inbound attachments are scanned with ClamAV before being stored separately; only clean attachments receive short-lived download URLs.

See [AWS SES receiving email](https://docs.aws.amazon.com/ses/latest/dg/receiving-email.html).

## Production environment checklist

Before launch, replace all `.env.example` secrets with independent randomly generated secrets and store them in Secrets Manager. Set `COOKIE_SECURE=true`, use HTTPS, define exact CORS origins, enforce network isolation, use private subnets for workers/database, and deploy with an IAM task role.

Additional launch work that is intentionally not automated in this repo:

- Managed Aurora backups, point-in-time recovery and failover testing.
- S3 lifecycle rules, encryption, access logging and retention/deletion policy. Enable S3 versioning on the upload bucket; file scans and sends are pinned to the version recorded at completion.
- SQS DLQ alarms and replay tooling.
- A proper scheduler service/leader-safe execution at higher scale.
- Stripe or another billing provider and payment webhooks.
- SMTP ingress service (not implemented in this backend v1).
- CRM integrations and marketing automation workflow engine.
- Admin abuse console, customer verification/KYC policy and incident playbooks.
- Deliverability monitoring, sender reputation segmentation and legal review of consent/unsubscribe requirements.
- Penetration test, dependency scanning, load tests and disaster-recovery exercise.

## Operational notes and limitations

- `MAIL_PROVIDER=console` is a development mock. It logs messages and simulates delivery events; it never sends real email.
- Inbound email requires SES receipt rules and S3 notifications to be configured in AWS.
- File scans fail closed: the file cannot be attached until ClamAV returns `clean`.
- The API exposes a usage ledger but does not yet charge cards or enforce all plan quotas. Add a billing provider before offering paid self-service plans.
- The current worker polls each queue process. Tune concurrency, queue visibility timeouts, redrive policies and ECS autoscaling under load. SQS and webhook delivery are at-least-once; consumers must deduplicate, and a rare worker crash after provider acceptance but before storing the provider MessageId can result in a duplicate email.
- Campaign activation creates a recipient snapshot (including personalization fields) before dispatch; workers process snapshot rows in batches. Production-scale campaigns should use `COPY`/bulk insert, partitioning and a separately scaled scheduler/dispatcher as volume grows. Campaign `completed` currently means all recipient jobs have been dispatched, not that every recipient has delivered the message.
- Email open/click tracking depends on SES configuration-set engagement tracking and the destination event configuration; privacy features and scanners make these measurements approximate.
- Do not import purchased or scraped lists. Use permission-based contacts and honour suppressions.

## Tests

The repository includes unit tests for cryptographic helpers and template rendering. Run:

```bash
npm test
npm run typecheck
npm run build
```

The build uses `tsconfig.build.json` so server output is emitted at `dist/server.js`, `dist/worker.js` and `dist/db/migrate.js` for the provided Docker commands.

Integration tests against PostgreSQL/LocalStack should be added to your CI before production deployment.

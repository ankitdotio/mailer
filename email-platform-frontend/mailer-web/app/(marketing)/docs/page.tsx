import Link from "next/link";
import { BookOpen, Globe, Inbox, KeyRound, Send, Webhook } from "lucide-react";
import { Badge, ScrollRegion } from "@mailer/ui";
import { pageMetadata } from "@/lib/seo";
import { Container, PageHero, Section } from "@/components/marketing/primitives";

export const metadata = pageMetadata({
  title: "Documentation and API reference",
  description:
    "Mailer documentation: quickstart, domain verification, connected mailboxes, sending transactional email with the REST API, idempotency, and signed webhooks.",
  path: "/docs",
});

const curl = `curl https://api.mailer.example/v1/emails \\
  -H "Authorization: Bearer $MAILER_API_KEY" \\
  -H "Idempotency-Key: order-1042-receipt" \\
  -H "Content-Type: application/json" \\
  -d '{
    "from": "Brand <receipts@mail.brand.com>",
    "to": ["priya@example.com"],
    "subject": "Your receipt for order #1042",
    "html": "<p>Thanks for your order.</p>"
  }'`;

const response = `{
  "id": "msg_01JEX6K2Q8",
  "status": "queued",
  "route": { "provider": "ses", "identity": "mail.brand.com" }
}`;

const sections = [
  { icon: BookOpen, id: "quickstart", title: "Quickstart", body: "Create an account, verify a domain and send your first email in about 15 minutes." },
  { icon: Globe, id: "domains", title: "Domains", body: "DKIM, custom MAIL FROM and DMARC records, statuses and troubleshooting by DNS host." },
  { icon: Inbox, id: "mailboxes", title: "Connected mailboxes", body: "Connecting Gmail, Microsoft and Zoho, scopes, daily caps and reconnecting." },
  { icon: Send, id: "sending", title: "Sending API", body: "POST /v1/emails, idempotency keys, rate limits and error codes." },
  { icon: Webhook, id: "webhooks", title: "Webhooks", body: "Event types, payloads, signature verification and retries." },
  { icon: KeyRound, id: "auth", title: "API keys", body: "Creating scoped keys, rotating and revoking them." },
];

export default function DocsPage() {
  return (
    <>
      <PageHero
        eyebrow="Documentation"
        title="Build with Mailer"
        description="Guides for setting up sending and a REST API for transactional email. The API is in preview, and endpoints may change before general availability."
        crumbs={[{ name: "Documentation", path: "/docs" }]}
      />
      <Section>
        <Container>
          <div className="grid gap-12 lg:grid-cols-[1fr_1.1fr]">
            <div>
              <div className="flex items-center gap-2">
                <h2 id="quickstart" className="scroll-mt-20 text-2xl font-semibold tracking-[-0.02em] text-fg">
                  Send your first email
                </h2>
                <Badge tone="warning" size="sm">
                  Preview
                </Badge>
              </div>
              <ol className="mt-6 space-y-5 text-base leading-7 text-fg-muted">
                <li>
                  <span className="font-semibold text-fg">1. Verify a domain.</span> Add your domain under Sending → Domains and publish the records shown. See{" "}
                  <Link href="/domain-verification" className="text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
                    domain verification
                  </Link>
                  .
                </li>
                <li>
                  <span className="font-semibold text-fg">2. Create an API key.</span> Under Developers → API keys, create a key with the <code className="font-mono text-sm">send</code>{" "}
                  scope. It&apos;s shown once; store it as a secret.
                </li>
                <li>
                  <span className="font-semibold text-fg">3. Send a request.</span> Use a from address on your verified domain. Add an Idempotency-Key so retries never send twice.
                </li>
                <li>
                  <span className="font-semibold text-fg">4. Track the result.</span> Fetch <code className="font-mono text-sm">GET /v1/emails/:id</code> or subscribe to webhooks for
                  delivery, bounce and complaint events.
                </li>
              </ol>
            </div>
            <div className="min-w-0 space-y-4">
              <figure className="overflow-hidden rounded-xl border border-[#1f2937] bg-[#0B0F19] shadow-lg">
                <figcaption className="flex items-center justify-between border-b border-white/10 px-4 py-2.5 text-xs text-white/60">
                  <span>Request</span>
                  <span className="font-mono">POST /v1/emails</span>
                </figcaption>
                <ScrollRegion label="Request example"><pre className="p-4 font-mono text-[12.5px] leading-6 text-[#E5E7EB]">
                  <code>{curl}</code>
                </pre></ScrollRegion>
              </figure>
              <figure className="overflow-hidden rounded-xl border border-[#1f2937] bg-[#0B0F19] shadow-lg">
                <figcaption className="border-b border-white/10 px-4 py-2.5 text-xs text-white/60">Response · 202 Accepted</figcaption>
                <ScrollRegion label="Response example"><pre className="p-4 font-mono text-[12.5px] leading-6 text-[#A5B4FC]">
                  <code>{response}</code>
                </pre></ScrollRegion>
              </figure>
            </div>
          </div>
        </Container>
      </Section>
      <Section tone="muted" labelledBy="topics-title">
        <Container>
          <h2 id="topics-title" className="text-2xl font-semibold tracking-[-0.02em] text-fg">
            Topics
          </h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {sections.map((s) => (
              <li key={s.id} className="rounded-xl border border-line bg-surface p-5">
                <s.icon className="size-5 text-accent" aria-hidden />
                <h3 className="mt-3 text-base font-semibold text-fg">{s.title}</h3>
                <p className="mt-1 text-sm leading-6 text-fg-muted">{s.body}</p>
                <p className="mt-3 text-xs font-medium text-fg-subtle">Full guide coming with the public beta</p>
              </li>
            ))}
          </ul>
        </Container>
      </Section>
    </>
  );
}

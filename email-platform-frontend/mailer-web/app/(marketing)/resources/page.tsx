import Link from "next/link";
import { BookOpen, FileText, ListChecks } from "lucide-react";
import { pageMetadata } from "@/lib/seo";
import { Container, CtaSection, PageHero, Section } from "@/components/marketing/primitives";

export const metadata = pageMetadata({
  title: "Email resources: authentication, deliverability and glossary",
  description:
    "Practical guides to email authentication (SPF, DKIM, DMARC), a pre-send deliverability checklist, and a glossary of email sending terms from the Mailer team.",
  path: "/resources",
});

const glossary: [string, string][] = [
  ["Bounce (hard)", "A permanent delivery failure, such as an address that doesn't exist. Mailer suppresses hard-bounced addresses automatically."],
  ["Bounce (soft)", "A temporary failure, such as a full mailbox. Delivery may be retried."],
  ["Complaint", "A recipient marked your email as spam. Complaints are reported through feedback loops and suppressed automatically."],
  ["DKIM", "DomainKeys Identified Mail: a cryptographic signature proving a message was authorised by the domain and not altered."],
  ["DMARC", "A DNS policy telling receivers what to do when SPF or DKIM fail to align with the From domain, and where to send reports."],
  ["MAIL FROM", "The envelope sender (return-path) used for bounces. A custom MAIL FROM on your domain lets SPF align."],
  ["One-click unsubscribe", "List-Unsubscribe and List-Unsubscribe-Post headers (RFC 8058) that let mail apps unsubscribe a recipient in one click."],
  ["SPF", "Sender Policy Framework: a DNS record listing servers allowed to send mail for a domain."],
  ["Suppression list", "Addresses Mailer will not send to again: bounces, complaints, unsubscribes and manual blocks."],
];

export default function ResourcesPage() {
  return (
    <>
      <PageHero
        eyebrow="Resources"
        title="Guides for sending email well"
        description="Short, practical references on authentication, list hygiene and the terms you'll see in Mailer."
        crumbs={[{ name: "Resources", path: "/resources" }]}
      >
        <ul className="grid gap-4 md:grid-cols-3">
          {[
            { href: "#authentication", icon: BookOpen, title: "Email authentication, explained", body: "SPF, DKIM, DMARC and MAIL FROM in plain language." },
            { href: "#checklist", icon: ListChecks, title: "Pre-send checklist", body: "Ten checks before every campaign." },
            { href: "#glossary", icon: FileText, title: "Glossary", body: "The sending terms used across Mailer." },
          ].map((r) => (
            <li key={r.href}>
              <a href={r.href} className="flex h-full gap-4 rounded-xl border border-line bg-surface p-5 shadow-xs transition-colors hover:border-line-strong">
                <r.icon className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
                <span>
                  <span className="block text-base font-semibold text-fg">{r.title}</span>
                  <span className="mt-1 block text-sm text-fg-muted">{r.body}</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      </PageHero>

      <Section id="authentication" labelledBy="auth-title" className="scroll-mt-16">
        <Container size="prose">
          <article>
            <h2 id="auth-title" className="text-3xl font-semibold tracking-[-0.025em] text-fg">
              Email authentication, explained
            </h2>
            <div className="mt-6 space-y-5 text-md leading-8 text-fg-muted">
              <p>
                Receiving mail servers ask two questions about every message: is this sender allowed to send for this domain, and was the message changed on the way? Three DNS-based
                standards answer them.
              </p>
              <h3 className="pt-2 text-xl font-semibold text-fg">SPF: who may send</h3>
              <p>
                SPF is a TXT record listing the servers allowed to send for a domain. Receivers check it against the envelope sender (MAIL FROM), not the From address you see. That&apos;s
                why Mailer recommends a custom MAIL FROM subdomain: it makes SPF pass for your own domain instead of Amazon&apos;s.
              </p>
              <h3 className="pt-2 text-xl font-semibold text-fg">DKIM: proof it&apos;s really you</h3>
              <p>
                DKIM adds a signature to each message. Receivers fetch your public key from DNS and confirm the signature. With Amazon SES you publish three CNAME records, and Amazon
                manages and rotates the keys.
              </p>
              <h3 className="pt-2 text-xl font-semibold text-fg">DMARC: what to do when checks fail</h3>
              <p>
                DMARC ties SPF and DKIM to the From domain your recipients see, and tells receivers whether to accept, quarantine or reject failing mail. Start with{" "}
                <code className="rounded-xs bg-subtle px-1 font-mono text-sm text-fg">p=none</code> and a reporting address, review the reports, then tighten the policy.
              </p>
              <p>
                Large mailbox providers now expect bulk senders to authenticate with SPF and DKIM, publish DMARC and support one-click unsubscribe. Mailer&apos;s{" "}
                <Link href="/domain-verification" className="text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
                  domain verification
                </Link>{" "}
                guides you through each of these.
              </p>
            </div>
          </article>
        </Container>
      </Section>

      <Section id="checklist" tone="muted" labelledBy="check-title" className="scroll-mt-16">
        <Container size="prose">
          <h2 id="check-title" className="text-3xl font-semibold tracking-[-0.025em] text-fg">
            Pre-send checklist
          </h2>
          <ol className="mt-8 list-decimal space-y-3 pl-6 text-md leading-7 text-fg-muted marker:font-semibold marker:text-accent-fg">
            <li>Send from a verified domain with DKIM and DMARC passing.</li>
            <li>Send only to people who agreed to hear from you, and keep the record.</li>
            <li>Use a recognisable from name and a reply-to someone reads.</li>
            <li>Write a subject line that describes the email honestly.</li>
            <li>Include your physical address and a visible unsubscribe link.</li>
            <li>Check every link and add alt text to images.</li>
            <li>Keep the HTML under about 100 KB to avoid clipping.</li>
            <li>Preview on mobile and in dark mode.</li>
            <li>Send a test to yourself on each major mail provider.</li>
            <li>Watch bounce and complaint rates in the first hour.</li>
          </ol>
        </Container>
      </Section>

      <Section id="glossary" labelledBy="glossary-title" className="scroll-mt-16">
        <Container size="prose">
          <h2 id="glossary-title" className="text-3xl font-semibold tracking-[-0.025em] text-fg">
            Glossary
          </h2>
          <dl className="mt-8 divide-y divide-line rounded-xl border border-line bg-surface">
            {glossary.map(([t, d]) => (
              <div key={t} className="grid gap-1 px-5 py-4 sm:grid-cols-[200px_1fr]">
                <dt className="font-semibold text-fg">{t}</dt>
                <dd className="text-base leading-7 text-fg-muted">{d}</dd>
              </div>
            ))}
          </dl>
        </Container>
      </Section>
      <CtaSection />
    </>
  );
}

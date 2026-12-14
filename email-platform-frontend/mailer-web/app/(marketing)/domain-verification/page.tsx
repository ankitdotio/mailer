import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { ButtonLink, Container, CtaSection, FaqList, PageHero, Section, SectionHeading } from "@/components/marketing/primitives";
import { DomainPreview } from "@/components/marketing/domain-preview";

export const metadata = pageMetadata({
  title: "Domain verification: SPF, DKIM, DMARC and MAIL FROM",
  description:
    "Verify your sending domain for Amazon SES with guided DNS records for DKIM, custom MAIL FROM (SPF) and DMARC, live status checks and help for popular DNS providers.",
  path: "/domain-verification",
});

const records = [
  { name: "DKIM", required: "Required", what: "Three CNAME records that let receiving servers confirm messages were signed for your domain and not altered." },
  { name: "Custom MAIL FROM (SPF)", required: "Recommended", what: "An MX and a TXT record on a subdomain such as bounce.mail.yourbrand.com, so SPF checks align with your domain." },
  { name: "DMARC", required: "Recommended", what: "A TXT record at _dmarc that tells receivers what to do when checks fail and where to send reports. Start with p=none." },
];

const faqs = [
  { q: "Should I use my root domain or a subdomain?", a: "A subdomain such as mail.yourbrand.com is recommended. It keeps campaign reputation separate from the mailboxes on your root domain." },
  { q: "How long does verification take?", a: "Often a few minutes after you publish the records, but DNS changes can take up to 48 hours. Mailer re-checks automatically and emails you when the domain is verified." },
  { q: "Will this affect my existing email?", a: "No, as long as you don't change your root domain's MX records. Mailer's records sit on DKIM, MAIL FROM and DMARC host names." },
  { q: "My DNS host added quotes or my domain name twice. What do I do?", a: "Some DNS hosts append your domain automatically. Mailer's guide for each host shows exactly what to paste, and the status check explains mismatches." },
];

export default function DomainVerificationPage() {
  return (
    <>
      <PageHero
        eyebrow="Domain verification"
        title="Authenticate your domain without the guesswork"
        description="Mailer shows the exact DNS records to publish, checks each one automatically and explains any problem in plain language."
        crumbs={[
          { name: "Features", path: "/features" },
          { name: "Domain verification", path: "/domain-verification" },
        ]}
        actions={
          <>
            <ButtonLink href={siteConfig.signUpUrl} arrow>
              Verify a domain
            </ButtonLink>
            <ButtonLink href="/resources#authentication" variant="secondary">
              Read the authentication guide
            </ButtonLink>
          </>
        }
      >
        <DomainPreview />
      </PageHero>

      <Section labelledBy="records-title">
        <Container size="narrow">
          <SectionHeading id="records-title" eyebrow="The records" title="What you'll add, and why" />
          <dl className="mt-12 divide-y divide-line rounded-xl border border-line bg-surface">
            {records.map((r) => (
              <div key={r.name} className="grid gap-2 p-6 sm:grid-cols-[220px_1fr]">
                <dt>
                  <span className="block text-base font-semibold text-fg">{r.name}</span>
                  <span className="text-sm text-fg-subtle">{r.required}</span>
                </dt>
                <dd className="text-base leading-7 text-fg-muted">{r.what}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-6 text-sm text-fg-subtle">
            Domain verification applies to sending through <Link href="/integrations/amazon-ses" className="text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">Amazon SES</Link>. Connected mailboxes use your
            provider&apos;s own authentication.
          </p>
        </Container>
      </Section>

      <Section tone="muted" labelledBy="faq-title">
        <Container size="prose">
          <SectionHeading id="faq-title" title="Domain verification FAQs" />
          <div className="mt-10">
            <FaqList faqs={faqs} />
          </div>
        </Container>
      </Section>

      <CtaSection />
    </>
  );
}

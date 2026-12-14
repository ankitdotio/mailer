import { ScrollRegion } from "@mailer/ui";
import { pageMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { ButtonLink, Container, CtaSection, FaqList, PageHero, Section, SectionHeading } from "@/components/marketing/primitives";
import { AnalyticsPreview } from "@/components/marketing/previews";

export const metadata = pageMetadata({
  title: "Email analytics: delivery, engagement and reputation",
  description:
    "Track delivered, opens, clicks, bounces, complaints and unsubscribes by campaign, link, recipient and sending provider, with deliverability thresholds and alerts.",
  path: "/email-analytics",
});

const metrics = [
  { m: "Sent", d: "Messages Mailer handed to the provider.", ses: "Yes", mbx: "Yes" },
  { m: "Delivered", d: "Accepted by the recipient's mail server.", ses: "Yes", mbx: "Shown as “Accepted by provider”" },
  { m: "Bounced", d: "Rejected permanently (hard) or temporarily (soft).", ses: "Yes", mbx: "Only if mailbox sync is enabled (later)" },
  { m: "Complaints", d: "Recipient marked the email as spam, via feedback loops.", ses: "Yes", mbx: "No" },
  { m: "Opens", d: "Tracking pixel loaded. Approximate, because some apps preload images.", ses: "Yes", mbx: "Yes" },
  { m: "Clicks", d: "Tracked link followed. The most reliable engagement signal.", ses: "Yes", mbx: "Yes" },
  { m: "Unsubscribes", d: "One-click header or preference page.", ses: "Yes", mbx: "Yes" },
];

const faqs = [
  { q: "Why are open rates approximate?", a: "Some email apps load images automatically or through privacy proxies, which can record an open without the person reading the email. Mailer reports opens but recommends clicks as the stronger signal." },
  { q: "Why don't mailbox sends show “Delivered”?", a: "Gmail, Microsoft and Zoho APIs confirm that they accepted a message, not that the recipient's server delivered it. Mailer labels these honestly as “Accepted by provider”." },
  { q: "Can I export reports?", a: "Yes. Campaign reports export as CSV or PDF, and recipient-level activity exports as CSV." },
];

export default function AnalyticsPage() {
  return (
    <>
      <PageHero
        eyebrow="Email analytics"
        title="Results you can trust, broken down by provider"
        description="See what happened to every campaign and message, which provider sent it, and whether your sending reputation is healthy."
        crumbs={[
          { name: "Features", path: "/features" },
          { name: "Email analytics", path: "/email-analytics" },
        ]}
        actions={
          <ButtonLink href={siteConfig.signUpUrl} arrow>
            Get started free
          </ButtonLink>
        }
      >
        <AnalyticsPreview />
        <p className="mt-3 text-center text-xs text-fg-subtle">Preview uses sample data.</p>
      </PageHero>

      <Section labelledBy="metrics-title">
        <Container size="narrow">
          <SectionHeading
            id="metrics-title"
            eyebrow="Metrics"
            title="What each number means"
            description="Not every provider reports every event. Mailer shows only what each route can actually measure."
          />
          <ScrollRegion label="Analytics comparison table" className="mt-12 rounded-xl border border-line bg-surface shadow-xs">
            <table className="w-full min-w-[640px] text-left text-base">
              <caption className="sr-only">Metric availability by sending route</caption>
              <thead className="bg-subtle text-sm text-fg-subtle">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">Metric</th>
                  <th scope="col" className="px-5 py-3 font-medium">Meaning</th>
                  <th scope="col" className="px-5 py-3 font-medium">Amazon SES</th>
                  <th scope="col" className="px-5 py-3 font-medium">Connected mailbox</th>
                </tr>
              </thead>
              <tbody>
                {metrics.map((r) => (
                  <tr key={r.m} className="border-t border-line-subtle align-top">
                    <th scope="row" className="px-5 py-3.5 font-medium text-fg">{r.m}</th>
                    <td className="px-5 py-3.5 text-fg-muted">{r.d}</td>
                    <td className="px-5 py-3.5 text-fg">{r.ses}</td>
                    <td className="px-5 py-3.5 text-fg-muted">{r.mbx}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        </Container>
      </Section>

      <Section tone="muted" labelledBy="rep-title">
        <Container>
          <SectionHeading
            id="rep-title"
            eyebrow="Deliverability"
            title="Guardrails, not guesswork"
            description="Bounce and complaint rates are shown against warning and pause thresholds. If a rate crosses the pause threshold, Mailer stops sending for that account and tells you why, protecting your domain and everyone sharing the infrastructure."
          />
          <div className="mx-auto mt-12 grid max-w-[960px] gap-5 md:grid-cols-3">
            {[
              ["Automatic suppression", "Hard bounces and complaints are suppressed across every route and the API."],
              ["Reputation data", "Amazon SES account health, plus Google Postmaster Tools and Microsoft SNDS data where you connect them."],
              ["Alerts", "Emails and in-app notifications when rates rise, connections expire or a campaign finishes."],
            ].map(([t, b]) => (
              <div key={t} className="reveal rounded-xl border border-line bg-surface p-6">
                <h3 className="text-base font-semibold text-fg">{t}</h3>
                <p className="mt-2 text-base leading-7 text-fg-muted">{b}</p>
              </div>
            ))}
          </div>
        </Container>
      </Section>

      <Section labelledBy="faq-title">
        <Container size="prose">
          <SectionHeading id="faq-title" title="Analytics FAQs" />
          <div className="mt-10">
            <FaqList faqs={faqs} />
          </div>
        </Container>
      </Section>

      <CtaSection />
    </>
  );
}

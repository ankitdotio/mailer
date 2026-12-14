import { ScrollRegion } from "@mailer/ui";
import { pageMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { ButtonLink, Container, CtaSection, FaqList, PageHero, Section, SectionHeading } from "@/components/marketing/primitives";
import { SendingModels } from "@/components/marketing/previews";
import { ProviderGrid } from "@/components/marketing/sections";

export const metadata = pageMetadata({
  title: "Integrations: Amazon SES, Gmail, Outlook and Zoho Mail",
  description:
    "Mailer sends through Amazon SES from verified domains and through connected Gmail, Outlook and Zoho Mail mailboxes. Compare both sending models and limits.",
  path: "/integrations",
});

const rows: [string, string, string][] = [
  ["Providers", "Amazon SES", "Gmail / Google Workspace, Microsoft Outlook / 365, Zoho Mail"],
  ["How you set it up", "Add DNS records to prove domain control", "Sign in with the provider and approve send-only access"],
  ["Who sends the message", "Amazon SES, on your domain's behalf", "Your mail provider, from your mailbox"],
  ["Best for", "Campaigns, newsletters, transactional email, API", "One-to-one messages, small outreach, test sends"],
  ["Volume", "Set by your plan and account review", "Capped daily by Mailer, below the provider's own limits"],
  ["Broadcast campaigns", "Yes", "No"],
  ["Delivery, bounce and complaint events", "Yes", "Accepted-by-provider only"],
  ["Opens, clicks and unsubscribes", "Yes", "Yes"],
  ["Appears in your Sent folder", "No", "Yes"],
];

const faqs = [
  { q: "Which should I use?", a: "Use a verified domain with Amazon SES for anything sent to a list. Use a connected mailbox when a small number of people should get a personal email from a specific person." },
  { q: "Can I use both?", a: "Yes. Most teams verify a domain for campaigns and connect a few mailboxes for outreach. Every message shows which route it used." },
  { q: "Does connecting a mailbox improve deliverability?", a: "Not by itself. Inbox placement depends on authentication, recipient engagement, list quality and sending history. Connected mailboxes are subject to the provider's limits and policies." },
  { q: "Is one suppression list shared across routes?", a: "Yes. If someone bounces, complains or unsubscribes, Mailer stops sending to them from every route in your organisation." },
];

export default function IntegrationsPage() {
  return (
    <>
      <PageHero
        eyebrow="Integrations"
        title="Four providers. Two honest ways to send."
        description="Verified domains send through Amazon SES at campaign scale. Connected mailboxes send personally from Gmail, Outlook or Zoho, within their limits. You always see which one is in use."
        crumbs={[{ name: "Integrations", path: "/integrations" }]}
        actions={
          <ButtonLink href={siteConfig.signUpUrl} arrow>
            Get started free
          </ButtonLink>
        }
      >
        <h2 className="sr-only">Supported providers</h2>
        <ProviderGrid />
      </PageHero>

      <Section labelledBy="models-title">
        <Container>
          <SectionHeading id="models-title" eyebrow="Sending models" title="Verified domain or connected mailbox?" />
          <div className="mt-12">
            <SendingModels />
          </div>
        </Container>
      </Section>

      <Section tone="muted" labelledBy="compare-title">
        <Container size="narrow">
          <SectionHeading id="compare-title" title="Side by side" />
          <ScrollRegion label="Provider comparison table" className="mt-10 rounded-xl border border-line bg-surface shadow-xs">
            <table className="w-full min-w-[640px] text-left text-base">
              <caption className="sr-only">Comparison of verified-domain and connected-mailbox sending</caption>
              <thead className="bg-subtle text-sm text-fg-subtle">
                <tr>
                  <th scope="col" className="w-1/4 px-5 py-3 font-medium">
                    <span className="sr-only">Attribute</span>
                  </th>
                  <th scope="col" className="px-5 py-3 font-medium">Verified domain (Amazon SES)</th>
                  <th scope="col" className="px-5 py-3 font-medium">Connected mailbox</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([k, a, b]) => (
                  <tr key={k} className="border-t border-line-subtle align-top">
                    <th scope="row" className="px-5 py-3.5 font-medium text-fg">{k}</th>
                    <td className="px-5 py-3.5 text-fg-muted">{a}</td>
                    <td className="px-5 py-3.5 text-fg-muted">{b}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        </Container>
      </Section>

      <Section labelledBy="faq-title">
        <Container size="prose">
          <SectionHeading id="faq-title" title="Integration FAQs" />
          <div className="mt-10">
            <FaqList faqs={faqs} />
          </div>
        </Container>
      </Section>
      <CtaSection />
    </>
  );
}

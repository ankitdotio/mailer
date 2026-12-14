import { pageMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { ButtonLink, CheckList, Container, CtaSection, FaqList, PageHero, Section, SectionHeading } from "@/components/marketing/primitives";
import { CampaignBuilderPreview } from "@/components/marketing/previews";

export const metadata = pageMetadata({
  title: "Email campaigns: build, test, schedule and send",
  description:
    "Create email campaigns in four steps: choose recipients, pick a sending route, add HTML and review pre-send checks. Schedule in your timezone and send through Amazon SES.",
  path: "/email-campaigns",
});

const faqs = [
  { q: "Can I use HTML from another tool?", a: "Yes. Paste HTML or upload a .html file or .zip with images. Mailer inlines CSS, hosts images on its CDN and removes unsafe code." },
  { q: "Which provider sends my campaign?", a: "Broadcast campaigns to lists and segments are sent through Amazon SES from a verified domain. Outreach campaigns to a small, hand-picked group can use a connected mailbox, within its daily cap." },
  { q: "Can I stop a campaign once it has started?", a: "Yes. You can pause or cancel while a campaign is scheduled or sending. Messages already accepted by the provider can't be recalled." },
  { q: "How do merge tags work?", a: "Insert tags like {{first_name}} with a fallback value. The preview can show the email as any specific contact so you can check the result." },
];

export default function CampaignsPage() {
  return (
    <>
      <PageHero
        eyebrow="Email campaigns"
        title="Campaigns built carefully, sent confidently"
        description="Pick your audience, choose how it's sent, add your HTML and review every check before a single email leaves."
        crumbs={[
          { name: "Features", path: "/features" },
          { name: "Email campaigns", path: "/email-campaigns" },
        ]}
        actions={
          <ButtonLink href={siteConfig.signUpUrl} arrow>
            Create your first campaign
          </ButtonLink>
        }
      >
        <CampaignBuilderPreview />
      </PageHero>

      <Section labelledBy="steps-title">
        <Container>
          <SectionHeading id="steps-title" eyebrow="The builder" title="Four steps from draft to sent" />
          <ol className="mt-14 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {[
              ["Recipients", "Choose a list or segment. The live count already excludes bounced, unsubscribed and complained contacts."],
              ["Sender and route", "Choose a sender identity. Mailer checks each route's eligibility and shows remaining allowances."],
              ["Content", "Subject, preview text and HTML with merge tags. CSS is inlined and the unsubscribe footer added if missing."],
              ["Review and send", "Desktop and mobile preview, pre-send checks, test sends, then send now or schedule with a timezone."],
            ].map(([t, b], i) => (
              <li key={t} className="reveal rounded-xl border border-line bg-surface p-6 shadow-xs">
                <span className="font-mono text-sm font-semibold text-accent-fg">0{i + 1}</span>
                <h3 className="mt-3 text-base font-semibold text-fg">{t}</h3>
                <p className="mt-2 text-base leading-7 text-fg-muted">{b}</p>
              </li>
            ))}
          </ol>
        </Container>
      </Section>

      <Section tone="muted" labelledBy="details-title">
        <Container>
          <div className="grid gap-12 lg:grid-cols-2">
            <div>
              <h2 id="details-title" className="text-3xl font-semibold tracking-[-0.025em] text-fg">
                Details that prevent bad sends
              </h2>
              <p className="mt-4 text-md leading-7 text-fg-muted">Mailer checks the things that commonly go wrong, so you find them in review rather than in your inbox.</p>
            </div>
            <CheckList
              items={[
                "Broken links and missing alt text flagged before sending",
                "Email size warnings to avoid clipping in Gmail",
                "Spam-trigger subject line hints",
                "Unsubscribe link and physical address enforced on marketing email",
                "Quota checked before sending, with a clear upgrade prompt",
                "Sending blocked if the domain is not verified, with a link to fix it",
                "Duplicate campaigns and saved templates for repeat sends",
                "Pause, resume and cancel at any time during a send",
              ]}
            />
          </div>
        </Container>
      </Section>

      <Section labelledBy="faq-title">
        <Container size="prose">
          <SectionHeading id="faq-title" title="Campaign FAQs" />
          <div className="mt-10">
            <FaqList faqs={faqs} />
          </div>
        </Container>
      </Section>

      <CtaSection title="Build your first campaign today" />
    </>
  );
}

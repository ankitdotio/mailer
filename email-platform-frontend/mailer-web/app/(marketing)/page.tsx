import Link from "next/link";
import { BarChart3, Code2, FileCode2, Globe, ShieldCheck, Users, AlertTriangle, CheckCircle2 } from "lucide-react";
import { pageMetadata, organizationJsonLd, softwareJsonLd, websiteJsonLd } from "@/lib/seo";
import { homeFaqs } from "@/lib/content";
import { siteConfig } from "@/lib/site";
import { JsonLd } from "@/components/json-ld";
import { BackgroundGrid, ButtonLink, Container, CtaSection, FaqList, FeatureCard, Section, SectionHeading } from "@/components/marketing/primitives";
import { AnalyticsPreview, CampaignBuilderPreview, FeatureExplorer, HeroProductPreview, SendingModels, UseCaseTabs } from "@/components/marketing/previews";
import { HowItWorks, PricingCards, ProviderGrid, TrustStrip } from "@/components/marketing/sections";

export const metadata = pageMetadata({
  title: "Mailer — Email campaigns through Amazon SES, Gmail, Outlook and Zoho",
  description:
    "Send campaigns and transactional email through Amazon SES from your verified domain, or outreach from connected Gmail, Outlook and Zoho mailboxes.",
  path: "/",
});

export default function HomePage() {
  return (
    <>
      <JsonLd data={[organizationJsonLd, websiteJsonLd, softwareJsonLd]} />

      {/* 2 · Hero */}
      <section className="relative pb-20 pt-10 sm:pt-14" aria-labelledby="hero-title">
        <BackgroundGrid />
        <Container className="relative">
          <div className="mx-auto max-w-[860px] text-center">
            <Link
              href="/integrations"
              className="inline-flex items-center gap-2 rounded-full border border-line bg-surface/80 py-1 pl-1 pr-3 text-sm text-fg-muted shadow-xs backdrop-blur transition-colors hover:text-fg"
            >
              <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent-fg">4 providers</span>
              Amazon SES, Gmail, Outlook and Zoho in one platform
            </Link>
            <h1 id="hero-title" className="mt-6 text-balance text-[40px] font-semibold leading-[1.05] tracking-[-0.035em] text-fg sm:text-6xl">
              Email campaigns that know exactly{" "}
              <span className="bg-[image:var(--gradient-brand)] bg-clip-text text-transparent">how they&apos;re sent</span>
            </h1>
            <p className="mx-auto mt-6 max-w-[640px] text-pretty text-lg leading-8 text-fg-muted">
              Send campaigns and transactional email through Amazon SES from your verified domain, or personal outreach from your own Gmail, Outlook or Zoho mailbox. Mailer shows
              the provider behind every message.
            </p>
            <div className="mt-9 flex flex-wrap justify-center gap-3">
              <ButtonLink href={siteConfig.signUpUrl} size="lg" arrow>
                Get started free
              </ButtonLink>
              <ButtonLink href="/features" size="lg" variant="secondary">
                See how it works
              </ButtonLink>
            </div>
            <p className="mt-4 text-sm text-fg-subtle">Free plan · No card required · GST invoices in INR</p>
          </div>
          <div className="mx-auto mt-12 max-w-[1080px]">
            <HeroProductPreview />
            <p className="sr-only">
              Product preview: a campaign dashboard showing delivered, open, click and bounce metrics, an engagement chart, and the sending route Amazon SES from news@mail.brand.com.
            </p>
          </div>
        </Container>
      </section>

      {/* 3 · Trust indicators */}
      <section aria-label="Platform facts" className="border-y border-line bg-surface py-8">
        <Container>
          <TrustStrip />
        </Container>
      </section>

      {/* 4 · Problem and solution */}
      <Section labelledBy="problem-title">
        <Container>
          <SectionHeading
            id="problem-title"
            eyebrow="Why Mailer"
            title="Sending email shouldn't be a black box"
            description="Most teams juggle a marketing tool, a transactional service and their own inboxes, with no single view of how mail is sent or why it fails."
          />
          <div className="mt-14 grid gap-5 md:grid-cols-2">
            <div className="reveal rounded-2xl border border-line bg-surface p-7">
              <p className="flex items-center gap-2 text-sm font-semibold text-danger-fg">
                <AlertTriangle className="size-4" aria-hidden /> Without a clear sending layer
              </p>
              <ul className="mt-5 space-y-3.5 text-base text-fg-muted">
                <li>Newsletters go out from personal inboxes and hit provider limits mid-send.</li>
                <li>Nobody knows whether DKIM, SPF and DMARC are actually set up.</li>
                <li>Bounces and unsubscribes live in different tools and get mailed again.</li>
                <li>Reports can&apos;t say which provider sent a message or why it failed.</li>
              </ul>
            </div>
            <div className="reveal rounded-2xl border border-accent-border bg-[linear-gradient(180deg,var(--accent-soft),var(--bg-surface))] p-7">
              <p className="flex items-center gap-2 text-sm font-semibold text-accent-fg">
                <CheckCircle2 className="size-4" aria-hidden /> With Mailer
              </p>
              <ul className="mt-5 space-y-3.5 text-base text-fg">
                <li>Campaigns go through Amazon SES; mailboxes are kept for personal sends.</li>
                <li>Guided DNS setup shows the status of every authentication record.</li>
                <li>One suppression list covers every route, API and campaign.</li>
                <li>Every message carries its provider, identity and full event history.</li>
              </ul>
            </div>
          </div>
        </Container>
      </Section>

      {/* 5 · Product features */}
      <Section tone="muted" labelledBy="features-title">
        <Container>
          <SectionHeading
            id="features-title"
            eyebrow="Product"
            title="Everything between your contact list and the inbox"
            description="Set up sending, import contacts, build and test campaigns, and see what happened after you hit send."
          />
          <div className="mt-14">
            <FeatureExplorer />
          </div>
          <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <FeatureCard icon={<Globe />} title="Domain verification" href="/domain-verification">
              DKIM, custom MAIL FROM and DMARC with copy-ready records and automatic re-checks.
            </FeatureCard>
            <FeatureCard icon={<Users />} title="Contacts, lists and segments" href="/features#contacts">
              Imports with consent records, lists, segments with live counts and per-list unsubscribes.
            </FeatureCard>
            <FeatureCard icon={<FileCode2 />} title="Campaign builder" href="/email-campaigns">
              Paste or upload HTML, merge tags with fallbacks, pre-send checks and test sends.
            </FeatureCard>
            <FeatureCard icon={<BarChart3 />} title="Email analytics" href="/email-analytics">
              Delivery, engagement and reputation by campaign, domain and provider.
            </FeatureCard>
            <FeatureCard icon={<ShieldCheck />} title="Compliance built in" href="/legal/acceptable-use">
              Consent records, one-click unsubscribe, automatic suppression and complaint-rate guardrails.
            </FeatureCard>
            <FeatureCard icon={<Code2 />} title="API and webhooks" href="/docs">
              Send transactional email over REST with idempotency keys and receive signed delivery webhooks.
            </FeatureCard>
          </div>
        </Container>
      </Section>

      {/* 6 · Four-provider integrations */}
      <Section labelledBy="integrations-title">
        <Container>
          <SectionHeading
            id="integrations-title"
            eyebrow="Integrations"
            title="Four providers, two clear ways to send"
            description="Use a verified domain on Amazon SES for campaigns and transactional email. Connect a mailbox when a message should come personally from you."
          />
          <div className="mt-14">
            <ProviderGrid />
          </div>
          <div className="mt-6">
            <SendingModels />
          </div>
          <p className="reveal mx-auto mt-8 max-w-[720px] text-center text-sm leading-6 text-fg-subtle">
            Connecting a mailbox does not raise the provider&apos;s sending limits or guarantee inbox placement. Receiving mail providers decide placement based on authentication,
            engagement and your sending history.
          </p>
        </Container>
      </Section>

      {/* 7 · How it works */}
      <Section tone="muted" labelledBy="how-title">
        <Container>
          <SectionHeading id="how-title" eyebrow="How it works" title="From sign-up to first campaign in five steps" />
          <div className="mt-14">
            <HowItWorks />
          </div>
        </Container>
      </Section>

      {/* 8 · Campaign builder preview */}
      <Section labelledBy="builder-title">
        <Container>
          <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,400px)_1fr]">
            <SectionHeading
              id="builder-title"
              align="left"
              eyebrow="Campaign builder"
              title="Four steps, and nothing sent by surprise"
              description="Pick recipients, choose the sending route, add your HTML and review every check before you send. Mailer tells you why a route isn't available, before you try it."
            />
            <div className="reveal min-w-0">
              <CampaignBuilderPreview />
            </div>
          </div>
        </Container>
      </Section>

      {/* 9 · Analytics preview */}
      <Section tone="muted" labelledBy="analytics-title">
        <Container>
          <div className="grid items-center gap-12 lg:grid-cols-[1fr_minmax(0,400px)]">
            <div className="reveal order-2 min-w-0 lg:order-1">
              <AnalyticsPreview />
            </div>
            <SectionHeading
              id="analytics-title"
              className="order-1 lg:order-2"
              align="left"
              eyebrow="Analytics"
              title="See what happened, and through which provider"
              description="Delivery, opens, clicks, bounces, complaints and unsubscribes per campaign, link and recipient, with reputation signals where providers share them."
            />
          </div>
          <p className="mt-6 text-center text-xs text-fg-subtle">Preview uses sample data.</p>
        </Container>
      </Section>

      {/* 10 · Use cases */}
      <Section labelledBy="usecases-title">
        <Container>
          <SectionHeading id="usecases-title" eyebrow="Use cases" title="Built for teams that send for a living" />
          <div className="mt-12">
            <UseCaseTabs />
          </div>
          <p className="mt-8 text-center">
            <Link href="/solutions" className="text-base font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
              Explore all solutions →
            </Link>
          </p>
        </Container>
      </Section>

      {/* 11 · Pricing preview */}
      <Section tone="muted" labelledBy="pricing-title">
        <Container>
          <SectionHeading
            id="pricing-title"
            eyebrow="Pricing"
            title="Simple plans in rupees"
            description="Start free. Upgrade when your volume grows. Every plan includes Amazon SES delivery, connected mailboxes and analytics."
          />
          <div className="mt-14">
            <PricingCards />
          </div>
          <p className="mt-8 text-center">
            <Link href="/pricing" className="text-base font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
              Compare plans in detail →
            </Link>
          </p>
        </Container>
      </Section>

      {/* 12 · FAQs */}
      <Section labelledBy="faq-title">
        <Container size="prose">
          <SectionHeading id="faq-title" eyebrow="FAQ" title="Questions, answered plainly" />
          <div className="mt-12">
            <FaqList faqs={homeFaqs} />
          </div>
        </Container>
      </Section>

      {/* 13 · Final CTA (14 · footer is in the layout) */}
      <CtaSection />
    </>
  );
}

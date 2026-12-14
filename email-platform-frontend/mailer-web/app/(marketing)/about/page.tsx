import { Eye, Scale, ShieldCheck, Sparkles } from "lucide-react";
import { pageMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { Container, CtaSection, PageHero, Section, SectionHeading } from "@/components/marketing/primitives";

export const metadata = pageMetadata({
  title: "About Mailer",
  description:
    "Mailer is an email platform built in India for reliable sending through Amazon SES and connected mailboxes, with honest reporting and anti-abuse safeguards.",
  path: "/about",
});

const principles = [
  { icon: Eye, title: "Show the route", body: "Every message shows which provider sent it and from which identity. We don't hide routing behind a black box." },
  { icon: Scale, title: "Say only what's true", body: "We never promise inbox placement, and we label results by what each provider can actually measure." },
  { icon: ShieldCheck, title: "Protect shared reputation", body: "Account review, consent records, automatic suppression and complaint thresholds keep a few bad senders from hurting everyone." },
  { icon: Sparkles, title: "Make the right thing easy", body: "Guided DNS, one-click unsubscribe and pre-send checks are on by default, not hidden in settings." },
];

export default function AboutPage() {
  return (
    <>
      <PageHero
        eyebrow="About"
        title="We're building the email platform we wanted to use"
        description="Mailer brings campaigns, transactional email and personal outreach into one place, built on Amazon SES and the mailbox providers businesses already use."
        crumbs={[{ name: "About", path: "/about" }]}
      />
      <Section labelledBy="story-title">
        <Container size="prose">
          <h2 id="story-title" className="text-2xl font-semibold tracking-[-0.02em] text-fg">
            Why Mailer exists
          </h2>
          <div className="mt-5 space-y-5 text-md leading-8 text-fg-muted">
            <p>
              Growing teams usually end up with a marketing tool for newsletters, a separate service for transactional email, and people sending campaigns from their own inboxes
              when nothing else is set up. Nobody can say for certain how a message was sent, or why it didn&apos;t arrive.
            </p>
            <p>
              Mailer puts all of it behind one interface with one rule: you should always know which provider sends each message. Campaigns and transactional email go through
              Amazon SES from domains you&apos;ve verified. Personal outreach can go from your Gmail, Outlook or Zoho mailbox, within sensible limits.
            </p>
            <p>
              We host on AWS in Mumbai, bill in rupees with GST invoices, and design for India&apos;s Digital Personal Data Protection Act from the start.
            </p>
          </div>
        </Container>
      </Section>
      <Section tone="muted" labelledBy="principles-title">
        <Container>
          <SectionHeading id="principles-title" eyebrow="Principles" title="How we build" />
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {principles.map((p) => (
              <div key={p.title} className="reveal rounded-xl border border-line bg-surface p-6">
                <p.icon className="size-6 text-accent" aria-hidden />
                <h3 className="mt-4 text-base font-semibold text-fg">{p.title}</h3>
                <p className="mt-2 text-base leading-7 text-fg-muted">{p.body}</p>
              </div>
            ))}
          </div>
        </Container>
      </Section>
      <Section labelledBy="company-title">
        <Container size="prose">
          <h2 id="company-title" className="text-2xl font-semibold tracking-[-0.02em] text-fg">
            Company details
          </h2>
          <dl className="mt-6 divide-y divide-line rounded-xl border border-line bg-surface text-base">
            {[
              ["Legal entity", siteConfig.legalName],
              ["Registered office", siteConfig.legalAddress],
              ["Support", siteConfig.supportEmail],
              ["Abuse reports", siteConfig.abuseEmail],
            ].map(([k, v]) => (
              <div key={k} className="grid gap-1 px-5 py-4 sm:grid-cols-[200px_1fr]">
                <dt className="text-fg-subtle">{k}</dt>
                <dd className="text-fg">{v}</dd>
              </div>
            ))}
          </dl>
        </Container>
      </Section>
      <CtaSection />
    </>
  );
}

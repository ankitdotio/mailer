import Link from "next/link";
import {
  BarChart3,
  Bell,
  Code2,
  CreditCard,
  FileCode2,
  Filter,
  Globe,
  Inbox,
  KeyRound,
  ListChecks,
  MailX,
  Route,
  ShieldCheck,
  Timer,
  Upload,
  Users,
  Webhook,
} from "lucide-react";
import { pageMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { ButtonLink, Container, CtaSection, PageHero, Section, SectionHeading } from "@/components/marketing/primitives";
import { FeatureExplorer } from "@/components/marketing/previews";

export const metadata = pageMetadata({
  title: "Features",
  description:
    "Explore Mailer's features: domain verification, connected mailboxes, contact imports with consent, campaign builder, scheduling, analytics, suppression, API and webhooks.",
  path: "/features",
});

const groups = [
  {
    id: "sending",
    title: "Sending setup",
    intro: "Two ways to send, both visible on every message.",
    items: [
      { icon: Globe, title: "Verified domains on Amazon SES", body: "Add a domain, publish DKIM, MAIL FROM and DMARC records, and Mailer checks them automatically.", href: "/domain-verification" },
      { icon: Inbox, title: "Connected mailboxes", body: "Approve send-only access to Gmail, Outlook or Zoho for personal outreach and test sends.", href: "/integrations" },
      { icon: Route, title: "Route eligibility", body: "Before you send, Mailer shows which routes are eligible, which are limited and why some are blocked." },
      { icon: KeyRound, title: "Sender identities", body: "From name, from address and reply-to, each tied to exactly one verified domain or connected mailbox." },
    ],
  },
  {
    id: "contacts",
    title: "Contacts and audiences",
    intro: "Clean data in, so clean data goes out.",
    items: [
      { icon: Upload, title: "CSV and Excel imports", body: "Map columns, run the import in the background and get a summary of imported, invalid, duplicate and suppressed rows." },
      { icon: ListChecks, title: "Consent records", body: "Every import records who confirmed consent, when and from which file." },
      { icon: Users, title: "Lists", body: "Organise subscribers into lists with their own subscription status and unsubscribes." },
      { icon: Filter, title: "Segments", body: "Filter by any field, such as city or signup date, and see the live recipient count." },
    ],
  },
  {
    id: "campaigns",
    title: "Campaigns",
    intro: "Build in four steps; check everything before it leaves.",
    items: [
      { icon: FileCode2, title: "HTML in, ready to send", body: "Paste HTML or upload a .zip. Mailer inlines CSS, hosts images and sanitises code.", href: "/email-campaigns" },
      { icon: ListChecks, title: "Pre-send checks", body: "Broken links, missing alt text, large size, spammy subjects and missing unsubscribe links." },
      { icon: Timer, title: "Scheduling", body: "Send now or schedule with a date, time and timezone. Pause or cancel while sending." },
      { icon: MailX, title: "Unsubscribe and footer", body: "One-click unsubscribe headers and a compliant footer with your physical address are added automatically." },
    ],
  },
  {
    id: "insights",
    title: "Analytics and deliverability",
    intro: "Know what happened after you hit send.",
    items: [
      { icon: BarChart3, title: "Campaign reports", body: "Sent, delivered, opens, clicks, bounces, complaints and unsubscribes, plus link and recipient detail.", href: "/email-analytics" },
      { icon: Route, title: "Provider breakdown", body: "Compare volume and results by provider, domain and mailbox." },
      { icon: ShieldCheck, title: "Reputation signals", body: "Bounce and complaint rates against thresholds, plus provider data where available." },
      { icon: Bell, title: "Alerts", body: "Notifications for high bounce rates, expiring mailbox connections, low credits and finished campaigns." },
    ],
  },
  {
    id: "developers",
    title: "Developers and teams",
    intro: "Automate sending and work together safely.",
    items: [
      { icon: Code2, title: "REST API", body: "Send transactional email with idempotency keys and look up any message's status.", href: "/docs" },
      { icon: Webhook, title: "Signed webhooks", body: "Receive delivery, bounce, complaint, open and click events with retries." },
      { icon: Users, title: "Roles and audit log", body: "Owner, Admin, Editor and Viewer roles, with a log of who changed what." },
      { icon: CreditCard, title: "Billing in INR", body: "Razorpay checkout with UPI, cards and netbanking, and GST invoices.", href: "/pricing" },
    ],
  },
];

export default function FeaturesPage() {
  return (
    <>
      <PageHero
        eyebrow="Features"
        title="Everything you need to send email you can stand behind"
        description="Mailer covers the whole path from a verified domain to a campaign report, and shows the provider behind every message along the way."
        crumbs={[{ name: "Features", path: "/features" }]}
        actions={
          <>
            <ButtonLink href={siteConfig.signUpUrl} arrow>
              Get started free
            </ButtonLink>
            <ButtonLink href="/pricing" variant="secondary">
              See pricing
            </ButtonLink>
          </>
        }
      >
        <nav aria-label="On this page" className="flex flex-wrap gap-2">
          {groups.map((g) => (
            <a key={g.id} href={`#${g.id}`} className="rounded-full border border-line bg-surface px-3.5 py-1.5 text-sm font-medium text-fg-muted shadow-xs hover:text-fg">
              {g.title}
            </a>
          ))}
        </nav>
      </PageHero>

      <Section labelledBy="tour-title">
        <Container>
          <SectionHeading id="tour-title" eyebrow="Product tour" title="A closer look" description="Select a feature to see how it appears in Mailer." />
          <div className="mt-12">
            <FeatureExplorer />
          </div>
        </Container>
      </Section>

      {groups.map((g, i) => (
        <Section key={g.id} id={g.id} tone={i % 2 === 0 ? "muted" : "default"} labelledBy={`${g.id}-title`} className="scroll-mt-16">
          <Container>
            <div className="grid gap-10 lg:grid-cols-[300px_1fr]">
              <div>
                <h2 id={`${g.id}-title`} className="text-2xl font-semibold tracking-[-0.02em] text-fg">
                  {g.title}
                </h2>
                <p className="mt-2 text-base text-fg-muted">{g.intro}</p>
              </div>
              <ul className="grid gap-x-8 gap-y-8 sm:grid-cols-2">
                {g.items.map((it) => (
                  <li key={it.title} className="reveal flex gap-4">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-accent shadow-xs">
                      <it.icon className="size-5" aria-hidden />
                    </span>
                    <div>
                      <h3 className="text-base font-semibold text-fg">{it.title}</h3>
                      <p className="mt-1 text-base leading-7 text-fg-muted">{it.body}</p>
                      {it.href && (
                        <Link href={it.href} className="mt-1 inline-block text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
                          Learn more →
                        </Link>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </Container>
        </Section>
      ))}

      <CtaSection />
    </>
  );
}

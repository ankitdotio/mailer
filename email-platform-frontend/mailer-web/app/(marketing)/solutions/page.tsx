import Link from "next/link";
import { Building2, Code2, Megaphone, ShoppingBag, Users2, Handshake } from "lucide-react";
import { pageMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { ButtonLink, CheckList, Container, CtaSection, PageHero, Section, SectionHeading } from "@/components/marketing/primitives";
import { useCases } from "@/lib/content";

export const metadata = pageMetadata({
  title: "Solutions for SaaS, e-commerce, agencies and sales teams",
  description:
    "How SaaS companies, D2C brands, agencies and sales teams use Mailer for campaigns, transactional email and personal outreach across four providers.",
  path: "/solutions",
});

const icons = [Code2, ShoppingBag, Building2, Handshake];

const teams = [
  { icon: Megaphone, title: "Marketing teams", body: "Plan, test and schedule campaigns with segments, previews and reports by link and recipient.", links: [["Email campaigns", "/email-campaigns"], ["Email analytics", "/email-analytics"]] },
  { icon: Code2, title: "Engineering teams", body: "Send transactional email over REST with idempotency keys and consume signed delivery webhooks.", links: [["Documentation", "/docs"], ["Amazon SES", "/integrations/amazon-ses"]] },
  { icon: Users2, title: "Sales and founders", body: "Send personal follow-ups from a connected mailbox while Mailer keeps volumes inside safe daily caps.", links: [["Gmail", "/integrations/gmail"], ["Microsoft Outlook", "/integrations/microsoft-outlook"]] },
];

export default function SolutionsPage() {
  return (
    <>
      <PageHero
        eyebrow="Solutions"
        title="One sending platform for every team that emails customers"
        description="Mailer fits how different teams send: campaigns through Amazon SES, transactional email through the API, and personal outreach through connected mailboxes."
        crumbs={[{ name: "Solutions", path: "/solutions" }]}
        actions={
          <ButtonLink href={siteConfig.signUpUrl} arrow>
            Get started free
          </ButtonLink>
        }
      />

      <Section labelledBy="industries-title">
        <Container>
          <SectionHeading id="industries-title" eyebrow="By business" title="Built for how you send" />
          <div className="mt-12 grid gap-5 md:grid-cols-2">
            {useCases.map((u, i) => {
              const Icon = icons[i]!;
              return (
                <article key={u.id} id={u.id} className="reveal scroll-mt-20 rounded-2xl border border-line bg-surface p-7 shadow-xs">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-accent-soft text-accent">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <p className="mt-5 text-sm font-semibold text-accent-fg">{u.label}</p>
                  <h3 className="mt-1 text-xl font-semibold tracking-[-0.01em] text-fg">{u.title}</h3>
                  <p className="mt-3 text-base leading-7 text-fg-muted">{u.body}</p>
                  <CheckList className="mt-5" items={u.points} />
                </article>
              );
            })}
          </div>
        </Container>
      </Section>

      <Section tone="muted" labelledBy="teams-title">
        <Container>
          <SectionHeading id="teams-title" eyebrow="By team" title="Every team gets the route that suits it" />
          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {teams.map((t) => (
              <article key={t.title} className="reveal rounded-xl border border-line bg-surface p-6">
                <t.icon className="size-6 text-accent" aria-hidden />
                <h3 className="mt-4 text-base font-semibold text-fg">{t.title}</h3>
                <p className="mt-2 text-base leading-7 text-fg-muted">{t.body}</p>
                <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1">
                  {t.links.map(([label, href]) => (
                    <li key={href}>
                      <Link href={href!} className="text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
                        {label} →
                      </Link>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </Container>
      </Section>

      <CtaSection />
    </>
  );
}

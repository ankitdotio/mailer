import Link from "next/link";
import { AlertTriangle, CheckCircle2, Lock, XCircle } from "lucide-react";
import { ProviderLogo } from "@mailer/ui";
import { providerPages } from "@/lib/content";
import { siteConfig } from "@/lib/site";
import { ButtonLink, Container, CtaSection, FaqList, PageHero, Section, SectionHeading } from "@/components/marketing/primitives";
import { DomainPreview, OAuthConnectionCard } from "@/components/marketing/domain-preview";

/** Integration detail page body, shared by the Next.js route and the single-file preview. */
export function ProviderDetail({ slug }: { slug: string }) {
  const p = providerPages.find((x) => x.slug === slug);
  if (!p) return null;
  const others = providerPages.filter((x) => x.slug !== p.slug);
  const mailbox = p.model === "mailbox";

  return (
    <>
      <PageHero
        eyebrow={mailbox ? `${p.short} · Connected mailbox` : "Amazon SES · Verified domain"}
        title={p.title}
        description={p.summary}
        crumbs={[
          { name: "Integrations", path: "/integrations" },
          { name: p.name, path: `/integrations/${p.slug}` },
        ]}
        actions={
          <>
            <ButtonLink href={siteConfig.signUpUrl} arrow>
              {mailbox ? `Connect ${p.short}` : "Verify a domain"}
            </ButtonLink>
            <ButtonLink href="/integrations" variant="secondary">
              Compare integrations
            </ButtonLink>
          </>
        }
      >
        {mailbox ? (
          <div className="max-w-[760px]">
            <OAuthConnectionCard
              connection={{
                provider: p.id as "gmail",
                email: p.id === "zoho" ? "you@yourbrand.in" : "you@yourbrand.com",
                state: "connected",
                connectedAt: "today",
                sentToday: 38,
                dataCenter: p.id === "zoho" ? "India" : undefined,
                scopes: p.permissions,
              }}
            />
            <p className="mt-2 text-xs text-fg-subtle">Example connection.</p>
          </div>
        ) : (
          <DomainPreview />
        )}
      </PageHero>

      <Section labelledBy="fit-title">
        <Container size="narrow">
          <SectionHeading id="fit-title" title={`When to use ${p.short}`} />
          <div className="mt-10 grid gap-5 md:grid-cols-2">
            <div className="rounded-xl border border-line bg-surface p-6">
              <h3 className="flex items-center gap-2 text-base font-semibold text-fg">
                <CheckCircle2 className="size-5 text-success" aria-hidden /> Good fit
              </h3>
              <ul className="mt-4 space-y-2.5 text-base text-fg-muted">
                {p.bestFor.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-line bg-surface p-6">
              <h3 className="flex items-center gap-2 text-base font-semibold text-fg">
                <XCircle className="size-5 text-fg-subtle" aria-hidden /> Not the right route for
              </h3>
              <ul className="mt-4 space-y-2.5 text-base text-fg-muted">
                {p.notFor.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            </div>
          </div>
        </Container>
      </Section>

      <Section tone="muted" labelledBy="setup-title">
        <Container size="narrow">
          <SectionHeading id="setup-title" eyebrow="Setup" title={`Set up ${p.short} in ${p.setup.length} steps`} />
          <ol className="mt-12 space-y-4">
            {p.setup.map((s, i) => (
              <li key={s.title} className="reveal flex gap-5 rounded-xl border border-line bg-surface p-6">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft font-mono text-sm font-semibold text-accent-fg">{i + 1}</span>
                <div>
                  <h3 className="text-base font-semibold text-fg">{s.title}</h3>
                  <p className="mt-1 text-base leading-7 text-fg-muted">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </Container>
      </Section>

      <Section labelledBy="limits-title">
        <Container size="narrow">
          <div className="grid gap-8 md:grid-cols-2">
            {mailbox && (
              <div>
                <h2 id="perm-title" className="flex items-center gap-2 text-xl font-semibold text-fg">
                  <Lock className="size-5 text-accent" aria-hidden /> Permissions Mailer requests
                </h2>
                <ul className="mt-5 space-y-3">
                  {p.permissions.map((s) => (
                    <li key={s.scope} className="rounded-lg border border-line bg-surface p-4">
                      <code className="font-mono text-sm font-medium text-fg">{s.scope}</code>
                      <p className="mt-1 text-sm text-fg-muted">{s.why}</p>
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-sm text-fg-subtle">Mailer does not request permission to read, modify or delete your email. Tokens are encrypted at rest and deleted when you disconnect.</p>
              </div>
            )}
            <div className={mailbox ? "" : "md:col-span-2"}>
              <h2 id="limits-title" className="flex items-center gap-2 text-xl font-semibold text-fg">
                <AlertTriangle className="size-5 text-warning" aria-hidden /> Limits and policies
              </h2>
              <p className="mt-5 text-base leading-7 text-fg-muted">{p.limits}</p>
              <p className="mt-4 text-base leading-7 text-fg-muted">
                No integration guarantees inbox placement. Receiving providers decide based on authentication, engagement, list quality and sending history. See our{" "}
                <Link href="/legal/acceptable-use" className="text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
                  anti-spam and acceptable-use policy
                </Link>
                .
              </p>
            </div>
          </div>
        </Container>
      </Section>

      <Section tone="muted" labelledBy="faq-title">
        <Container size="prose">
          <SectionHeading id="faq-title" title={`${p.short} integration FAQs`} />
          <div className="mt-10">
            <FaqList faqs={p.faqs} />
          </div>
        </Container>
      </Section>

      <Section labelledBy="others-title">
        <Container size="narrow">
          <h2 id="others-title" className="text-xl font-semibold text-fg">
            Other integrations
          </h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-3">
            {others.map((o) => (
              <li key={o.slug}>
                <Link
                  href={`/integrations/${o.slug}`}
                  className="flex items-center gap-3 rounded-xl border border-line bg-surface p-4 transition-colors hover:border-line-strong focus-visible:shadow-[var(--ring-focus)] focus-visible:outline-none"
                >
                  <ProviderLogo provider={o.id} size={36} />
                  <span>
                    <span className="block text-base font-medium text-fg">{o.short}</span>
                    <span className="block text-xs text-fg-subtle">{o.model === "domain" ? "Verified domain" : "Connected mailbox"}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Container>
      </Section>

      <CtaSection />
    </>
  );
}

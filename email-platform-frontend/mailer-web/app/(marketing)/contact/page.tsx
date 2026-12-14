import { LifeBuoy, Mail, ShieldAlert, Lock } from "lucide-react";
import { pageMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { Container, PageHero, Section } from "@/components/marketing/primitives";
import { ContactForm } from "@/components/marketing/contact-form";

export const metadata = pageMetadata({
  title: "Contact sales and support",
  description: "Contact the Mailer team for sales questions, onboarding help, support, abuse reports or privacy requests. We reply by email on business days.",
  path: "/contact",
});

const channels = [
  { icon: Mail, title: "Sales", body: "Plans, volume pricing and procurement.", email: siteConfig.salesEmail },
  { icon: LifeBuoy, title: "Support", body: "Help with your account, domains or campaigns.", email: siteConfig.supportEmail },
  { icon: ShieldAlert, title: "Report abuse", body: "Received unwanted email sent through Mailer?", email: siteConfig.abuseEmail },
  { icon: Lock, title: "Privacy", body: "Data access, correction and deletion requests.", email: siteConfig.privacyEmail },
];

export default function ContactPage() {
  return (
    <>
      <PageHero
        eyebrow="Contact"
        title="Talk to the Mailer team"
        description="Tell us what you're sending and we'll help you choose a plan and set it up properly. We reply by email on business days."
        crumbs={[{ name: "Contact", path: "/contact" }]}
      />
      <Section>
        <Container>
          <div className="grid gap-12 lg:grid-cols-[1fr_380px]">
            <div className="rounded-2xl border border-line bg-surface p-6 shadow-xs sm:p-8">
              <h2 className="text-xl font-semibold text-fg">Send us a message</h2>
              <p className="mt-1 text-base text-fg-muted">Fields marked * are required.</p>
              <div className="mt-6">
                <ContactForm />
              </div>
            </div>
            <aside aria-label="Other ways to reach us" className="space-y-4">
              {channels.map((c) => (
                <div key={c.title} className="flex gap-4 rounded-xl border border-line bg-surface p-5">
                  <c.icon className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
                  <div>
                    <h2 className="text-base font-semibold text-fg">{c.title}</h2>
                    <p className="mt-0.5 text-sm text-fg-muted">{c.body}</p>
                    <a href={`mailto:${c.email}`} className="mt-1.5 inline-block text-sm font-medium text-accent-fg underline decoration-accent-fg/40 underline-offset-2 hover:decoration-accent-fg">
                      {c.email}
                    </a>
                  </div>
                </div>
              ))}
            </aside>
          </div>
        </Container>
      </Section>
    </>
  );
}

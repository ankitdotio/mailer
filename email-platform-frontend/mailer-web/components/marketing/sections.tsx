import Link from "next/link";
import { ArrowRight, Check, Cloud, KeyRound, Lock, MailX, MapPin, ShieldCheck } from "lucide-react";
import { Badge, ProviderLogo, cn } from "@mailer/ui";
import { plans, pricesFinal, providerPages } from "@/lib/content";

/** Trust indicators: only verifiable product facts — no invented logos, ratings or user counts. */
export function TrustStrip() {
  const items = [
    { icon: Cloud, label: "Delivery on Amazon SES" },
    { icon: MapPin, label: "Hosted in AWS Mumbai (ap-south-1)" },
    { icon: KeyRound, label: "OAuth 2.0, send-only scopes" },
    { icon: MailX, label: "RFC 8058 one-click unsubscribe" },
    { icon: Lock, label: "Encrypted tokens at rest" },
    { icon: ShieldCheck, label: "DPDP-ready export and deletion" },
  ];
  return (
    <ul aria-label="How Mailer is built" className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
      {items.map(({ icon: Icon, label }) => (
        <li key={label} className="flex items-center gap-2.5 text-sm text-fg-muted">
          <Icon className="size-4 shrink-0 text-fg-subtle" aria-hidden />
          {label}
        </li>
      ))}
    </ul>
  );
}

export function ProviderGrid({ compact }: { compact?: boolean }) {
  return (
    <ul className={cn("grid gap-4 sm:grid-cols-2", compact ? "lg:grid-cols-4" : "lg:grid-cols-4")}>
      {providerPages.map((p) => (
        <li key={p.id} className="reveal">
          <Link
            href={`/integrations/${p.slug}`}
            className="group flex h-full flex-col rounded-xl border border-line bg-surface p-5 shadow-xs outline-none transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-md focus-visible:shadow-[var(--ring-focus)]"
          >
            <div className="flex items-start justify-between">
              <ProviderLogo provider={p.id} size={44} />
              <Badge tone={p.model === "domain" ? "accent" : "secondary"} size="sm">
                {p.model === "domain" ? "Verified domain" : "Connected mailbox"}
              </Badge>
            </div>
            <h3 className="mt-5 text-base font-semibold text-fg">{p.name}</h3>
            <p className="mt-1.5 flex-1 text-sm leading-6 text-fg-muted">
              {p.model === "domain"
                ? "Campaigns, newsletters and transactional email from your verified domain, with full delivery events."
                : `One-to-one and small outreach from your ${p.short} mailbox. ${p.short}'s limits apply; Mailer caps volume lower.`}
            </p>
            <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-accent-fg">
              {p.short} integration <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function HowItWorks() {
  const steps = [
    { n: "01", title: "Create your workspace", body: "Sign up, add business details and accept the anti-spam policy. New accounts start with a modest daily limit during a short review." },
    { n: "02", title: "Verify a domain or connect a mailbox", body: "Publish the DNS records Mailer shows for Amazon SES, or approve send-only access to Gmail, Outlook or Zoho." },
    { n: "03", title: "Import contacts with consent", body: "Upload a CSV or Excel file, map columns and confirm consent. Duplicates and suppressed addresses are skipped." },
    { n: "04", title: "Build, test and send", body: "Paste HTML or use a template, preview on desktop and mobile, send a test, then send now or schedule." },
    { n: "05", title: "Measure and improve", body: "Track delivery, opens, clicks, bounces and complaints by campaign and by provider. Problem addresses are suppressed automatically." },
  ];
  return (
    <ol className="relative grid gap-4 md:grid-cols-5">
      <div aria-hidden className="absolute left-0 right-0 top-6 hidden h-px bg-[linear-gradient(90deg,transparent,var(--border-strong)_10%,var(--border-strong)_90%,transparent)] md:block" />
      {steps.map((s) => (
        <li key={s.n} className="reveal relative">
          <span className="relative flex size-12 items-center justify-center rounded-full border border-line bg-surface font-mono text-sm font-semibold text-accent-fg shadow-sm">{s.n}</span>
          <h3 className="mt-5 text-base font-semibold text-fg">{s.title}</h3>
          <p className="mt-2 text-sm leading-6 text-fg-muted">{s.body}</p>
        </li>
      ))}
    </ol>
  );
}

export function PricingCards({ headingLevel = 3 }: { headingLevel?: 2 | 3 }) {
  const H = headingLevel === 2 ? "h2" : "h3";
  return (
    <>
    {!pricesFinal && <p className="mb-4 text-center text-sm text-fg-subtle">Prices shown are placeholders while pricing is finalised. Checkout always shows the final amount before you pay.</p>}
    <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
      {plans.map((p) => (
        <div
          key={p.id}
          className={cn(
            "reveal relative flex flex-col rounded-2xl border bg-surface p-6 shadow-xs",
            p.highlight ? "border-accent shadow-[0_0_0_1px_var(--accent),0_16px_40px_-12px_rgb(79_70_229/0.3)]" : "border-line",
          )}
        >
          {p.highlight && (
            <span className="absolute -top-3 left-6 rounded-full bg-accent px-2.5 py-0.5 text-xs font-semibold text-white">Most popular</span>
          )}
          <H className="text-base font-semibold text-fg">{p.name}</H>
          <p className="mt-1 min-h-10 text-sm text-fg-muted">{p.description}</p>
          <p className="mt-5 flex items-baseline gap-1.5">
            <span className="tabular text-4xl font-semibold tracking-[-0.03em] text-fg">{p.price}</span>
            <span className="text-sm text-fg-subtle">{p.period}</span>
          </p>
          <p className="mt-1 text-xs text-fg-subtle">{p.price === "₹0" ? "No card required" : p.price.startsWith("₹") ? "+ GST, billed monthly" : "Billed annually in INR"}</p>
          <Link
            href={p.href}
            className={cn(
              "mt-6 inline-flex h-10 items-center justify-center rounded-lg text-base font-medium outline-none transition-colors focus-visible:shadow-[var(--ring-focus)]",
              p.highlight ? "bg-accent text-white hover:bg-accent-hover" : "border border-line bg-surface text-fg hover:bg-subtle",
            )}
          >
            {p.cta}
          </Link>
          <ul className="mt-6 space-y-2.5 border-t border-line-subtle pt-6">
            {p.features.map((f) => (
              <li key={f} className="flex gap-2 text-sm text-fg-muted">
                <Check className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                {f}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
    </>
  );
}

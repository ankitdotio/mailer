import Link from "next/link";
import { ArrowRight, Check, ChevronDown } from "lucide-react";
import { cn } from "@mailer/ui";
import { JsonLd } from "@/components/json-ld";
import { breadcrumbJsonLd, faqJsonLd } from "@/lib/seo";
import { siteConfig } from "@/lib/site";

export function Container({ className, children, size = "default" }: { className?: string; children: React.ReactNode; size?: "default" | "narrow" | "prose" }) {
  return (
    <div className={cn("mx-auto w-full px-4 sm:px-6 lg:px-8", size === "default" && "max-w-[1200px]", size === "narrow" && "max-w-[960px]", size === "prose" && "max-w-[760px]", className)}>
      {children}
    </div>
  );
}

export function Section({ id, className, children, tone = "default", labelledBy }: { id?: string; className?: string; children: React.ReactNode; tone?: "default" | "muted" | "dark"; labelledBy?: string }) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      className={cn(
        "py-20 sm:py-24",
        tone === "muted" && "border-y border-line bg-surface",
        tone === "dark" && "bg-[#0B0F19] text-white",
        className,
      )}
    >
      {children}
    </section>
  );
}

export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-xs font-semibold uppercase tracking-[0.1em] text-accent-fg", className)}>{children}</p>;
}

export function SectionHeading({
  id,
  eyebrow,
  title,
  description,
  align = "center",
  className,
}: {
  id?: string;
  eyebrow?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  align?: "center" | "left";
  className?: string;
}) {
  return (
    <div className={cn("reveal max-w-[720px]", align === "center" && "mx-auto text-center", className)}>
      {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
      <h2 id={id} className="mt-3 text-balance text-3xl font-semibold tracking-[-0.025em] text-fg sm:text-4xl">
        {title}
      </h2>
      {description && <p className="mt-4 text-pretty text-md leading-7 text-fg-muted">{description}</p>}
    </div>
  );
}

export function ButtonLink({
  href,
  children,
  variant = "primary",
  size = "md",
  className,
  arrow,
}: {
  href: string;
  children: React.ReactNode;
  variant?: "primary" | "secondary" | "ghost" | "light";
  size?: "md" | "lg";
  className?: string;
  arrow?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "group inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg font-medium outline-none transition-[background-color,border-color,color,box-shadow] duration-150 focus-visible:shadow-[var(--ring-focus)]",
        size === "md" ? "h-10 px-4 text-base" : "h-12 px-6 text-md",
        variant === "primary" &&
          "bg-accent text-white shadow-[0_1px_2px_rgb(17_24_39/0.1),inset_0_1px_0_rgb(255_255_255/0.15)] hover:bg-accent-hover",
        variant === "secondary" && "border border-line bg-surface text-fg shadow-xs hover:border-line-strong hover:bg-subtle",
        variant === "ghost" && "text-fg-muted hover:bg-hover hover:text-fg",
        variant === "light" && "bg-white text-[#111827] hover:bg-white/90",
        className,
      )}
    >
      {children}
      {arrow && <ArrowRight className="size-4 transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden />}
    </Link>
  );
}

export function CheckList({ items, className }: { items: React.ReactNode[]; className?: string }) {
  return (
    <ul className={cn("space-y-2.5", className)}>
      {items.map((it, i) => (
        <li key={i} className="flex gap-2.5 text-base text-fg-muted">
          <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
            <Check className="size-3" strokeWidth={3} aria-hidden />
          </span>
          <span>{it}</span>
        </li>
      ))}
    </ul>
  );
}

/** Standard hero for inner pages, with breadcrumb + BreadcrumbList JSON-LD. */
export function PageHero({
  eyebrow,
  title,
  description,
  crumbs,
  actions,
  children,
}: {
  eyebrow?: string;
  title: React.ReactNode;
  description: React.ReactNode;
  crumbs: { name: string; path: string }[];
  actions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const all = [{ name: "Home", path: "/" }, ...crumbs];
  return (
    <section className="relative overflow-hidden border-b border-line pb-16 pt-10 sm:pb-20">
      <BackgroundGrid />
      <JsonLd data={breadcrumbJsonLd(all)} />
      <Container className="relative">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-fg-subtle">
            {all.map((c, i) => (
              <li key={c.path} className="flex items-center gap-1.5">
                {i < all.length - 1 ? (
                  <>
                    <Link href={c.path} className="rounded-xs hover:text-fg focus-visible:shadow-[var(--ring-focus)] focus-visible:outline-none">
                      {c.name}
                    </Link>
                    <span aria-hidden>/</span>
                  </>
                ) : (
                  <span aria-current="page" className="text-fg-muted">
                    {c.name}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>
        <div className="mt-10 max-w-[760px]">
          {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
          <h1 className="mt-3 text-balance text-4xl font-semibold tracking-[-0.03em] text-fg sm:text-5xl sm:leading-[1.08]">{title}</h1>
          <p className="mt-5 text-pretty text-lg leading-8 text-fg-muted">{description}</p>
          {actions && <div className="mt-8 flex flex-wrap gap-3">{actions}</div>}
        </div>
        {children && <div className="mt-14">{children}</div>}
      </Container>
    </section>
  );
}

export function BackgroundGrid({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      <div className="absolute inset-0 bg-[linear-gradient(to_right,var(--border-subtle)_1px,transparent_1px),linear-gradient(to_bottom,var(--border-subtle)_1px,transparent_1px)] bg-[size:56px_56px] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_0%,#000_40%,transparent_100%)]" />
      <div className="absolute -top-40 left-1/2 h-[480px] w-[900px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgb(99_102_241/0.16),transparent)]" />
    </div>
  );
}

export function FaqList({ faqs, withSchema = true }: { faqs: { q: string; a: string }[]; withSchema?: boolean }) {
  return (
    <div className="divide-y divide-line rounded-xl border border-line bg-surface">
      {withSchema && <JsonLd data={faqJsonLd(faqs)} />}
      {faqs.map((f) => (
        <details key={f.q} className="group px-5 py-1 sm:px-6 [&_summary::-webkit-details-marker]:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-md py-4 text-left text-base font-medium text-fg outline-none focus-visible:shadow-[var(--ring-focus)]">
            <h3 className="text-base font-medium">{f.q}</h3>
            <ChevronDown className="size-4 shrink-0 text-fg-subtle transition-transform duration-200 group-open:rotate-180" aria-hidden />
          </summary>
          <p className="pb-5 pr-8 text-base leading-7 text-fg-muted">{f.a}</p>
        </details>
      ))}
    </div>
  );
}

export function CtaSection({
  title = "Start with a verified domain. Add mailboxes when you need them.",
  description = "Create a free account, verify your domain and send your first test campaign through Amazon SES.",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <section aria-labelledby="cta-title" className="px-4 py-20 sm:px-6 lg:px-8">
      <div className="relative mx-auto max-w-[1200px] overflow-hidden rounded-2xl bg-[#0B0F19] px-6 py-16 ring-1 ring-white/10 text-center sm:px-12">
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_0%,rgb(99_102_241/0.45),transparent_70%)]" />
        <div aria-hidden className="absolute inset-0 bg-[linear-gradient(to_right,rgb(255_255_255/0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.05)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_60%_70%_at_50%_0%,#000,transparent)]" />
        <div className="relative mx-auto max-w-[640px]">
          <h2 id="cta-title" className="text-balance text-3xl font-semibold tracking-[-0.025em] text-white sm:text-4xl">
            {title}
          </h2>
          <p className="mt-4 text-md leading-7 text-white/70">{description}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <ButtonLink href={siteConfig.signUpUrl} variant="light" size="lg" arrow>
              Get started free
            </ButtonLink>
            <Link
              href="/contact"
              className="inline-flex h-12 items-center rounded-lg border border-white/20 px-6 text-md font-medium text-white transition-colors hover:bg-white/10 focus-visible:shadow-[var(--ring-focus)] focus-visible:outline-none"
            >
              Talk to us
            </Link>
          </div>
          <p className="mt-5 text-sm text-white/50">No card required for the Free plan.</p>
        </div>
      </div>
    </section>
  );
}

export function FeatureCard({ icon, title, children, href }: { icon: React.ReactNode; title: string; children: React.ReactNode; href?: string }) {
  const body = (
    <>
      <span className="flex size-10 items-center justify-center rounded-lg border border-line bg-gradient-to-b from-surface to-subtle text-accent shadow-xs [&_svg]:size-5">{icon}</span>
      <h3 className="mt-5 text-base font-semibold text-fg">{title}</h3>
      <p className="mt-2 text-base leading-7 text-fg-muted">{children}</p>
      {href && (
        <span className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-accent-fg">
          Learn more <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </span>
      )}
    </>
  );
  const cls = "reveal group block h-full rounded-xl border border-line bg-surface p-6 shadow-xs transition-[border-color,box-shadow,transform] duration-200";
  return href ? (
    <Link href={href} className={cn(cls, "hover:-translate-y-0.5 hover:border-line-strong hover:shadow-md focus-visible:shadow-[var(--ring-focus)] focus-visible:outline-none")}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

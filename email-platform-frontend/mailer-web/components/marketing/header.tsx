"use client";

import * as React from "react";
import { useOnChange } from "@/lib/use-on-change";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, ChevronDown, Globe, LayoutGrid, Menu, Send, X } from "lucide-react";
import { cn, ProviderLogo, type ProviderId } from "@mailer/ui";
import { integrationsNav, mainNav, productNav, siteConfig } from "@/lib/site";
import { Logo } from "./logo";
import { ThemeToggle } from "@/components/theme-toggle";

const productIcons = [LayoutGrid, Send, BarChart3, Globe];
const providerIds: (ProviderId | null)[] = [null, "ses", "gmail", "microsoft", "zoho"];

type MenuKey = "product" | "integrations" | null;

export function SiteHeader() {
  const pathname = usePathname();
  const [open, setOpen] = React.useState<MenuKey>(null);
  const [mobile, setMobile] = React.useState(false);
  const [scrolled, setScrolled] = React.useState(false);
  const navRef = React.useRef<HTMLElement>(null);

  React.useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close menus on route change, Escape and outside click.
  useOnChange([pathname], () => {
    setOpen(null);
    setMobile(false);
  });
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(null);
        setMobile(false);
      }
    };
    const onClick = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onClick);
    };
  }, []);
  React.useEffect(() => {
    document.body.style.overflow = mobile ? "hidden" : "";
  }, [mobile]);

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname?.startsWith(href));
  const linkCls = (active?: boolean) =>
    cn(
      "inline-flex h-9 items-center gap-1 rounded-md px-3 text-base font-medium outline-none transition-colors focus-visible:shadow-[var(--ring-focus)]",
      active ? "text-fg" : "text-fg-muted hover:text-fg",
    );

  return (
    <header
      className={cn(
        "sticky top-0 z-40 border-b transition-[background-color,border-color,backdrop-filter] duration-200",
        scrolled || mobile ? "border-line bg-canvas/85 backdrop-blur-lg" : "border-transparent bg-transparent",
      )}
    >
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2 focus:shadow-md">
        Skip to content
      </a>
      <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-6 px-4 sm:px-6 lg:px-8">
        <Link href="/" aria-label={`${siteConfig.name} home`} className="rounded-md outline-none focus-visible:shadow-[var(--ring-focus)]">
          <Logo />
        </Link>

        <nav ref={navRef} aria-label="Main" className="hidden flex-1 lg:block">
          <ul className="flex items-center gap-0.5">
            {(["product", "integrations"] as const).map((key) => {
              const items = key === "product" ? productNav : integrationsNav;
              const label = key === "product" ? "Product" : "Integrations";
              const active = items.some((i) => isActive(i.href));
              return (
                <li key={key} className="relative">
                  <button
                    type="button"
                    className={linkCls(active || open === key)}
                    aria-expanded={open === key}
                    aria-controls={`menu-${key}`}
                    onClick={() => setOpen((o) => (o === key ? null : key))}
                    onMouseEnter={() => setOpen(key)}
                  >
                    {label}
                    <ChevronDown className={cn("size-3.5 transition-transform duration-150", open === key && "rotate-180")} aria-hidden />
                  </button>
                  {open === key && (
                    <div
                      id={`menu-${key}`}
                      onMouseLeave={() => setOpen(null)}
                      className="absolute left-0 top-full w-[420px] animate-pop-in pt-2"
                    >
                      <ul className="rounded-xl border border-line bg-raised p-2 shadow-lg">
                        {items.map((it, i) => {
                          const Icon = productIcons[i];
                          const pid = providerIds[i];
                          return (
                            <li key={it.href}>
                              <Link
                                href={it.href}
                                className="flex items-start gap-3 rounded-lg p-2.5 outline-none transition-colors hover:bg-hover focus-visible:bg-hover"
                              >
                                {key === "integrations" && pid ? (
                                  <ProviderLogo provider={pid} size={36} />
                                ) : (
                                  <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-line bg-subtle text-accent">
                                    {key === "product" && Icon ? <Icon className="size-4" /> : <LayoutGrid className="size-4" />}
                                  </span>
                                )}
                                <span>
                                  <span className="block text-base font-medium text-fg">{it.label}</span>
                                  <span className="block text-sm text-fg-muted">{it.description}</span>
                                </span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </li>
              );
            })}
            {mainNav.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className={linkCls(isActive(l.href))} aria-current={isActive(l.href) ? "page" : undefined}>
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="ml-auto hidden items-center gap-2 lg:flex">
          <ThemeToggle />
          <Link href={siteConfig.signInUrl} className={linkCls()}>
            Sign in
          </Link>
          <Link
            href={siteConfig.signUpUrl}
            className="inline-flex h-9 items-center rounded-lg bg-accent px-4 text-base font-medium text-white shadow-xs outline-none transition-colors hover:bg-accent-hover focus-visible:shadow-[var(--ring-focus)]"
          >
            Get started
          </Link>
        </div>

        <ThemeToggle className="ml-auto lg:hidden" />
        <button
          type="button"
          className="inline-flex size-10 items-center justify-center rounded-md text-fg outline-none hover:bg-hover focus-visible:shadow-[var(--ring-focus)] lg:hidden"
          aria-expanded={mobile}
          aria-controls="mobile-nav"
          aria-label={mobile ? "Close menu" : "Open menu"}
          onClick={() => setMobile((m) => !m)}
        >
          {mobile ? <X className="size-5" /> : <Menu className="size-5" />}
        </button>
      </div>

      {mobile && (
        <nav id="mobile-nav" aria-label="Mobile" className="h-[calc(100dvh-4rem)] animate-fade-in overflow-y-auto border-t border-line bg-canvas px-4 pb-10 pt-4 lg:hidden">
          {[
            { title: "Product", items: productNav },
            { title: "Integrations", items: integrationsNav },
          ].map((g) => (
            <div key={g.title} className="mb-6">
              <p className="px-2 text-2xs font-semibold uppercase tracking-[0.08em] text-fg-subtle">{g.title}</p>
              <ul className="mt-2">
                {g.items.map((it) => (
                  <li key={it.href}>
                    <Link href={it.href} className="block rounded-md px-2 py-2.5 text-md font-medium text-fg hover:bg-hover">
                      {it.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <ul className="mb-8 border-t border-line pt-4">
            {mainNav.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="block rounded-md px-2 py-2.5 text-md font-medium text-fg hover:bg-hover">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="grid gap-3">
            <Link href={siteConfig.signUpUrl} className="flex h-11 items-center justify-center rounded-lg bg-accent text-md font-medium text-white">
              Get started
            </Link>
            <Link href={siteConfig.signInUrl} className="flex h-11 items-center justify-center rounded-lg border border-line bg-surface text-md font-medium text-fg">
              Sign in
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
}

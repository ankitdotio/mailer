import Link from "next/link";
import { footerNav, siteConfig } from "@/lib/site";
import { Logo } from "./logo";

export function SiteFooter() {
  return (
    <footer className="border-t border-line bg-surface" aria-labelledby="footer-heading">
      <h2 id="footer-heading" className="sr-only">
        Footer
      </h2>
      <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid gap-12 lg:grid-cols-[1.2fr_2fr]">
          <div className="max-w-xs">
            <Logo />
            <p className="mt-4 text-sm leading-6 text-fg-muted">
              Campaigns and transactional email through Amazon SES, plus sending from connected Gmail, Outlook and Zoho mailboxes. Always clear about which provider sends each message.
            </p>
            <p className="mt-4 text-sm text-fg-subtle">
              <a href={`mailto:${siteConfig.supportEmail}`} className="hover:text-fg">
                {siteConfig.supportEmail}
              </a>
            </p>
          </div>
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
            {footerNav.map((g) => (
              <nav key={g.title} aria-label={g.title}>
                <p className="text-sm font-semibold text-fg">{g.title}</p>
                <ul className="mt-4 space-y-2.5">
                  {g.links.map((l) => (
                    <li key={l.href}>
                      <Link href={l.href} className="text-sm text-fg-muted transition-colors hover:text-fg">
                        {l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
          </div>
        </div>
        <div className="mt-14 flex flex-col gap-3 border-t border-line pt-8 text-sm text-fg-subtle sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {siteConfig.legalName}. All rights reserved.
          </p>
          <p className="max-w-xl sm:text-right">
            Amazon SES, Gmail, Google Workspace, Microsoft Outlook, Microsoft 365 and Zoho Mail are trademarks of their respective owners. Mailer is not affiliated with or endorsed by them.
          </p>
        </div>
      </div>
    </footer>
  );
}

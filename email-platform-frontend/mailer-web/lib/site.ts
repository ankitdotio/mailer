/**
 * Single source of truth for public-site URLs, navigation and SEO.
 * TODO before launch: set NEXT_PUBLIC_SITE_URL to the production domain and
 * replace the legal entity placeholders below.
 */
export const siteConfig = {
  name: "Mailer",
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "https://mailer.example").replace(/\/$/, ""),
  tagline: "Email sending for teams that care where every message goes",
  description:
    "Mailer is a multi-provider email platform: send campaigns and transactional email through Amazon SES from your verified domain, or send from connected Gmail, Outlook and Zoho mailboxes.",
  legalName: "[Company legal name]",
  legalAddress: "[Registered office address], India",
  supportEmail: "support@mailer.example",
  salesEmail: "sales@mailer.example",
  abuseEmail: "abuse@mailer.example",
  privacyEmail: "privacy@mailer.example",
  appUrl: "/app",
  signInUrl: "/login",
  signUpUrl: "/signup",
  policiesUpdated: "3 December 2026",
} as const;

export type NavLink = { label: string; href: string; description?: string };

export const productNav: NavLink[] = [
  { label: "Features", href: "/features", description: "Everything Mailer does, in one place" },
  { label: "Email campaigns", href: "/email-campaigns", description: "Build, test, schedule and send" },
  { label: "Email analytics", href: "/email-analytics", description: "Delivery, engagement and reputation" },
  { label: "Domain verification", href: "/domain-verification", description: "SPF, DKIM, DMARC and MAIL FROM, guided" },
];

export const integrationsNav: NavLink[] = [
  { label: "All integrations", href: "/integrations", description: "Verified domains and connected mailboxes" },
  { label: "Amazon SES", href: "/integrations/amazon-ses", description: "High-volume sending from your domain" },
  { label: "Gmail", href: "/integrations/gmail", description: "Send from Gmail or Google Workspace" },
  { label: "Microsoft Outlook", href: "/integrations/microsoft-outlook", description: "Send from Outlook.com or Microsoft 365" },
  { label: "Zoho Mail", href: "/integrations/zoho-mail", description: "Send from your Zoho mailbox" },
];

export const mainNav: NavLink[] = [
  { label: "Solutions", href: "/solutions" },
  { label: "Pricing", href: "/pricing" },
  { label: "Resources", href: "/resources" },
  { label: "Documentation", href: "/docs" },
];

export const footerNav: { title: string; links: NavLink[] }[] = [
  { title: "Product", links: [...productNav, { label: "Pricing", href: "/pricing" }] },
  { title: "Integrations", links: integrationsNav },
  {
    title: "Company",
    links: [
      { label: "About", href: "/about" },
      { label: "Solutions", href: "/solutions" },
      { label: "Contact", href: "/contact" },
      { label: "Resources", href: "/resources" },
      { label: "Documentation", href: "/docs" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy policy", href: "/legal/privacy" },
      { label: "Terms and conditions", href: "/legal/terms" },
      { label: "Anti-spam and acceptable use", href: "/legal/acceptable-use" },
    ],
  },
];

/** Every indexable public route, used by sitemap.ts and the link tests. */
export const publicRoutes: { path: string; priority: number; changeFrequency: "weekly" | "monthly" | "yearly" }[] = [
  { path: "/", priority: 1, changeFrequency: "weekly" },
  { path: "/features", priority: 0.9, changeFrequency: "monthly" },
  { path: "/email-campaigns", priority: 0.8, changeFrequency: "monthly" },
  { path: "/integrations", priority: 0.9, changeFrequency: "monthly" },
  { path: "/integrations/amazon-ses", priority: 0.8, changeFrequency: "monthly" },
  { path: "/integrations/gmail", priority: 0.8, changeFrequency: "monthly" },
  { path: "/integrations/microsoft-outlook", priority: 0.8, changeFrequency: "monthly" },
  { path: "/integrations/zoho-mail", priority: 0.8, changeFrequency: "monthly" },
  { path: "/email-analytics", priority: 0.8, changeFrequency: "monthly" },
  { path: "/domain-verification", priority: 0.8, changeFrequency: "monthly" },
  { path: "/pricing", priority: 0.9, changeFrequency: "monthly" },
  { path: "/solutions", priority: 0.7, changeFrequency: "monthly" },
  { path: "/about", priority: 0.5, changeFrequency: "yearly" },
  { path: "/contact", priority: 0.6, changeFrequency: "yearly" },
  { path: "/resources", priority: 0.7, changeFrequency: "weekly" },
  { path: "/docs", priority: 0.7, changeFrequency: "weekly" },
  { path: "/legal/privacy", priority: 0.3, changeFrequency: "yearly" },
  { path: "/legal/terms", priority: 0.3, changeFrequency: "yearly" },
  { path: "/legal/acceptable-use", priority: 0.3, changeFrequency: "yearly" },
];

/** Private prefixes: never indexed (robots.txt + noindex meta). */
export const privatePrefixes = ["/app", "/admin", "/login", "/signup", "/verify-email", "/forgot-password", "/reset-password", "/auth", "/logout", "/session-expired", "/invite", "/onboarding", "/select-org", "/design-system", "/u", "/api"];

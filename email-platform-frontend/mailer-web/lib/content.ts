import { PLAN_CATALOG, limitLines, rupees } from "@/lib/plan-config";
import type { ProviderId } from "@mailer/ui";

/* ------------------------------------------------------------------ */
/* Providers                                                           */
/* ------------------------------------------------------------------ */

export interface ProviderPage {
  id: ProviderId;
  slug: string;
  name: string;
  short: string;
  model: "domain" | "mailbox";
  title: string;
  metaTitle: string;
  metaDescription: string;
  summary: string;
  bestFor: string[];
  notFor: string[];
  setup: { title: string; body: string }[];
  permissions: { scope: string; why: string }[];
  limits: string;
  faqs: { q: string; a: string }[];
}

export const providerPages: ProviderPage[] = [
  {
    id: "ses",
    slug: "amazon-ses",
    name: "Amazon SES",
    short: "SES",
    model: "domain",
    title: "Send campaigns and transactional email through Amazon SES, from your own domain",
    metaTitle: "Amazon SES integration for campaigns and transactional email",
    metaDescription:
      "Verify your domain once and send campaigns, newsletters and transactional email through Amazon SES with Mailer. Bounce, complaint and delivery events included.",
    summary:
      "Amazon SES is Mailer's primary delivery infrastructure. You prove you own a domain by adding DNS records; Mailer then sends on that domain's behalf through Amazon SES in the AWS Mumbai region, with delivery, bounce and complaint events flowing back into your reports.",
    bestFor: ["Newsletters and marketing campaigns to lists and segments", "Transactional email from your product via the API", "Teams that need delivery, bounce and complaint data per message"],
    notFor: ["Sending from a personal @gmail.com or @outlook.com address", "Lists without recorded consent: these are blocked by our acceptable-use policy"],
    setup: [
      { title: "Add your domain", body: "Enter a sending domain or subdomain such as mail.yourbrand.com. Using a subdomain keeps marketing reputation separate from your main mailbox domain." },
      { title: "Publish the DNS records", body: "Mailer shows three DKIM CNAME records plus recommended MAIL FROM (MX + SPF TXT) and DMARC records, with copy buttons and guides for common DNS hosts." },
      { title: "Verify", body: "Mailer checks DNS automatically and shows each record's status. DNS changes usually appear within minutes but can take up to 48 hours." },
      { title: "Send", body: "Create sender identities on the verified domain and use them in campaigns or the API. Every send shows that it goes through Amazon SES." },
    ],
    permissions: [],
    limits:
      "Sending volume depends on your Mailer plan, your account review status and Mailer's Amazon SES sending quota. New accounts start with a lower daily limit that rises after review.",
    faqs: [
      { q: "Do I need my own AWS account?", a: "No. Mailer operates the Amazon SES account and sends on behalf of domains you have verified. You only add DNS records at your DNS provider." },
      { q: "Can I keep my mailboxes with Google Workspace or Microsoft 365?", a: "Yes. Amazon SES only handles outbound sending from Mailer. Your existing mailboxes and MX records for receiving mail are unaffected, provided you don't change your root domain's MX records." },
      { q: "Which records are required?", a: "DKIM records are required to verify the domain. A custom MAIL FROM domain (MX and SPF TXT) and a DMARC record are strongly recommended for alignment and for current mailbox-provider sender requirements." },
    ],
  },
  {
    id: "gmail",
    slug: "gmail",
    name: "Gmail and Google Workspace",
    short: "Gmail",
    model: "mailbox",
    title: "Send one-to-one and small outreach from your Gmail or Google Workspace mailbox",
    metaTitle: "Gmail and Google Workspace integration for outreach",
    metaDescription:
      "Connect a Gmail or Google Workspace mailbox to Mailer with OAuth and send personal outreach that appears in your Sent folder. Send-only permission, capped daily volume.",
    summary:
      "Connect a Google mailbox with OAuth and Mailer sends through the Gmail API as you. Messages are sent by Google and appear in your Sent folder. Mailer asks only for permission to send, not to read your inbox.",
    bestFor: ["Personal follow-ups and introductions to a small, hand-picked group", "Sales or partnership outreach where replies should land in your own inbox", "Test sends from the mailbox your recipients already know"],
    notFor: ["Newsletters or bulk campaigns to lists: use a verified domain with Amazon SES", "Getting around Google's sending limits or policies"],
    setup: [
      { title: "Choose Gmail", body: "Go to Sending → Connected mailboxes and choose Gmail / Google Workspace. Mailer explains the permissions before you leave." },
      { title: "Sign in with Google", body: "Google shows its own consent screen. Approve sending permission for the account you want to use." },
      { title: "Confirm the sender", body: "Mailer creates a sender identity for that address and shows today's remaining allowance." },
    ],
    permissions: [
      { scope: "gmail.send", why: "Send email as you" },
      { scope: "openid, email, profile", why: "Identify which Google account is connected" },
    ],
    limits:
      "Google applies its own sending limits to every mailbox. Mailer sets a lower daily cap per connected mailbox and blocks mailbox routes for bulk campaigns, to protect your Google account.",
    faqs: [
      { q: "Can Mailer read my emails?", a: "No. Mailer requests the gmail.send permission, which allows sending only. It does not request access to read, modify or delete messages." },
      { q: "Will messages appear in my Sent folder?", a: "Yes. Google sends the message from your mailbox, so it appears in Sent and replies come back to your inbox as usual." },
      { q: "Can I send a newsletter through Gmail?", a: "No. Connected mailboxes are for one-to-one and small outreach. For lists and newsletters, verify a domain and send through Amazon SES." },
      { q: "How do I disconnect?", a: "Choose Disconnect in Mailer, which deletes the stored token. You can also remove Mailer's access from your Google Account's third-party access settings." },
    ],
  },
  {
    id: "microsoft",
    slug: "microsoft-outlook",
    name: "Microsoft Outlook and Microsoft 365",
    short: "Outlook",
    model: "mailbox",
    title: "Send from your Outlook.com or Microsoft 365 mailbox, with send-only access",
    metaTitle: "Microsoft Outlook and Microsoft 365 integration",
    metaDescription:
      "Connect an Outlook.com or Microsoft 365 mailbox to Mailer through Microsoft sign-in and send personal outreach via Microsoft Graph. Delegated send permission only.",
    summary:
      "Connect an Outlook.com or Microsoft 365 account and Mailer sends through Microsoft Graph as you, using delegated Mail.Send permission. Messages are sent by Microsoft from your mailbox.",
    bestFor: ["Outreach and follow-ups from a work Microsoft 365 address", "Teams whose recipients expect mail from a named person", "Small sends that should thread with existing conversations"],
    notFor: ["Bulk or marketing campaigns: use a verified domain with Amazon SES", "Organisations that block user consent to third-party apps, unless an administrator approves Mailer"],
    setup: [
      { title: "Choose Microsoft", body: "Go to Sending → Connected mailboxes and choose Microsoft Outlook / 365." },
      { title: "Sign in with Microsoft", body: "Approve the requested permissions on Microsoft's consent screen. If your organisation requires admin approval, Mailer shows what to send your IT team." },
      { title: "Confirm the sender", body: "Mailer creates a sender identity for the address and shows its daily allowance." },
    ],
    permissions: [
      { scope: "Mail.Send", why: "Send email as you (delegated)" },
      { scope: "User.Read", why: "Identify the connected account" },
      { scope: "offline_access", why: "Stay connected without signing in each time" },
    ],
    limits:
      "Microsoft and your organisation's Exchange policies limit how much a mailbox can send. Mailer applies its own lower daily cap per mailbox and does not allow mailbox routes for bulk campaigns.",
    faqs: [
      { q: "Does Mailer need admin access to my Microsoft 365 tenant?", a: "No. Mailer uses delegated permission for the mailbox you sign in with. Some organisations require an administrator to approve third-party apps first." },
      { q: "Can Mailer read my Outlook inbox?", a: "No. Mailer requests send permission only. Reading mail would require a separate permission that Mailer does not request." },
      { q: "Do I get delivery reports?", a: "Microsoft confirms that it accepted the message. Mailer shows it as “Accepted by Microsoft”. Opens, clicks and unsubscribes are tracked by Mailer if you enable tracking." },
    ],
  },
  {
    id: "zoho",
    slug: "zoho-mail",
    name: "Zoho Mail",
    short: "Zoho",
    model: "mailbox",
    title: "Send from your Zoho Mail account, in the right data centre",
    metaTitle: "Zoho Mail integration for personal outreach",
    metaDescription:
      "Connect a Zoho Mail account to Mailer with OAuth and send one-to-one outreach through the Zoho Mail API, with support for Zoho's regional data centres including India.",
    summary:
      "Connect a Zoho Mail account and Mailer sends through the Zoho Mail API from that mailbox. Mailer stores which Zoho data centre your account lives in, such as India or the EU, and uses it for every request.",
    bestFor: ["Businesses already running email on Zoho Mail", "Outreach from a named person's Zoho address", "Teams in India using Zoho's India data centre"],
    notFor: ["Newsletters or bulk sends: use a verified domain with Amazon SES", "Zoho organisation administration: Mailer connects individual mailboxes only"],
    setup: [
      { title: "Choose Zoho Mail", body: "Go to Sending → Connected mailboxes and choose Zoho Mail." },
      { title: "Sign in with Zoho", body: "Approve the requested permissions. Mailer detects your account's data centre." },
      { title: "Pick the address", body: "Choose which address on the account to send from. Zoho requires it to belong to the connected mailbox." },
    ],
    permissions: [
      { scope: "ZohoMail.messages.CREATE", why: "Send email as you" },
      { scope: "ZohoMail.accounts.READ", why: "Find the mailbox and its addresses" },
    ],
    limits:
      "Zoho applies its own sending limits per account and plan. Mailer sets a lower daily cap per mailbox and does not use mailbox routes for bulk campaigns.",
    faqs: [
      { q: "Does it work with Zoho's India data centre?", a: "Yes. Mailer stores the data centre for each connection and sends API requests to that region." },
      { q: "Can I send from an alias?", a: "You can send from addresses that Zoho associates with the connected mailbox." },
      { q: "Does Mailer need Zoho admin rights?", a: "No. Each person connects their own mailbox. Mailer does not request organisation-administration permissions." },
    ],
  },
];

/* ------------------------------------------------------------------ */
/* Pricing (placeholder values — confirm before launch)                 */
/* ------------------------------------------------------------------ */

export interface Plan {
  id: string;
  name: string;
  price: string;
  period: string;
  description: string;
  cta: string;
  href: string;
  highlight?: boolean;
  features: string[];
}

const planCopy: Record<string, Pick<Plan, "period" | "cta" | "href" | "highlight">> = {
  free: { period: "forever", cta: "Start free", href: "/signup" },
  starter: { period: "per month", cta: "Choose Starter", href: "/signup?plan=starter" },
  growth: { period: "per month", cta: "Choose Growth", href: "/signup?plan=growth", highlight: true },
  scale: { period: "annual contract", cta: "Talk to us", href: "/contact?topic=sales" },
};

/** Marketing view of the plan configuration. Prices and limits come from lib/plan-config.ts only. */
export const plans: Plan[] = PLAN_CATALOG.plans.map((p) => ({
  id: p.id,
  name: p.name,
  price: p.contactSales || p.prices.monthly === null ? "Custom" : rupees(p.prices.monthly),
  description: p.description,
  ...planCopy[p.id]!,
  features: [...(p.contactSales ? [] : limitLines(p).slice(0, 4)), ...p.features],
}));

export const pricesFinal = PLAN_CATALOG.pricesFinal;

/* ------------------------------------------------------------------ */
/* FAQs                                                                */
/* ------------------------------------------------------------------ */

export const homeFaqs = [
  {
    q: "What is the difference between a verified domain and a connected mailbox?",
    a: "A verified domain lets Mailer send through Amazon SES on your domain's behalf after you add DNS records. It suits campaigns, newsletters and transactional email. A connected mailbox lets Mailer send through Gmail, Outlook or Zoho as you, after you approve access with OAuth. It suits one-to-one and small outreach, and the provider's own limits apply.",
  },
  {
    q: "Can I send bulk campaigns from Gmail, Outlook or Zoho?",
    a: "No. Mailer blocks connected mailboxes for bulk campaigns and caps their daily volume below each provider's limits. Lists and newsletters go through a verified domain on Amazon SES.",
  },
  {
    q: "Does Mailer guarantee my emails reach the inbox?",
    a: "No service can guarantee inbox placement; receiving providers decide. Mailer helps by guiding domain authentication (SPF, DKIM, DMARC), suppressing bounces and complaints automatically, adding one-click unsubscribe, and pausing sending when complaint rates rise.",
  },
  {
    q: "Where is my data stored?",
    a: "Mailer runs on AWS in the Mumbai region (ap-south-1), the same region it uses for Amazon SES. Connected-mailbox tokens are encrypted at rest and never sent to your browser.",
  },
  {
    q: "Can I see which provider sent each email?",
    a: "Yes. Every sender, campaign, message and report shows its sending route, for example “SES · mail.brand.com” or “Gmail · priya@brand.com”.",
  },
  {
    q: "Do I need a credit card to start?",
    a: "No. The Free plan doesn't need a card. Paid plans are billed in INR through Razorpay with GST invoices.",
  },
];

export const pricingFaqs = [
  { q: "Are prices inclusive of GST?", a: "No. Prices are shown in INR excluding GST. GST is added at checkout and shown on your invoice." },
  { q: "What counts as an email?", a: "Each message delivered to one recipient counts as one email, on any route. Test sends count too." },
  { q: "What happens if I reach my monthly limit?", a: "Mailer warns you at 80% and stops new sends at 100%. You can upgrade or buy additional email credits; scheduled campaigns resume after that." },
  { q: "Why is my account limited after sign-up?", a: "New accounts go through a short review to protect shared sending reputation. Until it's approved, a low daily sending limit applies." },
  { q: "Can I cancel anytime?", a: "Yes. Monthly plans can be cancelled at any time and remain active until the end of the billing period." },
];

/* ------------------------------------------------------------------ */
/* Use cases                                                           */
/* ------------------------------------------------------------------ */

export const useCases = [
  {
    id: "saas",
    label: "SaaS and apps",
    title: "Product updates and transactional email from one place",
    body: "Send password resets and receipts through the API, and monthly product updates as campaigns, all from your verified domain on Amazon SES.",
    points: ["Transactional API with idempotency keys", "Shared suppression across API and campaigns", "Webhooks for delivery events"],
  },
  {
    id: "ecommerce",
    label: "D2C and e-commerce",
    title: "Festive campaigns without losing track of reputation",
    body: "Segment by city or signup date, schedule in IST, and watch bounce and complaint rates against clear thresholds while a big send goes out.",
    points: ["Segments with live counts", "Scheduling in your timezone", "Automatic pause if complaint rates spike"],
  },
  {
    id: "agencies",
    label: "Agencies",
    title: "Many brands, each on its own verified domain",
    body: "Run each client on its own domain and sender identities, with roles for your team and reports you can export for every campaign.",
    points: ["Multiple verified domains", "Owner, Admin, Editor and Viewer roles", "CSV and PDF exports"],
  },
  {
    id: "sales",
    label: "Sales and partnerships",
    title: "Personal outreach from the mailbox people already know",
    body: "Send small, personal follow-ups from a connected Gmail, Outlook or Zoho mailbox. Replies arrive in your own inbox, and Mailer keeps volume within safe daily caps.",
    points: ["Send-only OAuth access", "Messages in your Sent folder", "Daily caps below provider limits"],
  },
];

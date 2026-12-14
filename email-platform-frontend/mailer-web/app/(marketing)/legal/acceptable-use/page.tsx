import { pageMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { LegalPage } from "@/components/marketing/legal";

export const metadata = pageMetadata({
  title: "Anti-spam and acceptable-use policy",
  description: "Mailer's anti-spam and acceptable-use policy: consent requirements, prohibited content and lists, unsubscribe rules, bounce and complaint thresholds, and enforcement.",
  path: "/legal/acceptable-use",
});

export default function AupPage() {
  return (
    <LegalPage
      title="Anti-spam and acceptable-use policy"
      path="/legal/acceptable-use"
      intro="Everyone sending through Mailer shares the same infrastructure and reputation. These rules protect recipients, our customers and the providers we send through."
      sections={[
        {
          id: "consent",
          title: "Send only with permission",
          body: (
            <>
              <p>Every recipient must have given clear permission to receive the type of email you send, or have an existing relationship with you that makes the email expected.</p>
              <ul>
                <li>No purchased, rented, scraped or shared lists.</li>
                <li>No sending to role addresses or lists collected for a different purpose.</li>
                <li>Keep records of when and how each contact consented. Mailer stores the confirmation you make at import.</li>
              </ul>
            </>
          ),
        },
        {
          id: "content",
          title: "Prohibited content",
          body: (
            <ul>
              <li>Phishing, malware, or attempts to impersonate another person or organisation.</li>
              <li>Illegal products or services, or content that breaks Indian law or the law where recipients live.</li>
              <li>Deceptive subject lines, headers or sender names.</li>
              <li>Harassment, hate speech or sexually explicit material.</li>
            </ul>
          ),
        },
        {
          id: "unsubscribe",
          title: "Unsubscribes and identification",
          body: <p>Marketing email must include a working unsubscribe link and your physical postal address. Mailer adds one-click unsubscribe headers and a footer automatically; do not remove or obscure them. Unsubscribes take effect immediately and apply across every sending route.</p>,
        },
        {
          id: "mailboxes",
          title: "Connected mailboxes",
          body: <p>Connected Gmail, Microsoft and Zoho mailboxes are for one-to-one and small outreach only. Do not use them for bulk or marketing campaigns or to work around provider limits. You must follow each provider&apos;s own terms and sending policies.</p>,
        },
        {
          id: "thresholds",
          title: "Bounce and complaint thresholds",
          body: <p>We monitor bounce and complaint rates for every account and route. When rates approach our thresholds we warn you; when they exceed them we pause sending automatically until the cause is fixed. Thresholds are shown in your dashboard.</p>,
        },
        {
          id: "enforcement",
          title: "Enforcement and reporting abuse",
          body: (
            <p>
              We may pause campaigns, suspend accounts or terminate service for breaches of this policy. To report unwanted email sent through Mailer, forward it with full headers to{" "}
              <a href={`mailto:${siteConfig.abuseEmail}`}>{siteConfig.abuseEmail}</a>.
            </p>
          ),
        },
      ]}
    />
  );
}

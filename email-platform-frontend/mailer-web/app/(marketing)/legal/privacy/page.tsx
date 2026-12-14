import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { LegalPage } from "@/components/marketing/legal";

export const metadata = pageMetadata({
  title: "Privacy policy",
  description: "How Mailer collects, uses, stores and protects personal data of customers and email recipients, and how to exercise your rights under India's DPDP Act.",
  path: "/legal/privacy",
});

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy policy"
      path="/legal/privacy"
      intro="How we handle personal data about our customers, their team members, and the people who receive email sent through Mailer."
      sections={[
        {
          id: "who",
          title: "Who we are",
          body: (
            <p>
              Mailer is operated by {siteConfig.legalName}, {siteConfig.legalAddress} (“we”, “us”). For customer account data we act as a data fiduciary. For contact lists our customers
              upload and email they send, we process data on our customers&apos; behalf and on their instructions.
            </p>
          ),
        },
        {
          id: "data",
          title: "Data we collect",
          body: (
            <ul>
              <li><strong>Account data:</strong> name, email, phone, company details, GSTIN and billing information you provide.</li>
              <li><strong>Usage data:</strong> log-in events, settings, IP addresses and device information used for security and support.</li>
              <li><strong>Customer content:</strong> contacts, lists, templates and campaign content you upload or create.</li>
              <li><strong>Recipient engagement data:</strong> delivery, bounce, complaint, open, click and unsubscribe events for email sent through Mailer.</li>
              <li><strong>Connected-mailbox data:</strong> OAuth tokens, the connected address and granted permissions. We do not read your mailbox contents.</li>
            </ul>
          ),
        },
        {
          id: "use",
          title: "How we use data",
          body: (
            <ul>
              <li>To provide the service: verifying domains, sending email, processing events and producing reports.</li>
              <li>To keep the platform safe: account review, abuse detection, suppression and enforcing our <Link href="/legal/acceptable-use">acceptable-use policy</Link>.</li>
              <li>To bill you and meet tax and legal obligations.</li>
              <li>To communicate about your account, service changes and, with your consent, product news.</li>
            </ul>
          ),
        },
        {
          id: "sharing",
          title: "Who we share data with",
          body: (
            <>
              <p>We share data only with service providers that help us run Mailer, under contract, including:</p>
              <ul>
                <li>Amazon Web Services (hosting and Amazon SES delivery), in the Mumbai region.</li>
                <li>Google, Microsoft and Zoho, only when you connect a mailbox, to send messages you ask us to send.</li>
                <li>Razorpay for payment processing.</li>
                <li>Error monitoring and customer-support tools.</li>
              </ul>
              <p>We do not sell personal data. We may disclose data where required by law.</p>
            </>
          ),
        },
        {
          id: "retention",
          title: "Storage, security and retention",
          body: (
            <p>
              Data is stored on AWS in India (ap-south-1). OAuth tokens are encrypted at rest and accessible only to the services that send email. We keep account data while your
              account is active and for a limited period afterwards for legal and tax purposes. Suppression entries are retained, in hashed form where possible, so we do not email
              people who asked not to be contacted.
            </p>
          ),
        },
        {
          id: "rights",
          title: "Your rights",
          body: (
            <p>
              Under the Digital Personal Data Protection Act, 2023 you may request access to, correction of and erasure of your personal data, and nominate another person to exercise
              your rights. Customers can export or delete their data from account settings. Recipients of email sent by our customers should contact that sender first; you can also
              write to us at <a href={`mailto:${siteConfig.privacyEmail}`}>{siteConfig.privacyEmail}</a>.
            </p>
          ),
        },
        {
          id: "cookies",
          title: "Cookies and tracking",
          body: (
            <p>
              Our website and app use essential cookies for sign-in and security. Email open and click tracking is controlled by our customers for each campaign. Recipients can
              unsubscribe from any campaign using its unsubscribe link.
            </p>
          ),
        },
        {
          id: "grievance",
          title: "Grievance officer and contact",
          body: (
            <p>
              For privacy questions or complaints, contact our Grievance Officer at <a href={`mailto:${siteConfig.privacyEmail}`}>{siteConfig.privacyEmail}</a>. If you are not
              satisfied with our response you may approach the Data Protection Board of India.
            </p>
          ),
        },
      ]}
    />
  );
}

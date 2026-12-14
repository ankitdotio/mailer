import Link from "next/link";
import { pageMetadata } from "@/lib/seo";
import { siteConfig } from "@/lib/site";
import { LegalPage } from "@/components/marketing/legal";

export const metadata = pageMetadata({
  title: "Terms and conditions",
  description: "The terms that govern use of Mailer, including accounts, acceptable use, sending limits, connected mailboxes, payments in INR, suspension and liability.",
  path: "/legal/terms",
});

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms and conditions"
      path="/legal/terms"
      intro="These terms form the agreement between you and us when you use Mailer. Please read them with our privacy policy and acceptable-use policy."
      sections={[
        { id: "accept", title: "Agreement", body: <p>By creating an account or using Mailer you agree to these terms on behalf of yourself and the organisation you represent. If you do not agree, do not use the service.</p> },
        {
          id: "account",
          title: "Accounts and review",
          body: (
            <p>
              You must provide accurate business information and keep your credentials secure. New accounts are reviewed and may have reduced sending limits until approved. We may ask
              for additional information, including proof of consent for your contact lists.
            </p>
          ),
        },
        {
          id: "use",
          title: "Acceptable use",
          body: (
            <p>
              You may send email only to people who have agreed to receive it and must follow our <Link href="/legal/acceptable-use">anti-spam and acceptable-use policy</Link> and all
              applicable laws.
            </p>
          ),
        },
        {
          id: "sending",
          title: "Sending, providers and limits",
          body: (
            <>
              <p>
                Mailer sends email through Amazon SES from domains you verify, and through mailboxes you connect from Google, Microsoft or Zoho. Your use of a connected mailbox is also
                subject to that provider&apos;s terms, limits and policies.
              </p>
              <p>
                We set sending limits per plan, per account and per connected mailbox and may change them to protect deliverability. We do not guarantee that any message will be
                delivered or placed in a recipient&apos;s inbox.
              </p>
            </>
          ),
        },
        {
          id: "content",
          title: "Your content and data",
          body: <p>You keep ownership of your content and contact data. You grant us the rights needed to host, process and send it to provide the service. You are responsible for having a lawful basis to process recipients&apos; data.</p>,
        },
        {
          id: "fees",
          title: "Plans, fees and taxes",
          body: <p>Paid plans are billed in advance in Indian rupees through Razorpay. Prices exclude GST, which is added to invoices. Unused volume does not roll over unless your plan says so. You can cancel at any time; access continues to the end of the paid period.</p>,
        },
        {
          id: "suspension",
          title: "Suspension and termination",
          body: <p>We may pause sending or suspend an account immediately if bounce or complaint rates exceed our thresholds, if we receive credible abuse reports, or if you breach these terms. We will tell you the reason and how to appeal where we can.</p>,
        },
        {
          id: "liability",
          title: "Disclaimers and liability",
          body: <p>The service is provided “as is”. To the extent permitted by law, our total liability for any claim is limited to the fees you paid in the 12 months before the claim, and we are not liable for indirect or consequential losses.</p>,
        },
        {
          id: "law",
          title: "Governing law and contact",
          body: (
            <p>
              These terms are governed by the laws of India. [Jurisdiction to be confirmed]. Contact us at <a href={`mailto:${siteConfig.supportEmail}`}>{siteConfig.supportEmail}</a>.
            </p>
          ),
        },
      ]}
    />
  );
}

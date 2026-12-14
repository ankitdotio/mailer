import type { Metadata } from "next";
import { RecipientProviders } from "@/components/recipient/providers";

// Recipient pages: no Mailer account, no customer session, never indexed. The token in the URL is a
// credential, so no referrer is sent to any page linked from here.
export const metadata: Metadata = {
  title: "Email preferences",
  // Recipients reach this from someone else's email: no Mailer marketing copy, no social preview.
  description: "Manage the email you receive from this sender.",
  openGraph: null,
  twitter: null,
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

export default function RecipientLayout({ children }: { children: React.ReactNode }) {
  return <RecipientProviders>{children}</RecipientProviders>;
}

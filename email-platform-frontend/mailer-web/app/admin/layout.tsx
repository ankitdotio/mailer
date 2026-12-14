import type { Metadata } from "next";
import { noIndex } from "@/lib/seo";
import { AdminProviders } from "@/components/admin/providers-root";

// Internal admin console: separate providers, session and API from the customer app. Never indexed.
export const metadata: Metadata = { ...noIndex, title: { default: "Mailer Admin", template: "%s | Mailer Admin" } };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminProviders>{children}</AdminProviders>;
}

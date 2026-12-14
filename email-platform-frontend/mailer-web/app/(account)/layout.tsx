import type { Metadata } from "next";
import { noIndex } from "@/lib/seo";
import { Providers } from "@/components/providers";

// Every account, onboarding and app route is private: never indexed.
export const metadata: Metadata = noIndex;

export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return <Providers>{children}</Providers>;
}

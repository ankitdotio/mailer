import type { Metadata } from "next";
import { noIndex } from "@/lib/seo";
import { DesignSystemPreview } from "@/components/design-system/preview";

export const metadata: Metadata = { title: "Design system", ...noIndex };

export default function Page() {
  return <DesignSystemPreview />;
}

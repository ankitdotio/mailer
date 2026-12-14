import { Suspense } from "react";
import { ProviderAnalyticsPage } from "@/components/app/modules";

export const metadata = { title: "Provider analytics" };

export default function Page() {
  return (
    <Suspense>
      <ProviderAnalyticsPage />
    </Suspense>
  );
}

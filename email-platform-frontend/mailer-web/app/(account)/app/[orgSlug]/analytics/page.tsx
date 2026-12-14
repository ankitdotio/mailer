import { Suspense } from "react";
import { AnalyticsPage } from "@/components/app/modules";

export const metadata = { title: "Analytics" };

export default function Page() {
  return (
    <Suspense>
      <AnalyticsPage />
    </Suspense>
  );
}

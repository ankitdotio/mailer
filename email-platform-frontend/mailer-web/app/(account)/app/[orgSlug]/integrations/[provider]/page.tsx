import { Suspense } from "react";
import { IntegrationDetailPage } from "@/components/app/modules";

export const metadata = { title: "Integration" };

export default function Page() {
  return (
    <Suspense>
      <IntegrationDetailPage />
    </Suspense>
  );
}

import { Suspense } from "react";
import { BillingOverviewPage } from "@/components/app/modules";

export const metadata = { title: "Billing" };

export default function Page() {
  return (
    <Suspense>
      <BillingOverviewPage />
    </Suspense>
  );
}

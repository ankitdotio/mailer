import { Suspense } from "react";
import { BillingOpsPage } from "@/components/admin/billing";

export const metadata = { title: "Billing operations" };

export default function Page() {
  return (
    <Suspense>
      <BillingOpsPage />
    </Suspense>
  );
}

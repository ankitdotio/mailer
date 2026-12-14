import { Suspense } from "react";
import { BillingHistoryPage } from "@/components/app/modules";

export const metadata = { title: "Invoices and payments" };

export default function Page() {
  return (
    <Suspense>
      <BillingHistoryPage />
    </Suspense>
  );
}

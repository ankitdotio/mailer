import { Suspense } from "react";
import { DeliverabilityPage } from "@/components/app/modules";

export const metadata = { title: "Deliverability" };

export default function Page() {
  return (
    <Suspense>
      <DeliverabilityPage />
    </Suspense>
  );
}

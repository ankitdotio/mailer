import { Suspense } from "react";
import { DomainDetailPage } from "@/components/app/modules";

export const metadata = { title: "Sending domain" };

export default function Page() {
  return (
    <Suspense>
      <DomainDetailPage />
    </Suspense>
  );
}

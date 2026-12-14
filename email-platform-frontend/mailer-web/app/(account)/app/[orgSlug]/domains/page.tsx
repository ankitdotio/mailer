import { Suspense } from "react";
import { DomainsPage } from "@/components/app/modules";

export const metadata = { title: "Sending domains" };

export default function Page() {
  return (
    <Suspense>
      <DomainsPage />
    </Suspense>
  );
}

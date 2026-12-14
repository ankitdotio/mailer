import { Suspense } from "react";
import { PrivacyPage } from "@/components/app/modules";

export const metadata = { title: "Data and privacy" };

export default function Page() {
  return (
    <Suspense>
      <PrivacyPage />
    </Suspense>
  );
}

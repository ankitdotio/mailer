import { Suspense } from "react";
import { DemoConsentPage } from "@/components/app/integrations";

export const metadata = { title: "Demo consent" };

export default function Page() {
  return (
    <Suspense>
      <DemoConsentPage />
    </Suspense>
  );
}

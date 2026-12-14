import { Suspense } from "react";
import { SendingRulesPage } from "@/components/app/modules";

export const metadata = { title: "Provider rules" };

export default function Page() {
  return (
    <Suspense>
      <SendingRulesPage />
    </Suspense>
  );
}

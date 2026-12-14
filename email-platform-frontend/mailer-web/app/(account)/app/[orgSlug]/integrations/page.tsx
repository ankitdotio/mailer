import { Suspense } from "react";
import { IntegrationsPage } from "@/components/app/modules";

export const metadata = { title: "Integrations" };

export default function Page() {
  return (
    <Suspense>
      <IntegrationsPage />
    </Suspense>
  );
}

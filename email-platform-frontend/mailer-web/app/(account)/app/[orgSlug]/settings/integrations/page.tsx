import { Suspense } from "react";
import { IntegrationSettingsPage } from "@/components/app/modules";

export const metadata = { title: "Integration settings" };

export default function Page() {
  return (
    <Suspense>
      <IntegrationSettingsPage />
    </Suspense>
  );
}

import { Suspense } from "react";
import { AlertsPage } from "@/components/app/modules";

export const metadata = { title: "Reputation alerts" };

export default function Page() {
  return (
    <Suspense>
      <AlertsPage />
    </Suspense>
  );
}

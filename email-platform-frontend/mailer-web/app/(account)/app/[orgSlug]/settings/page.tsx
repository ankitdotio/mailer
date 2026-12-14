import { Suspense } from "react";
import { SettingsPage } from "@/components/app/modules";

export const metadata = { title: "Organization settings" };

export default function Page() {
  return (
    <Suspense>
      <SettingsPage />
    </Suspense>
  );
}

import { Suspense } from "react";
import { AccountNotificationsPage } from "@/components/app/modules";

export const metadata = { title: "Notification settings" };

export default function Page() {
  return (
    <Suspense>
      <AccountNotificationsPage />
    </Suspense>
  );
}

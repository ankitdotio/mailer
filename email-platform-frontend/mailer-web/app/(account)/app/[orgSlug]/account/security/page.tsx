import { Suspense } from "react";
import { AccountSecurityPage } from "@/components/app/modules";

export const metadata = { title: "Sign-in and security" };

export default function Page() {
  return (
    <Suspense>
      <AccountSecurityPage />
    </Suspense>
  );
}

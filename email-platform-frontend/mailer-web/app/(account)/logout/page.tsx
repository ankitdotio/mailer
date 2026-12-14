import { Suspense } from "react";
import { LogoutScreen } from "@/components/auth/screens";

export const metadata = { title: "Signing out" };

export default function Page() {
  return (
    <Suspense>
      <LogoutScreen />
    </Suspense>
  );
}

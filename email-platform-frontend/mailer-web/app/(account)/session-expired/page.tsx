import { Suspense } from "react";
import { SessionExpiredScreen } from "@/components/auth/screens";

export const metadata = { title: "Session expired" };

export default function Page() {
  return (
    <Suspense>
      <SessionExpiredScreen />
    </Suspense>
  );
}

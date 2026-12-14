import { Suspense } from "react";
import { VerifyEmailScreen } from "@/components/auth/screens";

export const metadata = { title: "Verify your email" };

export default function Page() {
  return (
    <Suspense>
      <VerifyEmailScreen />
    </Suspense>
  );
}

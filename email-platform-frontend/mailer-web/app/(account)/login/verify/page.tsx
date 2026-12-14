import { Suspense } from "react";
import { LoginOtpScreen } from "@/components/auth/screens";

export const metadata = { title: "Enter your sign-in code" };

export default function Page() {
  return (
    <Suspense>
      <LoginOtpScreen />
    </Suspense>
  );
}

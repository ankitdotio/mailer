import { Suspense } from "react";
import { ForgotPasswordScreen } from "@/components/auth/screens";

export const metadata = { title: "Reset your password" };

export default function Page() {
  return (
    <Suspense>
      <ForgotPasswordScreen />
    </Suspense>
  );
}

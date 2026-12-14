import { Suspense } from "react";
import { ResetPasswordScreen } from "@/components/auth/screens";

export const metadata = { title: "Choose a new password" };

export default function Page() {
  return (
    <Suspense>
      <ResetPasswordScreen />
    </Suspense>
  );
}

import { Suspense } from "react";
import { SignupScreen } from "@/components/auth/screens";

export const metadata = { title: "Create your account" };

export default function Page() {
  return (
    <Suspense>
      <SignupScreen />
    </Suspense>
  );
}

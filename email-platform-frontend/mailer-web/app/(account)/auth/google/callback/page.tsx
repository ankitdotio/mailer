import { Suspense } from "react";
import { GoogleCallbackScreen } from "@/components/auth/screens";

export const metadata = { title: "Signing in with Google" };

export default function Page() {
  return (
    <Suspense>
      <GoogleCallbackScreen />
    </Suspense>
  );
}

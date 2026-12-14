import { Suspense } from "react";
import { AuthorizationCallbackPage } from "@/components/app/integrations";

export const metadata = { title: "Connecting account" };

export default function Page() {
  return (
    <Suspense>
      <AuthorizationCallbackPage />
    </Suspense>
  );
}

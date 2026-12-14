import { Suspense } from "react";
import { ProviderOpsPage } from "@/components/admin/providers";

export const metadata = { title: "Provider operations" };

export default function Page() {
  return (
    <Suspense>
      <ProviderOpsPage />
    </Suspense>
  );
}

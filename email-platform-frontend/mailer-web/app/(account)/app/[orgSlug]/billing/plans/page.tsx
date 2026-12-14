import { Suspense } from "react";
import { PlansPage } from "@/components/app/modules";

export const metadata = { title: "Plans" };

export default function Page() {
  return (
    <Suspense>
      <PlansPage />
    </Suspense>
  );
}

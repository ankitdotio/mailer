import { Suspense } from "react";
import { SelectOrgScreen } from "@/components/onboarding/wizard";

export const metadata = { title: "Choose an organization" };

export default function Page() {
  return (
    <Suspense>
      <SelectOrgScreen />
    </Suspense>
  );
}

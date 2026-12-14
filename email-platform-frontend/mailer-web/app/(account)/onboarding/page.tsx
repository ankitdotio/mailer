import { Suspense } from "react";
import { CreateOrgWizard } from "@/components/onboarding/wizard";

export const metadata = { title: "Set up your organization" };

export default function Page() {
  return (
    <Suspense>
      <CreateOrgWizard />
    </Suspense>
  );
}

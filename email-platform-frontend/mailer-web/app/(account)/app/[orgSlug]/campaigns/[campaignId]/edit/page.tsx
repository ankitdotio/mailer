import { Suspense } from "react";
import { CampaignWizardPage } from "@/components/app/modules";

export const metadata = { title: "Edit campaign" };

export default function Page() {
  return (
    <Suspense>
      <CampaignWizardPage />
    </Suspense>
  );
}

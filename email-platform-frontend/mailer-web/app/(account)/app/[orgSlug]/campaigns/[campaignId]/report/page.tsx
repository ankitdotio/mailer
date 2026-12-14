import { Suspense } from "react";
import { CampaignReportPage } from "@/components/app/modules";

export const metadata = { title: "Campaign report" };

export default function Page() {
  return (
    <Suspense>
      <CampaignReportPage />
    </Suspense>
  );
}

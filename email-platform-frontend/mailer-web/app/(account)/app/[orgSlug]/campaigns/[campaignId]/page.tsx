import { Suspense } from "react";
import { CampaignDetailPage } from "@/components/app/modules";

export const metadata = { title: "Campaign" };

export default function Page() {
  return (
    <Suspense>
      <CampaignDetailPage />
    </Suspense>
  );
}

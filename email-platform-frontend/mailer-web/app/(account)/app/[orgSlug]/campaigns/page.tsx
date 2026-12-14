import { Suspense } from "react";
import { CampaignsPage } from "@/components/app/modules";

export const metadata = { title: "Campaigns" };

export default function Page() {
  return (
    <Suspense>
      <CampaignsPage />
    </Suspense>
  );
}

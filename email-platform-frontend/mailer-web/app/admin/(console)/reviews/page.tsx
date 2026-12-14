import { Suspense } from "react";
import { ReviewQueuePage } from "@/components/admin/orgs";

export const metadata = { title: "Account review" };

export default function Page() {
  return (
    <Suspense>
      <ReviewQueuePage />
    </Suspense>
  );
}

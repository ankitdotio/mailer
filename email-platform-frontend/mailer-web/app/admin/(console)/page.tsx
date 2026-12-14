import { Suspense } from "react";
import { AdminOverviewPage } from "@/components/admin/overview";

export const metadata = { title: "Overview" };

export default function Page() {
  return (
    <Suspense>
      <AdminOverviewPage />
    </Suspense>
  );
}

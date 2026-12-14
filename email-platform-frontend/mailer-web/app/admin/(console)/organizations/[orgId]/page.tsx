import { Suspense } from "react";
import { OrganizationDetailPage } from "@/components/admin/orgs";

export const metadata = { title: "Organization" };

export default function Page() {
  return (
    <Suspense>
      <OrganizationDetailPage />
    </Suspense>
  );
}

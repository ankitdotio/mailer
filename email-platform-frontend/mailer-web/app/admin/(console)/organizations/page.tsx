import { Suspense } from "react";
import { OrganizationsPage } from "@/components/admin/orgs";

export const metadata = { title: "Organizations" };

export default function Page() {
  return (
    <Suspense>
      <OrganizationsPage />
    </Suspense>
  );
}

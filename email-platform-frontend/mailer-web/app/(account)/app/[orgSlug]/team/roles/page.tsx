import { Suspense } from "react";
import { RolesPage } from "@/components/app/modules";

export const metadata = { title: "Roles and permissions" };

export default function Page() {
  return (
    <Suspense>
      <RolesPage />
    </Suspense>
  );
}

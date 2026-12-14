import { Suspense } from "react";
import { AuditPage } from "@/components/admin/audit";

export const metadata = { title: "Audit log" };

export default function Page() {
  return (
    <Suspense>
      <AuditPage />
    </Suspense>
  );
}

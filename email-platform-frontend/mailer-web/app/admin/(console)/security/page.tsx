import { Suspense } from "react";
import { SecurityPage } from "@/components/admin/audit";

export const metadata = { title: "Access and security" };

export default function Page() {
  return (
    <Suspense>
      <SecurityPage />
    </Suspense>
  );
}

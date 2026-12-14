import { Suspense } from "react";
import { SuppressionsPage } from "@/components/admin/trust";

export const metadata = { title: "Global suppression" };

export default function Page() {
  return (
    <Suspense>
      <SuppressionsPage />
    </Suspense>
  );
}

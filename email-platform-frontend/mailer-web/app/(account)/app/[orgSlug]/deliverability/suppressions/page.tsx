import { Suspense } from "react";
import { SuppressionsPage } from "@/components/app/modules";

export const metadata = { title: "Suppressions" };

export default function Page() {
  return (
    <Suspense>
      <SuppressionsPage />
    </Suspense>
  );
}

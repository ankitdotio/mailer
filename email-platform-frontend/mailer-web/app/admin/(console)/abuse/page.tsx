import { Suspense } from "react";
import { AbusePage } from "@/components/admin/trust";

export const metadata = { title: "Abuse and compliance" };

export default function Page() {
  return (
    <Suspense>
      <AbusePage />
    </Suspense>
  );
}

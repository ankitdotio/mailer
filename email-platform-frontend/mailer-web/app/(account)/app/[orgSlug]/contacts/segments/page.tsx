import { Suspense } from "react";
import { SegmentsPage } from "@/components/app/modules";

export const metadata = { title: "Segments" };

export default function Page() {
  return (
    <Suspense>
      <SegmentsPage />
    </Suspense>
  );
}

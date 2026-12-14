import { Suspense } from "react";
import { SegmentBuilderPage } from "@/components/app/modules";

export const metadata = { title: "Segment" };

export default function Page() {
  return (
    <Suspense>
      <SegmentBuilderPage />
    </Suspense>
  );
}

import { Suspense } from "react";
import { TemplatesPage } from "@/components/app/modules";

export const metadata = { title: "Templates" };

export default function Page() {
  return (
    <Suspense>
      <TemplatesPage />
    </Suspense>
  );
}

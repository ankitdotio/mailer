import { Suspense } from "react";
import { ImportPage } from "@/components/app/modules";

export const metadata = { title: "Import contacts" };

export default function Page() {
  return (
    <Suspense>
      <ImportPage />
    </Suspense>
  );
}

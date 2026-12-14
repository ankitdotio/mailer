import { Suspense } from "react";
import { HelpPage } from "@/components/app/modules";

export const metadata = { title: "Help and support" };

export default function Page() {
  return (
    <Suspense>
      <HelpPage />
    </Suspense>
  );
}

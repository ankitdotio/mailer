import { Suspense } from "react";
import { SendingDefaultsPage } from "@/components/app/modules";

export const metadata = { title: "Sending defaults" };

export default function Page() {
  return (
    <Suspense>
      <SendingDefaultsPage />
    </Suspense>
  );
}

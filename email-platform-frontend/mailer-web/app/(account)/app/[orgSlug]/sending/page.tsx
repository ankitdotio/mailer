import { Suspense } from "react";
import { SendingPage } from "@/components/app/modules";

export const metadata = { title: "Sending activity" };

export default function Page() {
  return (
    <Suspense>
      <SendingPage />
    </Suspense>
  );
}

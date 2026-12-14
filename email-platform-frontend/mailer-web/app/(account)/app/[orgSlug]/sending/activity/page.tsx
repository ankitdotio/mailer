import { Suspense } from "react";
import { SendingActivityPage } from "@/components/app/modules";

export const metadata = { title: "Message activity" };

export default function Page() {
  return (
    <Suspense>
      <SendingActivityPage />
    </Suspense>
  );
}

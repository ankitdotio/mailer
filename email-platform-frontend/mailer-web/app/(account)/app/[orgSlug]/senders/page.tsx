import { Suspense } from "react";
import { SendersPage } from "@/components/app/modules";

export const metadata = { title: "Sender identities" };

export default function Page() {
  return (
    <Suspense>
      <SendersPage />
    </Suspense>
  );
}

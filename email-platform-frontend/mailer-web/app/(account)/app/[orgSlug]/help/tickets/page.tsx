import { Suspense } from "react";
import { TicketsPage } from "@/components/app/modules";

export const metadata = { title: "Support tickets" };

export default function Page() {
  return (
    <Suspense>
      <TicketsPage />
    </Suspense>
  );
}

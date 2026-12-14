import { Suspense } from "react";
import { TicketPage } from "@/components/app/modules";

export const metadata = { title: "Support ticket" };

export default function Page() {
  return (
    <Suspense>
      <TicketPage />
    </Suspense>
  );
}

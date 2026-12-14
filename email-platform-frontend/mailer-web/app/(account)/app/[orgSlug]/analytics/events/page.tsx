import { Suspense } from "react";
import { EventsPage } from "@/components/app/modules";

export const metadata = { title: "Events and tracking" };

export default function Page() {
  return (
    <Suspense>
      <EventsPage />
    </Suspense>
  );
}

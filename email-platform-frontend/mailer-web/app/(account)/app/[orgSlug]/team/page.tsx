import { Suspense } from "react";
import { TeamPage } from "@/components/app/modules";

export const metadata = { title: "Team" };

export default function Page() {
  return (
    <Suspense>
      <TeamPage />
    </Suspense>
  );
}

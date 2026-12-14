import { Suspense } from "react";
import { MemberPage } from "@/components/app/modules";

export const metadata = { title: "Team member" };

export default function Page() {
  return (
    <Suspense>
      <MemberPage />
    </Suspense>
  );
}

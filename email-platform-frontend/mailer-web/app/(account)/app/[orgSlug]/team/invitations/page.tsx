import { Suspense } from "react";
import { InvitationsPage } from "@/components/app/modules";

export const metadata = { title: "Invitations" };

export default function Page() {
  return (
    <Suspense>
      <InvitationsPage />
    </Suspense>
  );
}

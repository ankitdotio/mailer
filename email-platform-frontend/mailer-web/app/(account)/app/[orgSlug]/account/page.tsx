import { Suspense } from "react";
import { AccountProfilePage } from "@/components/app/modules";

export const metadata = { title: "Personal settings" };

export default function Page() {
  return (
    <Suspense>
      <AccountProfilePage />
    </Suspense>
  );
}

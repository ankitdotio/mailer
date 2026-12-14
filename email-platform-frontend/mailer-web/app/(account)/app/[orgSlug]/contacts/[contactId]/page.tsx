import { Suspense } from "react";
import { ContactProfilePage } from "@/components/app/modules";

export const metadata = { title: "Contact" };

export default function Page() {
  return (
    <Suspense>
      <ContactProfilePage />
    </Suspense>
  );
}

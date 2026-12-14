import { Suspense } from "react";
import { ListsPage } from "@/components/app/modules";

export const metadata = { title: "Lists" };

export default function Page() {
  return (
    <Suspense>
      <ListsPage />
    </Suspense>
  );
}

import { Suspense } from "react";
import { ListDetailPage } from "@/components/app/modules";

export const metadata = { title: "List" };

export default function Page() {
  return (
    <Suspense>
      <ListDetailPage />
    </Suspense>
  );
}

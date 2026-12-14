import { Suspense } from "react";
import { TemplateEditorPage } from "@/components/app/modules";

export const metadata = { title: "Edit template" };

export default function Page() {
  return (
    <Suspense>
      <TemplateEditorPage />
    </Suspense>
  );
}

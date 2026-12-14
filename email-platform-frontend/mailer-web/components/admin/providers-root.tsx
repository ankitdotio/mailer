"use client";

import Link from "next/link";
import { LinkProvider, ToastProvider, TooltipProvider } from "@mailer/ui";
import { AdminSessionProvider } from "@/lib/admin/session";

/** Admin-only providers. No customer SessionProvider: customer sessions never apply here. */
export function AdminProviders({ children }: { children: React.ReactNode }) {
  return (
    <LinkProvider component={Link}>
      <AdminSessionProvider>
        <TooltipProvider>
          <ToastProvider>{children}</ToastProvider>
        </TooltipProvider>
      </AdminSessionProvider>
    </LinkProvider>
  );
}

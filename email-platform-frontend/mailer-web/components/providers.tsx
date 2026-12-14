"use client";

import Link from "next/link";
import { LinkProvider, ToastProvider, TooltipProvider } from "@mailer/ui";
import { SessionProvider } from "@/lib/session";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <LinkProvider component={Link}>
      <SessionProvider>
        <TooltipProvider>
          <ToastProvider>{children}</ToastProvider>
        </TooltipProvider>
      </SessionProvider>
    </LinkProvider>
  );
}

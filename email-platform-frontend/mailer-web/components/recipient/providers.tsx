"use client";

import Link from "next/link";
import { LinkProvider } from "@mailer/ui";

/** Minimal providers: no session, no analytics, nothing that sets cookies. */
export function RecipientProviders({ children }: { children: React.ReactNode }) {
  return <LinkProvider component={Link}>{children}</LinkProvider>;
}

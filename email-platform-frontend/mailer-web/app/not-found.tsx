import type { Metadata } from "next";
import Link from "next/link";
import { noIndex } from "@/lib/seo";

export const metadata: Metadata = { title: "Page not found", ...noIndex };

export default function NotFound() {
  return (
    <main id="main" className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
      <p className="font-mono text-sm font-semibold text-accent-fg">404</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-[-0.02em] text-fg">This page isn&apos;t here</h1>
      <p className="mt-2 text-base text-fg-muted">The link may be old, or the page may have moved.</p>
      <div className="mt-6 flex gap-3">
        <Link href="/" className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-base font-medium text-white">Go home</Link>
        <Link href="/docs" className="inline-flex h-10 items-center rounded-lg border border-line bg-surface px-4 text-base font-medium text-fg">Documentation</Link>
      </div>
    </main>
  );
}

import type { NextConfig } from "next";
import { privatePrefixes } from "./lib/site";

/**
 * One Next.js app serving four surfaces:
 *  - website (public, indexed): /, /features, /pricing, /docs, /legal/...
 *  - customer product (private): /login, /signup, /onboarding, /app/<org>/..., /design-system
 *  - recipient pages: /u/<token> (the token is a credential)
 *  - admin console: /admin (deploy behind VPN or zero-trust access; the admin API enforces auth, MFA and roles)
 */
const security = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];
const neverFramed = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
];
const noIndex = { key: "X-Robots-Tag", value: "noindex, nofollow" };

// First path segment of every private product route, taken from the same list robots.txt uses.
const productRoots = privatePrefixes.filter((p) => p !== "/admin" && p !== "/api" && p !== "/u").map((p) => p.slice(1));

const config: NextConfig = {
  transpilePackages: ["@mailer/ui"],
  trailingSlash: false,
  poweredByHeader: false,
  turbopack: {
    root: __dirname,
    resolveAlias: {
      '@mailer/ui': './packages/ui/src/index.ts',
    },
  },
  async headers() {
    return [
      { source: "/:path*", headers: security },
      {
        // Sign-in, onboarding and the signed-in product: never indexed, framed or cached by shared caches.
        source: `/:root(${productRoots.join("|")})/:path*`,
        headers: [noIndex, ...neverFramed, { key: "Cache-Control", value: "private, no-store" }],
      },
      {
        // Recipient pages: the token in the URL is a credential.
        source: "/u/:path*",
        headers: [noIndex, ...neverFramed, { key: "Referrer-Policy", value: "no-referrer" }, { key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/admin/:path*",
        headers: [noIndex, ...neverFramed, { key: "Referrer-Policy", value: "no-referrer" }, { key: "Cache-Control", value: "no-store" }],
      },
    ];
  },
};

export default config;

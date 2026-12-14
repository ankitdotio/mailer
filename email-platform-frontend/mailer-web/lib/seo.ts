import type { Metadata } from "next";
import { siteConfig } from "./site";

/** Absolute URL in the site's canonical form (trailing slash, matching next.config trailingSlash). */
export function absoluteUrl(path: string) {
  if (path === "/" || path === "") return `${siteConfig.url}/`;
  if (/\.[a-z0-9]+$/i.test(path)) return `${siteConfig.url}${path}`; // files such as /og.png
  return `${siteConfig.url}${path.endsWith("/") ? path : `${path}/`}`;
}

/** Per-page metadata: unique title + description, canonical, Open Graph and Twitter. */
export function pageMetadata({ title, description, path, ogType = "website" }: { title: string; description: string; path: string; ogType?: "website" | "article" }): Metadata {
  const url = absoluteUrl(path);
  const fullTitle = path === "/" ? title : `${title} | ${siteConfig.name}`;
  return {
    title: { absolute: fullTitle },
    description,
    alternates: { canonical: url },
    openGraph: {
      type: ogType,
      url,
      siteName: siteConfig.name,
      title: fullTitle,
      description,
      locale: "en_IN",
      images: [{ url: absoluteUrl("/og.png"), width: 1200, height: 630, alt: `${siteConfig.name} — multi-provider email platform` }],
    },
    twitter: { card: "summary_large_image", title: fullTitle, description, images: [absoluteUrl("/og.png")] },
    robots: { index: true, follow: true },
  };
}

export const noIndex: Metadata = { robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } } };

type Crumb = { name: string; path: string };

export function breadcrumbJsonLd(crumbs: Crumb[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: absoluteUrl(c.path) })),
  };
}

export function faqJsonLd(faqs: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
  };
}

export const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: siteConfig.name,
  url: siteConfig.url,
  logo: absoluteUrl("/icon.svg"),
  email: siteConfig.supportEmail,
};

export const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: siteConfig.name,
  url: siteConfig.url,
};

export const softwareJsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: siteConfig.name,
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  description: siteConfig.description,
  url: siteConfig.url,
};

import type { MetadataRoute } from "next";
import { publicRoutes } from "@/lib/site";
import { absoluteUrl } from "@/lib/seo";

export const dynamic = "force-static";

const LAST_MODIFIED = new Date("2026-12-03");

export default function sitemap(): MetadataRoute.Sitemap {
  return publicRoutes.map((r) => ({
    url: absoluteUrl(r.path),
    lastModified: LAST_MODIFIED,
    changeFrequency: r.changeFrequency,
    priority: r.priority,
  }));
}

import { notFound } from "next/navigation";
import { providerPages } from "@/lib/content";
import { pageMetadata } from "@/lib/seo";
import { ProviderDetail } from "@/components/marketing/provider-detail";

export const dynamicParams = false;

export function generateStaticParams() {
  return providerPages.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const p = providerPages.find((x) => x.slug === slug);
  if (!p) return {};
  return pageMetadata({ title: p.metaTitle, description: p.metaDescription, path: `/integrations/${p.slug}` });
}

export default async function ProviderPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!providerPages.some((x) => x.slug === slug)) notFound();
  return <ProviderDetail slug={slug} />;
}

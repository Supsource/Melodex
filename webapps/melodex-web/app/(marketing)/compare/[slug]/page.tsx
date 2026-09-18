import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ComparePage } from "@/components/compare/compare-page";
import { Footer } from "@/components/landing";
import {
  comparePageSlugs,
  getComparePage,
  type CompareSlug,
} from "@/lib/compare/data";
import {
  absoluteUrl,
  breadcrumbSchema,
  createPageMetadata,
  JsonLd,
} from "@/lib/seo";

export function generateStaticParams() {
  return comparePageSlugs.map((slug) => ({ slug }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: PageProps<"/compare/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const page = getComparePage(slug);

  if (!page) {
    return createPageMetadata({
      title: "Comparison Not Found",
      description: "This Melodex Studio comparison page does not exist.",
      path: `/compare/${slug}`,
      noIndex: true,
    });
  }

  return createPageMetadata({
    title: page.seoTitle,
    description: page.description,
    path: `/compare/${page.slug}`,
  });
}

export default async function CompareRoute({
  params,
}: PageProps<"/compare/[slug]">) {
  const { slug } = await params;

  if (!comparePageSlugs.includes(slug as CompareSlug)) {
    notFound();
  }

  const page = getComparePage(slug);

  if (!page) {
    notFound();
  }

  const path = `/compare/${page.slug}`;
  const webPageSchema = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: page.title,
    description: page.description,
    url: absoluteUrl(path),
    isPartOf: { "@id": `${absoluteUrl("/")}#website` },
    about: [
      { "@id": `${absoluteUrl("/")}#software` },
      { "@type": "SoftwareApplication", name: page.name },
    ],
  };

  return (
    <>
      <JsonLd data={webPageSchema} />
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Compare", path: "/compare" },
          { name: page.name, path },
        ])}
      />
      <ComparePage page={page} />
      <Footer />
    </>
  );
}

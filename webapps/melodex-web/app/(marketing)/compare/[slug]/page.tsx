import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ComparePage } from "@/components/compare/compare-page";
import { Footer } from "@/components/landing";
import {
  comparePageSlugs,
  getComparePage,
  type CompareSlug,
} from "@/lib/compare/data";

export function generateStaticParams() {
  return comparePageSlugs.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: PageProps<"/compare/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const page = getComparePage(slug);

  if (!page) {
    return {
      title: "Compare — Melodex Studio",
    };
  }

  return {
    title: `${page.title} — Melodex Studio`,
    description: page.description,
    openGraph: {
      title: `${page.title} — Melodex Studio`,
      description: page.description,
      images: ["/brand/og.png"],
    },
  };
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

  return (
    <>
      <ComparePage page={page} />
      <Footer />
    </>
  );
}

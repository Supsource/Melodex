import type { Metadata } from "next";

import { Footer } from "@/components/landing";
import { ProductTour } from "@/components/landing/product-tour";
import { getAllBlogPosts } from "@/lib/blogs";
import { getChangelogEntries } from "@/lib/changelogs";

export const metadata: Metadata = {
  title: "Product — Melodex Studio",
  description:
    "Turn ideas into music. Delegate the first draft so you can stay on taste, arrangement, and finish.",
};

export default function ProductPage() {
  const changelog = getChangelogEntries().slice(0, 4);
  const posts = getAllBlogPosts().slice(0, 3);

  return (
    <>
      <main className="flex-1">
        <ProductTour changelog={changelog} posts={posts} />
      </main>
      <Footer />
    </>
  );
}

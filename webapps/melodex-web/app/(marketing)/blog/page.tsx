import type { Metadata } from "next";

import { BlogCard } from "@/components/blog";
import { Footer, PageHero, StoreGhost, StorePill } from "@/components/landing";
import { getAllBlogPosts } from "@/lib/blogs";

export const metadata: Metadata = {
  title: "Blog — Melodex Studio",
  description:
    "Product updates, tutorials, and stories from the Melodex Studio team.",
};

export default function BlogPage() {
  const posts = getAllBlogPosts();
  const [featured, ...rest] = posts;

  return (
    <>
      <main className="flex-1 bg-mdx-canvas">
        <PageHero
          kicker="Stories"
          title="Music, models, and the studio"
          description="How we're building Melodex Studio and Tansen."
          actions={
            <>
              <StorePill href="/product">Product</StorePill>
              <StoreGhost href="/changelogs">What&apos;s new</StoreGhost>
            </>
          }
        />

        <section className="px-5 pb-16 md:px-6 md:pb-24">
          <div className="mx-auto max-w-[1120px]">
            {featured ? (
              <BlogCard post={featured} index={0} featured />
            ) : (
              <p className="rounded-[4px] bg-mdx-surface px-8 py-16 text-center text-[15px] text-mdx-muted">
                No stories yet.
              </p>
            )}
          </div>
        </section>

        {rest.length > 0 ? (
          <section className="px-5 pb-16 md:px-6 md:pb-24">
            <div className="mx-auto grid max-w-[1120px] gap-3 md:grid-cols-2">
              {rest.map((post, index) => (
                <BlogCard key={post.slug} post={post} index={index + 1} />
              ))}
            </div>
          </section>
        ) : null}
      </main>
      <Footer />
    </>
  );
}

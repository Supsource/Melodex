import type { Metadata } from "next";

import { BlogCard } from "@/components/blog";
import { Footer } from "@/components/landing";
import { getAllBlogPosts } from "@/lib/blogs";

export const metadata: Metadata = {
  title: "Blog — Melodex Studio",
  description:
    "Product updates, tutorials, and stories from the Melodex Studio team.",
};

export default function BlogPage() {
  const posts = getAllBlogPosts();

  return (
    <>
      <main className="flex-1">
        <section className="border-b border-mdx-border px-[var(--mdx-content-padding)] py-24 md:py-32">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-sm font-medium uppercase tracking-[0.2em] text-mdx-accent">
              Blog
            </p>
            <h1
              className="mt-6 font-serif font-normal tracking-tight text-mdx-fg"
              style={{ fontSize: "clamp(2.5rem, 5vw, 4rem)", lineHeight: 1.1 }}
            >
              Ideas on music, AI, and production
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-mdx-fg-muted">
              Deep dives on how we&apos;re building Melodex Studio and Tansen,
              our musical intelligence layer.
            </p>
          </div>
        </section>

        <section className="px-[var(--mdx-content-padding)] py-16 md:py-24">
          <div className="mx-auto grid max-w-4xl gap-6">
            {posts.length > 0 ? (
              posts.map((post) => <BlogCard key={post.slug} post={post} />)
            ) : (
              <div className="rounded-2xl border border-dashed border-mdx-border p-12 text-center">
                <p className="text-mdx-fg-muted">No blog posts yet.</p>
              </div>
            )}
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}

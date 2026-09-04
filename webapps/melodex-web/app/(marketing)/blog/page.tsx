import type { Metadata } from "next";

import { BlogCard } from "@/components/blog";
import { Footer, StoreGhost, StorePill } from "@/components/landing";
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
      <main className="flex-1">
        <section className="bg-black px-6 pb-10 pt-32 text-center md:px-10 md:pb-12 md:pt-40">
          <div className="mx-auto max-w-[720px]">
            <p className="text-[14px] font-medium tracking-[-0.14px] text-white/55">
              Stories
            </p>
            <h1
              className="mt-3 font-medium tracking-tight text-white"
              style={{
                fontSize: "clamp(2.5rem, 7vw, 4rem)",
                lineHeight: 1.16,
              }}
            >
              Music, models, and the studio
            </h1>
            <p className="mx-auto mt-5 max-w-lg text-[18px] leading-[1.44] text-white/70">
              How we&apos;re building Melodex Studio and Tansen.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <StorePill href="/product" onDark>
                Product
              </StorePill>
              <StoreGhost href="/changelogs" onDark>
                What&apos;s new
              </StoreGhost>
            </div>
          </div>
        </section>

        <section className="bg-black px-4 pb-16 md:px-8 md:pb-24">
          <div className="mx-auto max-w-[1440px]">
            {featured ? (
              <BlogCard post={featured} index={0} featured />
            ) : (
              <p className="rounded-[24px] bg-white/5 px-8 py-16 text-center text-[18px] text-white/60">
                No stories yet.
              </p>
            )}
          </div>
        </section>

        {rest.length > 0 ? (
          <section className="bg-[#f1f4f7] px-6 py-16 md:px-10 md:py-24">
            <div className="mx-auto grid max-w-[1440px] gap-6 md:grid-cols-2">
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

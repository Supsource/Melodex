import Link from "next/link";

import { BlogCard } from "@/components/blog";
import { Footer, PageHero, StoreGhost, StorePill } from "@/components/landing";
import { getAllBlogPosts } from "@/lib/blogs";
import { absoluteUrl, createPageMetadata, JsonLd } from "@/lib/seo";

export const metadata = createPageMetadata({
  title: "AI Music Production Notes and Guides",
  description:
    "Founder-written essays on AI music production, editable music, structured MIDI projects, DAW workflows, and the ideas behind Melodex Studio.",
  path: "/blog",
});

export default function BlogPage() {
  const posts = getAllBlogPosts();
  const [featured, ...rest] = posts;
  const collectionSchema = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Melodex Studio AI music production notes and guides",
    description: metadata.description,
    url: absoluteUrl("/blog"),
    hasPart: posts.map((post) => ({
      "@type": "BlogPosting",
      headline: post.title,
      url: absoluteUrl(`/blog/${post.slug}`),
    })),
  };

  return (
    <>
      <JsonLd data={collectionSchema} />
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

        <section className="border-t border-mdx-hairline bg-mdx-surface px-5 py-16 md:px-6 md:py-24">
          <div className="mx-auto max-w-[1120px]">
            <p className="mdx-kicker">Explore the product</p>
            <h2 className="mdx-display mt-3 max-w-2xl text-[clamp(2rem,4vw,3rem)] text-mdx-ink">
              The ideas in these essays stay connected to the tools.
            </h2>
            <div className="mt-8 grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              {[
                ["AI-native DAW", "/product", "How the complete studio works"],
                ["Natural-language editing", "/product/copilot", "How Copilot changes a session"],
                ["Editable music", "/product/edit", "Change one part without starting over"],
                ["Music arrangement", "/product/arrangement", "Work with sections, tracks, and energy"],
              ].map(([title, href, description]) => (
                <Link key={href} href={href} className="group border border-mdx-hairline bg-white p-5">
                  <h3 className="text-[15px] font-semibold text-mdx-ink group-hover:text-mdx-link">{title}</h3>
                  <p className="mt-2 text-[13px] leading-relaxed text-mdx-muted">{description}</p>
                  <span className="mt-4 block text-[13px] text-mdx-link">View topic →</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}

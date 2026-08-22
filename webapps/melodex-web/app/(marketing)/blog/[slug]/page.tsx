import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BlogArticle, BlogBackButton } from "@/components/blog";
import { Footer } from "@/components/landing";
import { getAllBlogPosts, getBlogPost, getBlogSlugs } from "@/lib/blogs";

type BlogPostPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateStaticParams() {
  return getBlogSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: BlogPostPageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = getBlogPost(slug);

  if (!post) {
    return { title: "Post not found — Melodex Studio" };
  }

  return {
    title: `${post.title} — Melodex Studio`,
    description: post.subtitle ?? post.excerpt,
  };
}

export default async function BlogPostPage({ params }: BlogPostPageProps) {
  const { slug } = await params;
  const post = getBlogPost(slug);

  if (!post) {
    notFound();
  }

  const relatedPosts = getAllBlogPosts().filter((item) => item.slug !== slug);

  return (
    <>
      <main className="flex-1 pt-16">
        <BlogBackButton />

        <section className="px-[var(--mdx-content-padding)] py-12 md:py-16">
          <div className="mx-auto max-w-3xl">
            <BlogArticle post={post} />
          </div>
        </section>

        {relatedPosts.length > 0 ? (
          <section className="border-t border-mdx-border px-[var(--mdx-content-padding)] py-16">
            <div className="mx-auto max-w-3xl">
              <h2 className="text-center font-serif text-2xl font-normal text-mdx-fg">
                More from the blog
              </h2>
              <ul className="mt-6 space-y-3 text-center">
                {relatedPosts.map((item) => (
                  <li key={item.slug}>
                    <Link
                      href={`/blog/${item.slug}`}
                      className="text-mdx-fg-muted transition-colors hover:text-mdx-accent"
                    >
                      {item.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ) : null}
      </main>
      <Footer />
    </>
  );
}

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
      <main className="flex-1">
        <BlogBackButton />
        <BlogArticle post={post} />

        {relatedPosts.length > 0 ? (
          <section className="bg-[#f1f4f7] px-6 py-16 md:px-10 md:py-24">
            <div className="mx-auto max-w-[1440px]">
              <p className="text-[14px] font-medium tracking-[-0.14px] text-[#5d6c7b]">
                More stories
              </p>
              <ul className="mt-8 grid gap-6 md:grid-cols-2">
                {relatedPosts.map((item) => (
                  <li
                    key={item.slug}
                    className="rounded-[24px] bg-white p-8"
                  >
                    <p className="text-[14px] text-[#5d6c7b]">{item.category}</p>
                    <Link
                      href={`/blog/${item.slug}`}
                      className="mt-3 block text-[22px] font-medium tracking-tight text-[#1c2b33] hover:underline"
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

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { BlogArticle, BlogBackButton } from "@/components/blog";
import { Footer } from "@/components/landing";
import { getAllBlogPosts, getBlogPost, getBlogSlugs } from "@/lib/blogs";
import {
  absoluteUrl,
  breadcrumbSchema,
  createPageMetadata,
  JsonLd,
} from "@/lib/seo";

type BlogPostPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateStaticParams() {
  return getBlogSlugs().map((slug) => ({ slug }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: BlogPostPageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = getBlogPost(slug);

  if (!post) {
    return createPageMetadata({
      title: "Article Not Found",
      description: "This Melodex Studio article does not exist.",
      path: `/blog/${slug}`,
      noIndex: true,
    });
  }

  const description = post.metaDescription ?? post.subtitle ?? post.excerpt;
  const canonical = `/blog/${post.slug}`;
  const image = post.coverImage ?? "/brand/og.png";

  const base = createPageMetadata({
    title: post.seoTitle ?? post.title,
    description,
    path: canonical,
    image,
    imageAlt: post.coverAlt ?? post.title,
    type: "article",
  });

  return {
    ...base,
    openGraph: {
      ...base.openGraph,
      type: "article",
      publishedTime: post.publishedAt ?? undefined,
      authors: [post.author],
    },
  };
}

export default async function BlogPostPage({ params }: BlogPostPageProps) {
  const { slug } = await params;
  const post = getBlogPost(slug);

  if (!post) {
    notFound();
  }

  const relatedPosts = getAllBlogPosts().filter((item) => item.slug !== slug);
  const description = post.metaDescription ?? post.subtitle ?? post.excerpt;
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description,
    author:
      post.author === "Melodex Studio"
        ? { "@type": "Organization", name: "Melodex Studio" }
        : { "@type": "Person", name: post.author },
    publisher: {
      "@type": "Organization",
      "@id": `${absoluteUrl("/")}#organization`,
      name: "Melodex Studio",
      logo: { "@type": "ImageObject", url: absoluteUrl("/brand/icon.png") },
    },
    datePublished: post.publishedAt ?? undefined,
    dateModified: post.publishedAt ?? undefined,
    image: post.coverImage ? absoluteUrl(post.coverImage) : undefined,
    mainEntityOfPage: absoluteUrl(`/blog/${post.slug}`),
    isPartOf: { "@id": `${absoluteUrl("/")}#website` },
  };

  return (
    <>
      <JsonLd data={structuredData} />
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Blog", path: "/blog" },
          { name: post.title, path: `/blog/${post.slug}` },
        ])}
      />
      <main className="flex-1">
        <BlogBackButton />
        <BlogArticle post={post} />

        {relatedPosts.length > 0 ? (
          <section className="bg-mdx-canvas px-5 py-16 md:px-6 md:py-24">
            <div className="mx-auto max-w-[1120px]">
              <p className="text-[13px] font-bold text-mdx-ink">More stories</p>
              <ul className="mt-8 grid gap-3 md:grid-cols-2">
                {relatedPosts.map((item) => (
                  <li
                    key={item.slug}
                    className="rounded-[4px] bg-mdx-surface p-6"
                  >
                    <p className="text-[13px] text-mdx-muted">{item.category}</p>
                    <Link
                      href={`/blog/${item.slug}`}
                      className="mdx-display mt-3 block text-[22px] text-mdx-ink hover:opacity-70"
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

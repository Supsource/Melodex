import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Footer, StoreGhost, StorePill } from "@/components/landing";
import { getBlogPost } from "@/lib/blogs";
import { productFeatureSeo } from "@/lib/content/product-feature-seo";
import { getProductFeature, productFeatures } from "@/lib/content/product-features";
import {
  absoluteUrl,
  breadcrumbSchema,
  createPageMetadata,
  JsonLd,
} from "@/lib/seo";

type ProductFeaturePageProps = {
  params: Promise<{ feature: string }>;
};

export function generateStaticParams() {
  return productFeatures.map((feature) => ({ feature: feature.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({
  params,
}: ProductFeaturePageProps): Promise<Metadata> {
  const { feature: slug } = await params;
  const feature = getProductFeature(slug);

  if (!feature) {
    return createPageMetadata({
      title: "Feature Not Found",
      description: "This Melodex Studio feature page does not exist.",
      path: `/product/${slug}`,
      noIndex: true,
    });
  }

  const seo = productFeatureSeo[feature.slug];

  return createPageMetadata({
    title: seo?.title ?? feature.title,
    description: seo?.description ?? feature.summary,
    path: `/product/${feature.slug}`,
    image: feature.image,
    imageAlt: feature.imageAlt,
  });
}

export default async function ProductFeaturePage({
  params,
}: ProductFeaturePageProps) {
  const { feature: slug } = await params;
  const feature = getProductFeature(slug);

  if (!feature) {
    notFound();
  }

  const seo = productFeatureSeo[feature.slug];
  const relatedFeatures = (seo?.relatedFeatures ?? [])
    .map(getProductFeature)
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  const relatedArticles = (seo?.relatedArticles ?? [])
    .map(getBlogPost)
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  const path = `/product/${feature.slug}`;
  const webPageSchema = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: seo?.title ?? feature.title,
    description: seo?.description ?? feature.summary,
    url: absoluteUrl(path),
    isPartOf: { "@id": `${absoluteUrl("/")}#website` },
    about: { "@id": `${absoluteUrl("/")}#software` },
    primaryImageOfPage: absoluteUrl(feature.image),
  };

  return (
    <>
      <JsonLd data={webPageSchema} />
      <JsonLd
        data={breadcrumbSchema([
          { name: "Home", path: "/" },
          { name: "Product", path: "/product" },
          { name: feature.title, path },
        ])}
      />
      <main className="flex-1 bg-mdx-canvas">
        <section className="px-5 pb-14 pt-28 md:px-8 md:pb-20 md:pt-36">
          <div className="mx-auto max-w-[1180px]">
            <nav aria-label="Breadcrumb">
              <ol className="flex flex-wrap items-center gap-2 text-[13px] text-mdx-muted">
                <li><Link href="/" className="hover:text-mdx-ink">Home</Link></li>
                <li aria-hidden>/</li>
                <li><Link href="/product" className="hover:text-mdx-ink">Product</Link></li>
                <li aria-hidden>/</li>
                <li aria-current="page" className="text-mdx-ink">{feature.title}</li>
              </ol>
            </nav>
            <div className="mt-10 grid items-end gap-10 lg:grid-cols-[0.78fr_1.22fr] lg:gap-16">
              <div>
                <p className="text-[13px] text-mdx-muted">{feature.eyebrow}</p>
                <h1
                  className="mdx-display mt-3 max-w-[10ch] text-mdx-ink"
                  style={{
                    fontSize: "clamp(2.8rem, 6vw, 5rem)",
                    lineHeight: 1.02,
                    letterSpacing: "-0.045em",
                  }}
                >
                  {feature.title}
                </h1>
                <p className="mt-5 max-w-md text-[17px] leading-relaxed text-mdx-muted">
                  {feature.summary}
                </p>
              </div>
              <div className="overflow-hidden rounded-2xl bg-mdx-surface ring-1 ring-mdx-hairline">
                <Image
                  src={feature.image}
                  alt={feature.imageAlt}
                  width={1586}
                  height={992}
                  className="aspect-[16/10] h-auto w-full object-cover"
                  sizes="(min-width: 1024px) 60vw, 100vw"
                  priority
                />
              </div>
            </div>
          </div>
        </section>

        <section className="border-y border-mdx-hairline bg-mdx-surface px-5 py-16 md:px-8 md:py-24">
          <div className="mx-auto grid max-w-[1180px] gap-12 lg:grid-cols-[0.78fr_1.22fr] lg:gap-16">
            <h2 className="mdx-display text-[clamp(2rem,4vw,3rem)] text-mdx-ink">
              What it does
            </h2>
            <p className="max-w-2xl text-[17px] leading-8 text-mdx-muted">
              {feature.whatItDoes}
            </p>
          </div>
        </section>

        <section className="px-5 py-16 md:px-8 md:py-24">
          <div className="mx-auto grid max-w-[1180px] gap-12 lg:grid-cols-2 lg:gap-16">
            <div>
              <h2 className="mdx-display text-[clamp(2rem,4vw,3rem)] text-mdx-ink">
                How to use it
              </h2>
              <ol className="mt-8 space-y-5">
                {feature.howItWorks.map((step, index) => (
                  <li key={step} className="flex gap-4 text-[16px] leading-7 text-mdx-muted">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-mdx-surface text-[13px] text-mdx-ink ring-1 ring-mdx-hairline">
                      {index + 1}
                    </span>
                    <span className="pt-0.5">{step}</span>
                  </li>
                ))}
              </ol>
            </div>
            <div>
              <h2 className="mdx-display text-[clamp(2rem,4vw,3rem)] text-mdx-ink">
                Useful when
              </h2>
              <ul className="mt-8 space-y-5">
                {feature.usefulWhen.map((example) => (
                  <li key={example} className="border-l-2 border-mdx-link pl-5 text-[16px] leading-7 text-mdx-muted">
                    {example}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {(relatedFeatures.length > 0 || relatedArticles.length > 0) ? (
          <section className="border-t border-mdx-hairline bg-mdx-surface px-5 py-16 md:px-8 md:py-24">
            <div className="mx-auto grid max-w-[1180px] gap-12 lg:grid-cols-2 lg:gap-16">
              <div>
                <p className="mdx-kicker">Related product tools</p>
                <ul className="mt-6 divide-y divide-mdx-hairline border-y border-mdx-hairline">
                  {relatedFeatures.map((item) => (
                    <li key={item.slug}>
                      <Link
                        href={`/product/${item.slug}`}
                        className="group flex items-center justify-between gap-6 py-4"
                      >
                        <span>
                          <span className="block text-[15px] font-medium text-mdx-ink group-hover:text-mdx-link">{item.title}</span>
                          <span className="mt-1 block text-[13px] leading-relaxed text-mdx-muted">{item.summary}</span>
                        </span>
                        <span aria-hidden className="text-mdx-link">→</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              {relatedArticles.length > 0 ? (
                <div>
                  <p className="mdx-kicker">From the studio notes</p>
                  <ul className="mt-6 divide-y divide-mdx-hairline border-y border-mdx-hairline">
                    {relatedArticles.map((article) => (
                      <li key={article.slug}>
                        <Link
                          href={`/blog/${article.slug}`}
                          className="group flex items-center justify-between gap-6 py-4"
                        >
                          <span>
                            <span className="block text-[15px] font-medium text-mdx-ink group-hover:text-mdx-link">{article.title}</span>
                            <span className="mt-1 block text-[13px] leading-relaxed text-mdx-muted">{article.excerpt}</span>
                          </span>
                          <span aria-hidden className="text-mdx-link">→</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        <section className="px-5 pb-20 md:px-8 md:pb-28">
          <div className="mx-auto flex max-w-[1180px] flex-col items-start justify-between gap-6 rounded-2xl bg-mdx-ink px-7 py-9 text-white md:flex-row md:items-center md:px-10 md:py-11">
            <div>
              <p className="mdx-display text-3xl">Try it in a real session.</p>
              <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-white/70">
                Start with an idea, then keep the project open long enough to make it yours.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <StorePill href="/download" className="bg-white text-mdx-ink hover:bg-white/85">
                Download Melodex
              </StorePill>
              <StoreGhost href="/product" className="border-white/25 text-white hover:border-white hover:bg-white hover:text-mdx-ink">
                All features
              </StoreGhost>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}

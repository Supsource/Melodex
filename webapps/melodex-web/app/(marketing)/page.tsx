import {
  Footer,
  Hero,
  HomeCapabilities,
  HomeCta,
  HomeFeatures,
  HomeFeed,
  HomeQuotes,
  HomeSurfaces,
} from "@/components/landing";
import { FAQ } from "@/components/ui/faq-section";
import { getAllBlogPosts } from "@/lib/blogs";
import { getChangelogEntries } from "@/lib/changelogs";
import { homeFaqItems } from "@/lib/content/faq";
import {
  absoluteUrl,
  JsonLd,
  productDescription,
  productFeatures,
  siteUrl,
} from "@/lib/seo";
import { primaryNav } from "@/lib/site-nav";

export default function Home() {
  const changelog = getChangelogEntries().slice(0, 4);
  const posts = getAllBlogPosts().slice(0, 4);
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: homeFaqItems.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
  const productSchema = {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": `${siteUrl}/#software`,
    name: "Melodex Studio",
    alternateName: "Melodex",
    applicationCategory: "MultimediaApplication",
    applicationSubCategory: "Digital Audio Workstation",
    operatingSystem: ["macOS", "Windows"],
    url: siteUrl,
    downloadUrl: absoluteUrl("/download"),
    image: absoluteUrl("/brand/og.png"),
    description: productDescription,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "USD",
      category: "Free plan",
      url: absoluteUrl("/pricing"),
    },
    featureList: productFeatures,
    creator: {
      "@id": `${siteUrl}/#organization`,
    },
  };
  const organizationSchema = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${siteUrl}/#organization`,
    name: "Melodex Studio",
    url: siteUrl,
    logo: absoluteUrl("/brand/icon.png"),
    description:
      "Melodex Studio builds AI music creation software for producers, songwriters, and creators.",
    sameAs: ["https://github.com/Supsource/Melodex"],
  };
  const websiteSchema = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${siteUrl}/#website`,
    name: "Melodex Studio",
    url: siteUrl,
    description: productDescription,
    publisher: {
      "@id": `${siteUrl}/#organization`,
    },
    hasPart: primaryNav.map((item) => ({
      "@type": "WebPage",
      name: item.name,
      url: absoluteUrl(item.href),
    })),
  };
  const navigationSchema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "Melodex Studio",
    itemListElement: primaryNav.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      url: absoluteUrl(item.href),
    })),
  };

  return (
    <>
      <JsonLd data={organizationSchema} />
      <JsonLd data={websiteSchema} />
      <JsonLd data={navigationSchema} />
      <JsonLd data={productSchema} />
      <JsonLd data={faqSchema} />
      <main className="flex-1 bg-mdx-canvas">
        <Hero />
        <HomeCapabilities />
        <HomeFeatures />
        <HomeSurfaces />
        <HomeQuotes />
        <FAQ
          heading="Questions about"
          highlight="Melodex?"
          description="What it is, what you get back, and how it sits next to the DAW you already use."
          items={homeFaqItems}
        />
        <HomeFeed changelog={changelog} posts={posts} />
        <HomeCta />
      </main>
      <Footer />
    </>
  );
}

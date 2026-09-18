import { Footer } from "@/components/landing";
import { ProductTour } from "@/components/landing/product-tour";
import { getAllBlogPosts } from "@/lib/blogs";
import { getChangelogEntries } from "@/lib/changelogs";
import { absoluteUrl, createPageMetadata, JsonLd } from "@/lib/seo";

export const metadata = createPageMetadata({
  title: "How the Melodex AI-Native DAW Works",
  description:
    "See how Melodex turns natural-language direction into structured, editable music projects with tracks, MIDI, arrangement tools, Copilot, and flexible exports.",
  path: "/product",
});

export default function ProductPage() {
  const changelog = getChangelogEntries().slice(0, 4);
  const posts = getAllBlogPosts().slice(0, 3);
  const webPageSchema = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: "Melodex Studio product overview",
    description: metadata.description,
    url: absoluteUrl("/product"),
    isPartOf: { "@id": `${absoluteUrl("/")}#website` },
    about: { "@id": `${absoluteUrl("/")}#software` },
  };

  return (
    <>
      <JsonLd data={webPageSchema} />
      <main className="flex-1">
        <ProductTour changelog={changelog} posts={posts} />
      </main>
      <Footer />
    </>
  );
}

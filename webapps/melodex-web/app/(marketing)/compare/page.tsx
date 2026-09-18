import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Footer, PageHero, StoreGhost, StorePill } from "@/components/landing";
import { comparePages } from "@/lib/compare/data";
import { absoluteUrl, createPageMetadata, JsonLd } from "@/lib/seo";

export const metadata = createPageMetadata({
  title: "Compare Melodex with Traditional DAWs",
  description:
    "Compare Melodex with FL Studio, Ableton Live, Logic Pro, Adobe Audition, and Pro Tools by workflow, editing model, arrangement, MIDI, recording, and export.",
  path: "/compare",
});

export default function CompareIndexPage() {
  const collectionSchema = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "Melodex Studio software comparisons",
    description: metadata.description,
    url: absoluteUrl("/compare"),
    hasPart: comparePages.map((page) => ({
      "@type": "WebPage",
      name: page.title,
      url: absoluteUrl(`/compare/${page.slug}`),
    })),
  };

  return (
    <>
      <JsonLd data={collectionSchema} />
      <main className="flex-1 bg-mdx-canvas">
        <PageHero
          kicker="Compare workflows"
          title="Where Melodex fits next to the tools producers already use"
          description="These are not winner-and-loser scorecards. Each comparison looks at the job the software was built for, where the workflows differ, and how editable MIDI and stems can move between them."
          actions={
            <>
              <StorePill href="/product">See the product</StorePill>
              <StoreGhost href="/blog/traditional-daws-vs-melodex-studio">Read the full DAW essay</StoreGhost>
            </>
          }
        />

        <section className="px-5 pb-20 md:px-6 md:pb-28">
          <div className="mx-auto grid max-w-[1120px] gap-3 md:grid-cols-2">
            {comparePages.map((page) => (
              <article key={page.slug} className="flex flex-col border border-mdx-hairline bg-white p-6 md:p-8">
                <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-mdx-muted">Workflow comparison</p>
                <h2 className="mdx-display mt-3 text-[28px] text-mdx-ink">{page.title}</h2>
                <p className="mt-4 flex-1 text-[14px] leading-relaxed text-mdx-muted">{page.description}</p>
                <Link href={`/compare/${page.slug}`} className="mt-6 inline-flex items-center gap-2 text-[14px] font-semibold text-mdx-link hover:underline">
                  Compare with {page.name}
                  <ArrowRight className="size-4" aria-hidden />
                </Link>
              </article>
            ))}
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}

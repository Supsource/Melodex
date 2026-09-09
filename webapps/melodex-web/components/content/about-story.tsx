import { DocumentProse } from "@/components/content/document-prose";
import { PageHero } from "@/components/landing/page-hero";
import { ProductShot } from "@/components/landing/product-frame";
import { StoreGhost, StorePill, TextLink } from "@/components/landing/store";

export function AboutStory({
  title,
  subtitle,
  body,
}: {
  title: string;
  subtitle?: string | null;
  body: string;
}) {
  return (
    <main className="flex-1 bg-mdx-canvas">
      <PageHero
        kicker="About"
        title={title.replace(/^About\s+/i, "")}
        description={subtitle ?? undefined}
        actions={
          <>
            <StorePill href="/product">See the studio</StorePill>
            <StoreGhost href="/download">Download</StoreGhost>
          </>
        }
      />

      <section className="px-5 pb-16 md:px-6 md:pb-24">
        <div className="mx-auto max-w-[1120px]">
          <ProductShot
            src="/product/arrangement.png"
            alt="Melodex Studio"
            priority
            className="shadow-mdx-hero"
          />
        </div>
      </section>

      <section className="px-5 py-16 md:px-6 md:py-24">
        <div className="mx-auto max-w-3xl">
          <DocumentProse content={body} />
        </div>
      </section>

      <section className="px-5 py-20 md:px-6 md:py-28">
        <div className="mx-auto max-w-[1120px]">
          <h2
            className="mdx-display max-w-2xl text-mdx-ink"
            style={{ fontSize: "clamp(2rem, 4.5vw, 3.2rem)" }}
          >
            Try Melodex now.
          </h2>
          <p className="mt-4 max-w-md text-[15px] leading-relaxed text-mdx-muted">
            Come make music.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-4">
            <StorePill href="/download">Download</StorePill>
            <TextLink href="/blog">Read stories</TextLink>
          </div>
        </div>
      </section>
    </main>
  );
}

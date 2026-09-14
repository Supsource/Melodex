import { Footer } from "@/components/landing";
import { DocumentProse } from "@/components/content/document-prose";

export function ContentPage({
  kicker,
  title,
  subtitle,
  children,
}: {
  kicker?: string;
  title: string;
  subtitle?: string | null;
  children: string;
}) {
  return (
    <>
      <main className="flex-1 bg-mdx-canvas pt-12">
        <article className="px-5 py-16 md:px-6 md:py-24">
          <header className="mx-auto max-w-3xl border-b border-mdx-hairline pb-10">
            {kicker ? (
              <p className="text-[13px] font-bold text-mdx-muted">{kicker}</p>
            ) : null}
            <h1
              className="mdx-display text-mdx-ink"
              style={{
                fontSize: "clamp(2.25rem, 5vw, 3.5rem)",
                marginTop: kicker ? "1rem" : 0,
              }}
            >
              {title}
            </h1>
            {subtitle ? (
              <p className="mt-5 max-w-2xl text-[16px] leading-relaxed text-mdx-muted">
                {subtitle}
              </p>
            ) : null}
          </header>

          <div className="mx-auto mt-12 max-w-3xl">
            <DocumentProse
              content={children}
              variant={kicker ? "legal" : "essay"}
            />
          </div>
        </article>
      </main>
      <Footer />
    </>
  );
}

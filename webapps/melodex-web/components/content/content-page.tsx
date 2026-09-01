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
      <main className="flex-1 pt-16">
        <article className="px-[var(--mdx-content-padding)] py-16 md:py-24">
          <header className="mx-auto max-w-3xl border-b border-mdx-border pb-10">
            {kicker ? (
              <p className="text-xs uppercase tracking-[0.18em] text-mdx-accent">
                {kicker}
              </p>
            ) : null}
            <h1
              className="font-serif font-normal tracking-tight text-mdx-fg"
              style={{
                fontSize: "clamp(2.25rem, 5vw, 3.75rem)",
                lineHeight: 1.1,
                marginTop: kicker ? "1rem" : 0,
              }}
            >
              {title}
            </h1>
            {subtitle ? (
              <p className="mt-5 max-w-2xl text-lg leading-relaxed text-mdx-fg-muted">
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

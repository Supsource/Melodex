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
      <main className="flex-1 bg-white pt-16">
        <article className="px-6 py-16 md:px-10 md:py-24">
          <header className="mx-auto max-w-3xl border-b border-[#dee3e9] pb-10">
            {kicker ? (
              <p className="text-[14px] font-medium text-[#5d6c7b]">{kicker}</p>
            ) : null}
            <h1
              className="font-medium tracking-tight text-[#1c2b33]"
              style={{
                fontSize: "clamp(2.25rem, 5vw, 3.5rem)",
                lineHeight: 1.16,
                marginTop: kicker ? "1rem" : 0,
              }}
            >
              {title}
            </h1>
            {subtitle ? (
              <p className="mt-5 max-w-2xl text-[18px] leading-[1.44] text-[#5d6c7b]">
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

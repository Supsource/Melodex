import { Reveal } from "@/components/landing/reveal";
import { StoreGhost, StorePill } from "@/components/landing/store";

export function HomeCta() {
  return (
    <section className="relative overflow-hidden px-5 py-24 md:px-8 md:py-32">
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_80%_at_50%_100%,rgba(46,182,255,0.16),transparent_60%)]"
        aria-hidden
      />
      <div className="relative mx-auto max-w-[1180px]">
        <Reveal>
          <h2
            className="mdx-display max-w-2xl text-mdx-ink"
            style={{ fontSize: "clamp(2.4rem, 6vw, 4.2rem)" }}
          >
            Try Melodex now.
          </h2>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <StorePill href="/download" className="h-11 px-5 text-[15px]">
              Download
            </StorePill>
            <StoreGhost href="/product" className="h-11 px-5 text-[15px]">
              Get started →
            </StoreGhost>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

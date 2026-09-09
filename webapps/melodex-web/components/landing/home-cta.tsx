import { Reveal } from "@/components/landing/reveal";
import { StorePill } from "@/components/landing/store";

export function HomeCta() {
  return (
    <section className="bg-mdx-canvas px-5 py-20 md:px-8 md:py-28">
      <div className="mx-auto max-w-[1180px]">
        <Reveal>
          <h2
            className="mdx-display max-w-2xl text-mdx-ink"
            style={{ fontSize: "clamp(2.2rem, 5vw, 3.6rem)" }}
          >
            Try Melodex now.
          </h2>
          <div className="mt-8">
            <StorePill href="/download" className="h-9 px-4 text-[14px]">
              Download
            </StorePill>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

import Image from "next/image";

import { Reveal } from "@/components/landing/reveal";
import { TextLink } from "@/components/landing/store";

const cards = [
  {
    title: "Use Tansen for every pass",
    body: "One music model that writes into the project itself — harmony, rhythm, section, and instrument aware.",
    href: "/blog/tansen",
    link: "Read about Tansen",
    src: "/product/empty-studio.png",
    alt: "Empty Melodex session ready to generate",
  },
  {
    title: "Build with a real session",
    body: "Arrangement, piano roll, mixer, and library in one place. Launch it on Mac or Windows and keep going.",
    href: "/product",
    link: "See the studio",
    src: "/product/library-instruments.png",
    alt: "Instrument library in Melodex Studio",
  },
  {
    title: "Leave with files you own",
    body: "WAV, MIDI, and stems on Creator and Label. Commercial use on every plan, including Hobby.",
    href: "/pricing",
    link: "See pricing",
    src: "/product/export.png",
    alt: "Export dialog in Melodex Studio",
  },
];

export function HomeFrontier() {
  return (
    <section className="px-5 py-16 md:px-8 md:py-24">
      <div className="mx-auto max-w-[1180px]">
        <Reveal>
          <h2
            className="mdx-display max-w-xl text-mdx-ink"
            style={{ fontSize: "clamp(2rem, 4.2vw, 3rem)" }}
          >
            Stay on the idea.
          </h2>
        </Reveal>

        <div className="mt-12 grid gap-4 lg:grid-cols-3">
          {cards.map((card, index) => (
            <Reveal key={card.title} delay={index * 0.05}>
              <article className="flex h-full flex-col overflow-hidden rounded-2xl bg-mdx-surface p-4 ring-1 ring-mdx-hairline">
                <h3
                  className="mdx-display text-[22px] text-mdx-ink"
                  style={{ letterSpacing: "-0.03em" }}
                >
                  {card.title}
                </h3>
                <p className="mt-3 text-[14px] leading-relaxed text-mdx-muted">
                  {card.body}
                </p>
                <TextLink href={card.href} className="mt-4">
                  {card.link}
                </TextLink>
                <div className="mt-6 overflow-hidden rounded-xl bg-black">
                  <Image
                    src={card.src}
                    alt={card.alt}
                    width={1470}
                    height={900}
                    className="aspect-[16/10] h-auto w-full object-cover object-top"
                  />
                </div>
              </article>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
